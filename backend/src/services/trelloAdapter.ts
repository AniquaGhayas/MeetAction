import { config } from '../config';
import { db } from '../db';
import { ActionItem } from '../types';

export interface TrelloBoard {
  id: string;
  name: string;
  desc?: string;
  closed?: boolean;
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
}

export class TrelloAdapter {
  private defaultBoards: TrelloBoard[] = [];
  private defaultLists: Record<string, TrelloList[]> = {};

  private nextCardCounter = 1;

  /**
   * Get accessible Trello boards (via /1/members/me/boards or defaults)
   */
  async getBoards(userId: string = 'default_user'): Promise<TrelloBoard[]> {
    const integrations = db.getIntegrations(userId);
    const trelloInt = integrations.find((i) => i.provider === 'trello');

    const apiKey = config.trello.apiKey || trelloInt?.apiKey;
    const token = config.trello.apiSecret || trelloInt?.apiKey;

    if (apiKey && token) {
      try {
        const url = `https://api.trello.com/1/members/me/boards?key=${apiKey}&token=${token}`;
        const res = await fetch(url, { headers: { Accept: 'application/json' } });
        if (res.ok) {
          const data: any = await res.json();
          if (Array.isArray(data)) {
            console.log(`[TrelloAdapter] Successfully fetched ${data.length} live boards from Trello API`);
            return data.map((b: any) => ({
              id: b.id,
              name: b.name,
              desc: b.desc,
              closed: b.closed,
            }));
          }
        } else {
          const errText = await res.text();
          console.warn('[TrelloAdapter] Live Trello API error, falling back:', errText);
        }
      } catch (err) {
        console.warn('[TrelloAdapter] Error querying Trello API, using fallback boards:', err);
      }
    }

    return this.defaultBoards;
  }

  /**
   * Get lists for a Trello board (via /1/boards/{id}/lists or defaults)
   */
  async getLists(userId: string = 'default_user', boardId: string = 'board-q4'): Promise<TrelloList[]> {
    const integrations = db.getIntegrations(userId);
    const trelloInt = integrations.find((i) => i.provider === 'trello');

    const apiKey = config.trello.apiKey || trelloInt?.apiKey;
    const token = config.trello.apiSecret || trelloInt?.apiKey;

    if (apiKey && token && !boardId.startsWith('board-')) {
      try {
        const url = `https://api.trello.com/1/boards/${boardId}/lists?key=${apiKey}&token=${token}`;
        const res = await fetch(url, { headers: { Accept: 'application/json' } });
        if (res.ok) {
          const data: any = await res.json();
          if (Array.isArray(data)) {
            return data.map((l: any) => ({
              id: l.id,
              name: l.name,
              idBoard: l.idBoard,
            }));
          }
        }
      } catch (err) {
        console.warn('[TrelloAdapter] Error querying Trello lists, using fallback lists:', err);
      }
    }

    return this.defaultLists[boardId] || [];
  }

  /**
   * Create a card in Trello for an approved Action Item
   */
  async createCard(
    userId: string = 'default_user',
    item: ActionItem,
    options?: CreateTrelloCardOptions
  ): Promise<CreateTrelloCardResult> {
    const integrations = db.getIntegrations(userId);
    const trelloInt = integrations.find((i) => i.provider === 'trello');

    const apiKey = config.trello.apiKey || trelloInt?.apiKey;
    const token = config.trello.apiSecret || trelloInt?.apiKey;

    const listId = options?.listId || '';

    // If real credentials are provided, call Trello REST API v1
    if (apiKey && token && listId) {
      try {
        const url = 'https://api.trello.com/1/cards';
        const params = new URLSearchParams({
          key: apiKey,
          token: token,
          idList: listId,
          name: item.description,
          desc: `${item.sourceSnippet || ''}\n\nAssignee: ${item.assignee?.name || 'Unassigned'}\nDue Date: ${item.dueDate || 'Unspecified'}`,
        });

        const res = await fetch(`${url}?${params.toString()}`, {
          method: 'POST',
          headers: { Accept: 'application/json' },
        });

        if (res.ok) {
          const data: any = await res.json();
          return {
            id: data.id,
            externalId: `TRELLO-${data.id.slice(-4).toUpperCase()}`,
            externalUrl: data.shortUrl || `https://trello.com/c/${data.id}`,
            shortUrl: data.shortUrl,
          };
        }
      } catch (err) {
        console.warn('[TrelloAdapter] Real Trello API call failed, using sandbox response:', err);
      }
    }

    // Default Sandbox / Mock Response (consistent with PRD)
    const cardNum = this.nextCardCounter++;
    const cardHash = Math.random().toString(36).substring(2, 8);
    const externalId = `TRELLO-${cardNum}`;
    const externalUrl = `https://trello.com/c/${cardHash}/${cardNum}`;

    return {
      id: `trello-card-${cardNum}`,
      externalId,
      externalUrl,
      shortUrl: externalUrl,
    };
  }

  /**
   * Test Trello connection / Token status
   */
  async testConnection(userId: string = 'default_user'): Promise<{ success: boolean; message: string; user: string }> {
    const integrations = db.getIntegrations(userId);
    const trelloInt = integrations.find((i) => i.provider === 'trello');

    const apiKey = config.trello.apiKey || trelloInt?.apiKey;
    const token = config.trello.apiSecret || trelloInt?.apiKey;

    if (apiKey && token) {
      try {
        const res = await fetch(`https://api.trello.com/1/members/me?key=${apiKey}&token=${token}`, {
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const member: any = await res.json();
          return {
            success: true,
            message: 'Trello API token verified & active',
            user: member.username ? `@${member.username}` : (member.fullName || 'Trello User'),
          };
        }
      } catch (err: any) {
        console.warn('[TrelloAdapter] Could not verify user with Trello API:', err.message);
      }
    }

    const isConnected = !!(apiKey && token);
    return {
      success: isConnected,
      message: isConnected ? 'Trello API credentials configured' : 'Trello not configured',
      user: isConnected ? 'Connected Member' : 'Not Connected',
    };
  }
}

export const trelloAdapter = new TrelloAdapter();
