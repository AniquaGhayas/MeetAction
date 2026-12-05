export interface ApiMeeting {
  id: string;
  userId: string;
  title: string;
  sourceType: 'text' | 'file' | 'audio';
  rawTranscript: string;
  audioFileUrl?: string;
  status: 'queued' | 'transcribing' | 'extracting' | 'ready_for_review' | 'synced' | 'failed';
  destination?: string;
  duration?: string;
  createdAt: string;
  updatedAt: string;
  tickets?: string[];
  actionItemsCount?: number;
}

export interface ApiActionItem {
  id: string;
  meetingId: string;
  description: string;
  assigneeRaw?: string;
  assignee: {
    name: string;
    initials: string;
    colorClass?: string;
    email?: string;
  };
  dueDate: string;
  sourceSnippet?: string;
  timestamp?: string;
  status: 'pending' | 'approved' | 'excluded' | 'pushed';
  included: boolean;
  excluded: boolean;
  confidence: number;
  destination: {
    icon: string;
    label: string;
    colorClass?: string;
  };
  pushedTo?: 'jira' | 'trello' | null;
  externalId?: string;
  externalUrl?: string;
}

export interface ApiTranscriptTurn {
  id: number;
  meetingId: string;
  speaker: {
    name: string;
    initials: string;
    colorClass?: string;
  };
  timestamp: string;
  text: string;
  actionItem?: {
    number: number;
    confidence: number;
    quote: string;
  };
}

export interface ApiMeetingDetailResponse {
  success: boolean;
  meeting: ApiMeeting;
  turns: ApiTranscriptTurn[];
  items: ApiActionItem[];
}

const API_BASE = '/api';
const TOKEN_KEY = 'meetaction_jwt';
const USER_KEY = 'meetaction_user';

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
}

// --- Token & User helpers ---
export const authToken = {
  get(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  },
  set(token: string): void {
    localStorage.setItem(TOKEN_KEY, token);
  },
  clear(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
  getUser(): AuthUser | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  },
  setUser(user: AuthUser): void {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
};

/** Build fetch headers, injecting Authorization when a token is present. */
function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = authToken.get();
  return token
    ? { Authorization: `Bearer ${token}`, ...extra }
    : { ...extra };
}

/** Authenticated fetch wrapper — adds the JWT header automatically. */
async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = {
    ...authHeaders(init.headers as Record<string, string>),
  };
  return fetch(input, { ...init, headers });
}

