import { config } from '../config';
import { db } from '../db';
import { ActionItem } from '../types';
import { matchCollaborator } from '../utils/assigneeMatcher';

export interface JiraProject {
  id: string;
  key: string;
  name: string;
  projectTypeKey?: string;
}

export interface JiraIssueType {
  id: string;
  name: string;
  description: string;
  subtask: boolean;
}

export interface CreateJiraIssueOptions {
  projectKey?: string;
  issueType?: string;
}

export interface CreateJiraIssueResult {
  externalId: string;
  externalUrl: string;
  key: string;
  id: string;
  assignedTo?: string | null;
}

export class JiraAdapter {
  private defaultProjects: JiraProject[] = [];

  private defaultIssueTypes: JiraIssueType[] = [
    { id: '10', name: 'Task', description: 'A task that needs to be done.', subtask: false },
    { id: '11', name: 'Action Item', description: 'Meeting action item.', subtask: false },
    { id: '12', name: 'Story', description: 'Functionality user story.', subtask: false },
    { id: '13', name: 'Bug', description: 'Technical bug investigation.', subtask: false },
  ];

  private nextTicketCounter = 104;

  private buildAuthHeader(credential: string): string {
    const trimmed = credential.trim();
    // Atlassian Cloud API Token Basic Auth requires "email:api_token"
    if (trimmed.includes(':')) {
      return `Basic ${Buffer.from(trimmed).toString('base64')}`;
    }
    // OAuth 2.0 3LO tokens are JWTs (3 dot-separated segments)
    if (trimmed.split('.').length === 3) {
      return `Bearer ${trimmed}`;
    }
    throw new Error(
      'Jira API Token must include your Atlassian account email (e.g. email + API token). Please enter your Atlassian Email and API Token.'
    );
  }

