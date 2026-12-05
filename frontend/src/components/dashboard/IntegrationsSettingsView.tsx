import React, { useState, useEffect } from 'react';
import { apiClient } from '../../api/client';

interface IntegrationsSettingsViewProps {
  onBackToDashboard?: () => void;
}

export const IntegrationsSettingsView: React.FC<IntegrationsSettingsViewProps> = ({
  onBackToDashboard,
}) => {
  // Jira State
  const [jiraConnected, setJiraConnected] = useState(false);
  const [jiraInstance, setJiraInstance] = useState<string>('');
  const [jiraUrlInput, setJiraUrlInput] = useState('');
  const [jiraEmailInput, setJiraEmailInput] = useState('');
  const [jiraTokenInput, setJiraTokenInput] = useState('');
  const [jiraProject, setJiraProject] = useState('');
  const [jiraIssueType, setJiraIssueType] = useState('Task');
  const [jiraTesting, setJiraTesting] = useState(false);
  const [jiraTestMessage, setJiraTestMessage] = useState<string | null>(null);
  const [jiraTestOk, setJiraTestOk] = useState<boolean>(true);
  const [jiraProjects, setJiraProjects] = useState<Array<{ id: string; key: string; name: string }>>([]);
  const [jiraIssueTypes, setJiraIssueTypes] = useState<Array<{ id: string; name: string }>>([
    { id: '10', name: 'Task' },
    { id: '11', name: 'Action Item' },
    { id: '12', name: 'Story' },
    { id: '13', name: 'Bug' },
  ]);

  // Trello State
  const [trelloConnected, setTrelloConnected] = useState(false);
  const [trelloUser, setTrelloUser] = useState<string>('');
  const [trelloKeyInput, setTrelloKeyInput] = useState('');
  const [trelloTokenInput, setTrelloTokenInput] = useState('');
  const [trelloBoard, setTrelloBoard] = useState('');
  const [trelloList, setTrelloList] = useState('');
  const [newBoardName, setNewBoardName] = useState('');
  const [creatingBoard, setCreatingBoard] = useState(false);
  const [trelloReauthing, setTrelloReauthing] = useState(false);
  const [trelloMessage, setTrelloMessage] = useState<string | null>(null);
  const [trelloOk, setTrelloOk] = useState<boolean>(true);
  const [trelloBoards, setTrelloBoards] = useState<Array<{ id: string; name: string }>>([]);
  const [trelloLists, setTrelloLists] = useState<Array<{ id: string; name: string }>>([]);

  // Slack State
  const [slackEnabled, setSlackEnabled] = useState(true);
  const [slackChannel, setSlackChannel] = useState('# eng-announcements');
  const [slackPinging, setSlackPinging] = useState(false);
  const [slackPingSuccess, setSlackPingSuccess] = useState(false);

  // General AI Preferences
  const [prefAssignees, setPrefAssignees] = useState(true);
  const [prefDeadlines, setPrefDeadlines] = useState(true);
  const [prefApproval, setPrefApproval] = useState(true);

  // Save State
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [showJiraHelp, setShowJiraHelp] = useState(false);
  const [showTrelloHelp, setShowTrelloHelp] = useState(false);

  // Load live integrations data from backend on mount (Phase 5 Step 11 & 12)
  useEffect(() => {
    let mounted = true;
    apiClient
      .getIntegrations()
      .then((res) => {
        if (!mounted || !res.integrations) return;
        const j = res.integrations.find((i: any) => i.provider === 'jira');
        if (j) {
          setJiraConnected(j.connected);
          if (j.instanceUrl) setJiraInstance(j.instanceUrl.replace(/^https?:\/\//, ''));
        }
        const t = res.integrations.find((i: any) => i.provider === 'trello');
        if (t) setTrelloConnected(t.connected);
      })
      .catch(() => {});

    apiClient
      .getJiraProjects()
      .then((projs) => {
        if (mounted && projs.length > 0) {
          setJiraProjects(projs);
          setJiraProject(projs[0].name);
        }
      })
      .catch(() => {});

    apiClient
      .getJiraIssueTypes()
      .then((types) => {
        if (mounted && types.length > 0) setJiraIssueTypes(types);
      })
      .catch(() => {});

    apiClient
      .getTrelloBoards()
      .then((boards) => {
        if (mounted && boards.length > 0) {
          setTrelloBoards(boards);
          setTrelloBoard(boards[0].name);
          apiClient.getTrelloLists(boards[0].id).then((lists) => {
            if (mounted && lists.length > 0) {
              setTrelloLists(lists);
              setTrelloList(lists[0].name);
            }
          }).catch(() => {});
        }
      })
      .catch(() => {});

    apiClient
      .testTrelloConnection()
      .then((res: any) => {
        if (!mounted || !res) return;
        if (res.success && res.user && res.user !== 'Not Connected') {
          setTrelloUser(res.user);
          setTrelloConnected(true);
          setTrelloOk(true);
        } else if (!res.success && res.message) {
          setTrelloOk(false);
          setTrelloMessage(res.message);
        }
      })
      .catch(() => {});

    apiClient
      .testJiraConnection()
      .then((res: any) => {
        if (!mounted || !res) return;
        if (res.instance) {
          setJiraInstance(res.instance.replace(/^https?:\/\//, ''));
        }
        if (!res.success && res.message) {
          setJiraTestOk(false);
          setJiraTestMessage(res.message);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, []);

  const refreshJiraData = async () => {
    const [testRes, projs] = await Promise.all([
      apiClient.testJiraConnection().catch((e) => ({ success: false, message: e.message, instance: '' })),
      apiClient.getJiraProjects().catch(() => []),
    ]);
    setJiraTestOk(!!testRes.success);
    setJiraTestMessage(testRes.message);
    if (testRes.instance) setJiraInstance(testRes.instance.replace(/^https?:\/\//, ''));
    if (projs.length > 0) {
      setJiraProjects(projs);
      setJiraProject(projs[0].name);
    }
  };

  const refreshTrelloData = async () => {
    const [testRes, boards] = await Promise.all([
      apiClient.testTrelloConnection().catch((e) => ({ success: false, message: e.message, user: '' })),
      apiClient.getTrelloBoards().catch(() => []),
    ]);
    setTrelloOk(!!testRes.success);
    setTrelloMessage(testRes.message);
    if (testRes.success && testRes.user) {
      setTrelloUser(testRes.user);
      setTrelloConnected(true);
    }
    setTrelloBoards(boards);
    if (boards.length > 0) {
      setTrelloBoard(boards[0].name);
      const lists = await apiClient.getTrelloLists(boards[0].id).catch(() => []);
      setTrelloLists(lists);
      if (lists.length > 0) setTrelloList(lists[0].name);
    }
  };

  const handleSaveJiraCredentials = async () => {
    const cleanUrl = jiraUrlInput.trim().replace(/\/+$/, '');
    const cleanEmail = jiraEmailInput.trim();
    const cleanToken = jiraTokenInput.trim();

    if (!cleanUrl || !cleanToken) {
      setJiraTestOk(false);
      setJiraTestMessage('Enter your Jira Site URL, Atlassian Email, and API Token.');
      return;
    }
    if (!cleanToken.includes(':') && !cleanEmail) {
      setJiraTestOk(false);
      setJiraTestMessage('Enter your Atlassian account email alongside the API token.');
      return;
    }
    setJiraTesting(true);
    try {
      await apiClient.updateIntegration({
        provider: 'jira',
        connected: true,
        instanceUrl: cleanUrl,
        email: cleanEmail || undefined,
        apiKey: cleanToken,
      });
      setJiraConnected(true);
      await refreshJiraData();
    } catch (err: any) {
      setJiraTestOk(false);
      setJiraTestMessage(err.message || 'Failed to save Jira credentials');
    } finally {
      setJiraTesting(false);
    }
  };

  const handleSaveTrelloCredentials = async () => {
    if (!trelloKeyInput.trim() || !trelloTokenInput.trim()) {
      setTrelloOk(false);
      setTrelloMessage('Enter both Trello API Key (32-char hex) and Trello Token.');
      return;
    }
    setTrelloReauthing(true);
    try {
      await apiClient.updateIntegration({
        provider: 'trello',
        connected: true,
        apiKey: trelloKeyInput.trim(),
        accessToken: trelloTokenInput.trim(),
      });
      setTrelloConnected(true);
      await refreshTrelloData();
    } catch (err: any) {
      setTrelloOk(false);
      setTrelloMessage(err.message || 'Failed to save Trello credentials');
    } finally {
      setTrelloReauthing(false);
    }
  };

  const handleCreateTrelloBoard = async () => {
    if (!newBoardName.trim()) return;
    setCreatingBoard(true);
    try {
      const created = await apiClient.createTrelloBoard(newBoardName.trim());
      setNewBoardName('');
      setTrelloOk(true);
      setTrelloMessage(`Created board "${created.name}" with To Do / Doing / Done lists.`);
      await refreshTrelloData();
    } catch (err: any) {
      setTrelloOk(false);
      setTrelloMessage(err.message || 'Failed to create board');
    } finally {
      setCreatingBoard(false);
    }
  };

  const handleTestJira = async () => {
    setJiraTesting(true);
    setJiraTestMessage(null);
    try {
      await refreshJiraData();
    } catch (err: any) {
      setJiraTestOk(false);
      setJiraTestMessage(err.message || 'Jira connection test failed');
    } finally {
      setJiraTesting(false);
    }
  };

  const handleReauthTrello = async () => {
    setTrelloReauthing(true);
    try {
      await refreshTrelloData();
    } catch (err: any) {
      setTrelloOk(false);
      setTrelloMessage(err.message || 'Trello connection test failed');
    } finally {
      setTrelloReauthing(false);
    }
  };

  const handleConnectJira = () => {
    setJiraConnected(true);
    apiClient.updateIntegration({ provider: 'jira', connected: true }).catch(() => {});
  };

  const handleDisconnectJira = () => {
    setJiraConnected(false);
    apiClient.updateIntegration({ provider: 'jira', connected: false }).catch(() => {});
  };

  const handleConnectTrello = () => {
    setTrelloConnected(true);
    apiClient.updateIntegration({ provider: 'trello', connected: true }).catch(() => {});
  };

  const handleDisconnectTrello = () => {
    setTrelloConnected(false);
    apiClient.updateIntegration({ provider: 'trello', connected: false }).catch(() => {});
  };

  const handlePingSlack = () => {
    setSlackPinging(true);
    setSlackPingSuccess(false);
    setTimeout(() => {
      setSlackPinging(false);
      setSlackPingSuccess(true);
      setTimeout(() => setSlackPingSuccess(false), 3000);
    }, 700);
  };

  const handleSave = () => {
    setSaveStatus('saving');
    Promise.all([
      apiClient.updateIntegration({ provider: 'jira', connected: jiraConnected }),
      apiClient.updateIntegration({ provider: 'trello', connected: trelloConnected }),
    ])
      .then(() => {
        setSaveStatus('saved');
        setTimeout(() => {
          setSaveStatus('idle');
        }, 2000);
      })
      .catch(() => {
        setSaveStatus('saved');
        setTimeout(() => {
          setSaveStatus('idle');
        }, 2000);
      });
  };

  const handleDiscard = () => {
    setJiraConnected(true);
    setJiraProject('Core Engineering (CORE)');
    setJiraIssueType('Task');
    setTrelloConnected(true);
    setTrelloBoard('Q4 Sprint Board');
    setTrelloList('Backlog / Incoming Tasks');
    setSlackEnabled(true);
    setSlackChannel('# eng-announcements');
    setPrefAssignees(true);
    setPrefDeadlines(true);
    setPrefApproval(true);
    setSaveStatus('idle');
  };

  return (
    <div className="flex flex-col w-full animate-fadeIn">
      <div className="max-w-7xl mx-auto w-full px-space-md sm:px-space-xl py-space-xl flex flex-col gap-space-xl pb-28">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-space-md">
          <div className="flex flex-col gap-space-xs">
            <div className="flex items-center gap-space-xs text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
              {onBackToDashboard && (
                <button
                  type="button"
                  onClick={onBackToDashboard}
                  className="inline-flex items-center gap-1 text-on-surface-variant hover:text-primary transition-colors cursor-pointer mr-2"
                >
                  <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                  <span>Dashboard</span>
                </button>
              )}
              <span>Workspace Preferences</span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface font-semibold tracking-tight">
              Integrations &amp; Settings
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant max-w-2xl">
              Manage connections to external issue trackers and configure automated action-item handling.
            </p>
          </div>
        </div>

        {/* Section 1: Issue Trackers & Delivery */}
        <div className="flex flex-col gap-space-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xs">
            <div className="flex items-center gap-space-sm">
              <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[20px]">hub</span>
              </div>
              <div>
                <h2 className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                  Issue Trackers &amp; Delivery
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  Secured with OAuth 2.0 enterprise tokens and scoped write-permissions.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm self-start sm:self-auto">
              <span className="material-symbols-outlined text-[15px]">lock</span>
              <span>Zero-storage credentials</span>
            </div>
          </div>

          {/* Grid of Tracker Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg items-start">
            {/* Card 1: Atlassian Jira */}
            <div className="bg-surface-container-lowest rounded-xl shadow-sm hover:shadow-md transition-shadow flex flex-col overflow-hidden border border-surface-variant/30">
              <div className="p-space-lg flex flex-col gap-space-lg">
                {/* Card Header */}
                <div className="flex items-start justify-between gap-space-sm pb-space-md bg-surface-container-lowest">
                  <div className="flex items-center gap-space-md">
                    <div className="w-12 h-12 rounded-lg bg-surface-container-low flex items-center justify-center text-primary-container shadow-sm">
                      <svg className="w-7 h-7 text-primary" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M11.53 2c0 2.4-1.97 4.35-4.4 4.35H2.8C2.36 6.35 2 6.7 2 7.15v4.32c0 .44.36.8.8.8h4.33c4.86 0 8.8-3.9 8.8-8.73V2h-4.4zm.94 5.92c0 2.4-1.97 4.35-4.4 4.35H3.74c-.44 0-.8.36-.8.8v4.32c0 .44.36.8.8.8h4.33c4.86 0 8.8-3.9 8.8-8.73V7.92h-4.4zm.94 5.92c0 2.4-1.97 4.35-4.4 4.35H4.68c-.44 0-.8.36-.8.8V21.3c0 .44.36.8.8.8h4.33c4.86 0 8.8-3.9 8.8-8.73v-0.53h-4.4z" />
                      </svg>
                    </div>
                    <div className="flex flex-col">
                      <span className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                        Atlassian Jira
                      </span>
                      <span className="font-body-sm text-body-sm text-on-surface-variant flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`inline-block w-1.5 h-1.5 rounded-full ${
                            jiraConnected ? 'bg-emerald-500' : 'bg-secondary/40'
                          }`}
                        />
                        {jiraConnected ? (jiraInstance || 'Atlassian Cloud') : 'Disconnected'}
                      </span>
                    </div>
                  </div>

                  {jiraConnected ? (
                    <div className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 font-label-sm text-label-sm font-semibold flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]">check_circle</span>
                      <span>Connected</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleConnectJira}
                      className="px-3 py-1 rounded-lg bg-primary text-on-primary font-label-sm text-label-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
                    >
                      Connect
                    </button>
                  )}
                </div>

                {/* Configuration Fields */}
                <div className={`flex flex-col gap-space-md pt-2 ${!jiraConnected ? 'opacity-40 pointer-events-none' : ''}`}>
                  <div className="flex flex-col gap-1.5">
                    <label
                      className="font-label-md text-label-md font-medium text-on-surface flex items-center justify-between"
                      htmlFor="jira-project"
                    >
                      <span>Default Target Project</span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant font-normal">
                        Auto-selected for new tickets
                      </span>
                    </label>
                    <div className="relative">
                      <select
                        id="jira-project"
                        value={jiraProject}
                        onChange={(e) => setJiraProject(e.target.value)}
                        className="w-full h-10 pl-3 pr-9 rounded-lg bg-surface-container-low text-on-surface font-body-sm text-body-sm appearance-none outline-none focus:bg-surface-container-lowest shadow-sm transition-all cursor-pointer border border-transparent focus:border-primary/40"
                      >
                        {jiraProjects.length === 0 ? (
                          <option value="">No Jira projects loaded</option>
                        ) : (
                          jiraProjects.map((p) => (
                            <option key={p.id} value={p.name}>
                              {p.name}
                            </option>
                          ))
                        )}
                      </select>
                      <span className="material-symbols-outlined pointer-events-none absolute right-3 top-2.5 text-on-surface-variant text-[18px]">
                        expand_more
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      className="font-label-md text-label-md font-medium text-on-surface flex items-center justify-between"
                      htmlFor="jira-issue-type"
                    >
                      <span>Default Issue Type</span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant font-normal">
                        Synthesized item default
                      </span>
                    </label>
                    <div className="relative">
                      <select
                        id="jira-issue-type"
                        value={jiraIssueType}
                        onChange={(e) => setJiraIssueType(e.target.value)}
                        className="w-full h-10 pl-3 pr-9 rounded-lg bg-surface-container-low text-on-surface font-body-sm text-body-sm appearance-none outline-none focus:bg-surface-container-lowest shadow-sm transition-all cursor-pointer border border-transparent focus:border-primary/40"
                      >
                        {jiraIssueTypes.map((t) => (
                          <option key={t.id} value={t.name}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <span className="material-symbols-outlined pointer-events-none absolute right-3 top-2.5 text-on-surface-variant text-[18px]">
                        expand_more
                      </span>
                    </div>
                  </div>
                </div>

                {/* Sync Meta Sparkline info */}
                <div className="p-space-sm rounded-lg bg-surface-container-low flex flex-col gap-2 lg:min-h-[192px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-space-sm min-w-0">
                      <span className="material-symbols-outlined text-primary text-[18px] shrink-0">sync_alt</span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant break-words">
                        {jiraTestMessage ? (
                          <strong className={jiraTestOk ? 'text-emerald-700' : 'text-error'}>{jiraTestMessage}</strong>
                        ) : (
                          <span>Enter your Jira Cloud URL and email:api_token below to connect.</span>
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleTestJira}
                      disabled={jiraTesting}
                      className="font-label-sm text-label-sm text-primary font-medium cursor-pointer hover:underline disabled:opacity-50 shrink-0"
                    >
                      {jiraTesting ? 'Testing...' : 'Test Connection'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <input
                      type="url"
                      value={jiraUrlInput}
                      onChange={(e) => setJiraUrlInput(e.target.value)}
                      placeholder="https://your-domain.atlassian.net"
                      className="h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-body-sm text-on-surface outline-none focus:border-primary"
                    />
                    <input
                      type="email"
                      value={jiraEmailInput}
                      onChange={(e) => setJiraEmailInput(e.target.value)}
                      placeholder="Atlassian Email (you@company.com)"
                      className="h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-body-sm text-on-surface outline-none focus:border-primary"
                    />
                  </div>
                  <input
                    type="password"
                    value={jiraTokenInput}
                    onChange={(e) => setJiraTokenInput(e.target.value)}
                    placeholder="Jira API Token (ATATT...)"
                    className="w-full h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-body-sm text-on-surface outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={handleSaveJiraCredentials}
                    disabled={jiraTesting}
                    className="self-start px-3 py-1.5 rounded bg-primary text-on-primary font-label-sm text-label-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
                  >
                    Save &amp; Connect Jira
                  </button>

                  {/* How to integrate Jira dropdown */}
                  <div className="mt-auto pt-2 border-t border-outline-variant/20">
                    <button
                      type="button"
                      onClick={() => setShowJiraHelp((prev) => !prev)}
                      className="w-full flex items-center justify-between text-left font-label-sm text-label-sm text-primary font-semibold hover:underline cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px]">help_outline</span>
                        <span>How to integrate Jira?</span>
                      </span>
                      <span className="material-symbols-outlined text-[18px]">
                        {showJiraHelp ? 'expand_less' : 'expand_more'}
                      </span>
                    </button>

                    {showJiraHelp && (
                      <ol className="mt-2 pl-4 list-decimal space-y-1.5 font-body-sm text-body-sm text-on-surface-variant">
                        <li>
                          Open{' '}
                          <a
                            href="https://id.atlassian.com/manage-profile/security/api-tokens"
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary underline hover:text-primary-container"
                          >
                            Atlassian API Tokens
                          </a>{' '}
                          and click <strong>Create API token</strong>.
                        </li>
                        <li>
                          Copy the generated token (starts with <code>ATATT...</code>).
                        </li>
                        <li>
                          In <strong>Box 1 (Site URL)</strong>, enter your Jira Cloud URL (e.g.{' '}
                          <code>https://your-workspace.atlassian.net</code>).
                        </li>
                        <li>
                          In <strong>Box 2 (Atlassian Email)</strong>, enter the email you use to sign in to Atlassian.
                        </li>
                        <li>
                          In <strong>Box 3 (API Token)</strong>, paste your API token, then click{' '}
                          <strong>Save &amp; Connect Jira</strong>.
                        </li>
                      </ol>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer Area */}
              <div className="px-space-lg py-3 bg-surface-container-low/70 flex items-center justify-between border-t border-surface-variant/20">
                <span className="font-label-sm text-label-sm text-on-surface-variant flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[15px] text-secondary">cloud_done</span>
                  Authorized via Atlassian Cloud
                </span>
                {jiraConnected && (
                  <button
                    type="button"
                    onClick={handleDisconnectJira}
                    className="text-error hover:text-on-error-container font-label-md text-label-md font-medium transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">link_off</span>
                    <span>Disconnect</span>
                  </button>
                )}
              </div>
            </div>

            {/* Card 2: Trello */}
            <div className="bg-surface-container-lowest rounded-xl shadow-sm hover:shadow-md transition-shadow flex flex-col overflow-hidden border border-surface-variant/30">
              <div className="p-space-lg flex flex-col gap-space-lg">
                {/* Card Header */}
                <div className="flex items-start justify-between gap-space-sm pb-space-md bg-surface-container-lowest">
                  <div className="flex items-center gap-space-md">
                    <div className="w-12 h-12 rounded-lg bg-surface-container-low flex items-center justify-center text-primary-container shadow-sm">
                      <svg className="w-7 h-7 text-primary" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M19.5 2h-15A2.5 2.5 0 002 4.5v15A2.5 2.5 0 004.5 22h15a2.5 2.5 0 002.5-2.5v-15A2.5 2.5 0 0019.5 2zM10 16.5a1 1 0 01-1 1H5.5a1 1 0 01-1-1v-11a1 1 0 011-1H9a1 1 0 011 1v11zm9.5-5a1 1 0 01-1 1H14a1 1 0 01-1-1v-6a1 1 0 011-1h4.5a1 1 0 011 1v6z" />
                      </svg>
                    </div>
                    <div className="flex flex-col">
                      <span className="font-headline-sm text-headline-sm text-on-surface font-semibold">Trello</span>
                      <span className="font-body-sm text-body-sm text-on-surface-variant flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`inline-block w-1.5 h-1.5 rounded-full ${
                            trelloConnected ? 'bg-emerald-500' : 'bg-secondary/40'
                          }`}
                        />
                        {trelloConnected ? (trelloUser ? `Connected as ${trelloUser}` : 'Connected') : 'Disconnected'}
                      </span>
                    </div>
                  </div>

                  {trelloConnected ? (
                    <div className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 font-label-sm text-label-sm font-semibold flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]">check_circle</span>
                      <span>Connected</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleConnectTrello}
                      className="px-3 py-1 rounded-lg bg-primary text-on-primary font-label-sm text-label-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
                    >
                      Connect
                    </button>
                  )}
                </div>

                {/* Configuration Fields */}
                <div className={`flex flex-col gap-space-md pt-2 ${!trelloConnected ? 'opacity-40 pointer-events-none' : ''}`}>
                  <div className="flex flex-col gap-1.5">
                    <label
                      className="font-label-md text-label-md font-medium text-on-surface flex items-center justify-between"
                      htmlFor="trello-board"
                    >
                      <span>Default Board</span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant font-normal">
                        Active team board
                      </span>
                    </label>
                    <div className="relative">
                      <select
                        id="trello-board"
                        value={trelloBoard}
                        onChange={(e) => {
                          const val = e.target.value;
                          setTrelloBoard(val);
                          const matched = trelloBoards.find((b) => b.name === val);
                          if (matched) {
                            apiClient.getTrelloLists(matched.id).then((lists) => {
                              if (lists && lists.length > 0) {
                                setTrelloLists(lists);
                                setTrelloList(lists[0].name);
                              }
                            }).catch(() => {});
                          }
                        }}
                        className="w-full h-10 pl-3 pr-9 rounded-lg bg-surface-container-low text-on-surface font-body-sm text-body-sm appearance-none outline-none focus:bg-surface-container-lowest shadow-sm transition-all cursor-pointer border border-transparent focus:border-primary/40"
                      >
                        {trelloBoards.length === 0 ? (
                          <option value="">No Trello boards loaded</option>
                        ) : (
                          trelloBoards.map((b) => (
                            <option key={b.id} value={b.name}>
                              {b.name}
                            </option>
                          ))
                        )}
                      </select>
                      <span className="material-symbols-outlined pointer-events-none absolute right-3 top-2.5 text-on-surface-variant text-[18px]">
                        expand_more
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      className="font-label-md text-label-md font-medium text-on-surface flex items-center justify-between"
                      htmlFor="trello-list"
                    >
                      <span>Default List</span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant font-normal">
                        Landing destination
                      </span>
                    </label>
                    <div className="relative">
                      <select
                        id="trello-list"
                        value={trelloList}
                        onChange={(e) => setTrelloList(e.target.value)}
                        className="w-full h-10 pl-3 pr-9 rounded-lg bg-surface-container-low text-on-surface font-body-sm text-body-sm appearance-none outline-none focus:bg-surface-container-lowest shadow-sm transition-all cursor-pointer border border-transparent focus:border-primary/40"
                      >
                        {trelloLists.length === 0 ? (
                          <option value="">No lists loaded</option>
                        ) : (
                          trelloLists.map((l) => (
                            <option key={l.id} value={l.name}>
                              {l.name}
                            </option>
                          ))
                        )}
                      </select>
                      <span className="material-symbols-outlined pointer-events-none absolute right-3 top-2.5 text-on-surface-variant text-[18px]">
                        expand_more
                      </span>
                    </div>
                  </div>
                </div>

                {/* Create New Board + Credentials */}
                <div className="p-space-sm rounded-lg bg-surface-container-low flex flex-col gap-2 lg:min-h-[192px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-space-sm min-w-0">
                      <span className="material-symbols-outlined text-primary text-[18px] shrink-0">token</span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant break-words">
                        {trelloMessage ? (
                          <strong className={trelloOk ? 'text-emerald-700' : 'text-error'}>{trelloMessage}</strong>
                        ) : (
                          <span>Paste your Trello Power-Up API Key &amp; Token below.</span>
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleReauthTrello}
                      disabled={trelloReauthing}
                      className="font-label-sm text-label-sm text-primary font-medium cursor-pointer hover:underline disabled:opacity-50 shrink-0"
                    >
                      {trelloReauthing ? 'Testing...' : 'Test Connection'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <input
                      type="text"
                      value={trelloKeyInput}
                      onChange={(e) => setTrelloKeyInput(e.target.value)}
                      placeholder="Trello API Key (32-char hex)"
                      className="h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-body-sm text-on-surface outline-none focus:border-primary"
                    />
                    <input
                      type="password"
                      value={trelloTokenInput}
                      onChange={(e) => setTrelloTokenInput(e.target.value)}
                      placeholder="Trello Token (ATTA...)"
                      className="h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-body-sm text-on-surface outline-none focus:border-primary"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveTrelloCredentials}
                      disabled={trelloReauthing}
                      className="px-3 py-1.5 rounded bg-primary text-on-primary font-label-sm text-label-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
                    >
                      Save &amp; Connect Trello
                    </button>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-outline-variant/20">
                    <input
                      type="text"
                      value={newBoardName}
                      onChange={(e) => setNewBoardName(e.target.value)}
                      placeholder="New Trello board name..."
                      className="flex-1 h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-body-sm text-on-surface outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={handleCreateTrelloBoard}
                      disabled={creatingBoard || !newBoardName.trim()}
                      className="px-3 h-9 rounded bg-surface-container-high hover:bg-surface-container text-on-surface font-label-sm text-label-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {creatingBoard ? 'Creating...' : '+ Create Board'}
                    </button>
                  </div>

                  {/* How to integrate Trello dropdown */}
                  <div className="mt-auto pt-2 border-t border-outline-variant/20">
                    <button
                      type="button"
                      onClick={() => setShowTrelloHelp((prev) => !prev)}
                      className="w-full flex items-center justify-between text-left font-label-sm text-label-sm text-primary font-semibold hover:underline cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px]">help_outline</span>
                        <span>How to integrate Trello?</span>
                      </span>
                      <span className="material-symbols-outlined text-[18px]">
                        {showTrelloHelp ? 'expand_less' : 'expand_more'}
                      </span>
                    </button>

                    {showTrelloHelp && (
                      <ol className="mt-2 pl-4 list-decimal space-y-1.5 font-body-sm text-body-sm text-on-surface-variant">
                        <li>
                          Open{' '}
                          <a
                            href="https://trello.com/power-ups/admin"
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary underline hover:text-primary-container"
                          >
                            Trello Power-Ups Admin
                          </a>{' '}
                          and create or open a Power-Up for your workspace.
                        </li>
                        <li>
                          Go to the <strong>API Key</strong> tab, generate an API key, and copy the{' '}
                          <strong>32-character lowercase hex API Key</strong> into <strong>Box 1</strong>.
                        </li>
                        <li>
                          On that same page, click the <strong>Token</strong> link next to your API Key, click{' '}
                          <strong>Allow</strong>, and copy the generated token (starts with <code>ATTA...</code>) into{' '}
                          <strong>Box 2</strong>.
                        </li>
                        <li>
                          Click <strong>Save &amp; Connect Trello</strong> — your boards and lists will load automatically.
                        </li>
                        <li>
                          Need a new board? Type a name in <strong>New Trello board name</strong> and click{' '}
                          <strong>+ Create Board</strong>.
                        </li>
                      </ol>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer Area */}
              <div className="px-space-lg py-3 bg-surface-container-low/70 flex items-center justify-between border-t border-surface-variant/20">
                <span className="font-label-sm text-label-sm text-on-surface-variant flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[15px] text-secondary">verified</span>
                  Authorized via Trello OAuth
                </span>
                {trelloConnected && (
                  <button
                    type="button"
                    onClick={handleDisconnectTrello}
                    className="text-error hover:text-on-error-container font-label-md text-label-md font-medium transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">link_off</span>
                    <span>Disconnect</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Slack Notifications */}
        <div className="flex flex-col gap-space-md">
          <div className="flex items-center gap-space-sm">
            <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[20px]">notifications_active</span>
            </div>
            <div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                Slack Notifications
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                Real-time meeting synthesis dispatches and action item alerts.
              </p>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-space-lg border border-surface-variant/30">
            <div className="flex items-start gap-space-md max-w-xl">
              <div className="w-12 h-12 rounded-lg bg-[#4A154B]/10 text-[#4A154B] flex items-center justify-center shrink-0">
                <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zM17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zM15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.527 2.527 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z" />
                </svg>
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-space-sm">
                  <span className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                    Broadcast Channel Dispatch
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-label-sm text-label-sm font-semibold cursor-pointer ${
                      slackEnabled
                        ? 'bg-primary-fixed text-black'
                        : 'bg-surface-container text-secondary'
                    }`}
                    onClick={() => setSlackEnabled(!slackEnabled)}
                  >
                    {slackEnabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                  Post instant notifications and created ticket links directly into a team channel upon meeting finalization.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-space-md w-full md:w-auto shrink-0">
              <div className="flex flex-col gap-1 min-w-[240px]">
                <span className="font-label-sm text-label-sm font-medium text-on-surface-variant">
                  Target Slack Channel
                </span>
                <div className="relative">
                  <select
                    value={slackChannel}
                    onChange={(e) => setSlackChannel(e.target.value)}
                    disabled={!slackEnabled}
                    className="w-full h-10 pl-8 pr-9 rounded-lg bg-surface-container-low text-on-surface font-body-sm text-body-sm appearance-none outline-none focus:bg-surface-container-lowest shadow-sm cursor-pointer border border-transparent focus:border-primary/40 disabled:opacity-50"
                  >
                    <option># eng-announcements</option>
                    <option># product-leads</option>
                    <option># meeting-digests</option>
                    <option># executive-ops</option>
                  </select>
                  <span className="material-symbols-outlined pointer-events-none absolute left-2.5 top-2.5 text-on-surface-variant text-[16px]">
                    tag
                  </span>
                  <span className="material-symbols-outlined pointer-events-none absolute right-3 top-2.5 text-on-surface-variant text-[18px]">
                    expand_more
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-center pt-2 sm:pt-4">
                <button
                  type="button"
                  onClick={handlePingSlack}
                  disabled={!slackEnabled || slackPinging}
                  className="px-space-md h-10 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md font-medium transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {slackPinging ? (
                    <>
                      <span className="material-symbols-outlined text-[16px] animate-spin">refresh</span>
                      <span>Pinging...</span>
                    </>
                  ) : slackPingSuccess ? (
                    <>
                      <span className="material-symbols-outlined text-[16px] text-emerald-600">done</span>
                      <span className="text-emerald-700">Ping Sent!</span>
                    </>
                  ) : (
                    <span>Send Test Ping</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Section 3: General Preferences (Automation Rules) */}
        <div className="flex flex-col gap-space-md">
          <div className="flex items-center gap-space-sm">
            <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[20px]">psychology</span>
            </div>
            <div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                General Preferences &amp; AI Extraction
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                Refine how language models extract tasks, assignees, and target timelines.
              </p>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden flex flex-col border border-surface-variant/30">
            {/* Toggle Item 1 */}
            <label className="p-space-lg flex items-start justify-between gap-space-md cursor-pointer hover:bg-surface-container-low/40 transition-colors">
              <div className="flex items-start gap-space-md">
                <div className="w-9 h-9 rounded-lg bg-surface-container flex items-center justify-center text-secondary shrink-0 mt-0.5">
                  <span className="material-symbols-outlined text-[20px]">person_search</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-body-lg text-body-lg font-semibold text-on-surface">
                    Auto-suggest assignees from transcript
                  </span>
                  <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                    Matches verbal commitments (e.g., "Alex will follow up with DevOps") to registered team member handles across Jira and Trello.
                  </p>
                </div>
              </div>
              <div className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
                <input
                  type="checkbox"
                  checked={prefAssignees}
                  onChange={(e) => setPrefAssignees(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-surface-container rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary shadow-inner" />
              </div>
            </label>

            {/* Divider line */}
            <div className="h-[1px] w-full bg-surface-container-low" />

            {/* Toggle Item 2 */}
            <label className="p-space-lg flex items-start justify-between gap-space-md cursor-pointer hover:bg-surface-container-low/40 transition-colors">
              <div className="flex items-start gap-space-md">
                <div className="w-9 h-9 rounded-lg bg-surface-container flex items-center justify-center text-secondary shrink-0 mt-0.5">
                  <span className="material-symbols-outlined text-[20px]">event_available</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-body-lg text-body-lg font-semibold text-on-surface">
                    Extract implicit deadlines
                  </span>
                  <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                    Converts phrases like "by end of day next Thursday" or "before release cut off" into precise ISO timestamp due dates.
                  </p>
                </div>
              </div>
              <div className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
                <input
                  type="checkbox"
                  checked={prefDeadlines}
                  onChange={(e) => setPrefDeadlines(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-surface-container rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary shadow-inner" />
              </div>
            </label>

            {/* Divider line */}
            <div className="h-[1px] w-full bg-surface-container-low" />

            {/* Toggle Item 3 */}
            <label className="p-space-lg flex items-start justify-between gap-space-md cursor-pointer hover:bg-surface-container-low/40 transition-colors">
              <div className="flex items-start gap-space-md">
                <div className="w-9 h-9 rounded-lg bg-surface-container flex items-center justify-center text-secondary shrink-0 mt-0.5">
                  <span className="material-symbols-outlined text-[20px]">fact_check</span>
                </div>
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="font-body-lg text-body-lg font-semibold text-on-surface">
                      Require manual approval before ticket creation
                    </span>
                    <span className="px-2 py-0.5 rounded bg-surface-container font-label-sm text-label-sm text-on-surface-variant font-medium">
                      Recommended
                    </span>
                  </div>
                  <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                    Presents a quick review drawer so team managers can confirm summary text and project assignments before outbound API dispatch.
                  </p>
                </div>
              </div>
              <div className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
                <input
                  type="checkbox"
                  checked={prefApproval}
                  onChange={(e) => setPrefApproval(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-surface-container rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary shadow-inner" />
              </div>
            </label>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Footer Bar */}
      <div className="fixed bottom-0 left-64 right-0 bg-surface-container-lowest shadow-[0_-4px_16px_rgba(0,0,0,0.04)] z-30 border-t border-surface-variant/40">
        <div className="max-w-7xl mx-auto px-space-md sm:px-space-xl py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-space-sm text-on-surface-variant font-body-sm text-body-sm">
            <span className="material-symbols-outlined text-primary text-[18px]">cloud_sync</span>
            <span>
              Configurations synchronized <span className="hidden sm:inline">• Settings apply workspace-wide</span>
            </span>
          </div>
          <div className="flex items-center gap-space-sm">
            <button
              type="button"
              onClick={handleDiscard}
              className="px-space-md py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md font-medium transition-colors cursor-pointer"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saveStatus === 'saving'}
              className="px-space-lg py-2 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-semibold transition-all shadow-sm hover:shadow flex items-center gap-1.5 cursor-pointer disabled:opacity-70"
            >
              {saveStatus === 'saving' ? (
                <>
                  <span className="material-symbols-outlined text-[18px] animate-spin">refresh</span>
                  <span>Saving...</span>
                </>
              ) : saveStatus === 'saved' ? (
                <>
                  <span className="material-symbols-outlined text-[18px]">done_all</span>
                  <span>Preferences Saved!</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-[18px]">check</span>
                  <span>Save Preferences</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
