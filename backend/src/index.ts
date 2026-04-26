/**
 * Express application entry point.
 *
 * In production, also serves the built React frontend as static files
 * from ../frontend/dist. This eliminates CORS issues in deployment.
 */

import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import expenseRoutes from './routes/expenses';
import { closeDb } from './db/database';
import logger from './utils/logger';
import type { HealthResponse, ErrorResponse } from './types/api';

const app = express();
const PORT: number = parseInt(process.env.PORT || '3001', 10);

// --- Middleware ---

// Parse JSON bodies (with size limit to prevent abuse)
app.use(express.json({ limit: '1mb' }));

// CORS — permissive in dev, same-origin in production
if (process.env.NODE_ENV !== 'production') {
  app.use(cors());
}

// Request logging
app.use((req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('Request completed', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      duration_ms: Date.now() - start,
    });
  });
  next();
});

// --- API Routes ---
app.use('/api/expenses', expenseRoutes);

// --- Health check ---
app.get('/api/health', (_req: Request, res: Response<HealthResponse>) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- Serve frontend in production ---
const frontendPath = path.join(__dirname, '..', '..', 'frontend', 'dist');
app.use(express.static(frontendPath));
app.get('*', (req: Request, res: Response, next: NextFunction) => {
  // Only serve index.html for non-API routes
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(frontendPath, 'index.html'), (err) => {
    if (err) {
      // Frontend not built yet — that's fine in dev
      res.status(404).json({ error: 'Frontend not built. Run: cd frontend && npm run build' } satisfies ErrorResponse);
    }
  });
});

// --- Global error handler ---
app.use((err: Error, _req: Request, res: Response<ErrorResponse>, _next: NextFunction) => {
  logger.error('Unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal server error' });
});

// --- Start server ---
const server = app.listen(PORT, () => {
  logger.info(`Server started on port ${PORT}`, {
    env: process.env.NODE_ENV || 'development',
    port: PORT,
  });
});

// --- Graceful shutdown ---
function shutdown(signal: string): void {
  logger.info(`${signal} received, shutting down gracefully`);
  server.close(() => {
    closeDb();
    logger.info('Server shut down');
    process.exit(0);
  });

  // Force exit after 10s if graceful shutdown stalls
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export default app;
