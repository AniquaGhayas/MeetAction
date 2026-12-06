import dotenv from 'dotenv';
import path from 'path';

// Load .env from backend or root directory regardless of cwd
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  uploadDir: process.env.UPLOAD_DIR || path.resolve(__dirname, '../../uploads'),
  audioUploadDir: path.resolve(__dirname, '../../uploads/audio'),
  dataDir: path.resolve(__dirname, '../../data'),
  openaiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
  anthropicApiKey: (process.env.ANTHROPIC_API_KEY || '').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
  deepgramApiKey: (process.env.DEEPGRAM_API_KEY || '').trim(),
  assemblyAiApiKey: (process.env.ASSEMBLYAI_API_KEY || '').trim(),
  sttProvider: (process.env.STT_PROVIDER || 'deepgram').trim(),
  redisUrl: process.env.REDIS_URL || '',
  databaseUrl: process.env.DATABASE_URL || '',
  storageType: process.env.STORAGE_TYPE || 'local',
  s3Bucket: process.env.AWS_S3_BUCKET || process.env.S3_BUCKET || 'meetaction-uploads',
  jwtSecret: process.env.JWT_SECRET || 'meetaction-default-jwt-secret-key-32ch',
  encryptionKey:
    process.env.TOKEN_ENCRYPTION_KEY ||
    process.env.ENCRYPTION_KEY ||
    'meetaction-aes-256-encryption-key-32c',
  jira: {
    clientId: process.env.ATLASSIAN_CLIENT_ID || '',
    clientSecret: process.env.ATLASSIAN_CLIENT_SECRET || '',
    instanceUrl: process.env.JIRA_INSTANCE_URL || '',
    callbackUrl: process.env.ATLASSIAN_CALLBACK_URL || 'http://localhost:5000/api/integrations/jira/callback',
  },
  trello: {
    apiKey: process.env.TRELLO_API_KEY || '',
    apiSecret: process.env.TRELLO_API_SECRET || '',
    callbackUrl: process.env.TRELLO_CALLBACK_URL || 'http://localhost:5000/api/integrations/trello/callback',
  },
  aws: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    region: process.env.AWS_REGION || 'us-east-1',
    bucket: process.env.AWS_S3_BUCKET || 'meetaction-uploads',
  },
};
