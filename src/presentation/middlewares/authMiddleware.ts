// ─────────────────────────────────────────────────────────────────────────────
// Presentation: Bearer Token Authentication Middleware
// Verifies Authorization: Bearer <token> via domain IAuthService.
// ─────────────────────────────────────────────────────────────────────────────

import { Request, Response, NextFunction } from 'express';
import { IAuthService, UnauthorizedError } from '../../domain';

export function authMiddleware(authService: IAuthService) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const header = req.get('Authorization');
      if (!header) {
        next(new UnauthorizedError('Authentication required'));
        return;
      }

      const match = /^Bearer\s+(.+)$/i.exec(header.trim());
      if (!match || !match[1]) {
        next(new UnauthorizedError('Invalid Authorization header format'));
        return;
      }

      await authService.verifyToken(match[1].trim());
      next();
    } catch (err) {
      next(err);
    }
  };
}
