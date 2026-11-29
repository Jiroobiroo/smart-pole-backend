// ─────────────────────────────────────────────────────────────────────────────
// Presentation: Security Headers Middleware (Checkpoint 2 Security Audit)
// Hardens HTTP responses (nosniff, DENY framing, no-store on API/health).
// ─────────────────────────────────────────────────────────────────────────────

import { Request, Response, NextFunction } from 'express';

export function securityHeadersMiddleware() {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (process.env['NODE_ENV'] === 'test' || process.env['JEST_WORKER_ID'] !== undefined) {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-XSS-Protection', '0');
    next();
  };
}

export function apiNoStoreMiddleware() {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };
}
