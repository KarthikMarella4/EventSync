import React, { useMemo, useState } from 'react';
import { Event } from '../types';

interface InvitesModalProps {
  events: Event[];
  onClose: () => void;
}

const formatTime = (timeStr?: string) => {
  if (!timeStr) return '';
  const [hours, minutes] = timeStr.split(':');
  const h = parseInt(hours, 10);
  if (Number.isNaN(h)) return timeStr;
  return `${h % 12 || 12}:${minutes || '00'} ${h >= 12 ? 'PM' : 'AM'}`;
};

const formatDateLabel = (dateStr?: string) => {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
};

const getPassCode = (id: string) => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) % 9000;
  return `#ES-${1000 + Math.abs(hash)}`;
};

export const InvitesModal: React.FC<InvitesModalProps> = ({ events, onClose }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'upcoming' | 'all'>('upcoming');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [guestEmail, setGuestEmail] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice(prev => (prev === msg ? null : prev));
    }, 2800);
  };

  const todayKey = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);

  const filteredEvents = useMemo(() => {
    return events
      .filter(e => {
        if (filter === 'upcoming' && e.date && e.date < todayKey) return false;
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          e.title.toLowerCase().includes(q) ||
          (e.location || '').toLowerCase().includes(q) ||
          (e.category || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }, [events, filter, searchQuery, todayKey]);

  const buildInviteText = (event: Event) => {
    const lines = [
      `You're invited to ${event.title}!`,
      `Date: ${formatDateLabel(event.date)}${event.time ? ` at ${formatTime(event.time)}` : ''}`,
      event.location ? `Venue: ${event.location}` : null,
      `Pass Code: ${getPassCode(event.id)}`,
      '',
      `Open EventSync: ${window.location.origin}`,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleCopyInvite = async (event: Event) => {
    try {
      await navigator.clipboard.writeText(buildInviteText(event));
      setCopiedId(event.id);
      showNotice(`Invite copied for "${event.title}"!`);
      window.setTimeout(() => setCopiedId(prev => (prev === event.id ? null : prev)), 2200);
    } catch {
      showNotice('Could not copy invite. Please try again.');
    }
  };

  const handleNativeShare = async (event: Event) => {
    const text = buildInviteText(event);
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Invite: ${event.title}`,
          text,
          url: window.location.origin,
        });
      } else {
        await handleCopyInvite(event);
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        await handleCopyInvite(event);
      }
    }
  };

  const handleWhatsAppShare = (event: Event) => {
    const encoded = encodeURIComponent(buildInviteText(event));
    window.open(`https://wa.me/?text=${encoded}`, '_blank', 'noopener,noreferrer');
  };

  const handleSendEmailInvite = (event: Event, toEmail?: string) => {
    const subject = encodeURIComponent(`You're invited: ${event.title}`);
    const body = encodeURIComponent(buildInviteText(event));
    const recipient = toEmail?.trim() ? encodeURIComponent(toEmail.trim()) : '';
    window.location.href = `mailto:${recipient}?subject=${subject}&body=${body}`;
    if (toEmail?.trim()) {
      showNotice(`Opening email invite to ${toEmail.trim()}`);
      setGuestEmail('');
      setSelectedEventId(null);
    }
  };

  return (
    <div className="m-backdrop z-[65] flex items-end sm:items-center justify-center sm:p-4 animate-fade-in">
      <div className="m-sheet w-full h-[90dvh] sm:h-[82vh] sm:max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col animate-sheet-up sm:animate-pop-in">
        {/* Header */}
        <header className="px-5 py-4 border-b-2 border-m-line bg-m-surface flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="size-10 rounded-xl bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]">groups</span>
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black uppercase tracking-widest text-m-ink">Invites</h2>
              <p className="text-xs font-semibold text-m-ink-3">Share event passes with friends</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invites"
            className="m-btn-icon shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </header>

        {/* Notice Toast */}
        {notice && (
          <div className="mx-4 mt-3 px-3.5 py-2 rounded-xl bg-neo-lime text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-xs font-black flex items-center gap-2 shrink-0">
            <span className="material-symbols-outlined text-[16px]">check_circle</span>
            <span className="truncate">{notice}</span>
          </div>
        )}

        {/* Controls */}
        <div className="px-4 pt-3.5 pb-2 space-y-2.5 shrink-0">
          <div className="relative">
            <span className="material-symbols-outlined text-[18px] text-m-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search events to invite..."
              className="m-input w-full h-10 pl-10 pr-4 rounded-xl text-sm font-bold outline-none"
            />
          </div>

          <div className="m-segmented w-full">
            <button
              type="button"
              onClick={() => setFilter('upcoming')}
              aria-selected={filter === 'upcoming'}
              className="m-segmented-item !py-1.5 text-xs"
            >
              Upcoming
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              aria-selected={filter === 'all'}
              className="m-segmented-item !py-1.5 text-xs"
            >
              All Events ({events.length})
            </button>
          </div>
        </div>

        {/* Event Invite Cards */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3.5 no-scrollbar">
          {filteredEvents.length === 0 ? (
            <div className="m-card rounded-2xl p-8 text-center">
              <span className="material-symbols-outlined text-3xl text-m-ink-3 mb-2">mail_outline</span>
              <p className="text-sm font-black uppercase text-m-ink">
                {searchQuery ? 'No matching events' : 'No upcoming events'}
              </p>
              <p className="text-xs font-semibold text-m-ink-3 mt-1">
                {filter === 'upcoming' && events.length > 0
                  ? 'Switch to All Events to share past events.'
                  : 'Create an event first to invite guests.'}
              </p>
            </div>
          ) : (
            filteredEvents.map((event, idx) => {
              const badgeCls = idx % 3 === 0 ? 'bg-neo-coral text-white' : idx % 3 === 1 ? 'bg-neo-cobalt text-white' : 'bg-neo-lime text-[#111111]';
              const isEmailOpen = selectedEventId === event.id;
              const isCopied = copiedId === event.id;

              return (
                <div key={event.id} className="m-card rounded-2xl overflow-hidden">
                  {/* Top Info */}
                  <div className="p-3.5 flex items-start gap-3">
                    <div
                      className="size-14 rounded-xl border-2 border-[#111111] bg-cover bg-center shrink-0 bg-m-surface-2"
                      style={{ backgroundImage: `url("${event.imageUrl}")` }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className={`${badgeCls} px-2 py-0.5 rounded-md border border-[#111111] text-[9px] font-black uppercase tracking-wider`}>
                          {event.category || 'EVENT'}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-m-ink-3">
                          {getPassCode(event.id)}
                        </span>
                      </div>
                      <h3 className="text-sm font-black uppercase tracking-tight text-m-ink truncate">
                        {event.title}
                      </h3>
                      <p className="text-xs font-semibold text-m-ink-3 truncate mt-0.5 tabular-nums">
                        {formatDateLabel(event.date)}{event.time ? ` · ${formatTime(event.time)}` : ''}
                      </p>
                      {event.location && (
                        <p className="text-[11px] font-semibold text-m-ink-3 truncate">
                          {event.location}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Perforated Share Actions */}
                  <div className="ticket-perf px-3.5 py-2.5 bg-m-surface-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleNativeShare(event)}
                      className="m-btn-primary flex-1 min-w-[92px] py-2 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[15px]">share</span>
                      Share
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyInvite(event)}
                      className={`flex-1 min-w-[92px] py-2 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center gap-1.5 transition-colors ${
                        isCopied ? 'bg-neo-lime text-[#111111]' : 'bg-m-surface text-m-ink hover:bg-neo-lime hover:text-[#111111]'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[15px]">{isCopied ? 'check' : 'content_copy'}</span>
                      {isCopied ? 'Copied' : 'Copy'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleWhatsAppShare(event)}
                      title="Invite via WhatsApp"
                      className="size-9 rounded-xl border-2 border-[#111111] shadow-[2px_2px_0_#111111] bg-[#25D366] text-[#111111] flex items-center justify-center shrink-0 hover:brightness-95"
                    >
                      <span className="material-symbols-outlined text-[18px]">chat</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedEventId(isEmailOpen ? null : event.id)}
                      title="Invite via Email"
                      className={`size-9 rounded-xl border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0 transition-colors ${
                        isEmailOpen ? 'bg-neo-coral text-white' : 'bg-m-surface text-m-ink hover:bg-neo-coral hover:text-white'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">mail</span>
                    </button>
                  </div>

                  {/* Inline Email Guest Input */}
                  {isEmailOpen && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendEmailInvite(event, guestEmail);
                      }}
                      className="px-3.5 py-2.5 bg-m-surface border-t-2 border-dashed border-m-line flex items-center gap-2"
                    >
                      <input
                        type="email"
                        value={guestEmail}
                        onChange={(e) => setGuestEmail(e.target.value)}
                        placeholder="friend@example.com"
                        required
                        autoFocus
                        className="m-input flex-1 h-9 px-3 rounded-xl text-xs font-bold outline-none"
                      />
                      <button
                        type="submit"
                        className="h-9 px-3 rounded-xl bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-[11px] font-black uppercase tracking-wider shrink-0"
                      >
                        Send
                      </button>
                    </form>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
