import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env.js';
import { generalLimiter } from './middleware/rateLimit.js';
import { errorHandler } from './middleware/errorHandler.js';
import { fail } from './utils/response.js';
import publicRouter from './routes/public.js';
import internalRouter from './routes/internal.js';
import authRouter from './routes/auth.js';
import adminRouter from './routes/admin.js';
import customerRouter from './routes/customer.js';
import managerRouter from './routes/manager.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.clientUrl, credentials: true }));
  app.use(express.json({ limit: '2mb' }));

  app.use('/internal', internalRouter);

  app.use('/api/v1', generalLimiter);
  app.use('/api/v1', publicRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/customer', customerRouter);
  app.use('/api/v1/manager', managerRouter);

  app.use((_req, res) => fail(res, 404, 'NOT_FOUND', 'Endpoint not found'));
  app.use(errorHandler);

  return app;
}
