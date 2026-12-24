import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { createCalendarEvent } from '../lib/googleCalendar';

interface JoinEventModalProps {
  eventId: string;
  onClose: () => void;
  onJoined: () => void;
}

const formatTime = (timeStr?: string | null) => {
  if (!timeStr) return '';
  const [hours, minutes] = timeStr.split(':');
  const h = parseInt(hours, 10);
  if (Number.isNaN(h)) return timeStr;
  return `${h % 12 || 12}:${minutes || '00'} ${h >= 12 ? 'PM' : 'AM'}`;
};

const getDateParts = (dateStr?: string | null) => {
  if (!dateStr) return { dow: 'EVT', day: '--', month: '---' };
  const parts = dateStr.split('-').map(Number);
  const d = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date(dateStr);
  if (Number.isNaN(d.getTime())) return { dow: 'EVT', day: '--', month: '---' };
  return {
    dow: d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
    day: String(d.getDate()).padStart(2, '0'),
    month: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
  };
};

export const JoinEventModal: React.FC<JoinEventModalProps> = ({ eventId, onClose, onJoined }) => {
  const { user } = useAuth();
  const [event, setEvent] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [status, setStatus] = useState<'ready' | 'host' | 'already' | 'joined' | 'error'>('ready');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const { data: ev, error } = await supabase
          .from('events')
          .select('*')
          .eq('id', eventId)
          .maybeSingle();

        if (error) throw error;
        if (!ev) {
          if (active) {
            setStatus('error');
            setErrorMsg('This event invite is no longer available or was deleted.');
          }
          return;
        }
        if (!active) return;
        setEvent(ev);

        if (user?.id && ev.creator_id === user.id) {
          setStatus('host');
          return;
        }

        if (user?.id) {
          const { data: membership } = await supabase
            .from('event_participants')
            .select('id')
            .eq('event_id', eventId)
            .eq('user_id', user.id)
            .maybeSingle();
          if (active && membership) setStatus('already');
        }
      } catch (err: any) {
        if (active) {
          setStatus('error');
          setErrorMsg(err?.message || 'Could not load event invite.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [eventId, user?.id]);

  const handleJoin = async () => {
    if (!user?.id || !event) return;
    setJoining(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase.from('event_participants').insert({
        event_id: event.id,
        user_id: user.id,
      });
      // Ignore unique violation if already joined
      if (error && error.code !== '23505') throw error;

      // Notify the host (non-blocking)
      if (event.creator_id && event.creator_id !== user.id) {
        supabase
          .from('notifications')
          .insert({
            user_id: event.creator_id,
            type: 'invite',
            message: `${user.name} joined your event "${event.title}"`,
            is_read: false,
            related_id: event.id,
          })
          .then(() => {});
      }

      // Optionally sync to the invitee's Google Calendar (non-blocking)
      if (event.date && event.time) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.provider_token) {
          const startDateTime = new Date(`${event.date}T${event.time}`);
          const endDateTime = new Date(startDateTime.getTime() + 60 * 60 * 1000);
          createCalendarEvent(
            {
              title: event.title,
              description: event.description || `Joined via EventSync invite`,
              location: event.location || '',
              startTime: startDateTime.toISOString(),
              endTime: endDateTime.toISOString(),
            },
            session.provider_token
          ).catch(() => {});
        }
      }

      setStatus('joined');
      onJoined();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not join event. Make sure the event_participants table is created in Supabase.');
    } finally {
      setJoining(false);
    }
  };

  const dp = getDateParts(event?.date);

  return (
    <div
      className="m-backdrop z-[75] flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="m-sheet rounded-3xl w-full max-w-sm overflow-hidden animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b-2 border-m-line bg-m-surface flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="size-8 rounded-lg bg-neo-coral text-white border-2 border-[#111111] flex items-center justify-center">
              <span className="material-symbols-outlined text-[17px]">mail</span>
            </span>
            <h2 className="text-xs font-black uppercase tracking-widest text-m-ink">Event Invite</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invite"
            className="size-8 rounded-lg bg-m-surface-2 border-2 border-[#111111] flex items-center justify-center"
          >
            <span className="material-symbols-outlined text-[17px]">close</span>
          </button>
        </div>

        {loading ? (
          <div className="p-10 flex flex-col items-center gap-3 text-m-ink-3">
            <span className="size-6 border-2 border-m-line border-t-current rounded-full animate-spin" />
            <p className="text-xs font-bold uppercase tracking-widest">Loading invite...</p>
          </div>
        ) : status === 'error' || !event ? (
          <div className="p-6 text-center space-y-3">
            <span className="material-symbols-outlined text-3xl text-[#FF5C39]">event_busy</span>
            <p className="text-sm font-black uppercase text-m-ink">Invite Unavailable</p>
            <p className="text-xs font-semibold text-m-ink-3">{errorMsg}</p>
            <button onClick={onClose} className="m-btn-primary w-full py-2.5 rounded-xl text-xs font-black uppercase">
              Close
            </button>
          </div>
        ) : (
          <>
            {/* Event Cover + Date Stub */}
            <div className="relative h-44 bg-black overflow-hidden">
              <img
                src={event.image_url || 'https://picsum.photos/seed/event/800/600'}
                alt={event.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
              <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-lg bg-neo-lime text-[#111111] border-2 border-[#111111] text-[10px] font-black uppercase tracking-wider">
                {event.category || 'EVENT'}
              </span>
              <div className="absolute bottom-3 left-3 right-3 flex items-end gap-3 text-white">
                <div className="bg-neo-coral border-2 border-[#111111] rounded-xl w-13 py-1.5 px-1 flex flex-col items-center justify-center shrink-0">
                  <span className="text-[9px] font-black leading-none">{dp.dow}</span>
                  <span className="text-xl font-black leading-none my-0.5 tabular-nums">{dp.day}</span>
                  <span className="text-[9px] font-black leading-none">{dp.month}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-black uppercase leading-tight line-clamp-2">{event.title}</h3>
                  <p className="text-xs font-bold text-white/90 truncate mt-0.5">
                    {formatTime(event.time)}{event.location ? ` · ${event.location}` : ''}
                  </p>
                </div>
              </div>
            </div>

            {/* Perforated Action Footer */}
            <div className="ticket-perf p-5 bg-m-surface space-y-3">
              {event.description && (
                <p className="text-xs font-semibold text-m-ink-3 line-clamp-3 leading-relaxed">
                  {event.description}
                </p>
              )}

              {errorMsg && (
                <p className="text-xs font-bold text-[#FF5C39] bg-neo-coral/10 border border-[#FF5C39] rounded-xl px-3 py-2">
                  {errorMsg}
                </p>
              )}

              {status === 'ready' && (
                <button
                  type="button"
                  onClick={handleJoin}
                  disabled={joining}
                  className="w-full h-12 rounded-xl bg-neo-cobalt text-white border-2 border-[#111111] shadow-[3px_3px_0_#111111] font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {joining ? (
                    <span className="size-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>Join Event</span>
                      <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                    </>
                  )}
                </button>
              )}

              {status === 'joined' && (
                <div className="space-y-2.5">
                  <div className="px-3.5 py-2.5 rounded-xl bg-neo-lime text-[#111111] border-2 border-[#111111] flex items-center gap-2 text-xs font-black uppercase">
                    <span className="material-symbols-outlined text-[18px]">check_circle</span>
                    You joined this event!
                  </div>
                  <button onClick={onClose} className="m-btn-primary w-full py-2.5 rounded-xl text-xs font-black uppercase">
                    View on Home
                  </button>
                </div>
              )}

              {status === 'already' && (
                <div className="space-y-2.5">
                  <div className="px-3.5 py-2.5 rounded-xl bg-neo-lime text-[#111111] border-2 border-[#111111] flex items-center gap-2 text-xs font-black uppercase">
                    <span className="material-symbols-outlined text-[18px]">verified</span>
                    Already joined
                  </div>
                  <button onClick={onClose} className="m-btn-secondary w-full py-2.5 rounded-xl text-xs font-black uppercase">
                    Close
                  </button>
                </div>
              )}

              {status === 'host' && (
                <div className="space-y-2.5">
                  <div className="px-3.5 py-2.5 rounded-xl bg-m-surface-2 text-m-ink border-2 border-[#111111] flex items-center gap-2 text-xs font-black uppercase">
                    <span className="material-symbols-outlined text-[18px]">star</span>
                    You are hosting this event
                  </div>
                  <button onClick={onClose} className="m-btn-secondary w-full py-2.5 rounded-xl text-xs font-black uppercase">
                    Close
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
