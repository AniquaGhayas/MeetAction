import React from 'react';

interface DispatchWidgetsProps {
  onOpenIntegrations?: () => void;
}

export const DispatchWidgets: React.FC<DispatchWidgetsProps> = ({ onOpenIntegrations }) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Task Export Card */}
      <div className="lg:col-span-2 bg-surface-container-lowest rounded p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border border-surface-variant/30">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded bg-surface-container flex items-center justify-center text-primary shrink-0">
            <span className="material-symbols-outlined text-[24px]">send</span>
          </div>
          <div className="flex flex-col text-left">
            <span className="font-heading text-base text-on-surface font-semibold">
              Issue Tracker Export
            </span>
            <span className="font-serif text-sm text-secondary">
              Push approved action items to Jira or Trello with assigned owners and due dates.
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenIntegrations}
          className="flex items-center gap-2 shrink-0 px-3 py-2 rounded border border-surface-variant/40 hover:bg-surface-container-low transition-colors cursor-pointer"
          title="Configure Integrations & Settings"
        >
          <span className="font-heading text-xs text-secondary uppercase tracking-wider font-semibold">
            Integrations
          </span>
          <div className="flex items-center gap-1">
            <span
              className="w-6 h-6 rounded bg-surface-container flex items-center justify-center text-on-surface font-heading text-xs font-bold"
              title="Jira"
            >
              J
            </span>
            <span
              className="w-6 h-6 rounded bg-secondary-container flex items-center justify-center text-on-secondary-fixed font-heading text-xs font-bold"
              title="Trello"
            >
              T
            </span>
          </div>
          <span className="material-symbols-outlined text-secondary text-[16px]">chevron_right</span>
        </button>
      </div>

      {/* Connection Status Card */}
      <div className="bg-surface-container-lowest rounded p-6 shadow-sm flex items-center justify-between border border-surface-variant/30 text-left">
        <div className="flex flex-col">
          <span className="font-heading text-xs text-secondary uppercase tracking-wider font-semibold">
            Service Connection
          </span>
          <span className="font-heading text-base text-on-surface font-semibold mt-1">
            Atlassian &amp; Trello
          </span>
          <span className="font-serif text-xs text-secondary mt-0.5">
            REST API &amp; OAuth 2.0 endpoints
          </span>
        </div>
        <div className="w-9 h-9 rounded bg-surface-container flex items-center justify-center text-primary">
          <span className="material-symbols-outlined text-[20px]">link</span>
        </div>
      </div>
    </div>
  );
};
