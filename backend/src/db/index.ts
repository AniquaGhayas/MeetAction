import fs from 'fs';
import path from 'path';
import { config } from '../config';
import { Meeting, ActionItem, TranscriptTurn, Integration, User } from '../types';
import { encryptToken, decryptToken, hashPassword } from '../utils/security';

interface DatabaseSchema {
  users: Record<string, User>;
  meetings: Record<string, Meeting>;
  actionItems: Record<string, ActionItem>;
  transcriptTurns: Record<string, TranscriptTurn[]>;
  integrations: Record<string, Integration[]>;
}

const dbFilePath = path.join(config.dataDir, 'store.json');

class Database {
  private data: DatabaseSchema = {
    users: {},
    meetings: {},
    actionItems: {},
    transcriptTurns: {},
    integrations: {},
  };

  constructor() {
    this.init();
  }

  private init() {
    try {
      if (!fs.existsSync(config.dataDir)) {
        fs.mkdirSync(config.dataDir, { recursive: true });
      }

      if (fs.existsSync(dbFilePath)) {
        const raw = fs.readFileSync(dbFilePath, 'utf-8');
        this.data = JSON.parse(raw);
      } else {
        this.seedInitialData();
        this.persist();
      }
    } catch (err) {
      console.error('Failed to initialize database, loading defaults:', err);
      this.seedInitialData();
    }
  }

  private persist() {
    try {
      fs.writeFileSync(dbFilePath, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to persist database:', err);
    }
  }

  private seedInitialData() {
    this.data.users = this.data.users || {};
    this.data.meetings = this.data.meetings || {};
    this.data.actionItems = this.data.actionItems || {};
    this.data.transcriptTurns = this.data.transcriptTurns || {};
    this.data.integrations = this.data.integrations || {};

    const now = new Date().toISOString();

    // Seed default user if not exists
    if (!this.data.users['default_user']) {
      this.data.users['default_user'] = {
        id: 'default_user',
        email: 'user@meetaction.local',
        name: 'Workspace User',
        passwordHash: hashPassword('password123'),
        createdAt: now,
      };
    }

    if (!this.data.integrations['default_user']) {
      this.data.integrations['default_user'] = [
        {
          id: 'int-jira',
          userId: 'default_user',
          provider: 'jira',
          connected: !!(config.jira.clientId && config.jira.clientSecret),
          instanceUrl: config.jira.instanceUrl || '',
          connectedAt: now,
        },
        {
          id: 'int-trello',
          userId: 'default_user',
          provider: 'trello',
          connected: !!(config.trello.apiKey && config.trello.apiSecret),
          apiKey: config.trello.apiKey || '',
          connectedAt: now,
        },
      ];
    }
  }

  // Users
  getUserByEmail(email: string): User | null {
    if (!email) return null;
    const clean = email.trim().toLowerCase();
    return Object.values(this.data.users || {}).find((u) => u.email.toLowerCase() === clean) || null;
  }

  getUserById(id: string): User | null {
    return (this.data.users || {})[id] || null;
  }

  saveUser(user: User): User {
    this.data.users = this.data.users || {};
    this.data.users[user.id] = user;
    this.persist();
    return user;
  }

  // Meetings
  getMeeting(id: string): Meeting | null {
    return this.data.meetings[id] || null;
  }

  getAllMeetings(): Meeting[] {
    return Object.values(this.data.meetings).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  saveMeeting(meeting: Meeting): Meeting {
    this.data.meetings[meeting.id] = meeting;
    this.persist();
    return meeting;
  }

  updateMeeting(id: string, updates: Partial<Meeting>): Meeting | null {
    const meeting = this.data.meetings[id];
    if (!meeting) return null;
    const updated = { ...meeting, ...updates, updatedAt: new Date().toISOString() };
    this.data.meetings[id] = updated;
    this.persist();
    return updated;
  }

  // Action Items
  getActionItem(id: string): ActionItem | null {
    return this.data.actionItems[id] || null;
  }

  getActionItemsByMeetingId(meetingId: string): ActionItem[] {
    return Object.values(this.data.actionItems).filter((it) => it.meetingId === meetingId);
  }

  saveActionItem(item: ActionItem): ActionItem {
    this.data.actionItems[item.id] = item;
    // update count on meeting
    const count = this.getActionItemsByMeetingId(item.meetingId).length;
    if (this.data.meetings[item.meetingId]) {
      this.data.meetings[item.meetingId].actionItemsCount = count;
    }
    this.persist();
    return item;
  }

  saveActionItems(items: ActionItem[]): ActionItem[] {
    items.forEach((item) => {
      this.data.actionItems[item.id] = item;
    });
    if (items.length > 0) {
      const meetingId = items[0].meetingId;
      const count = this.getActionItemsByMeetingId(meetingId).length;
      if (this.data.meetings[meetingId]) {
        this.data.meetings[meetingId].actionItemsCount = count;
      }
    }
    this.persist();
    return items;
  }

  updateActionItem(id: string, updates: Partial<ActionItem>): ActionItem | null {
    const item = this.data.actionItems[id];
    if (!item) return null;
    const updated = { ...item, ...updates, updatedAt: new Date().toISOString() };
    this.data.actionItems[id] = updated;
    this.persist();
    return updated;
  }

  deleteActionItem(id: string): boolean {
    if (!this.data.actionItems[id]) return false;
    const meetingId = this.data.actionItems[id].meetingId;
    delete this.data.actionItems[id];
    if (this.data.meetings[meetingId]) {
      this.data.meetings[meetingId].actionItemsCount = this.getActionItemsByMeetingId(meetingId).length;
    }
    this.persist();
    return true;
  }

  // Transcript Turns
  getTurnsByMeetingId(meetingId: string): TranscriptTurn[] {
    return this.data.transcriptTurns[meetingId] || [];
  }

  saveTurns(meetingId: string, turns: TranscriptTurn[]): TranscriptTurn[] {
    this.data.transcriptTurns[meetingId] = turns;
    this.persist();
    return turns;
  }

  // Integrations with AES-256 Token Encryption at rest (FR27)
  getIntegrations(userId: string = 'default_user'): Integration[] {
    const rawList = this.data.integrations[userId] || [];
    return rawList.map((item) => ({
      ...item,
      apiKey: item.apiKey ? decryptToken(item.apiKey) : undefined,
      accessToken: item.accessToken ? decryptToken(item.accessToken) : undefined,
      refreshToken: item.refreshToken ? decryptToken(item.refreshToken) : undefined,
    }));
  }

  saveIntegration(integration: Integration): Integration {
    const userInts = this.data.integrations[integration.userId] || [];
    const idx = userInts.findIndex((i) => i.provider === integration.provider);

    // Encrypt sensitive credential tokens before writing to storage
    const encryptedIntegration: Integration = {
      ...integration,
      apiKey: integration.apiKey ? encryptToken(integration.apiKey) : undefined,
      accessToken: integration.accessToken ? encryptToken(integration.accessToken) : undefined,
      refreshToken: integration.refreshToken ? encryptToken(integration.refreshToken) : undefined,
    };

    if (idx >= 0) {
      userInts[idx] = encryptedIntegration;
    } else {
      userInts.push(encryptedIntegration);
    }
    this.data.integrations[integration.userId] = userInts;
    this.persist();
    return integration;
  }
}

export const db = new Database();