  /**
   * Get accessible Jira projects (via REST API /rest/api/3/project/search)
   */
  async getProjects(userId: string = 'default_user'): Promise<JiraProject[]> {
    const integrations = await db.getIntegrations(userId);
    const jiraInt = integrations.find((i) => i.provider === 'jira');
    const credential = jiraInt?.accessToken || jiraInt?.apiKey;

    if (jiraInt && credential && jiraInt.instanceUrl) {
      const url = `${jiraInt.instanceUrl.replace(/\/$/, '')}/rest/api/3/project/search`;
      const res = await fetch(url, {
        headers: {
          Authorization: this.buildAuthHeader(credential),
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Jira API error (${res.status}): ${errText}`);
      }
      const data: any = await res.json();
      if (Array.isArray(data.values)) {
        return data.values.map((p: any) => ({
          id: p.id,
          key: p.key,
          name: `${p.name} (${p.key})`,
          projectTypeKey: p.projectTypeKey,
        }));
      }
    }

    return this.defaultProjects;
  }

  /**
   * Get accessible issue types (via REST API /rest/api/3/issuetype or defaults)
   */
  async getIssueTypes(userId: string = 'default_user', _projectId?: string): Promise<JiraIssueType[]> {
    return this.defaultIssueTypes;
  }

  private async resolveAssignee(
    baseUrl: string,
    authHeader: string,
    projectKey: string,
    item: ActionItem
  ): Promise<{ accountId: string; displayName: string } | null> {
    const assigneeName = item.assignee?.name || item.assigneeRaw;
    const assigneeEmail = item.assignee?.email;
    if (!assigneeName && !assigneeEmail) return null;

    try {
      const cleanBase = baseUrl.replace(/\/$/, '');
      let users: any[] = [];

      const assignableRes = await fetch(
        `${cleanBase}/rest/api/3/user/assignable/search?project=${encodeURIComponent(projectKey)}&maxResults=100`,
        { headers: { Authorization: authHeader, Accept: 'application/json' } }
      );
      if (assignableRes.ok) {
        const data: any = await assignableRes.json();
        if (Array.isArray(data)) users = data;
      }

      if (users.length === 0) {
        const query = assigneeEmail || assigneeName || '';
        const searchRes = await fetch(
          `${cleanBase}/rest/api/3/user/search?query=${encodeURIComponent(query)}&maxResults=50`,
          { headers: { Authorization: authHeader, Accept: 'application/json' } }
        );
        if (searchRes.ok) {
          const data: any = await searchRes.json();
          if (Array.isArray(data)) users = data;
        }
      }

      const candidates = users
        .filter((u) => u && u.accountId && u.active !== false)
        .map((u) => ({
          id: String(u.accountId),
          name: u.displayName ? String(u.displayName) : undefined,
          email: u.emailAddress ? String(u.emailAddress) : undefined,
        }));

      const matched = matchCollaborator(assigneeName, assigneeEmail, candidates);
      if (!matched) return null;

      return {
        accountId: matched.id,
        displayName: matched.name || matched.email || 'Assigned',
      };
    } catch (err: any) {
      console.warn('[JiraAdapter] Assignee lookup skipped:', err.message);
      return null;
    }
  }

  /**
   * Create an issue in Jira for an approved Action Item
   */
  async createIssue(
    userId: string = 'default_user',
    item: ActionItem,
    options?: CreateJiraIssueOptions
  ): Promise<CreateJiraIssueResult> {
    const integrations = await db.getIntegrations(userId);
    const jiraInt = integrations.find((i) => i.provider === 'jira');
    const credential = jiraInt?.accessToken || jiraInt?.apiKey;

    const projectKey = options?.projectKey || 'TASK';
    const issueTypeName = options?.issueType || 'Task';
    const instanceUrl = jiraInt?.instanceUrl || config.jira.instanceUrl || 'https://jira.atlassian.com';

    // If real credentials are provided, call Jira REST API v3
    if (jiraInt && credential && jiraInt.instanceUrl) {
      const authHeader = this.buildAuthHeader(credential);
      const url = `${jiraInt.instanceUrl.replace(/\/$/, '')}/rest/api/3/issue`;
      const resolvedAssignee = await this.resolveAssignee(
        jiraInt.instanceUrl,
        authHeader,
        projectKey,
        item
      );

      const fields: Record<string, any> = {
        project: { key: projectKey },
        summary: item.description,
        issuetype: { name: issueTypeName },
        description: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: item.sourceSnippet || item.description,
                },
              ],
            },
          ],
        },
      };

      if (resolvedAssignee) {
        fields.assignee = { accountId: resolvedAssignee.accountId };
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ fields }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Jira issue creation failed (${res.status}): ${errText}`);
      }

      const data: any = await res.json();
      const key = data.key;
      const externalUrl = `${instanceUrl.replace(/\/$/, '')}/browse/${key}`;
      return {
        id: data.id,
        key,
        externalId: key,
        externalUrl,
        assignedTo: resolvedAssignee?.displayName || null,
      };
    }

    throw new Error('Jira is not configured. Add your Jira Instance URL and email:api_token in Integrations & Settings.');
  }

  /**
   * Test Jira connection / OAuth handshake
   */
  async testConnection(userId: string = 'default_user'): Promise<{ success: boolean; message: string; instance: string }> {
    const integrations = await db.getIntegrations(userId);
    const jiraInt = integrations.find((i) => i.provider === 'jira');
    const credential = jiraInt?.accessToken || jiraInt?.apiKey;
    const instance = jiraInt?.instanceUrl || config.jira.instanceUrl || '';

    if (jiraInt && credential && instance) {
      try {
        const res = await fetch(`${instance.replace(/\/$/, '')}/rest/api/3/myself`, {
          headers: {
            Authorization: this.buildAuthHeader(credential),
            Accept: 'application/json',
          },
        });
        if (res.ok) {
          const myself: any = await res.json();
          return {
            success: true,
            message: `Connected as ${myself.displayName || myself.emailAddress || 'Jira User'}`,
            instance,
          };
        }
        const errText = await res.text();
        return {
          success: false,
          message: `Jira API error (${res.status}): ${errText}`,
          instance,
        };
      } catch (err: any) {
        return {
          success: false,
          message: `Jira connection error: ${err.message}`,
          instance,
        };
      }
    }

    return {
      success: false,
      message: 'Jira Instance URL and API Token (email:token) are not configured yet.',
      instance: instance || 'Not Configured',
    };
  }
}

export const jiraAdapter = new JiraAdapter();
