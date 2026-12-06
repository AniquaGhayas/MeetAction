import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db';
import { jiraAdapter } from '../services/jiraAdapter';
import { trelloAdapter } from '../services/trelloAdapter';
import { config } from '../config';
import { AuthRequest } from '../middleware/auth';
import { hashPassword, signJwt } from '../utils/security';

function resolveUserId(req: AuthRequest, explicit?: string): string {
  return req.user?.id || explicit || '';
}

function sanitizeIntegration(integration: {
  id: string;
  userId: string;
  provider: 'jira' | 'trello';
  connected: boolean;
  instanceUrl?: string;
  apiKey?: string;
  accessToken?: string;
  refreshToken?: string;
  connectedAt?: string;
}) {
  return {
    id: integration.id,
    userId: integration.userId,
    provider: integration.provider,
    connected: integration.connected,
    instanceUrl: integration.instanceUrl,
    hasToken: !!(integration.accessToken || integration.apiKey),
    connectedAt: integration.connectedAt,
  };
}

export const integrationController = {
  // GET /api/integrations
  async getIntegrations(req: AuthRequest, res: Response) {
    try {
      const userId = resolveUserId(req, req.query.userId as string);
      const integrations = await db.getIntegrations(userId);
      return res.json({
        success: true,
        integrations: integrations.map(sanitizeIntegration),
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch integrations', details: err.message });
    }
  },

  // POST /api/integrations
  async updateIntegration(req: AuthRequest, res: Response) {
    try {
      const { provider, connected, instanceUrl, apiKey, accessToken, refreshToken, email, userId } = req.body;
      const uid = resolveUserId(req, userId);

      // Preserve existing credentials if fields are omitted during simple connect/disconnect toggle
      const existingList = await db.getIntegrations(uid);
      const existing = existingList.find((i) => i.provider === provider);

      let resolvedApiKey = apiKey !== undefined ? String(apiKey).trim() : existing?.apiKey;
      if (provider === 'jira' && email && resolvedApiKey && !resolvedApiKey.includes(':')) {
        resolvedApiKey = `${String(email).trim()}:${resolvedApiKey}`;
      }

      // If user explicitly saves an API key without an accessToken, clear stale accessToken
      const resolvedAccessToken =
        accessToken !== undefined
          ? accessToken
          : apiKey !== undefined
            ? undefined
            : existing?.accessToken;

      const updated = await db.saveIntegration({
        id: `int-${uid}-${provider}`,
        userId: uid,
        provider,
        connected: !!connected,
        instanceUrl: instanceUrl !== undefined ? instanceUrl : existing?.instanceUrl,
        apiKey: resolvedApiKey,
        accessToken: resolvedAccessToken,
        refreshToken: refreshToken !== undefined ? refreshToken : existing?.refreshToken,
        connectedAt: new Date().toISOString(),
      });

      return res.json({ success: true, integration: sanitizeIntegration(updated) });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to update integration', details: err.message });
    }
  },

  // GET /api/integrations/jira/projects (Step 11)
  async getJiraProjects(req: AuthRequest, res: Response) {
    try {
      const userId = resolveUserId(req, req.query.userId as string);
      const projects = await jiraAdapter.getProjects(userId);
      return res.json({ success: true, projects });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch Jira projects', details: err.message });
    }
  },

  // GET /api/integrations/jira/issuetypes (Step 11)
  async getJiraIssueTypes(req: AuthRequest, res: Response) {
    try {
      const userId = resolveUserId(req, req.query.userId as string);
      const projectId = req.query.projectId as string;
      const issueTypes = await jiraAdapter.getIssueTypes(userId, projectId);
      return res.json({ success: true, issueTypes });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch Jira issue types', details: err.message });
    }
  },

  // POST /api/integrations/jira/test
  async testJira(req: AuthRequest, res: Response) {
    try {
      const userId = resolveUserId(req, req.body?.userId);
      const result = await jiraAdapter.testConnection(userId);
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  },

  // GET /api/integrations/trello/boards (Step 12)
  async getTrelloBoards(req: AuthRequest, res: Response) {
    try {
      const userId = resolveUserId(req, req.query.userId as string);
      const boards = await trelloAdapter.getBoards(userId);
      return res.json({ success: true, boards });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch Trello boards', details: err.message });
    }
  },

  // POST /api/integrations/trello/boards
  async createTrelloBoard(req: AuthRequest, res: Response) {
    try {
      const userId = resolveUserId(req, req.body?.userId);
      const name = (req.body?.name || '').trim();
      if (!name) {
        return res.status(400).json({ error: 'Board name is required' });
      }
      const board = await trelloAdapter.createBoard(userId, name);
      return res.status(201).json({ success: true, board });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || 'Failed to create Trello board' });
    }
  },

  // GET /api/integrations/trello/lists (Step 12)
  async getTrelloLists(req: AuthRequest, res: Response) {
    try {
      const userId = resolveUserId(req, req.query.userId as string);
      const boardId = (req.query.boardId as string) || '';
      const lists = await trelloAdapter.getLists(userId, boardId);
      return res.json({ success: true, lists });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch Trello lists', details: err.message });
    }
  },

  // POST /api/integrations/trello/test
  async testTrello(req: AuthRequest, res: Response) {
    try {
      const userId = resolveUserId(req, req.body?.userId);
      const result = await trelloAdapter.testConnection(userId);
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  },

  // OAuth Endpoints (Step 11 & Step 12)
  // GET /api/auth/jira
  async startJiraAuth(_req: AuthRequest, res: Response) {
    const clientId = config.jira.clientId;
    if (!clientId) {
      return res.status(400).json({
        success: false,
        message: 'Atlassian Client ID is not configured. Please set ATLASSIAN_CLIENT_ID in your .env file.',
      });
    }

    const redirectUri = encodeURIComponent(config.jira.callbackUrl);
    const scope = encodeURIComponent('read:me read:jira-user read:jira-work write:jira-work offline_access');
    const authUrl = `https://auth.atlassian.com/authorize?audience=api.atlassian.com&client_id=${clientId}&scope=${scope}&redirect_uri=${redirectUri}&response_type=code&prompt=consent`;
    return res.json({
      success: true,
      authUrl,
      provider: 'jira',
      message: 'Redirect user to Atlassian OAuth 2.0 authorization screen',
    });
  },

  // GET /api/auth/jira/callback
  async jiraCallback(req: AuthRequest, res: Response) {
    const code = req.query.code as string;
    const frontendUrl = (process.env.FRONTEND_URL || config.corsOrigin || 'http://localhost:5173').replace(/\/$/, '');

    if (!code) {
      return res.redirect(`${frontendUrl}/#login?error=${encodeURIComponent('Atlassian authorization was cancelled or missing code.')}`);
    }

    try {
      // 1. Exchange authorization code for Atlassian access & refresh tokens
      const tokenRes = await fetch('https://auth.atlassian.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          client_id: config.jira.clientId,
          client_secret: config.jira.clientSecret,
          code,
          redirect_uri: config.jira.callbackUrl,
        }),
      });

      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        console.error('[Atlassian OAuth] Token exchange failed:', errText);
        return res.redirect(`${frontendUrl}/#login?error=${encodeURIComponent('Atlassian sign-in failed during token exchange.')}`);
      }

      const tokenData: any = await tokenRes.json();
      const accessToken = tokenData.access_token;
      const refreshToken = tokenData.refresh_token;

      // 2. Fetch the signed-in Atlassian user's profile
      const profileRes = await fetch('https://api.atlassian.com/me', {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      });

      if (!profileRes.ok) {
        return res.redirect(`${frontendUrl}/#login?error=${encodeURIComponent('Could not read your Atlassian account email.')}`);
      }

      const profile: any = await profileRes.json();
      const email = String(profile.email || '').trim().toLowerCase();
      const name = String(profile.name || profile.nickname || email.split('@')[0] || 'Atlassian User').trim();

      if (!email) {
        return res.redirect(`${frontendUrl}/#login?error=${encodeURIComponent('Atlassian account did not return an email address.')}`);
      }

      // 3. Find existing user by email or create a dedicated account for this user
      let user = await db.getUserByEmail(email);
      if (!user) {
        user = await db.saveUser({
          id: `user-${uuidv4().slice(0, 8)}`,
          email,
          name,
          passwordHash: hashPassword(uuidv4()),
          createdAt: new Date().toISOString(),
        });
      }

      // 4. Optionally link their Jira Cloud site if accessible-resources returns one
      try {
        const resourcesRes = await fetch('https://api.atlassian.com/oauth/token/accessible-resources', {
          headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
        });
        if (resourcesRes.ok) {
          const resources: any = await resourcesRes.json();
          if (Array.isArray(resources) && resources.length > 0) {
            const siteUrl = resources[0].url;
            const existingInts = await db.getIntegrations(user.id);
            const existingJira = existingInts.find((i) => i.provider === 'jira');
            if (!existingJira || !existingJira.apiKey) {
              await db.saveIntegration({
                id: `int-${user.id}-jira`,
                userId: user.id,
                provider: 'jira',
                connected: true,
                instanceUrl: siteUrl,
                accessToken,
                refreshToken,
                connectedAt: new Date().toISOString(),
              });
            }
          }
        }
      } catch (siteErr: any) {
        console.warn('[Atlassian OAuth] Could not fetch accessible Jira resources:', siteErr.message);
      }

      // 5. Issue MeetAction JWT for this specific user and redirect to dashboard
      const jwtToken = signJwt({ id: user.id, email: user.email, name: user.name });
      return res.redirect(`${frontendUrl}/#dashboard?token=${encodeURIComponent(jwtToken)}`);
    } catch (err: any) {
      console.error('[Atlassian OAuth] Callback error:', err.message);
      return res.redirect(`${frontendUrl}/#login?error=${encodeURIComponent('Atlassian sign-in failed.')}`);
    }
  },

  // GET /api/auth/trello
  async startTrelloAuth(_req: AuthRequest, res: Response) {
    const apiKey = config.trello.apiKey;
    if (!apiKey) {
      return res.status(400).json({
        success: false,
        message: 'Trello API Key is not configured. Please set TRELLO_API_KEY in your .env file.',
      });
    }

    const returnUrl = encodeURIComponent(config.trello.callbackUrl);
    const authUrl = `https://trello.com/1/authorize?expiration=never&name=MeetAction&scope=read,write&response_type=token&key=${apiKey}&return_url=${returnUrl}`;
    return res.json({
      success: true,
      authUrl,
      provider: 'trello',
      message: 'Redirect user to Trello authorization screen',
    });
  },

  // GET /api/auth/trello/callback
  async trelloCallback(req: AuthRequest, res: Response) {
    const userId = (req.query.userId as string) || req.user?.id;
    const token = (req.query.token as string) || '';
    const frontendUrl = process.env.FRONTEND_URL || config.corsOrigin || 'http://localhost:5173';

    if (userId && token) {
      await db.saveIntegration({
        id: `int-${userId}-trello`,
        userId,
        provider: 'trello',
        connected: true,
        apiKey: config.trello.apiKey || token,
        accessToken: token,
        connectedAt: new Date().toISOString(),
      });
    }

    return res.redirect(`${frontendUrl.replace(/\/$/, '')}/#integrations-and-settings?trello=connected`);
  },
};
