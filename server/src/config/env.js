import 'dotenv/config';

const num = (val, fallback) => {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 5000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/apptrack',
  jwtSecret: process.env.JWT_SECRET || 'change-me',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'change-me-too',
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '1h',
  refreshTokenTtl: process.env.REFRESH_TOKEN_TTL || '7d',
  ragBaseUrl: (process.env.RAG_BASE_URL || 'http://localhost:8000/v1').replace(/\/+$/, ''),
  ragMode: process.env.RAG_MODE === 'mock' ? 'mock' : 'live',
  serviceApiKey: process.env.SERVICE_API_KEY || 'dev-service-key',
  backendUrl: (process.env.BACKEND_URL || 'http://localhost:5000').replace(/\/+$/, ''),
  storageDir: process.env.STORAGE_DIR || './storage',
  idleDays: num(process.env.IDLE_DAYS, 3),
  actionDueHours: num(process.env.ACTION_DUE_HOURS, 72),
  stuckCronMinutes: num(process.env.STUCK_CRON_MINUTES, 15),
  supportEmail: process.env.SUPPORT_EMAIL || 'support@example.com',
  supportPhone: process.env.SUPPORT_PHONE || '000-000-0000',
  supportHours: process.env.SUPPORT_HOURS || 'Mon-Fri 9:00-18:00',
};
