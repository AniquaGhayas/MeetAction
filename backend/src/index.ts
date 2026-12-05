import app from './app';
import { config } from './config';
import { db } from './db';
import { processingQueue } from './queues/processingQueue';

const PORT = config.port;

const server = app.listen(PORT, async () => {
  await db.connect().catch((err) => {
    console.warn('[Startup] PostgreSQL connection warning:', err.message);
  });
  console.log(`===============================================`);
  console.log(`🚀 MeetAction API Server running on port ${PORT}`);
  console.log(`📡 Health Check: http://localhost:${PORT}/api/health`);
  console.log(`📁 Audio Uploads: ${config.audioUploadDir}`);
  console.log(`⚙️  Environment: ${config.nodeEnv}`);
  console.log(`===============================================`);
});

process.on('SIGTERM', async () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  await processingQueue.close();
  await db.disconnect();
  server.close(() => {
    console.log('Process terminated.');
  });
});
