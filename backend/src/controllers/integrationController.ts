import { Request, Response } from 'express';
import { db } from '../db';
import { jiraAdapter } from '../services/jiraAdapter';
import { trelloAdapter } from '../services/trelloAdapter';
import { config } from '../config';

export const integrationController = {
  // GET /api/integrations
  async getIntegrations(req: Request, res: Response) {
    try {
      const userId = (req.query.userId as string) || 'default_user';
      const integrations = db.getIntegrations(userId);
      return res.json({ success: true, integrations });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch integrations', details: err.message });
    }
  },

  // POST /api/integrations
  async updateIntegration(req: Request, res: Response) {
    try {
      const { provider, connected, instanceUrl, apiKey, userId } = req.body;
      const uid = userId || 'default_user';

      const updated = db.saveIntegration({
        id: `int-${provider}`,
        userId: uid,
        provider,
        connected: !!connected,
        instanceUrl,
        apiKey,
        connectedAt: new Date().toISOString(),
      });

      return res.json({ success: true, integration: updated });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to update integration', details: err.message });
    }
  },

  // GET /api/integrations/jira/projects (Step 11)
  async getJiraProjects(req: Request, res: Response) {
    try {
      const userId = (req.query.userId as string) || 'default_user';
      const projects = await jiraAdapter.getProjects(userId);
      return res.json({ success: true, projects });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch Jira projects', details: err.message });
    }
  },

  // GET /api/integrations/jira/issuetypes (Step 11)
  async getJiraIssueTypes(req: Request, res: Response) {
    try {
      const userId = (req.query.userId as string) || 'default_user';
      const projectId = req.query.projectId as string;
      const issueTypes = await jiraAdapter.getIssueTypes(userId, projectId);
      return res.json({ success: true, issueTypes });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch Jira issue types', details: err.message });
    }
  },

  // POST /api/integrations/jira/test
  async testJira(req: Request, res: Response) {
    try {
      const userId = req.body.userId || 'default_user';
      const result = await jiraAdapter.testConnection(userId);
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  },

  // GET /api/integrations/trello/boards (Step 12)
  async getTrelloBoards(req: Request, res: Response) {
    try {
      const userId = (req.query.userId as string) || 'default_user';
      const boards = await trelloAdapter.getBoards(userId);
      return res.json({ success: true, boards });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch Trello boards', details: err.message });
    }
  },

  // GET /api/integrations/trello/lists (Step 12)
  async getTrelloLists(req: Request, res: Response) {
    try {
      const userId = (req.query.userId as string) || 'default_user';
      const boardId = (req.query.boardId as string) || '';
      const lists = await trelloAdapter.getLists(userId, boardId);
      return res.json({ success: true, lists });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch Trello lists', details: err.message });
    }
  },

  // POST /api/integrations/trello/test
  async testTrello(req: Request, res: Response) {
    try {
      const userId = req.body.userId || 'default_user';
      const result = await trelloAdapter.testConnection(userId);
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  },

  // OAuth Endpoints (Step 11 & Step 12)
  // GET /api/auth/jira
  async startJiraAuth(_req: Request, res: Response) {
    const clientId = config.jira.clientId;
    if (!clientId) {
      return res.status(400).json({
        success: false,
        message: 'Atlassian Client ID is not configured. Please set ATLASSIAN_CLIENT_ID in your .env file.',
      });
    }

    const redirectUri = encodeURIComponent(config.jira.callbackUrl);
    const authUrl = `https://auth.atlassian.com/authorize?audience=api.atlassian.com&client_id=${clientId}&scope=read%3Ajira-user%20read%3Ajira-work%20write%3Ajira-work&redirect_uri=${redirectUri}&response_type=code&prompt=consent`;
    return res.json({
      success: true,
      authUrl,
      provider: 'jira',
      message: 'Redirect user to Atlassian OAuth 2.0 authorization screen',
    });
  },

  // GET /api/auth/jira/callback
  async jiraCallback(req: Request, res: Response) {
    const code = req.query.code as string;
    const userId = (req.query.state as string) || 'default_user';
    const frontendUrl = process.env.FRONTEND_URL || config.corsOrigin || 'http://localhost:5173';

    db.saveIntegration({
      id: 'int-jira',
      userId,
      provider: 'jira',
      connected: true,
      instanceUrl: process.env.JIRA_INSTANCE_URL || config.jira.instanceUrl || 'https://jira.atlassian.com',
      apiKey: code ? `token_${code.slice(0, 16)}` : (config.jira.clientSecret || ''),
      connectedAt: new Date().toISOString(),
    });

    return res.redirect(`${frontendUrl.replace(/\/$/, '')}/#integrations-and-settings?jira=connected`);
  },

  // GET /api/auth/trello
  async startTrelloAuth(_req: Request, res: Response) {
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
  async trelloCallback(req: Request, res: Response) {
    const userId = (req.query.userId as string) || 'default_user';
    const token = (req.query.token as string) || config.trello.apiSecret || '';
    const frontendUrl = process.env.FRONTEND_URL || config.corsOrigin || 'http://localhost:5173';

    db.saveIntegration({
      id: 'int-trello',
      userId,
      provider: 'trello',
      connected: true,
      apiKey: token,
      connectedAt: new Date().toISOString(),
    });

    return res.redirect(`${frontendUrl.replace(/\/$/, '')}/#integrations-and-settings?trello=connected`);
  },
};
