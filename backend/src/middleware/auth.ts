import { Request, Response, NextFunction } from 'express';
import { verifyJwt } from '../utils/security';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    name?: string;
  };
}

/**
 * Middleware that extracts user from JWT if present (leaves req.user undefined if absent)
 */
export function authenticate(req: AuthRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    const decoded = verifyJwt<{ id: string; email: string; name?: string }>(token);
    if (decoded && decoded.id) {
      req.user = {
        id: decoded.id,
        email: decoded.email,
        name: decoded.name,
      };
    }
  }
  next();
}

/**
 * Strict authentication guard for endpoints requiring an authenticated session
 */
export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
  }

  const token = authHeader.substring(7);
  const decoded = verifyJwt<{ id: string; email: string; name?: string }>(token);
  if (!decoded || !decoded.id) {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }

  req.user = {
    id: decoded.id,
    email: decoded.email,
    name: decoded.name,
  };
  next();
}
