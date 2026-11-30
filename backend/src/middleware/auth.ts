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
 * Middleware that extracts user from JWT if present
 * Falls back to default_user if not present, ensuring backward compatibility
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
      return next();
    }
  }

  // Fallback to default user context
  req.user = {
    id: 'default_user',
    email: 'user@meetaction.local',
    name: 'Workspace User',
  };
  next();
}

/**
 * Strict authentication guard for endpoints requiring authenticated session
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
