import React, { useState, useEffect } from 'react';
import { apiClient, authToken, type AuthUser } from '../../api/client';

interface SidebarProps {
  currentTab?: string;
  onTabChange?: (tab: string) => void;
  onSignOut?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab = 'dashboard',
  onTabChange,
  onSignOut,
}) => {
  const [user, setUser] = useState<AuthUser | null>(() => authToken.getUser());

  useEffect(() => {
    if (!authToken.get()) return;
    let mounted = true;
    apiClient
      .getMe()
      .then((me) => {
        if (mounted && me) setUser(me);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const displayName = user?.name || (user?.email ? user.email.split('@')[0] : 'Workspace User');
  const displayEmail = user?.email || 'Not signed in';
  const displayInitials =
    displayName
      .split(' ')
      .filter(Boolean)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'U';
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: 'grid_view' },
    { id: 'capture-and-ingest', label: 'Capture & Ingest', icon: 'mic' },
    { id: 'transcript-review', label: 'Transcript Review', icon: 'description' },
    { id: 'integrations-and-settings', label: 'Integrations & Settings', icon: 'tune' },
  ];

  return (
    <aside className="fixed left-0 top-0 h-full w-64 bg-surface-container-lowest border-r border-surface-variant/30 z-50 flex flex-col justify-between">
      <div className="flex flex-col">
        {/* Workspace Switcher */}
        <div className="h-16 px-4 flex items-center gap-2 bg-surface-container-lowest border-b border-surface-variant/30">
          <button
            type="button"
            className="w-full flex items-center justify-between px-2 py-1.5 rounded hover:bg-surface-container-low transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded bg-secondary-container text-on-secondary-fixed flex items-center justify-center font-heading text-sm font-semibold shrink-0">
                M
              </div>
              <div className="flex flex-col text-left truncate">
                <span className="font-heading text-xs text-on-surface font-semibold truncate">
                  MeetAction Workspace
                </span>
                <span className="font-serif text-[11px] text-on-surface-variant truncate">
                  Team Workspace
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-on-surface-variant text-[18px]">
              unfold_more
            </span>
          </button>
        </div>

        {/* Navigation */}
        <div className="px-3 py-3">
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => {
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange?.(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded transition-colors cursor-pointer text-left ${
                    isActive
                      ? 'bg-primary text-on-primary font-heading font-medium'
                      : 'font-heading text-xs text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="flex flex-col">
        {/* User Info / Sign Out */}
        <div className="p-3 bg-surface-container-low border-t border-surface-variant/30">
          <div className="flex items-center justify-between p-2 rounded bg-surface-container-lowest border border-surface-variant/30">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded bg-secondary-container text-on-secondary-fixed flex items-center justify-center font-heading text-xs font-semibold shrink-0">
                {displayInitials}
              </div>
              <div className="flex flex-col truncate">
                <span className="font-heading text-xs text-on-surface font-semibold truncate">
                  {displayName}
                </span>
                <span className="font-serif text-[11px] text-on-surface-variant truncate">
                  {displayEmail}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="text-on-surface-variant hover:text-primary p-1 rounded hover:bg-surface-container transition-colors cursor-pointer"
              title="Sign out of MeetAction"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
