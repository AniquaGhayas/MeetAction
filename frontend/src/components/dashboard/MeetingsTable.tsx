import React, { useState, useEffect } from 'react';
import { apiClient } from '../../api/client';

interface Meeting {
  id: string;
  title: string;
  source: string;
  icon: string;
  date: string;
  createdAt: string;
  duration: string;
  actionItemsCount: number;
  tickets?: string[];
  status: 'Synced' | 'Needs Review';
}

type DateFilterOption = 'all' | 'today' | '7d' | '30d';

interface MeetingsTableProps {
  dateFilter?: DateFilterOption;
  onDateFilterChange?: (filter: DateFilterOption) => void;
  onMeetingsChange?: () => void;
  onReviewMeeting?: (meetingId: string) => void;
  onViewSummary?: (meetingId: string) => void;
}

export const MeetingsTable: React.FC<MeetingsTableProps> = ({
  dateFilter: externalDateFilter,
  onDateFilterChange,
  onMeetingsChange,
  onReviewMeeting,
  onViewSummary,
}) => {
  const [meetingsList, setMeetingsList] = useState<Meeting[]>([]);
  const [filterStatus, setFilterStatus] = useState<'All' | 'Synced' | 'Needs Review'>('All');
  const [internalDateFilter, setInternalDateFilter] = useState<DateFilterOption>('all');
  const [tableSearch, setTableSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const activeDateFilter = externalDateFilter ?? internalDateFilter;
  const setDateFilter = (val: DateFilterOption) => {
    setInternalDateFilter(val);
    onDateFilterChange?.(val);
  };

  const fetchMeetings = async () => {
    setLoading(true);
    try {
      const list = await apiClient.getMeetings();
      if (!list || list.length === 0) {
        setMeetingsList([]);
        return;
      }
      const mapped: Meeting[] = list.map((m) => {
        let icon = 'videocam';
        let source = 'Audio Ingestion';
        if (m.sourceType === 'audio') {
          icon = 'mic';
          source = 'Audio Clip / Recording';
        } else if (m.sourceType === 'file') {
          icon = 'description';
          source = 'Uploaded Doc';
        } else {
          icon = 'notes';
          source = 'Pasted Notes';
        }

        const dateStr = new Date(m.createdAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });

        return {
          id: m.id,
          title: m.title,
          source,
          icon,
          date: dateStr,
          createdAt: m.createdAt,
          duration: m.duration || 'Meeting',
          actionItemsCount: m.actionItemsCount || 0,
          tickets: m.tickets || [],
          status: m.status === 'synced' ? 'Synced' : 'Needs Review',
        };
      });
      setMeetingsList(mapped);
    } catch (e) {
      console.warn('Could not fetch backend meetings:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeetings();
  }, []);

  const handleDeleteMeeting = async (meetingId: string, title: string) => {
    if (!window.confirm(`Delete "${title}" from MeetAction? Any tickets already created in Jira or Trello will remain untouched.`)) {
      return;
    }
    try {
      await apiClient.deleteMeeting(meetingId);
      setMeetingsList((prev) => prev.filter((m) => m.id !== meetingId));
      onMeetingsChange?.();
    } catch (e) {
      console.error('Failed to delete meeting:', e);
    }
  };

  const filteredMeetings = meetingsList.filter((meeting) => {
    const matchesFilter = filterStatus === 'All' || meeting.status === filterStatus;
    const matchesSearch =
      meeting.title.toLowerCase().includes(tableSearch.toLowerCase()) ||
      meeting.source.toLowerCase().includes(tableSearch.toLowerCase());

    let matchesDate = true;
    if (activeDateFilter !== 'all') {
      const created = new Date(meeting.createdAt);
      const now = new Date();
      if (activeDateFilter === 'today') {
        matchesDate =
          created.getFullYear() === now.getFullYear() &&
          created.getMonth() === now.getMonth() &&
          created.getDate() === now.getDate();
      } else if (activeDateFilter === '7d') {
        matchesDate = now.getTime() - created.getTime() <= 7 * 24 * 60 * 60 * 1000;
      } else if (activeDateFilter === '30d') {
        matchesDate = now.getTime() - created.getTime() <= 30 * 24 * 60 * 60 * 1000;
      }
    }

    return matchesFilter && matchesSearch && matchesDate;
  });

  return (
    <div className="flex flex-col gap-space-md">
      {/* Search, Filter & View Controls */}
      <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-space-md border border-surface-variant/30">
        {/* Left: Search & Date Range */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-space-sm flex-1 max-w-3xl">
          <div className="relative flex-1">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-secondary text-[18px]">
              search
            </span>
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Search meetings, speakers, or transcripts..."
              className="w-full pl-9 pr-space-md py-2 bg-surface-container-low text-on-surface placeholder:text-secondary font-body-sm text-body-sm rounded-lg outline-none focus:bg-surface-container-lowest shadow-sm transition-all"
            />
          </div>
          <div className="relative inline-flex items-center">
            <span className="material-symbols-outlined text-[16px] text-secondary absolute left-3 pointer-events-none">
              date_range
            </span>
            <select
              value={activeDateFilter}
              onChange={(e) => setDateFilter(e.target.value as DateFilterOption)}
              aria-label="Filter by date range"
              className="pl-9 pr-8 py-2 bg-surface-container-low text-on-surface font-body-sm text-body-sm rounded-lg hover:bg-surface-container transition-colors cursor-pointer appearance-none outline-none"
            >
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
            <span className="material-symbols-outlined text-[16px] text-secondary absolute right-2.5 pointer-events-none">
              arrow_drop_down
            </span>
          </div>
        </div>

        {/* Right: Status Filter Pills */}
        <div className="flex items-center gap-1 p-1 bg-surface-container-low rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setFilterStatus('All')}
            className={`px-space-md py-1.5 rounded-md font-label-md text-label-md font-semibold transition-all cursor-pointer ${
              filterStatus === 'All'
                ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                : 'text-secondary hover:text-on-surface'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('Synced')}
            className={`px-space-md py-1.5 rounded-md font-label-md text-label-md transition-colors flex items-center gap-1.5 cursor-pointer ${
              filterStatus === 'Synced'
                ? 'bg-surface-container-lowest text-on-surface font-semibold shadow-sm'
                : 'text-secondary hover:text-on-surface'
            }`}
          >
            <span>Synced</span>
            <span className="w-1.5 h-1.5 rounded-full bg-secondary-fixed-dim" />
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('Needs Review')}
            className={`px-space-md py-1.5 rounded-md font-label-md text-label-md transition-colors flex items-center gap-1.5 cursor-pointer ${
              filterStatus === 'Needs Review'
                ? 'bg-surface-container-lowest text-on-surface font-semibold shadow-sm'
                : 'text-secondary hover:text-on-surface'
            }`}
          >
            <span>Needs Review</span>
            {meetingsList.filter((m) => m.status === 'Needs Review').length > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-surface-container text-primary font-label-sm text-label-sm font-semibold">
                {meetingsList.filter((m) => m.status === 'Needs Review').length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Recent Meetings Table */}
      <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden flex flex-col border border-surface-variant/30">
        {/* Table Header Bar */}
        <div className="px-space-lg py-space-md bg-surface-container-low flex items-center justify-between border-b border-surface-variant/40">
          <div className="flex items-center gap-space-sm">
            <span className="font-headline-sm text-headline-sm text-on-surface font-semibold">
              Recorded Meetings
            </span>
            <span className="px-2 py-0.5 rounded bg-surface-container text-secondary font-label-sm text-label-sm font-semibold">
              {filteredMeetings.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="p-1.5 rounded hover:bg-surface-container text-secondary hover:text-on-surface transition-colors cursor-pointer"
              title="Export CSV"
            >
              <span className="material-symbols-outlined text-[18px]">download</span>
            </button>
            <button
              type="button"
              onClick={fetchMeetings}
              className="p-1.5 rounded hover:bg-surface-container text-secondary hover:text-on-surface transition-colors cursor-pointer"
              title="Reload Table"
            >
              <span className="material-symbols-outlined text-[18px]">refresh</span>
            </button>
          </div>
        </div>

        {/* Responsive Table Grid */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low/60 text-secondary font-label-sm text-label-sm uppercase tracking-wider">
                <th className="py-3 px-space-lg">Meeting Title &amp; Source</th>
                <th className="py-3 px-space-md">Date &amp; Duration</th>
                <th className="py-3 px-space-md text-center">Action Items</th>
                <th className="py-3 px-space-md">Synced Tickets</th>
                <th className="py-3 px-space-md">Status</th>
                <th className="py-3 px-space-lg text-right">Action</th>
              </tr>
            </thead>
            <tbody className="font-body-md text-body-md divide-y divide-surface-variant/20">
              {filteredMeetings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-on-surface-variant font-body-md">
                    <span className="material-symbols-outlined text-[36px] text-secondary/60 mb-2 block mx-auto">
                      event_note
                    </span>
                    {loading ? 'Loading meetings...' : 'No meetings found. Capture or upload a meeting to get started.'}
                  </td>
                </tr>
              ) : (
                filteredMeetings.map((meeting) => {
                  const isNeedsReview = meeting.status === 'Needs Review';
                  return (
                    <tr
                      key={meeting.id}
                      className={`transition-colors group ${
                        isNeedsReview
                          ? 'bg-primary-fixed/5 hover:bg-primary-fixed/10'
                          : 'hover:bg-surface-container-low/40'
                      }`}
                    >
                    {/* Title & Platform */}
                    <td className="py-space-md px-space-lg">
                      <div className="flex items-center gap-space-sm min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isNeedsReview
                              ? 'bg-primary-fixed text-black'
                              : 'bg-surface-container text-secondary'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            {meeting.icon}
                          </span>
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="font-label-md text-label-md font-semibold text-on-surface group-hover:text-primary transition-colors truncate">
                            {meeting.title}
                          </span>
                          <span className="font-label-sm text-label-sm text-secondary flex items-center gap-1">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isNeedsReview ? 'bg-primary' : 'bg-secondary'
                              }`}
                            />{' '}
                            {meeting.source}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Date & Duration */}
                    <td className="py-space-md px-space-md">
                      <div className="flex flex-col">
                        <span className="font-label-md text-label-md text-on-surface">
                          {meeting.date}
                        </span>
                        <span className="font-label-sm text-label-sm text-secondary">
                          {meeting.duration}
                        </span>
                      </div>
                    </td>

                    {/* Action Items Count */}
                    <td className="py-space-md px-space-md text-center">
                      <span
                        className={`inline-flex items-center justify-center w-7 h-7 rounded font-label-sm text-label-sm ${
                          isNeedsReview
                            ? 'bg-primary-fixed text-black font-bold'
                            : 'bg-surface-container-high text-on-surface font-semibold'
                        }`}
                      >
                        {meeting.actionItemsCount}
                      </span>
                    </td>

                    {/* Synced Tickets */}
                    <td className="py-space-md px-space-md">
                      {meeting.tickets && meeting.tickets.length > 0 ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {meeting.tickets.map((t) => (
                            <span
                              key={t}
                              className="px-2 py-0.5 rounded bg-surface-container text-on-surface font-label-sm text-label-sm font-semibold hover:bg-surface-variant transition-colors cursor-pointer"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="font-label-sm text-label-sm text-on-surface-variant italic">
                          Pending approval
                        </span>
                      )}
                    </td>

                    {/* Status Badge */}
                    <td className="py-space-md px-space-md">
                      {isNeedsReview ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-primary-fixed text-black font-label-sm text-label-sm font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-black" />{' '}
                          Needs Review
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container text-secondary font-label-sm text-label-sm font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Synced
                        </span>
                      )}
                    </td>

                    {/* Action Button */}
                    <td className="py-space-md px-space-lg text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        {isNeedsReview ? (
                          <button
                            type="button"
                            onClick={() => onReviewMeeting?.(meeting.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-on-primary font-label-md text-label-md font-semibold shadow-sm hover:bg-primary-container transition-all cursor-pointer"
                          >
                            <span>Review Items</span>
                            <span className="material-symbols-outlined text-[16px]">
                              arrow_forward
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onViewSummary?.(meeting.id)}
                            className="inline-flex items-center gap-1 font-label-md text-label-md text-secondary hover:text-primary transition-colors font-medium px-2 py-1 rounded hover:bg-surface-container cursor-pointer"
                          >
                            <span>View Summary</span>
                            <span className="material-symbols-outlined text-[16px]">
                              chevron_right
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteMeeting(meeting.id, meeting.title)}
                          title="Delete meeting from MeetAction (keeps Jira/Trello tickets)"
                          className="p-1.5 rounded-lg text-secondary hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[18px]">delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-space-lg py-space-md bg-surface-container-low/40 flex flex-col sm:flex-row items-center justify-between gap-space-sm border-t border-surface-variant/30">
          <div className="font-body-sm text-body-sm text-secondary">
            Showing <span className="font-semibold text-on-surface">{filteredMeetings.length > 0 ? 1 : 0}</span> to{' '}
            <span className="font-semibold text-on-surface">{filteredMeetings.length}</span> of{' '}
            <span className="font-semibold text-on-surface">{meetingsList.length}</span> meetings
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled
              className="w-8 h-8 rounded-lg flex items-center justify-center text-secondary hover:bg-surface-container-highest transition-colors disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]">chevron_left</span>
            </button>
            <button
              type="button"
              className="w-8 h-8 rounded-lg bg-primary text-on-primary font-label-md text-label-md font-semibold shadow-sm"
            >
              1
            </button>
            <button
              type="button"
              disabled
              className="w-8 h-8 rounded-lg flex items-center justify-center text-secondary hover:bg-surface-container-highest transition-colors disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]">chevron_right</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
