import { db } from '../db';
import { ActionItem } from '../types';
import { matchCollaborator } from '../utils/assigneeMatcher';

export interface TrelloBoard {
  id: string;
  name: string;
  desc?: string;
  closed?: boolean;
  url?: string;
}

export interface TrelloList {
  id: string;
  name: string;
  idBoard: string;
}

export interface CreateTrelloCardOptions {
  boardId?: string;
  listId?: string;
}

export interface CreateTrelloCardResult {
  externalId: string;
  externalUrl: string;
  id: string;
  shortUrl: string;
  assignedTo?: string | null;
}

export class TrelloAdapter {
  private async getCredentials(userId: string = 'default_user'): Promise<{ apiKey: string; token: string }> {
    const integrations = await db.getIntegrations(userId);
    const trelloInt = integrations.find((i) => i.provider === 'trello');

    if (!trelloInt || !trelloInt.connected) {
      return { apiKey: '', token: '' };
    }

    const apiKey = (trelloInt.apiKey || '').trim();
    const token = (trelloInt.accessToken || '').trim();
    return { apiKey, token };
  }

  /**
   * Get accessible Trello boards via /1/members/me/boards
   */
  async getBoards(userId: string = 'default_user'): Promise<TrelloBoard[]> {
    const { apiKey, token } = await this.getCredentials(userId);
    if (!apiKey || !token) return [];

    const url = `https://api.trello.com/1/members/me/boards?filter=open&fields=id,name,desc,closed,url&key=${encodeURIComponent(apiKey)}&token=${encodeURIComponent(token)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Trello API error (${res.status}): ${errText}`);
    }

    const data: any = await res.json();
    if (!Array.isArray(data)) return [];

    return data.map((b: any) => ({
      id: b.id,
      name: b.name,
      desc: b.desc,
      closed: b.closed,
      url: b.url,
    }));
  }

  /**
   * Create a new Trello board with default lists (To Do, Doing, Done)
   */
  async createBoard(userId: string = 'default_user', name: string): Promise<TrelloBoard> {
    const { apiKey, token } = await this.getCredentials(userId);
    if (!apiKey || !token) {
      throw new Error('Trello API Key and Token are required to create a board.');
    }

    const params = new URLSearchParams({
      name: name.trim(),
      defaultLists: 'true',
      key: apiKey,
      token,
    });

    const res = await fetch(`https://api.trello.com/1/boards/?${params.toString()}`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to create Trello board (${res.status}): ${errText}`);
    }

    const b: any = await res.json();
    return {
      id: b.id,
      name: b.name,
      desc: b.desc,
      closed: b.closed,
      url: b.url,
    };
  }

  /**
   * Get lists for a Trello board via /1/boards/{id}/lists
   */
  async getLists(userId: string = 'default_user', boardId: string): Promise<TrelloList[]> {
    const { apiKey, token } = await this.getCredentials(userId);
    if (!apiKey || !token || !boardId) return [];

    const url = `https://api.trello.com/1/boards/${encodeURIComponent(boardId)}/lists?filter=open&key=${encodeURIComponent(apiKey)}&token=${encodeURIComponent(token)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Trello API error (${res.status}): ${errText}`);
    }

    const data: any = await res.json();
    if (!Array.isArray(data)) return [];

    return data.map((l: any) => ({
      id: l.id,
      name: l.name,
      idBoard: l.idBoard,
    }));
  }

  private async resolveBoardMember(
    apiKey: string,
    token: string,
    boardId: string | undefined,
    listId: string,
    item: ActionItem
  ): Promise<{ id: string; displayName: string } | null> {
    const assigneeName = item.assignee?.name || item.assigneeRaw;
    const assigneeEmail = item.assignee?.email;
    if (!assigneeName && !assigneeEmail) return null;

    try {
      let resolvedBoardId = boardId || '';
      if (!resolvedBoardId && listId) {
        const listRes = await fetch(
          `https://api.trello.com/1/lists/${encodeURIComponent(listId)}?fields=idBoard&key=${encodeURIComponent(apiKey)}&token=${encodeURIComponent(token)}`,
          { headers: { Accept: 'application/json' } }
        );
        if (listRes.ok) {
          const listData: any = await listRes.json();
          resolvedBoardId = listData?.idBoard || '';
        }
      }
      if (!resolvedBoardId) return null;

      const membersRes = await fetch(
        `https://api.trello.com/1/boards/${encodeURIComponent(resolvedBoardId)}/members?fields=id,fullName,username,email&key=${encodeURIComponent(apiKey)}&token=${encodeURIComponent(token)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!membersRes.ok) return null;

      const members: any = await membersRes.json();
      if (!Array.isArray(members)) return null;

      const candidates = members
        .filter((m) => m && m.id)
        .map((m) => ({
          id: String(m.id),
          name: m.fullName ? String(m.fullName) : undefined,
          username: m.username ? String(m.username) : undefined,
          email: m.email ? String(m.email) : undefined,
        }));

      const matched = matchCollaborator(assigneeName, assigneeEmail, candidates);
      if (!matched) return null;

      return {
        id: matched.id,
        displayName: matched.name || (matched.username ? `@${matched.username}` : 'Assigned'),
      };
    } catch (err: any) {
      console.warn('[TrelloAdapter] Board member lookup skipped:', err.message);
      return null;
    }
  }

  /**
   * Create a card in Trello for an approved Action Item
   */
  async createCard(
    userId: string = 'default_user',
    item: ActionItem,
    options?: CreateTrelloCardOptions
  ): Promise<CreateTrelloCardResult> {
    const { apiKey, token } = await this.getCredentials(userId);
    if (!apiKey || !token) {
      throw new Error('Trello is not connected. Add your Trello API Key and Token in Integrations & Settings.');
    }

    let listId = options?.listId || '';
    let resolvedBoardId = options?.boardId || '';

    // If no listId provided, try resolving from boardId or the user's first open board
    if (!listId) {
      if (!resolvedBoardId) {
        const boards = await this.getBoards(userId);
        if (boards.length === 0) {
          throw new Error('No Trello boards found. Create a board in Trello or Integrations & Settings first.');
        }
        resolvedBoardId = boards[0].id;
      }
      const lists = await this.getLists(userId, resolvedBoardId);
      if (lists.length === 0) {
        throw new Error('The selected Trello board has no open lists.');
      }
      listId = lists[0].id;
    }

    const resolvedMember = await this.resolveBoardMember(
      apiKey,
      token,
      resolvedBoardId || undefined,
      listId,
      item
    );

    const params = new URLSearchParams({
      key: apiKey,
      token,
      idList: listId,
      name: item.description,
      desc: `${item.sourceSnippet || ''}\n\nAssignee: ${item.assignee?.name || 'Unassigned'}\nDue Date: ${item.dueDate || 'Unspecified'}`,
      ...(resolvedMember ? { idMembers: resolvedMember.id } : {}),
    });

    const res = await fetch(`https://api.trello.com/1/cards?${params.toString()}`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Trello card creation failed (${res.status}): ${errText}`);
    }

    const data: any = await res.json();
    return {
      id: data.id,
      externalId: `TRELLO-${data.id.slice(-4).toUpperCase()}`,
      externalUrl: data.shortUrl || `https://trello.com/c/${data.id}`,
      shortUrl: data.shortUrl,
      assignedTo: resolvedMember?.displayName || null,
    };
  }

  /**
   * Test Trello connection / Token status against Trello REST API
   */
  async testConnection(
    userId: string = 'default_user'
  ): Promise<{ success: boolean; message: string; user: string }> {
    const { apiKey, token } = await this.getCredentials(userId);
    if (!apiKey || !token) {
      return {
        success: false,
        message: 'Trello API Key and Token are not configured.',
        user: 'Not Connected',
      };
    }

    try {
      const res = await fetch(
        `https://api.trello.com/1/members/me?key=${encodeURIComponent(apiKey)}&token=${encodeURIComponent(token)}`,
        { headers: { Accept: 'application/json' } }
      );

      if (res.ok) {
        const member: any = await res.json();
        return {
          success: true,
          message: 'Trello API token verified & active',
          user: member.username ? `@${member.username}` : member.fullName || 'Trello User',
        };
      }

      const errText = await res.text();
      return {
        success: false,
        message: `Trello API error (${res.status}): ${errText}. Trello API keys are 32-char lowercase hex from trello.com/power-ups/admin.`,
        user: 'Invalid Credentials',
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Trello connection error: ${err.message}`,
        user: 'Connection Failed',
      };
    }
  }
}

export const trelloAdapter = new TrelloAdapter();
