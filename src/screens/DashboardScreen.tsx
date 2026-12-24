interface DashboardScreenProps {
  onEditEvent?: (event: Event) => void;
}

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { deleteCalendarEvent } from '../lib/googleCalendar';
import { Event, Task } from '../types';
import { TaskItem } from '../components/TaskItem';

const DashboardScreen: React.FC<DashboardScreenProps> = ({ onEditEvent }) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'calendar' | 'tasks'>('calendar');
  const [events, setEvents] = useState<Event[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [eventToDelete, setEventToDelete] = useState<Event | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showHosted, setShowHosted] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingForEventId, setUploadingForEventId] = useState<string | null>(null);

  useEffect(() => {
    if (user) fetchUserEvents();
  }, [user]);

  const fetchUserEvents = async () => {
    try {
      const { data: eventData } = await supabase.from('events').select('*').eq('creator_id', user?.id).order('date', { ascending: true });
      if (eventData) {
        setEvents(eventData.map((e: any) => ({
          id: e.id,
          title: e.title,
          description: e.description,
          date: e.date,
          time: e.time,
          location: e.location,
          venue: e.venue || undefined,
          imageUrl: e.image_url || 'https://picsum.photos/seed/event/800/600',
          category: e.category || 'General',
          creatorId: e.creator_id,
          googleCalendarEventId: e.google_calendar_event_id
        })));
      }
      const { data: taskData } = await supabase.from('tasks').select('*').eq('user_id', user?.id).order('created_at', { ascending: false });
      if (taskData) {
        setTasks(taskData.map((t: any) => ({
          id: t.id,
          userId: t.user_id,
          title: t.title,
          description: t.description,
          dueDate: t.due_date,
          isCompleted: t.is_completed,
          reminderTime: t.reminder_time,
          createdAt: t.created_at
        })));
      }
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleShare = async (event: Event) => {
    try {
      if (navigator.share) {
        await navigator.share({ title: event.title, text: `Join me at ${event.title} !`, url: window.location.href });
      } else {
        await navigator.clipboard.writeText(`Join me at ${event.title}: ${window.location.href} `);
        alert('Link copied to clipboard!');
      }
    } catch (error) {
      console.error('Error sharing:', error);
    }
  };

  const onUploadClick = (eventId: string) => {
    setUploadingForEventId(eventId);
    fileInputRef.current?.click();
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0 || !uploadingForEventId) return;
    const file = e.target.files[0];
    const fileName = `gallery/${uploadingForEventId}/${Math.random()}.${file.name.split('.').pop()}`;
    try {
      const { error: uploadError } = await supabase.storage.from('event-images').upload(fileName, file);
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('event-images').getPublicUrl(fileName);
      const { error: dbError } = await supabase.from('event_photos').insert({ event_id: uploadingForEventId, user_id: user?.id, photo_url: publicUrl });
      if (dbError) throw dbError;
      alert('Photo uploaded to gallery successfully!');
    } catch (error: any) {
      alert(`Upload failed: ${error.message}`);
    } finally {
      setUploadingForEventId(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const formatTime = (timeStr: string) => {
    if (!timeStr) return '';
    const [hours, minutes] = timeStr.split(':');
    const h = parseInt(hours, 10);
    return `${h % 12 || 12}:${minutes || '00'} ${h >= 12 ? 'PM' : 'AM'}`;
  };

  const isPastEvent = (event: Event) => {
    if (!event.date) return false;
    const [y, m, d] = event.date.split('-').map(Number);
    if (!y || !m || !d) return false;
    const [hh, mm] = (event.time || '23:59').split(':').map(Number);
    const eventDateTime = new Date(y, m - 1, d, Number.isNaN(hh) ? 23 : hh, Number.isNaN(mm) ? 59 : mm);
    return eventDateTime.getTime() < Date.now();
  };

  const filteredEvents = events.filter(e => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return e.title.toLowerCase().includes(q) || e.location.toLowerCase().includes(q);
  });

  const hostingEvents = filteredEvents.filter(e => !isPastEvent(e));
  const hostedEvents = filteredEvents.filter(e => isPastEvent(e));
  const liveEventCount = events.filter(e => !isPastEvent(e)).length;
  const liveTaskCount = tasks.filter(t => !t.isCompleted).length;

  const confirmDeleteEvent = async () => {
    if (!eventToDelete) return;
    const target = eventToDelete;
    const previous = events;
    setIsDeleting(true);
    setEvents(prev => prev.filter(e => e.id !== target.id));
    setEventToDelete(null);

    try {
      let googleCalendarEventId = target.googleCalendarEventId;
      if (!googleCalendarEventId) {
        const { data } = await supabase
          .from('events')
          .select('google_calendar_event_id')
          .eq('id', target.id)
          .maybeSingle();
        googleCalendarEventId = data?.google_calendar_event_id || undefined;
      }

      const { error } = await supabase.from('events').delete().eq('id', target.id);
      if (error) throw error;

      if (googleCalendarEventId) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.provider_token) {
          await deleteCalendarEvent(googleCalendarEventId, session.provider_token).catch((err) => {
            console.warn('Google Calendar delete warning:', err);
          });
        }
      }
    } catch (error: any) {
      setEvents(previous);
      alert('Failed to delete event: ' + error.message);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="pb-28 max-w-6xl mx-auto w-full min-h-screen text-m-ink relative">
      <input type="file" ref={fileInputRef} onChange={handlePhotoUpload} className="hidden" accept="image/*" />

      {/* Delete Event Confirmation Modal */}
      {eventToDelete && (
        <div
          className="m-backdrop z-[70] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => !isDeleting && setEventToDelete(null)}
        >
          <div
            className="m-sheet rounded-2xl p-6 w-full max-w-sm animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center gap-3.5">
              <div className="size-12 rounded-xl bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]">delete</span>
              </div>
              <div>
                <h3 className="text-base font-black uppercase text-m-ink">Delete Event?</h3>
                <p className="text-sm text-m-ink-3 mt-1 font-medium">
                  Remove <span className="font-black text-m-ink">{eventToDelete.title}</span> from EventSync &amp; Google Calendar?
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 w-full mt-2">
                <button
                  type="button"
                  onClick={() => setEventToDelete(null)}
                  disabled={isDeleting}
                  className="m-btn-secondary w-full py-2.5 rounded-xl font-black uppercase text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteEvent}
                  disabled={isDeleting}
                  className="w-full py-2.5 rounded-xl font-black uppercase text-xs bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center gap-1.5"
                >
                  {isDeleting && <span className="size-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />}
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-30 m-header px-4 py-3.5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h1 className="text-sm font-bold uppercase tracking-widest text-m-ink">Calendar</h1>
            <p className="text-xs text-m-ink-3 tabular-nums">{liveEventCount} live events · {liveTaskCount} pending tasks</p>
          </div>
          <span className="size-9 rounded-xl bg-neo-cobalt text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[18px]">calendar_month</span>
          </span>
        </div>

        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-m-ink-3 pointer-events-none">
            <span className="material-symbols-outlined text-[18px]">search</span>
          </span>
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="m-input w-full h-10 pl-10 pr-4 rounded-full outline-none text-sm font-medium"
            placeholder="Search your events..."
            type="text"
          />
        </div>
      </header>

      <div className="px-4 pt-5 space-y-6">
        <section>
          <h2 className="text-xs font-bold uppercase tracking-widest text-m-ink-3 mb-3 px-0.5">
            Hosting · Upcoming ({hostingEvents.length})
          </h2>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="size-6 border-2 border-m-line border-t-current rounded-full animate-spin" />
            </div>
          ) : hostingEvents.length === 0 ? (
            <div className="m-card rounded-2xl py-10 px-5 text-center flex flex-col items-center">
              <span className="material-symbols-outlined text-2xl text-m-ink-3 mb-2">event_busy</span>
              <p className="text-sm font-semibold text-m-ink-2">
                {searchQuery ? 'No upcoming events found.' : 'No upcoming events scheduled.'}
              </p>
            </div>
          ) : (
            <div className="flex overflow-x-auto hide-scrollbar gap-3.5 pb-1 snap-x">
              {hostingEvents.map(event => (
                <div key={event.id} className="m-card m-card-interactive snap-start shrink-0 w-[82%] max-w-[300px] rounded-2xl p-3 flex flex-col gap-3">
                  <div className="h-36 w-full rounded-xl bg-cover bg-center relative overflow-hidden bg-m-surface-2" style={{ backgroundImage: `url("${event.imageUrl}")` }}>
                    <div className="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black text-white text-[10px] font-bold uppercase tracking-wider tabular-nums">
                      {event.date}
                    </div>
                    <button onClick={() => onUploadClick(event.id)} className="absolute top-2.5 right-2.5 bg-white text-black hover:bg-zinc-200 p-1.5 rounded-full transition-colors" title="Upload Photo to Gallery">
                      <span className="material-symbols-outlined text-[16px]">add_a_photo</span>
                    </button>
                  </div>

                  <div className="px-0.5 space-y-1">
                    <h3 className="font-bold text-sm text-m-ink truncate">{event.title}</h3>
                    <p className="text-xs text-m-ink-3 truncate tabular-nums">
                      {formatTime(event.time)} · {event.location}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button onClick={() => onEditEvent && onEditEvent(event)} className="m-btn-primary flex-1 py-2 rounded-xl text-xs font-black uppercase">
                      Edit
                    </button>
                    <button onClick={() => handleShare(event)} className="m-btn-secondary flex-1 py-2 rounded-xl text-xs font-black uppercase">
                      Share
                    </button>
                    <button
                      type="button"
                      onClick={() => setEventToDelete(event)}
                      aria-label={`Delete ${event.title}`}
                      title="Delete event"
                      className="size-9 rounded-xl bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                    >
                      <span className="material-symbols-outlined text-[17px]">delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="m-segmented w-full mb-4">
            <button onClick={() => setActiveTab('calendar')} aria-selected={activeTab === 'calendar'} className="m-segmented-item">
              Events ({hostingEvents.length})
            </button>
            <button onClick={() => setActiveTab('tasks')} aria-selected={activeTab === 'tasks'} className="m-segmented-item">
              Tasks ({liveTaskCount})
            </button>
          </div>

          <div className="flex flex-col gap-3 pb-10">
            {activeTab === 'calendar' ? (
              filteredEvents.length === 0 ? (
                <p className="text-center text-m-ink-3 py-10 text-sm">No events in list view.</p>
              ) : (
                <>
                  {hostingEvents.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-[11px] font-black uppercase tracking-widest text-m-ink-3 px-0.5">
                        Hosting · Upcoming ({hostingEvents.length})
                      </h3>
                      {hostingEvents.map(event => (
                        <div key={event.id} className="m-card m-card-interactive rounded-2xl p-3.5 flex gap-3.5 items-center">
                          <div className="flex-none w-14 flex flex-col items-center justify-center bg-neo-lime text-[#111111] border-2 border-[#111111] rounded-xl py-2">
                            <span className="text-[10px] font-black uppercase tracking-wider opacity-80">
                              {new Date(event.date).toLocaleString('default', { month: 'short' })}
                            </span>
                            <span className="text-xl font-black leading-none mt-0.5 tabular-nums">
                              {new Date(event.date).getDate()}
                            </span>
                          </div>

                          <div className="flex-1 min-w-0 space-y-1">
                            <h3 className="text-sm font-black text-m-ink truncate">{event.title}</h3>
                            <p className="text-xs text-m-ink-3 truncate tabular-nums">
                              {formatTime(event.time)} · {event.location}
                            </p>
                          </div>

                          <span className="px-2.5 py-0.5 rounded-full border-2 border-[#111111] bg-neo-lime text-[#111111] text-[10px] font-black uppercase tracking-wider shrink-0">
                            Hosting
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {hostedEvents.length > 0 && (
                    <div className="space-y-2 mt-2">
                      <button
                        type="button"
                        onClick={() => setShowHosted(prev => !prev)}
                        aria-expanded={showHosted}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl m-card-subtle text-left cursor-pointer"
                      >
                        <span className="text-[11px] font-black uppercase tracking-widest text-m-ink-2">
                          Hosted · Completed ({hostedEvents.length})
                        </span>
                        <span
                          className={`material-symbols-outlined text-[19px] text-m-ink-3 transition-transform duration-150 ${
                            showHosted ? 'rotate-180' : ''
                          }`}
                        >
                          expand_more
                        </span>
                      </button>

                      {showHosted && hostedEvents.map(event => (
                        <div key={event.id} className="m-card m-card-interactive rounded-2xl p-3.5 flex gap-3.5 items-center opacity-85">
                          <div className="flex-none w-14 flex flex-col items-center justify-center bg-m-surface-2 text-m-ink border-2 border-[#111111] rounded-xl py-2">
                            <span className="text-[10px] font-black uppercase tracking-wider opacity-75">
                              {new Date(event.date).toLocaleString('default', { month: 'short' })}
                            </span>
                            <span className="text-xl font-black leading-none mt-0.5 tabular-nums">
                              {new Date(event.date).getDate()}
                            </span>
                          </div>

                          <div className="flex-1 min-w-0 space-y-1">
                            <h3 className="text-sm font-black text-m-ink truncate">{event.title}</h3>
                            <p className="text-xs text-m-ink-3 truncate tabular-nums">
                              {formatTime(event.time)} · {event.location}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="px-2.5 py-0.5 rounded-full border-2 border-[#111111] bg-m-surface-2 text-m-ink-2 text-[10px] font-black uppercase tracking-wider">
                              Hosted
                            </span>
                            {onEditEvent && (
                              <button
                                type="button"
                                onClick={() => onEditEvent(event)}
                                aria-label={`Edit ${event.title}`}
                                title="Edit event"
                                className="size-8 rounded-xl bg-neo-cobalt text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                              >
                                <span className="material-symbols-outlined text-[16px]">edit</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )
            ) : (
              <div className="flex flex-col gap-2">
                {tasks.length === 0 && (
                  <div className="m-card rounded-2xl py-10 text-center flex flex-col items-center gap-1">
                    <p className="text-sm font-bold text-m-ink">All caught up.</p>
                    <p className="text-xs text-m-ink-3">No pending tasks found.</p>
                  </div>
                )}
                {tasks.map(task => (
                  <TaskItem key={task.id} task={task} onUpdate={(updated) => setTasks(prev => prev.map(t => t.id === updated.id ? updated : t))} />
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default DashboardScreen;
