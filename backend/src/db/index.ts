import { PrismaClient } from '@prisma/client';
import { config } from '../config';
import {
  Meeting,
  ActionItem,
  TranscriptTurn,
  Integration,
  User,
  AssigneeInfo,
  DestinationInfo,
  SourceType,
  MeetingStatus,
  ItemStatus,
} from '../types';
import { encryptToken, decryptToken, hashPassword } from '../utils/security';

const prisma = new PrismaClient();

function mapUser(row: {
  id: string;
  email: string;
  name: string | null;
  passwordHash: string;
  createdAt: Date;
}): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name ?? undefined,
    passwordHash: row.passwordHash,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapMeeting(row: {
  id: string;
  userId: string;
  title: string;
  sourceType: string;
  rawTranscript: string;
  audioFileUrl: string | null;
  status: string;
  destination: string | null;
  duration: string | null;
  tickets: string[];
  actionItemsCount: number;
  createdAt: Date;
  updatedAt: Date;
}): Meeting {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    sourceType: row.sourceType as SourceType,
    rawTranscript: row.rawTranscript,
    audioFileUrl: row.audioFileUrl ?? undefined,
    status: row.status as MeetingStatus,
    destination: row.destination ?? undefined,
    duration: row.duration ?? undefined,
    tickets: row.tickets,
    actionItemsCount: row.actionItemsCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function buildDefaultAssignee(raw?: string | null): AssigneeInfo {
  const name = raw || 'Unassigned';
  const initials = name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'UN';
  return { name, initials };
}

function buildDefaultDestination(): DestinationInfo {
  return {
    icon: 'task_alt',
    label: 'Jira: Core / Task',
    colorClass: 'bg-surface-container-high text-on-surface',
  };
}

function mapActionItem(row: {
  id: string;
  meetingId: string;
  description: string;
  assigneeRaw: string | null;
  assigneeResolvedId: string | null;
  assigneeJson: unknown;
  dueDate: string;
  sourceSnippet: string | null;
  timestamp: string | null;
  status: string;
  included: boolean;
  excluded: boolean;
  confidence: number;
  destinationJson: unknown;
  pushedTo: string | null;
  externalId: string | null;
  externalUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}): ActionItem {
  return {
    id: row.id,
    meetingId: row.meetingId,
    description: row.description,
    assigneeRaw: row.assigneeRaw ?? undefined,
    assigneeResolvedId: row.assigneeResolvedId ?? undefined,
    assignee: (row.assigneeJson as AssigneeInfo) || buildDefaultAssignee(row.assigneeRaw),
    dueDate: row.dueDate,
    sourceSnippet: row.sourceSnippet ?? undefined,
    timestamp: row.timestamp ?? undefined,
    status: row.status as ItemStatus,
    included: row.included,
    excluded: row.excluded,
    confidence: row.confidence,
    destination: (row.destinationJson as DestinationInfo) || buildDefaultDestination(),
    pushedTo: (row.pushedTo as 'jira' | 'trello' | null) ?? null,
    externalId: row.externalId ?? undefined,
    externalUrl: row.externalUrl ?? undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapIntegration(row: {
  id: string;
  userId: string;
  provider: string;
  connected: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  instanceUrl: string | null;
  apiKey: string | null;
  connectedAt: Date | null;
}): Integration {
  return {
    id: row.id,
    userId: row.userId,
    provider: row.provider as 'jira' | 'trello',
    connected: row.connected,
    instanceUrl: row.instanceUrl ?? undefined,
    apiKey: row.apiKey ? decryptToken(row.apiKey) : undefined,
    accessToken: row.accessToken ? decryptToken(row.accessToken) : undefined,
    refreshToken: row.refreshToken ? decryptToken(row.refreshToken) : undefined,
    connectedAt: row.connectedAt?.toISOString(),
  };
}

class Database {
  public readonly client = prisma;

  async connect(): Promise<void> {
    await prisma.$connect();
    await this.seedInitialData();
  }

  async disconnect(): Promise<void> {
    await prisma.$disconnect();
  }

  async seedInitialData(): Promise<void> {
    try {
      const existingDefault = await prisma.user.findUnique({
        where: { id: 'default_user' },
      });

      if (!existingDefault) {
        await prisma.user.create({
          data: {
            id: 'default_user',
            email: 'aniquaghayas60@gmail.com',
            name: 'Aniqua Ghayas',
            passwordHash: hashPassword('password123'),
          },
        });
      }

      const existingIntegrations = await prisma.integration.findMany({
        where: { userId: 'default_user' },
      });

      if (existingIntegrations.length === 0) {
        const now = new Date();
        await prisma.integration.createMany({
          data: [
            {
              id: 'int-default_user-jira',
              userId: 'default_user',
              provider: 'jira',
              connected: !!(config.jira.clientId && config.jira.clientSecret),
              instanceUrl: config.jira.instanceUrl || '',
              connectedAt: now,
            },
            {
              id: 'int-default_user-trello',
              userId: 'default_user',
              provider: 'trello',
              connected: !!(config.trello.apiKey && config.trello.apiSecret),
              apiKey: config.trello.apiKey ? encryptToken(config.trello.apiKey) : '',
              connectedAt: now,
            },
          ],
          skipDuplicates: true,
        });
      }
    } catch (err: any) {
      console.warn('[Database] Initial seed skipped (PostgreSQL unreachable or not migrated yet):', err.message);
    }
  }

  private async ensureUserExists(userId: string): Promise<void> {
    if (userId === 'default_user') {
      const existing = await prisma.user.findUnique({ where: { id: 'default_user' } });
      if (!existing) {
        await prisma.user.create({
          data: {
            id: 'default_user',
            email: 'aniquaghayas60@gmail.com',
            name: 'Aniqua Ghayas',
            passwordHash: hashPassword('password123'),
          },
        });
      }
    }
  }

  // Users
  async getUserByEmail(email: string): Promise<User | null> {
    if (!email) return null;
    const row = await prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
    return row ? mapUser(row) : null;
  }

  async getUserById(id: string): Promise<User | null> {
    const row = await prisma.user.findUnique({ where: { id } });
    return row ? mapUser(row) : null;
  }

  async saveUser(user: User): Promise<User> {
    const row = await prisma.user.upsert({
      where: { id: user.id },
      update: {
        email: user.email.trim().toLowerCase(),
        name: user.name ?? null,
        passwordHash: user.passwordHash,
      },
      create: {
        id: user.id,
        email: user.email.trim().toLowerCase(),
        name: user.name ?? null,
        passwordHash: user.passwordHash,
        createdAt: user.createdAt ? new Date(user.createdAt) : new Date(),
      },
    });
    return mapUser(row);
  }

  // Meetings
  async getMeeting(id: string): Promise<Meeting | null> {
    const row = await prisma.meeting.findUnique({ where: { id } });
    return row ? mapMeeting(row) : null;
  }

  async getAllMeetings(userId?: string): Promise<Meeting[]> {
    const rows = await prisma.meeting.findMany({
      where: userId ? { userId } : undefined,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(mapMeeting);
  }

  async saveMeeting(meeting: Meeting): Promise<Meeting> {
    await this.ensureUserExists(meeting.userId);
    const row = await prisma.meeting.upsert({
      where: { id: meeting.id },
      update: {
        title: meeting.title,
        sourceType: meeting.sourceType,
        rawTranscript: meeting.rawTranscript,
        audioFileUrl: meeting.audioFileUrl ?? null,
        status: meeting.status,
        destination: meeting.destination ?? null,
        duration: meeting.duration ?? null,
        tickets: meeting.tickets ?? [],
        actionItemsCount: meeting.actionItemsCount ?? 0,
      },
      create: {
        id: meeting.id,
        userId: meeting.userId,
        title: meeting.title,
        sourceType: meeting.sourceType,
        rawTranscript: meeting.rawTranscript,
        audioFileUrl: meeting.audioFileUrl ?? null,
        status: meeting.status,
        destination: meeting.destination ?? null,
        duration: meeting.duration ?? null,
        tickets: meeting.tickets ?? [],
        actionItemsCount: meeting.actionItemsCount ?? 0,
        createdAt: meeting.createdAt ? new Date(meeting.createdAt) : new Date(),
      },
    });
    return mapMeeting(row);
  }

  async updateMeeting(id: string, updates: Partial<Meeting>): Promise<Meeting | null> {
    const existing = await prisma.meeting.findUnique({ where: { id } });
    if (!existing) return null;

    const row = await prisma.meeting.update({
      where: { id },
      data: {
        title: updates.title,
        sourceType: updates.sourceType,
        rawTranscript: updates.rawTranscript,
        audioFileUrl: updates.audioFileUrl,
        status: updates.status,
        destination: updates.destination,
        duration: updates.duration,
        tickets: updates.tickets,
        actionItemsCount: updates.actionItemsCount,
      },
    });
    return mapMeeting(row);
  }

  async deleteMeeting(id: string): Promise<boolean> {
    const existing = await prisma.meeting.findUnique({ where: { id } });
    if (!existing) return false;
    await prisma.meeting.delete({ where: { id } });
    return true;
  }

  // Action Items
  async getActionItem(id: string): Promise<ActionItem | null> {
    const row = await prisma.actionItem.findUnique({ where: { id } });
    return row ? mapActionItem(row) : null;
  }

  async getActionItemsByMeetingId(meetingId: string): Promise<ActionItem[]> {
    const rows = await prisma.actionItem.findMany({
      where: { meetingId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(mapActionItem);
  }

  async saveActionItem(item: ActionItem): Promise<ActionItem> {
    const row = await prisma.actionItem.upsert({
      where: { id: item.id },
      update: {
        description: item.description,
        assigneeRaw: item.assigneeRaw ?? null,
        assigneeResolvedId: item.assigneeResolvedId ?? null,
        assigneeJson: item.assignee as any,
        dueDate: item.dueDate,
        sourceSnippet: item.sourceSnippet ?? null,
        timestamp: item.timestamp ?? null,
        status: item.status,
        included: item.included,
        excluded: item.excluded,
        confidence: item.confidence,
        destinationJson: item.destination as any,
        pushedTo: item.pushedTo ?? null,
        externalId: item.externalId ?? null,
        externalUrl: item.externalUrl ?? null,
      },
      create: {
        id: item.id,
        meetingId: item.meetingId,
        description: item.description,
        assigneeRaw: item.assigneeRaw ?? null,
        assigneeResolvedId: item.assigneeResolvedId ?? null,
        assigneeJson: item.assignee as any,
        dueDate: item.dueDate,
        sourceSnippet: item.sourceSnippet ?? null,
        timestamp: item.timestamp ?? null,
        status: item.status,
        included: item.included,
        excluded: item.excluded,
        confidence: item.confidence,
        destinationJson: item.destination as any,
        pushedTo: item.pushedTo ?? null,
        externalId: item.externalId ?? null,
        externalUrl: item.externalUrl ?? null,
        createdAt: item.createdAt ? new Date(item.createdAt) : new Date(),
      },
    });

    const count = await prisma.actionItem.count({ where: { meetingId: item.meetingId } });
    await prisma.meeting.updateMany({
      where: { id: item.meetingId },
      data: { actionItemsCount: count },
    });

    return mapActionItem(row);
  }

  async saveActionItems(items: ActionItem[]): Promise<ActionItem[]> {
    if (items.length === 0) return [];
    const saved: ActionItem[] = [];
    for (const item of items) {
      saved.push(await this.saveActionItem(item));
    }
    return saved;
  }

  async updateActionItem(id: string, updates: Partial<ActionItem>): Promise<ActionItem | null> {
    const existing = await prisma.actionItem.findUnique({ where: { id } });
    if (!existing) return null;

    const row = await prisma.actionItem.update({
      where: { id },
      data: {
        description: updates.description,
        assigneeRaw: updates.assigneeRaw,
        assigneeResolvedId: updates.assigneeResolvedId,
        assigneeJson: updates.assignee ? (updates.assignee as any) : undefined,
        dueDate: updates.dueDate,
        sourceSnippet: updates.sourceSnippet,
        timestamp: updates.timestamp,
        status: updates.status,
        included: updates.included,
        excluded: updates.excluded,
        confidence: updates.confidence,
        destinationJson: updates.destination ? (updates.destination as any) : undefined,
        pushedTo: updates.pushedTo,
        externalId: updates.externalId,
        externalUrl: updates.externalUrl,
      },
    });
    return mapActionItem(row);
  }

  async deleteActionItem(id: string): Promise<boolean> {
    const existing = await prisma.actionItem.findUnique({ where: { id } });
    if (!existing) return false;

    await prisma.actionItem.delete({ where: { id } });
    const count = await prisma.actionItem.count({ where: { meetingId: existing.meetingId } });
    await prisma.meeting.updateMany({
      where: { id: existing.meetingId },
      data: { actionItemsCount: count },
    });
    return true;
  }

  // Transcript Turns
  async getTurnsByMeetingId(meetingId: string): Promise<TranscriptTurn[]> {
    const rows = await prisma.transcriptTurn.findMany({
      where: { meetingId },
      orderBy: { turnIndex: 'asc' },
    });
    return rows.map((row) => ({
      id: row.turnIndex,
      meetingId: row.meetingId,
      speaker: row.speakerJson as TranscriptTurn['speaker'],
      timestamp: row.timestamp,
      text: row.text,
      actionItem: (row.actionItemJson as TranscriptTurn['actionItem']) ?? undefined,
    }));
  }

  async saveTurns(meetingId: string, turns: TranscriptTurn[]): Promise<TranscriptTurn[]> {
    await prisma.$transaction([
      prisma.transcriptTurn.deleteMany({ where: { meetingId } }),
      prisma.transcriptTurn.createMany({
        data: turns.map((turn, idx) => ({
          turnIndex: turn.id ?? idx + 1,
          meetingId,
          speakerJson: turn.speaker as any,
          timestamp: turn.timestamp,
          text: turn.text,
          actionItemJson: turn.actionItem ? (turn.actionItem as any) : undefined,
        })),
      }),
    ]);
    return turns;
  }

  async updateTurnSpeaker(
    meetingId: string,
    turnIndex: number,
    speakerName: string
  ): Promise<TranscriptTurn | null> {
    const existing = await prisma.transcriptTurn.findFirst({
      where: { meetingId, turnIndex },
    });
    if (!existing) return null;

    const cleanName = speakerName.trim() || 'Speaker';
    const initials =
      cleanName
        .split(' ')
        .filter(Boolean)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'SP';
    const prevSpeaker = (existing.speakerJson as TranscriptTurn['speaker']) || {
      name: cleanName,
      initials,
    };
    const updatedSpeaker = {
      ...prevSpeaker,
      name: cleanName,
      initials,
    };

    const updated = await prisma.transcriptTurn.update({
      where: { id: existing.id },
      data: { speakerJson: updatedSpeaker as any },
    });

    return {
      id: updated.turnIndex,
      meetingId: updated.meetingId,
      speaker: updated.speakerJson as TranscriptTurn['speaker'],
      timestamp: updated.timestamp,
      text: updated.text,
      actionItem: (updated.actionItemJson as TranscriptTurn['actionItem']) ?? undefined,
    };
  }

  // Integrations with AES-256 Token Encryption at rest (FR27)
  async getIntegrations(userId: string = 'default_user'): Promise<Integration[]> {
    const rows = await prisma.integration.findMany({
      where: { userId },
      orderBy: { provider: 'asc' },
    });
    return rows.map(mapIntegration);
  }

  async saveIntegration(integration: Integration): Promise<Integration> {
    await this.ensureUserExists(integration.userId);

    const encryptedApiKey = integration.apiKey ? encryptToken(integration.apiKey) : null;
    const encryptedAccessToken = integration.accessToken
      ? encryptToken(integration.accessToken)
      : null;
    const encryptedRefreshToken = integration.refreshToken
      ? encryptToken(integration.refreshToken)
      : null;

    const row = await prisma.integration.upsert({
      where: {
        userId_provider: {
          userId: integration.userId,
          provider: integration.provider,
        },
      },
      update: {
        connected: integration.connected,
        instanceUrl: integration.instanceUrl ?? null,
        apiKey: encryptedApiKey,
        accessToken: encryptedAccessToken,
        refreshToken: encryptedRefreshToken,
        connectedAt: integration.connectedAt ? new Date(integration.connectedAt) : new Date(),
      },
      create: {
        id: integration.id || `int-${integration.userId}-${integration.provider}`,
        userId: integration.userId,
        provider: integration.provider,
        connected: integration.connected,
        instanceUrl: integration.instanceUrl ?? null,
        apiKey: encryptedApiKey,
        accessToken: encryptedAccessToken,
        refreshToken: encryptedRefreshToken,
        connectedAt: integration.connectedAt ? new Date(integration.connectedAt) : new Date(),
      },
    });

    return mapIntegration(row);
  }
}

export const db = new Database();
