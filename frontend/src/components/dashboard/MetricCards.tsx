import React, { useState, useEffect } from 'react';
import { apiClient } from '../../api/client';

export const MetricCards: React.FC = () => {
  const [stats, setStats] = useState({
    totalMeetings: 0,
    totalActionItems: 0,
    totalTicketsCreated: 0,
  });

  useEffect(() => {
    let mounted = true;
    apiClient
      .getStats()
      .then((data) => {
        if (!mounted || !data) return;
        setStats({
          totalMeetings: data.totalMeetings || 0,
          totalActionItems: data.totalActionItems || 0,
          totalTicketsCreated: data.totalTicketsCreated || 0,
        });
      })
      .catch((e) => {
        console.warn('Could not fetch backend stats:', e);
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* Card 1: Total Meetings */}
      <div className="bg-surface-container-lowest rounded p-6 shadow-sm flex flex-col justify-between border border-surface-variant/30">
        <div className="flex items-center justify-between">
          <span className="font-heading text-xs text-secondary uppercase tracking-wider font-semibold">
            Total Meetings
          </span>
          <div className="w-8 h-8 rounded bg-surface-container text-secondary flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]">mic</span>
          </div>
        </div>
        <div className="mt-4 flex items-baseline gap-2">
          <span className="font-heading text-3xl text-on-surface leading-none font-bold">
            {stats.totalMeetings}
          </span>
          <span className="font-serif text-xs text-secondary">sessions</span>
        </div>
        <div className="mt-4 pt-3 flex items-center justify-between text-secondary border-t border-surface-variant/20">
          <span className="font-serif text-xs">Ingested meeting recordings</span>
        </div>
      </div>

      {/* Card 2: Action Items Extracted */}
      <div className="bg-surface-container-lowest rounded p-6 shadow-sm flex flex-col justify-between border border-surface-variant/30">
        <div className="flex items-center justify-between">
          <span className="font-heading text-xs text-secondary uppercase tracking-wider font-semibold">
            Action Items
          </span>
          <div className="w-8 h-8 rounded bg-surface-container text-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]">tune</span>
          </div>
        </div>
        <div className="mt-4 flex items-baseline gap-2">
          <span className="font-heading text-3xl text-on-surface leading-none font-bold">
            {stats.totalActionItems}
          </span>
          <span className="font-serif text-xs text-secondary">tasks extracted</span>
        </div>
        <div className="mt-4 pt-3 flex items-center justify-between text-secondary border-t border-surface-variant/20">
          <span className="font-serif text-xs">Parsed from transcripts</span>
          <span className="font-heading text-xs text-secondary">
            {stats.totalMeetings > 0
              ? `${(stats.totalActionItems / stats.totalMeetings).toFixed(1)} avg / meeting`
              : '0 avg'}
          </span>
        </div>
      </div>

      {/* Card 3: Tickets Created */}
      <div className="bg-surface-container-lowest rounded p-6 shadow-sm flex flex-col justify-between border border-surface-variant/30">
        <div className="flex items-center justify-between">
          <span className="font-heading text-xs text-secondary uppercase tracking-wider font-semibold">
            Exported Tickets
          </span>
          <div className="w-8 h-8 rounded bg-surface-container text-on-surface flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]">sync</span>
          </div>
        </div>
        <div className="mt-4 flex items-baseline gap-2">
          <span className="font-heading text-3xl text-on-surface leading-none font-bold">
            {stats.totalTicketsCreated}
          </span>
          <span className="font-serif text-xs text-secondary">synced</span>
        </div>
        <div className="mt-4 pt-3 flex items-center justify-between text-secondary border-t border-surface-variant/20">
          <span className="font-serif text-xs">Pushed to Jira &amp; Trello</span>
        </div>
      </div>
    </div>
  );
};
