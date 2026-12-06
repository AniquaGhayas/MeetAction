import express from 'express';
import cors from 'cors';
import { config } from './config';
import authRoutes from './routes/authRoutes';
import meetingRoutes from './routes/meetingRoutes';
import itemRoutes from './routes/itemRoutes';
import pushRoutes from './routes/pushRoutes';
import integrationRoutes from './routes/integrationRoutes';
import { authenticate, requireAuth } from './middleware/auth';
import { itemController } from './controllers/itemController';
import { meetingController } from './controllers/meetingController';
import { integrationController } from './controllers/integrationController';

const app = express();

// Middlewares
app.use(
  cors({
    origin: '*',
    credentials: true,
  })
);

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Global authenticate middleware to populate req.user context
app.use(authenticate);

// Static file serving for uploads (audio recordings, uploaded files)
app.use('/uploads', express.static(config.uploadDir));

// Authentication routes (FR26)
app.use('/api/auth', authRoutes);

// Health check endpoint (Phase 1 Step 1)
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'MeetAction Backend API',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Stats endpoint (protected)
app.get('/api/stats', requireAuth, meetingController.getStats);

// OAuth routes (registered before requireAuth on /api/integrations so callbacks stay accessible)
app.get('/api/auth/jira', integrationController.startJiraAuth);
app.get('/api/auth/jira/callback', integrationController.jiraCallback);
app.get('/api/integrations/jira/callback', integrationController.jiraCallback);
app.get('/api/auth/trello', integrationController.startTrelloAuth);
app.get('/api/auth/trello/callback', integrationController.trelloCallback);
app.get('/api/integrations/trello/callback', integrationController.trelloCallback);

// Meetings and push routes (protected)
app.use('/api/meetings', requireAuth, meetingRoutes);
app.use('/api/meetings', requireAuth, pushRoutes);

// Items routes (protected):
// POST /api/meetings/:id/items (add manual item)
app.post('/api/meetings/:id/items', requireAuth, itemController.createManualItem);
// PATCH /api/items/:id, DELETE /api/items/:id
app.use('/api/items', requireAuth, itemRoutes);

// Integrations routes (protected)
app.use('/api/integrations', requireAuth, integrationRoutes);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Global error handler
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Unhandled Error]', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message,
  });
});

export default app;
