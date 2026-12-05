import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db';
import { hashPassword, verifyPassword, signJwt } from '../utils/security';
import { AuthRequest } from '../middleware/auth';

export const authController = {
  // POST /api/auth/register
  async register(req: Request, res: Response) {
    try {
      const { email, password, name } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const cleanEmail = email.trim().toLowerCase();
      const existing = await db.getUserByEmail(cleanEmail);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }

      // If default_user has not been claimed yet, upgrade it so existing meetings & Jira/Trello keys stay linked
      const defaultUser = await db.getUserById('default_user');
      const targetUserId =
        defaultUser && defaultUser.email === 'user@meetaction.local'
          ? 'default_user'
          : `user-${uuidv4().slice(0, 8)}`;

      const user = await db.saveUser({
        id: targetUserId,
        email: cleanEmail,
        name: name?.trim() || cleanEmail.split('@')[0],
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
      });

      const token = signJwt({ id: user.id, email: user.email, name: user.name });

      return res.status(201).json({
        success: true,
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to register account', details: err.message });
    }
  },

  // POST /api/auth/login
  async login(req: Request, res: Response) {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const cleanEmail = email.trim().toLowerCase();
      let user = await db.getUserByEmail(cleanEmail);

      // Support instant demo login for user@meetaction.local
      if (!user && cleanEmail === 'user@meetaction.local') {
        user = await db.saveUser({
          id: 'default_user',
          email: 'user@meetaction.local',
          name: 'Workspace User',
          passwordHash: hashPassword(password),
          createdAt: new Date().toISOString(),
        });
      }

      if (!user || !verifyPassword(password, user.passwordHash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const token = signJwt({ id: user.id, email: user.email, name: user.name });

      return res.json({
        success: true,
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to authenticate', details: err.message });
    }
  },

  // GET /api/auth/me
  async me(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.id || 'default_user';
      const user = await db.getUserById(userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      return res.json({
        success: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch user', details: err.message });
    }
  },
};
