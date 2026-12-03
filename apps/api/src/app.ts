import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

export const app: Express = express();

app.disable('x-powered-by');

app.use(helmet());

const corsOrigin =
  process.env.CORS_ORIGIN ??
  (process.env.NODE_ENV === 'production' ? false : 'http://localhost:5173');

app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  }),
);

function handleHealth(_req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    service: 'api',
    status: 'ok',
  });
}

app.get('/health', handleHealth);
app.get('/api/v1/health', handleHealth);