export const apiClient = {
  // --- Auth ---
  async login(email: string, password: string): Promise<{ token: string; user: { id: string; email: string; name?: string } }> {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Login failed');
    }
    const data = await res.json();
    if (data.token) authToken.set(data.token);
    if (data.user) authToken.setUser(data.user);
    return data;
  },

  async register(email: string, password: string, name?: string): Promise<{ token: string; user: { id: string; email: string; name?: string } }> {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, name }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Registration failed');
    }
    const data = await res.json();
    if (data.token) authToken.set(data.token);
    if (data.user) authToken.setUser(data.user);
    return data;
  },

  async getMe(): Promise<{ id: string; email: string; name?: string } | null> {
    const res = await apiFetch(`${API_BASE}/auth/me`);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.user) authToken.setUser(data.user);
    return data.user || null;
  },

  logout(): void {
    authToken.clear();
  },

  // Health
  async getHealth() {
    const res = await apiFetch(`${API_BASE}/health`);
    if (!res.ok) throw new Error('Health check failed');
    return res.json();
  },

  // Meetings
  async getMeetings(): Promise<ApiMeeting[]> {
    const res = await apiFetch(`${API_BASE}/meetings`);
    if (!res.ok) throw new Error('Failed to fetch meetings');
    const data = await res.json();
    return data.meetings || [];
  },

  async getMeeting(id: string): Promise<ApiMeetingDetailResponse> {
    const res = await apiFetch(`${API_BASE}/meetings/${id}`);
    if (!res.ok) throw new Error('Failed to fetch meeting details');
    return res.json();
  },

  async deleteMeeting(id: string): Promise<{ success: boolean }> {
    const res = await apiFetch(`${API_BASE}/meetings/${id}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to delete meeting');
    return res.json();
  },

  async updateTurnSpeaker(
    meetingId: string,
    turnId: number,
    speakerName: string
  ): Promise<{ turn: ApiTranscriptTurn }> {
    const res = await apiFetch(`${API_BASE}/meetings/${meetingId}/turns/${turnId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speakerName }),
    });
    if (!res.ok) throw new Error('Failed to update speaker');
    return res.json();
  },

  async createMeetingFromFile(
    file: File | Blob,
    title: string,
    destination: string = 'jira'
  ): Promise<{ meeting: ApiMeeting }> {
    const formData = new FormData();
    formData.append('title', title);
    formData.append('destination', destination);

    const ext = file.type.includes('wav') ? 'wav' : file.type.includes('mp3') ? 'mp3' : 'webm';
    const filename =
      file instanceof File ? file.name : `audio-recording-${Date.now()}.${ext}`;
    formData.append('file', file, filename);

    const res = await apiFetch(`${API_BASE}/meetings`, {
      method: 'POST',
      headers: authHeaders(),
      body: formData,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.details || err.error || 'Failed to upload file');
    }
    return res.json();
  },

  async createMeetingFromAudio(
    audioFile: File | Blob,
    title: string,
    destination: string = 'jira'
  ): Promise<{ meeting: ApiMeeting }> {
    return this.createMeetingFromFile(audioFile, title, destination);
  },

  async createMeetingFromText(
    title: string,
    transcript: string,
    destination: string = 'jira'
  ): Promise<{ meeting: ApiMeeting }> {
    const res = await apiFetch(`${API_BASE}/meetings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, transcript, destination }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.details || 'Failed to create meeting from transcript');
    }
    return res.json();
  },

  // Action Items
  async updateActionItem(
    itemId: string,
    updates: Partial<ApiActionItem>
  ): Promise<{ item: ApiActionItem }> {
    const res = await apiFetch(`${API_BASE}/items/${itemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });

    if (!res.ok) throw new Error('Failed to update action item');
    return res.json();
  },

  async createManualItem(
    meetingId: string,
    item: {
      description: string;
      assigneeName?: string;
      dueDate?: string;
      destination?: any;
    }
  ): Promise<{ item: ApiActionItem }> {
    const res = await apiFetch(`${API_BASE}/meetings/${meetingId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });

    if (!res.ok) throw new Error('Failed to add manual action item');
    return res.json();
  },

  async deleteActionItem(itemId: string) {
    const res = await apiFetch(`${API_BASE}/items/${itemId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete item');
    return res.json();
  },

  // Push to Jira/Trello
  async pushItems(
    meetingId: string,
    options?: {
      targetProject?: string;
      targetIssueType?: string;
      targetBoard?: string;
      targetList?: string;
      itemIds?: string[];
    }
  ): Promise<{
    success: boolean;
    message: string;
    results: Array<{
      itemId: string;
      description: string;
      destination: string;
      externalId: string;
      externalUrl: string;
      assignedTo?: string | null;
      status: string;
      error?: string;
    }>;
    summary?: { total: number; succeeded: number; failed: number };
  }> {
    const res = await apiFetch(`${API_BASE}/meetings/${meetingId}/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options || {}),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to push action items');
    }
    return res.json();
  },

  // Stats
  async getStats(): Promise<{
    totalMeetings: number;
    totalActionItems: number;
    totalTicketsCreated: number;
  }> {
    const res = await apiFetch(`${API_BASE}/stats`);
    if (!res.ok) throw new Error('Failed to fetch stats');
    const data = await res.json();
    return data.stats;
  },

  // Integrations & OAuth
  async getIntegrations(userId?: string) {
    const url = userId ? `${API_BASE}/integrations?userId=${userId}` : `${API_BASE}/integrations`;
    const res = await apiFetch(url);
    if (!res.ok) throw new Error('Failed to fetch integrations');
    return res.json();
  },

  async updateIntegration(data: {
    provider: 'jira' | 'trello';
    connected: boolean;
    instanceUrl?: string;
    apiKey?: string;
    accessToken?: string;
    email?: string;
    userId?: string;
  }) {
    const res = await apiFetch(`${API_BASE}/integrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to update integration');
    return res.json();
  },

  // Jira API Adapters
  async getJiraProjects(userId?: string): Promise<Array<{ id: string; key: string; name: string }>> {
    const url = userId ? `${API_BASE}/integrations/jira/projects?userId=${userId}` : `${API_BASE}/integrations/jira/projects`;
    const res = await apiFetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return data.projects || [];
  },

  async getJiraIssueTypes(userId?: string, projectId?: string): Promise<Array<{ id: string; name: string; description: string }>> {
    const params = new URLSearchParams();
    if (userId) params.set('userId', userId);
    if (projectId) params.set('projectId', projectId);
    const res = await apiFetch(`${API_BASE}/integrations/jira/issuetypes?${params.toString()}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.issueTypes || [];
  },

  async testJiraConnection(userId?: string): Promise<{ success: boolean; message: string; instance: string }> {
    const res = await apiFetch(`${API_BASE}/integrations/jira/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userId ? { userId } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || 'Jira connection test failed');
    return data;
  },

  // Trello API Adapters
  async getTrelloBoards(userId?: string): Promise<Array<{ id: string; name: string; desc?: string; url?: string }>> {
    const url = userId ? `${API_BASE}/integrations/trello/boards?userId=${userId}` : `${API_BASE}/integrations/trello/boards`;
    const res = await apiFetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return data.boards || [];
  },

  async createTrelloBoard(name: string): Promise<{ id: string; name: string; url?: string }> {
    const res = await apiFetch(`${API_BASE}/integrations/trello/boards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to create Trello board');
    return data.board;
  },

  async getTrelloLists(boardId?: string, userId?: string): Promise<Array<{ id: string; name: string; idBoard: string }>> {
    const params = new URLSearchParams();
    if (userId) params.set('userId', userId);
    if (boardId) params.set('boardId', boardId);
    const res = await apiFetch(`${API_BASE}/integrations/trello/lists?${params.toString()}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.lists || [];
  },

  async testTrelloConnection(userId?: string): Promise<{ success: boolean; message: string; user: string }> {
    const res = await apiFetch(`${API_BASE}/integrations/trello/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userId ? { userId } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || 'Trello connection test failed');
    return data;
  },

  // OAuth Start Endpoints
  async getJiraAuthUrl(): Promise<string> {
    const res = await apiFetch(`${API_BASE}/auth/jira`);
    const data = await res.json();
    return data.authUrl || '';
  },

  async getTrelloAuthUrl(): Promise<string> {
    const res = await apiFetch(`${API_BASE}/auth/trello`);
    const data = await res.json();
    return data.authUrl || '';
  },
};
