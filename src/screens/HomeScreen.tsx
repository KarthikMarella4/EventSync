import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';

import { Event, Screen, Task } from '../types';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import {
  deleteCalendarEvent,
  getEnabledCalendarIds,
  listCalendarEvents,
  listEventsForCalendar,
  listUserCalendars,
} from '../lib/googleCalendar';
import { deleteGoogleTask, listGoogleTasks, updateGoogleTask } from '../lib/googleTasks';
import { ReminderButton } from '../components/ReminderButton';
import { TaskItem } from '../components/TaskItem';
import { NotificationCenter } from '../components/NotificationCenter';
import { TicketsListModal, prefetchTickets } from './TicketsListModal';
import { InvitesModal } from './InvitesModal';

interface HomeScreenProps {
  onNavigate: (screen: Screen) => void;
  initialSelectedDate?: string | null;
  onSyncPhotos?: (eventId: string) => void;
}

const getEventDayCountLabel = (event: Event) => {
  const startKey = (event.date || '').split('T')[0];
  const endKey = (event.endDate || event.date || '').split('T')[0];
  const [sy, sm, sd] = startKey.split('-').map(Number);
  const [ey, em, ed] = endKey.split('-').map(Number);
  if (!sy || !sm || !sd) return 'All day';
  const start = new Date(sy, sm - 1, sd);
  const end = ey && em && ed ? new Date(ey, em - 1, ed) : start;
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  const days = Math.max(1, diffDays);
  return `${days} ${days === 1 ? 'Day' : 'Days'}`;
};

const getEventMetaTimeOrDays = (event: Event, formatTimeFn: (t: string) => string) => {
  const raw = (event.time || '').trim();
  if (!raw || raw === '00:00' || raw === '00:00:00') {
    return { label: getEventDayCountLabel(event), icon: 'date_range' };
  }
  return { label: formatTimeFn(raw), icon: 'schedule' };
};

const getDateParts = (dateStr: string) => {
  const parts = dateStr.split('-').map(Number);
  const d = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date(dateStr);
  if (Number.isNaN(d.getTime())) return { dow: 'EVT', day: '--', month: '---' };
  return {
    dow: d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
    day: String(d.getDate()).padStart(2, '0'),
    month: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
  };
};

const readCachedList = <T,>(key: string): T[] => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeCachedList = (key: string, items: unknown[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
};

const HomeScreen: React.FC<HomeScreenProps> = ({ onNavigate, initialSelectedDate, onSyncPhotos }) => {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const eventsCacheKey = user?.id ? `eventsync_events_${user.id}` : '';
  const tasksCacheKey = user?.id ? `eventsync_tasks_${user.id}` : '';
  const extEventsCacheKey = user?.id ? `eventsync_ext_events_${user.id}` : '';

  const [allEvents, setAllEvents] = useState<Event[]>(() =>
    user?.id ? readCachedList<Event>(`eventsync_events_${user.id}`) : []
  );
  const [externalEvents, setExternalEvents] = useState<Event[]>(() => {
    if (!user?.id) return [];
    return readCachedList<Event>(`eventsync_ext_events_${user.id}`).map((ev) => {
      if (ev.imageUrl && (ev.imageUrl.includes('picsum.photos/seed/f1event') || ev.imageUrl.includes('f1-calendar'))) {
        const isF1 = /\b(f1|formula\s*1)\b/i.test(`${ev.category || ''} ${ev.title || ''}`);
        return { ...ev, imageUrl: isF1 ? '/f1-logo.png' : '/gcal-calendar.svg' };
      }
      return ev;
    });
  });

  const combinedEvents = useMemo(() => [...allEvents, ...externalEvents], [allEvents, externalEvents]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllFeatured, setShowAllFeatured] = useState(false);
  const [featuredEvents, setFeaturedEvents] = useState<Event[]>([]);
  const [recommendedEvents, setRecommendedEvents] = useState<Event[]>([]);

  const [tasks, setTasks] = useState<Task[]>(() =>
    user?.id ? readCachedList<Task>(`eventsync_tasks_${user.id}`) : []
  );

  // Keep localStorage cache in sync with every create / update / delete / Google sync
  useEffect(() => {
    if (!eventsCacheKey) return;
    writeCachedList(eventsCacheKey, allEvents);
  }, [allEvents, eventsCacheKey]);

  useEffect(() => {
    if (!tasksCacheKey) return;
    writeCachedList(tasksCacheKey, tasks);
  }, [tasks, tasksCacheKey]);

  // Hydrate immediately if user switches or loads after initial render
  useEffect(() => {
    if (!user?.id) return;
    const cachedEvents = readCachedList<Event>(`eventsync_events_${user.id}`);
    const cachedTasks = readCachedList<Task>(`eventsync_tasks_${user.id}`);
    if (cachedEvents.length > 0) setAllEvents((prev) => (prev.length === 0 ? cachedEvents : prev));
    if (cachedTasks.length > 0) setTasks((prev) => (prev.length === 0 ? cachedTasks : prev));
  }, [user?.id]);
  const [eventToDelete, setEventToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [showTicketsModal, setShowTicketsModal] = useState(false);

  const fetchUnreadNotifications = React.useCallback(async () => {
    if (!user?.id) return;
    try {
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false);
      if (!error) setUnreadNotifications(count || 0);
    } catch {
      // ignore count fetch errors
    }
  }, [user?.id]);

  useEffect(() => {
    fetchUnreadNotifications();
  }, [fetchUnreadNotifications]);
  const [showInvitesModal, setShowInvitesModal] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const isSyncingRef = useRef(false);

  const showNotice = (msg: string) => {
    setSyncNotice(msg);
    window.setTimeout(() => {
      setSyncNotice(prev => (prev === msg ? null : prev));
    }, 4500);
  };

  const today = new Date();
  const [currentMonth, setCurrentMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const initDate = new Date();
  const initDateStr = `${initDate.getFullYear()}-${String(initDate.getMonth() + 1).padStart(2, '0')}-${String(initDate.getDate()).padStart(2, '0')}`;
  const [selectedDate, setSelectedDate] = useState<string | null>(initDateStr);
  const [activeFilter, setActiveFilter] = useState<'all' | 'date' | 'this_week' | 'pending' | 'done'>('all');
  const [selectedEventDetail, setSelectedEventDetail] = useState<Event | null>(null);

  const toLocalDateKey = (dateStr?: string) => {
    if (!dateStr) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr.slice(0, 10);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const fetchExternalCalendarEvents = React.useCallback(async () => {
    const enabledIds = getEnabledCalendarIds();
    if (enabledIds.length === 0) {
      setExternalEvents([]);
      if (extEventsCacheKey) writeCachedList(extEventsCacheKey, []);
      return;
    }
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.provider_token;
      if (!token) return;

      const start = new Date();
      start.setMonth(start.getMonth() - 1);
      const end = new Date();
      end.setMonth(end.getMonth() + 6);

      const calList = await listUserCalendars(token);
      const calMeta = new Map((calList || []).map((c) => [c.id, c]));

      const results = await Promise.all(
        enabledIds.map((id) => listEventsForCalendar(id, token, start.toISOString(), end.toISOString()))
      );

      const merged: Event[] = [];
      results.forEach((items, idx) => {
        if (!items) return;
        const calId = enabledIds[idx];
        const calName = calMeta.get(calId)?.summary || 'Google Calendar';
        items.forEach((ge: any) => {
          if (!ge?.id || ge.status === 'cancelled') return;
          const rawStart = ge.start?.dateTime || ge.start?.date;
          if (!rawStart) return;
          const isAllDay = !ge.start?.dateTime;
          let dateStr = '';
          let timeStr = '';
          if (isAllDay) {
            dateStr = rawStart.slice(0, 10);
            timeStr = '00:00';
          } else {
            const dt = new Date(rawStart);
            dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
            timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
          }
          const isF1 = /\b(f1|formula\s*1)\b/i.test(`${calName} ${ge.summary || ''}`);
          merged.push({
            id: `gcal:${calId}:${ge.id}`,
            title: ge.summary || 'Event',
            date: dateStr,
            time: timeStr,
            location: ge.location || calName,
            imageUrl: isF1 ? '/f1-logo.png' : '/gcal-calendar.svg',
            category: calName,
            creatorId: 'google-calendar',
            googleCalendarEventId: ge.id,
          });
        });
      });

      setExternalEvents(merged);
      if (extEventsCacheKey) writeCachedList(extEventsCacheKey, merged);
    } catch (err) {
      console.error('External calendar sync error:', err);
    }
  }, [extEventsCacheKey]);

  useEffect(() => {
    if (!user?.id) return;
    fetchExternalCalendarEvents();
    const handler = () => {
      void fetchExternalCalendarEvents();
    };
    window.addEventListener('eventsync:calendars-updated', handler);
    return () => window.removeEventListener('eventsync:calendars-updated', handler);
  }, [user?.id, fetchExternalCalendarEvents]);

  const thisWeekEvents = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const weekFromNow = new Date(startOfToday);
    weekFromNow.setDate(weekFromNow.getDate() + 7);
    weekFromNow.setHours(23, 59, 59, 999);
    return combinedEvents.filter(e => {
      const [y, m, d] = (e.date || '').split('-').map(Number);
      if (!y || !m || !d) return false;
      const ed = new Date(y, m - 1, d);
      return ed >= startOfToday && ed <= weekFromNow;
    });
  }, [combinedEvents]);

  const thisWeekTasks = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const weekFromNow = new Date(startOfToday);
    weekFromNow.setDate(weekFromNow.getDate() + 7);
    weekFromNow.setHours(23, 59, 59, 999);
    return tasks.filter(t => {
      if (!t.dueDate) return false;
      const key = toLocalDateKey(t.dueDate);
      const [y, m, d] = key.split('-').map(Number);
      if (!y || !m || !d) return false;
      const td = new Date(y, m - 1, d);
      return td >= startOfToday && td <= weekFromNow;
    });
  }, [tasks]);

  const selectedDateEvents = useMemo(
    () => (selectedDate ? combinedEvents.filter(e => toLocalDateKey(e.date) === selectedDate) : []),
    [combinedEvents, selectedDate]
  );

  const selectedDateTasks = useMemo(
    () => (selectedDate ? tasks.filter(t => toLocalDateKey(t.dueDate) === selectedDate) : []),
    [tasks, selectedDate]
  );

  const formatSelectedDateLabel = (dateStr: string | null) => {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (Number.isNaN(dt.getTime())) return dateStr;
    return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const dateScrollerRef = useRef<HTMLDivElement>(null);

  const dateScrollerDates = useMemo(() => {
    const dates: Date[] = [];
    for (let i = -3; i < 11; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      dates.push(d);
    }
    return dates;
  }, []);

  const stats = useMemo(() => {
    const weekFromNow = new Date();
    weekFromNow.setDate(weekFromNow.getDate() + 7);
    const todayStr = new Date().toISOString().split('T')[0];
    return {
      eventsThisWeek: allEvents.filter(e => {
        const ed = new Date(e.date);
        return ed >= new Date(todayStr) && ed <= weekFromNow;
      }).length,
      pendingTasks: tasks.filter(t => !t.isCompleted).length,
      completedTasks: tasks.filter(t => t.isCompleted).length,
      totalTasks: tasks.length,
    };
  }, [allEvents, tasks]);

  useEffect(() => {
    if (initialSelectedDate) {
      setSelectedDate(initialSelectedDate);
      const [y, m] = initialSelectedDate.split('-').map(Number);
      setCurrentMonth(new Date(y, m - 1, 1));
      fetchEvents();
    }
  }, [initialSelectedDate]);

  useEffect(() => {
    if (user) {
      fetchEvents();
      fetchTasks();
      prefetchTickets(user.id);
    }
  }, [user, initialSelectedDate]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('public:data')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, () => fetchEvents(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => fetchTasks(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => fetchUnreadNotifications())
      .subscribe();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncAllWithGoogle();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    const handleEventsUpdated = () => {
      void fetchEvents(false);
    };
    window.addEventListener('eventsync:events-updated', handleEventsUpdated);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('eventsync:events-updated', handleEventsUpdated);
    };
  }, [user]);

  const mapTaskRow = (t: any): Task => ({
    id: t.id,
    userId: t.user_id,
    title: t.title,
    description: t.description,
    dueDate: t.due_date,
    isCompleted: t.is_completed,
    createdAt: t.created_at,
    googleTaskId: t.google_task_id,
    googleCalendarEventId: t.google_calendar_event_id,
  });

  const mapEventRow = (e: any): Event => ({
    id: e.id,
    title: e.title,
    description: e.description || undefined,
    date: e.date,
    endDate: e.end_date || undefined,
    time: e.time || '',
    venue: e.venue || undefined,
    location: e.location,
    mapLink: e.map_link || undefined,
    imageUrl: e.image_url || 'https://picsum.photos/seed/event/800/600',
    category: e.category || 'General',
    creatorId: e.creator_id,
    googleCalendarEventId: e.google_calendar_event_id,
  });

  const fetchTasks = async (shouldSync = true) => {
    if (!user?.id) return [];
    try {
      const { data, error } = await supabase
        .from('tasks')
        .select('*')
        .eq('user_id', user.id)
        .order('due_date', { ascending: true });

      if (error) throw error;
      const mappedTasks = (data || []).map(mapTaskRow);
      setTasks(mappedTasks);
      if (tasksCacheKey) writeCachedList(tasksCacheKey, mappedTasks);
      if (shouldSync) {
        syncGoogleTasks(mappedTasks);
        syncGoogleEvents(undefined, mappedTasks);
      }
      return mappedTasks;
    } catch (error) {
      console.error('Error fetching tasks:', error);
      return [];
    }
  };

  const handleTaskUpdate = async (updated: Task) => {
    setTasks(prev => prev.map(t => t.id === updated.id ? updated : t));
    if (updated.googleTaskId) {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.provider_token;
        if (token) {
          await updateGoogleTask(updated.googleTaskId, {
            status: updated.isCompleted ? 'completed' : 'needsAction'
          }, token);
        }
      } catch (err) {
        console.error('Failed to sync task update to Google', err);
      }
    }
  };

  const getEventDateTime = (event: Event) => {
    const key = toLocalDateKey(event.date);
    const [y, m, d] = key.split('-').map(Number);
    if (!y || !m || !d) return null;
    const [hh, mm] = (event.time || '23:59').split(':').map(Number);
    return new Date(y, m - 1, d, Number.isNaN(hh) ? 23 : hh, Number.isNaN(mm) ? 59 : mm);
  };

  const isEventCompleted = (event: Event) => {
    const dt = getEventDateTime(event);
    return dt ? dt.getTime() < Date.now() : false;
  };

  useEffect(() => {
    let filtered = allEvents;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      filtered = allEvents.filter(e =>
        e.title.toLowerCase().includes(q) ||
        e.location.toLowerCase().includes(q) ||
        e.category?.toLowerCase().includes(q)
      );
    }

    const active = filtered
      .filter(e => !isEventCompleted(e))
      .sort((a, b) => (getEventDateTime(a)?.getTime() ?? Infinity) - (getEventDateTime(b)?.getTime() ?? Infinity));

    const past = filtered
      .filter(e => isEventCompleted(e))
      .sort((a, b) => (getEventDateTime(b)?.getTime() ?? 0) - (getEventDateTime(a)?.getTime() ?? 0));

    if (showAllFeatured) {
      setFeaturedEvents([...active, ...past]);
      setRecommendedEvents([]);
    } else {
      setFeaturedEvents([...active, ...past].slice(0, 3));
      setRecommendedEvents(active.slice(3));
    }
  }, [allEvents, searchQuery, showAllFeatured]);

  const getDaysInMonth = (date: Date) => ({
    days: new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate(),
    firstDay: new Date(date.getFullYear(), date.getMonth(), 1).getDay(),
  });

  const viewNextMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));
  const viewPrevMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));

  const fetchEvents = async (shouldSync = true) => {
    if (!user?.id) return [];
    const { data: ownData, error } = await supabase
      .from('events')
      .select('*')
      .eq('creator_id', user.id)
      .order('created_at', { ascending: false });
    if (error) {
      console.error('Error fetching events:', error);
      return [];
    }
    const ownEvents = (ownData || []).map(mapEventRow);

    // Also include events the user joined via an invite link
    let joinedEvents: Event[] = [];
    try {
      const { data: memberships } = await supabase
        .from('event_participants')
        .select('event_id')
        .eq('user_id', user.id);
      const joinedIds = (memberships || []).map((m) => m.event_id).filter(Boolean);
      const ownIdSet = new Set(ownEvents.map((e) => e.id));
      const missingIds = joinedIds.filter((id) => !ownIdSet.has(id));
      if (missingIds.length > 0) {
        const { data: joinedData } = await supabase
          .from('events')
          .select('*')
          .in('id', missingIds);
        joinedEvents = (joinedData || []).map(mapEventRow);
      }
    } catch {
      // Safe fallback if event_participants SQL migration hasn't been run yet
    }

    const mergedEvents = [...ownEvents, ...joinedEvents];
    setAllEvents(mergedEvents);
    if (eventsCacheKey) writeCachedList(eventsCacheKey, mergedEvents);
    if (shouldSync) {
      syncGoogleEvents(ownEvents);
    }
    return mergedEvents;
  };

  const syncAllWithGoogle = async () => {
    if (!user?.id || isSyncingRef.current) return;
    isSyncingRef.current = true;
    try {
      const [eventsRes, tasksRes] = await Promise.all([
        supabase.from('events').select('*').eq('creator_id', user.id).order('created_at', { ascending: false }),
        supabase.from('tasks').select('*').eq('user_id', user.id).order('due_date', { ascending: true }),
      ]);
      const freshEvents = (eventsRes.data || []).map(mapEventRow);
      const freshTasks = (tasksRes.data || []).map(mapTaskRow);
      if (!eventsRes.error) setAllEvents(freshEvents);
      if (!tasksRes.error) setTasks(freshTasks);
      await Promise.all([
        syncGoogleEvents(freshEvents, freshTasks),
        syncGoogleTasks(freshTasks),
      ]);
    } catch (err) {
      console.error('Full Google sync error', err);
    } finally {
      isSyncingRef.current = false;
    }
  };

  const syncGoogleEvents = async (eventsToCheck?: Event[], tasksToCheck?: Task[]) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const providerToken = session?.provider_token;
      if (!providerToken) return;

      const start = new Date();
      start.setMonth(start.getMonth() - 2);
      const end = new Date();
      end.setMonth(end.getMonth() + 12);

      const googleEvents = await listCalendarEvents(providerToken, start.toISOString(), end.toISOString());
      // Abort safely if the API returned null (expired token / network error)
      if (!googleEvents) return;

      const activeGoogleEventIds = new Set<string>(
        googleEvents
          .filter((ge: any) => ge?.id && ge.status !== 'cancelled')
          .map((ge: any) => ge.id)
      );

      // 1) Sync Events deleted/cancelled in Google Calendar
      if (eventsToCheck && eventsToCheck.length > 0) {
        const localEventsToCheck = eventsToCheck.filter(e => {
          if (!e.googleCalendarEventId) return false;
          const eDate = new Date(e.date);
          return !Number.isNaN(eDate.getTime()) && eDate >= start && eDate <= end;
        });

        const deletedEventIds: string[] = [];
        for (const localEvent of localEventsToCheck) {
          if (!activeGoogleEventIds.has(localEvent.googleCalendarEventId!)) {
            const { error } = await supabase.from('events').delete().eq('id', localEvent.id);
            if (!error) deletedEventIds.push(localEvent.id);
          }
        }
        if (deletedEventIds.length > 0) {
          setAllEvents(prev => prev.filter(e => !deletedEventIds.includes(e.id)));
        }
      }

      // 2) Sync Tasks whose linked Google Calendar event was deleted/cancelled in Google Calendar
      if (tasksToCheck && tasksToCheck.length > 0) {
        const localTasksToCheck = tasksToCheck.filter(t => {
          if (!t.googleCalendarEventId || !t.dueDate) return false;
          const tDate = new Date(t.dueDate);
          return !Number.isNaN(tDate.getTime()) && tDate >= start && tDate <= end;
        });

        const deletedTaskIds: string[] = [];
        for (const localTask of localTasksToCheck) {
          if (!activeGoogleEventIds.has(localTask.googleCalendarEventId!)) {
            const { error } = await supabase.from('tasks').delete().eq('id', localTask.id);
            if (!error) {
              deletedTaskIds.push(localTask.id);
              // Also remove companion Google Task if it still exists
              if (localTask.googleTaskId) {
                await deleteGoogleTask(localTask.googleTaskId, providerToken).catch(() => {});
              }
            }
          }
        }
        if (deletedTaskIds.length > 0) {
          setTasks(prev => prev.filter(t => !deletedTaskIds.includes(t.id)));
        }
      }
    } catch (err) {
      console.error('Event Sync Error', err);
    }
  };

  const syncGoogleTasks = async (tasksToCheck?: Task[]) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const providerToken = session?.provider_token;
      if (!providerToken) return;

      const googleTasks = await listGoogleTasks(providerToken);
      // Abort safely if the API returned null (expired token / network error)
      if (!googleTasks) return;

      let localTasks = tasksToCheck;
      if (!localTasks) {
        const { data } = await supabase.from('tasks').select('*').eq('user_id', user?.id);
        localTasks = (data || []).map(mapTaskRow);
      }

      const isListTruncated = googleTasks.length >= 100;
      const googleTaskMap = new Map<string, any>(
        googleTasks.filter((gt: any) => gt?.id).map((gt: any) => [gt.id, gt])
      );

      const deletedTaskIds: string[] = [];
      const completionUpdates = new Map<string, boolean>();

      for (const localTask of localTasks) {
        if (!localTask.googleTaskId) continue;
        const googleTask = googleTaskMap.get(localTask.googleTaskId);

        if (!googleTask || googleTask.deleted === true) {
          if (!isListTruncated || googleTask?.deleted === true) {
            const { error } = await supabase.from('tasks').delete().eq('id', localTask.id);
            if (!error) {
              deletedTaskIds.push(localTask.id);
              // Also remove companion Google Calendar event if linked
              if (localTask.googleCalendarEventId) {
                await deleteCalendarEvent(localTask.googleCalendarEventId, providerToken).catch(() => {});
              }
            }
          }
        } else {
          const remoteCompleted = googleTask.status === 'completed';
          if (remoteCompleted !== localTask.isCompleted) {
            const { error } = await supabase
              .from('tasks')
              .update({ is_completed: remoteCompleted })
              .eq('id', localTask.id);
            if (!error) {
              completionUpdates.set(localTask.id, remoteCompleted);
            }
          }
        }
      }

      if (deletedTaskIds.length > 0 || completionUpdates.size > 0) {
        setTasks(prev =>
          prev
            .filter(t => !deletedTaskIds.includes(t.id))
            .map(t => (completionUpdates.has(t.id) ? { ...t, isCompleted: completionUpdates.get(t.id)! } : t))
        );
      }
    } catch (err) {
      console.error('Task Sync Error', err);
    }
  };

  const hasEventOnDate = (day: number) => {
    const year = currentMonth.getFullYear();
    const month = String(currentMonth.getMonth() + 1).padStart(2, '0');
    const dayStr = String(day).padStart(2, '0');
    const dateStr = `${year}-${month}-${dayStr}`;
    return {
      hasEvent: combinedEvents.some(e => e.date === dateStr),
      hasTask: tasks.some(t => t.dueDate && t.dueDate.startsWith(dateStr)),
    };
  };

  const confirmDelete = async () => {
    if (!eventToDelete) return;
    const idToDelete = eventToDelete;
    const localEvent = allEvents.find(e => e.id === idToDelete);
    const previousEvents = allEvents;

    setIsDeleting(true);
    setAllEvents(prev => prev.filter(e => e.id !== idToDelete));
    setEventToDelete(null);

    try {
      let googleCalendarEventId = localEvent?.googleCalendarEventId;
      if (!googleCalendarEventId) {
        const { data: eventData } = await supabase
          .from('events')
          .select('google_calendar_event_id')
          .eq('id', idToDelete)
          .maybeSingle();
        googleCalendarEventId = eventData?.google_calendar_event_id || undefined;
      }

      const { data: deletedRows, error } = await supabase
        .from('events')
        .delete()
        .eq('id', idToDelete)
        .select('id');

      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error('Event could not be deleted (permission denied or already removed).');
      }

      if (googleCalendarEventId) {
        const { data: { session } } = await supabase.auth.getSession();
        const providerToken = session?.provider_token;
        if (providerToken) {
          try {
            await deleteCalendarEvent(googleCalendarEventId, providerToken);
          } catch (googleError: any) {
            console.error('Failed to delete from Google Calendar:', googleError);
            showNotice(`Event deleted here, but Google Calendar sync failed: ${googleError.message}`);
          }
        } else {
          showNotice('Event deleted here. Re-login with Google to sync deletion to Calendar.');
        }
      }
    } catch (error: any) {
      console.error('Failed to delete event:', error);
      setAllEvents(previousEvents);
      showNotice(`Failed to delete event: ${error.message}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const confirmTaskDelete = async (taskId: string) => {
    if (!taskId) return;
    if (!window.confirm('Delete this task?')) return;

    const localTask = tasks.find(t => t.id === taskId);
    const previousTasks = tasks;

    // Optimistic removal so UI feels instant
    setTasks(prev => prev.filter(t => t.id !== taskId));

    try {
      let googleTaskId = localTask?.googleTaskId;
      let googleCalendarEventId = localTask?.googleCalendarEventId;

      if (!googleTaskId && !googleCalendarEventId) {
        const { data: taskData } = await supabase
          .from('tasks')
          .select('google_task_id, google_calendar_event_id')
          .eq('id', taskId)
          .maybeSingle();
        googleTaskId = taskData?.google_task_id || undefined;
        googleCalendarEventId = taskData?.google_calendar_event_id || undefined;
      }

      const { data: deletedRows, error } = await supabase
        .from('tasks')
        .delete()
        .eq('id', taskId)
        .select('id');

      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error('Task could not be deleted (permission denied or already removed).');
      }

      // Sync deletion to both Google Tasks & Google Calendar in parallel
      if (googleTaskId || googleCalendarEventId) {
        const { data: { session } } = await supabase.auth.getSession();
        const providerToken = session?.provider_token;
        if (providerToken) {
          const ops: Promise<any>[] = [];
          if (googleTaskId) ops.push(deleteGoogleTask(googleTaskId, providerToken));
          if (googleCalendarEventId) ops.push(deleteCalendarEvent(googleCalendarEventId, providerToken));
          const results = await Promise.allSettled(ops);
          const failures = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
          if (failures.length > 0) {
            console.error('Google sync deletion errors:', failures);
            showNotice('Task deleted here, but one Google sync call failed. Try re-logging in.');
          }
        } else {
          showNotice('Task deleted here. Re-login with Google to sync deletion to Calendar.');
        }
      }
    } catch (error: any) {
      console.error('Failed to delete task:', error);
      setTasks(previousTasks);
      showNotice(`Failed to delete task: ${error.message}`);
    }
  };

  const formatTime = (timeStr: string) => {
    if (!timeStr) return '';
    const [hours, minutes] = timeStr.split(':');
    const h = parseInt(hours, 10);
    return `${h % 12 || 12}:${minutes || '00'} ${h >= 12 ? 'PM' : 'AM'}`;
  };

  const dateHasActivity = (d: Date) => {
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return {
      hasEvent: combinedEvents.some(e => toLocalDateKey(e.date) === dateStr),
      hasTask: tasks.some(t => toLocalDateKey(t.dueDate) === dateStr),
    };
  };

  const taskProgress = stats.totalTasks > 0 ? Math.round((stats.completedTasks / stats.totalTasks) * 100) : 0;

  const renderCompactTicketStub = (event: Event, idx: number) => {
    const dp = getDateParts(event.date);
    const stubBg = idx % 3 === 0 ? 'bg-neo-cobalt' : idx % 3 === 1 ? 'bg-neo-lime' : 'bg-neo-coral';
    const pillBg = idx % 2 === 0 ? 'bg-neo-lime' : 'bg-neo-coral';

    return (
      <div
        key={event.id}
        className="m-card m-card-interactive rounded-2xl flex items-stretch overflow-hidden"
      >
        {/* Left Colored Date Stub */}
        <div className="p-3 pr-0 flex items-center shrink-0">
          <div className={`${stubBg} border-2 border-[#111111] shadow-[2px_2px_0_#111111] rounded-xl w-14 py-2 flex flex-col items-center justify-center`}>
            <span className="text-[10px] font-black leading-none tracking-wider opacity-90">{dp.dow}</span>
            <span className="text-xl font-black leading-tight tabular-nums">{dp.day}</span>
            <span className="text-[10px] font-black leading-none tracking-wider opacity-90">{dp.month}</span>
          </div>
        </div>

        {/* Center Info */}
        <div className="flex-1 min-w-0 p-3 flex flex-col justify-center gap-1">
          <h3 className="text-sm font-black uppercase tracking-tight text-m-ink truncate">{event.title}</h3>
          <p className="text-xs font-semibold text-m-ink-3 truncate tabular-nums">
            {formatTime(event.time)} · {event.location}
          </p>
          <div className="flex items-center gap-2 mt-0.5">
            <span className={`${pillBg} border-2 border-[#111111] rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider`}>
              {event.category || 'EVENT READY'}
            </span>
          </div>
        </div>

        {/* Right Vertical Perforation + Barcode */}
        <div className="ticket-perf-v w-12 shrink-0 flex items-center justify-center px-2 py-3 bg-m-surface">
          <div className="barcode-v w-6 h-full rounded-[1px] opacity-85" />
        </div>
      </div>
    );
  };

  return (
    <div className="pb-28 relative max-w-4xl mx-auto w-full min-h-screen text-m-ink">
      {/* Non-blocking sync / delete notice toast */}
      {syncNotice && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] max-w-sm w-[calc(100%-2rem)] m-card rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 bg-neo-coral text-white border-2 border-[#111111] shadow-[3px_3px_0_#111111] animate-pop-in">
          <span className="material-symbols-outlined text-[18px] shrink-0">sync_problem</span>
          <p className="text-xs font-bold leading-snug flex-1">{syncNotice}</p>
          <button
            onClick={() => setSyncNotice(null)}
            className="text-white/85 hover:text-white shrink-0"
            aria-label="Dismiss notice"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {/* Delete Modal */}
      {eventToDelete && (
        <div className="m-backdrop z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="m-sheet rounded-2xl p-6 w-full max-w-sm animate-pop-in">
            <div className="flex flex-col items-center text-center gap-3.5">
              <div className="size-11 rounded-xl bg-neo-coral border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center">
                <span className="material-symbols-outlined text-[22px]">delete</span>
              </div>
              <div>
                <h3 className="text-base font-black uppercase text-m-ink">Delete Event?</h3>
                <p className="text-sm text-m-ink-3 mt-1 font-medium">This action cannot be undone.</p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 w-full mt-2">
                <button onClick={() => setEventToDelete(null)} disabled={isDeleting} className="m-btn-secondary w-full py-2.5 rounded-xl font-black uppercase text-xs">
                  Cancel
                </button>
                <button onClick={confirmDelete} disabled={isDeleting} className="w-full py-2.5 rounded-xl font-black uppercase text-xs bg-neo-coral border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center gap-2">
                  {isDeleting && <span className="size-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Calendar Modal */}
      {isCalendarOpen && (
        <div
          className="m-backdrop z-[65] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setIsCalendarOpen(false)}
        >
          <div
            className="m-sheet rounded-2xl p-5 w-full max-w-sm animate-pop-in flex flex-col max-h-[82dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 mb-4 shrink-0">
              <h3 className="text-base font-black uppercase text-m-ink tracking-tight truncate">
                {currentMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
              </h3>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={viewPrevMonth}
                  aria-label="Previous month"
                  className="m-btn-icon !size-8"
                >
                  <span className="material-symbols-outlined text-[18px]">chevron_left</span>
                </button>
                <button
                  type="button"
                  onClick={viewNextMonth}
                  aria-label="Next month"
                  className="m-btn-icon !size-8"
                >
                  <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCalendarOpen(false)}
                  aria-label="Close calendar"
                  className="size-8 rounded-lg bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0 hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, idx) => (
                <div key={idx} className="text-[11px] font-black text-m-ink-3 py-1">{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 place-items-center shrink-0">
              {Array.from({ length: getDaysInMonth(currentMonth).firstDay }).map((_, i) => <div key={`empty-${i}`} className="size-9" />)}
              {Array.from({ length: getDaysInMonth(currentMonth).days }).map((_, i) => {
                const day = i + 1;
                const year = currentMonth.getFullYear();
                const month = String(currentMonth.getMonth() + 1).padStart(2, '0');
                const dayStr = String(day).padStart(2, '0');
                const dateStr = `${year}-${month}-${dayStr}`;
                const isToday = day === today.getDate() && currentMonth.getMonth() === today.getMonth() && currentMonth.getFullYear() === today.getFullYear();
                const isSelected = selectedDate === dateStr;
                const { hasEvent, hasTask } = hasEventOnDate(day);

                return (
                  <button
                    key={day}
                    onClick={() => setSelectedDate(dateStr)}
                    className={`size-9 flex flex-col items-center justify-center rounded-lg text-xs font-black relative transition-colors ${isSelected
                      ? 'bg-neo-cobalt text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111]'
                      : isToday
                        ? 'bg-neo-lime text-[#111111] border-2 border-[#111111]'
                        : 'text-m-ink-2 hover:bg-m-surface-2'
                      }`}
                  >
                    <span>{day}</span>
                    <div className="flex gap-0.5 absolute bottom-1">
                      {hasEvent && <div className="size-1 rounded-full bg-current" />}
                      {hasTask && <div className="size-1 rounded-full bg-[#FF5C39]" />}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-4 hairline-t overflow-y-auto min-h-[110px]">
              <h4 className="text-[11px] font-black text-m-ink-3 mb-2.5 uppercase tracking-widest">
                {selectedDate ? new Date(selectedDate).toLocaleDateString('default', { month: 'long', day: 'numeric' }) : 'Select a date'}
              </h4>
              {selectedDate ? (
                (() => {
                  const dayEvents = combinedEvents.filter(e => toLocalDateKey(e.date) === selectedDate);
                  const dayTasks = tasks.filter(t => toLocalDateKey(t.dueDate) === selectedDate);
                  if (dayEvents.length === 0 && dayTasks.length === 0) return <p className="text-center text-m-ink-3 py-6 text-sm font-semibold">No plans on this date.</p>;
                  return (
                    <div className="space-y-2">
                      {dayEvents.map(event => (
                        <div key={event.id} className="m-card-subtle flex items-center gap-3 p-2.5 rounded-xl">
                          <img src={event.imageUrl} alt="" className="size-11 rounded-lg object-cover border-2 border-[#111111]" />
                          <div className="flex-1 min-w-0">
                            <h5 className="font-black text-xs uppercase text-m-ink truncate">{event.title}</h5>
                            <p className="text-xs font-semibold text-m-ink-3">{formatTime(event.time)} · {event.location}</p>
                          </div>
                        </div>
                      ))}
                      {dayTasks.map(task => (
                        <div key={task.id} className="m-card-subtle flex items-center gap-3 p-2.5 rounded-xl">
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              const next = !task.isCompleted;
                              const updated = { ...task, isCompleted: next };
                              handleTaskUpdate(updated);
                              const { error } = await supabase
                                .from('tasks')
                                .update({ is_completed: next })
                                .eq('id', task.id);
                              if (error) {
                                console.error('Failed to toggle task in calendar:', error);
                                setTasks(prev => prev.map(t => (t.id === task.id ? task : t)));
                                showNotice(`Could not update task: ${error.message}`);
                              }
                            }}
                            aria-pressed={task.isCompleted}
                            aria-label={task.isCompleted ? 'Mark as not done' : 'Mark as done'}
                            className={`size-6 shrink-0 rounded-md border-2 border-[#111111] shadow-[1.5px_1.5px_0_#111111] flex items-center justify-center cursor-pointer transition-colors ${task.isCompleted ? 'bg-neo-lime text-[#111111]' : 'bg-white hover:bg-neo-lime'}`}
                          >
                            {task.isCompleted && <span className="material-symbols-outlined text-[14px]">check</span>}
                          </button>
                          <div className="flex-1 min-w-0">
                            <h5 className={`text-xs font-black uppercase truncate ${task.isCompleted ? 'text-m-ink-3 line-through' : 'text-m-ink'}`}>{task.title}</h5>
                            <p className="text-[11px] font-bold text-m-ink-3">Task</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()
              ) : <p className="text-center text-m-ink-3 py-6 text-sm">Click a date to see its schedule.</p>}
            </div>
          </div>
        </div>
      )}

      {/* Top Bar */}
      <header className="sticky top-0 z-30 m-header px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          {/* Left: EventSync Logo */}
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="EventSync"
              className="size-9 rounded-xl border-2 border-[#111111] shadow-[2px_2px_0_#111111] shrink-0"
            />
            <span className="text-base font-black uppercase tracking-tight text-m-ink">EventSync</span>
          </div>

          {/* Right: Theme & Notifications */}
          <div className="flex items-center gap-2 relative">
            <button onClick={toggleTheme} title={theme === 'light' ? 'Dark Mode' : 'Light Mode'} className="m-btn-icon">
              <span className="material-symbols-outlined text-[18px]">{theme === 'light' ? 'dark_mode' : 'light_mode'}</span>
            </button>
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              aria-label="Notifications"
              className={`m-btn-icon relative ${showNotifications ? '!bg-neo-lime !text-[#111111]' : ''}`}
            >
              <span className="material-symbols-outlined text-[18px]">notifications</span>
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 size-2.5 bg-neo-coral border border-[#111111] rounded-full" />
              )}
            </button>
            <NotificationCenter
              isOpen={showNotifications}
              onClose={() => setShowNotifications(false)}
              onChanged={fetchUnreadNotifications}
            />
          </div>
        </div>
      </header>

      <div className="px-4 pt-4 space-y-5">
        {/* Search Input */}
        <div className="relative">
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-m-ink-3 pointer-events-none">
            <span className="material-symbols-outlined text-[19px]">search</span>
          </span>
          <input
            className="m-input w-full h-11 pl-10 pr-9 rounded-xl text-sm font-bold outline-none"
            placeholder="SEARCH EVENTS, VENUES..."
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-m-ink-3 hover:text-m-ink">
              <span className="material-symbols-outlined text-[17px]">close</span>
            </button>
          )}
        </div>

        {/* ===================================================== */}
        {/* FEATURED PASSES (TOP — MATCHES REFERENCE TICKET STUB) */}
        {/* ===================================================== */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-xs font-black uppercase tracking-widest text-m-ink flex items-center gap-2">
              <span className="size-2.5 rounded-full bg-neo-coral border border-[#111111]" />
              Featured
            </h2>
            <button
              onClick={() => setShowAllFeatured(!showAllFeatured)}
              className="text-[11px] font-black uppercase tracking-wider text-m-ink hover:underline flex items-center gap-0.5"
            >
              {showAllFeatured ? 'Show Less' : 'See All'}
              <span className="material-symbols-outlined text-[15px]">{showAllFeatured ? 'expand_less' : 'chevron_right'}</span>
            </button>
          </div>

          {featuredEvents.length === 0 ? (
            <div className="m-card rounded-2xl p-8 text-center">
              <p className="text-sm font-black uppercase text-m-ink">No featured passes yet</p>
              <p className="text-xs font-semibold text-m-ink-3 mt-1">Tap the + button below to create your first event.</p>
            </div>
          ) : (
            <div
              className={
                showAllFeatured
                  ? 'grid grid-cols-1 sm:grid-cols-2 gap-4'
                  : 'flex overflow-x-auto hide-scrollbar gap-4 pb-2 pr-2 snap-x snap-mandatory overscroll-x-contain'
              }
              style={showAllFeatured ? undefined : { WebkitOverflowScrolling: 'touch' }}
            >
              {featuredEvents.map((event, idx) => {
                const dp = getDateParts(event.date);
                const accentBg = idx % 3 === 0 ? 'bg-neo-coral' : idx % 3 === 1 ? 'bg-neo-cobalt' : 'bg-neo-lime';
                const pillBg = idx % 2 === 0 ? 'bg-neo-lime' : 'bg-neo-coral';
                const now = new Date();
                const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                const eventKey = toLocalDateKey(event.date);
                const completed = isEventCompleted(event);
                const statusTag = completed
                  ? { label: 'HOSTED', cls: 'bg-m-surface text-m-ink' }
                  : eventKey === todayKey
                    ? { label: 'TODAY', cls: 'bg-neo-coral text-white' }
                    : { label: 'UPCOMING', cls: 'bg-neo-cobalt text-white' };

                return (
                  <div
                    key={event.id}
                    onClick={() => setSelectedEventDetail(event)}
                    className={`m-card m-card-interactive snap-start shrink-0 rounded-2xl overflow-hidden flex flex-col h-[270px] will-change-transform cursor-pointer ${showAllFeatured ? 'w-full' : 'w-[88%] sm:w-[360px]'
                      }`}
                    style={{ transform: 'translateZ(0)' }}
                  >
                    {/* Full-Image Ticket Face (real <img> pre-decodes off-screen cards for smooth swipe) */}
                    <div className="relative flex-1 min-h-0 flex flex-col justify-between p-3.5 overflow-hidden bg-black">
                      <img
                        src={event.imageUrl}
                        alt={event.title}
                        loading="eager"
                        decoding="async"
                        fetchPriority={idx === 0 ? 'high' : 'auto'}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/45" />

                      {/* Top Row: Category + Status Tag + Pass Code + Controls */}
                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <span className={`${statusTag.cls} border-2 border-[#111111] shadow-[2px_2px_0_#111111] rounded-lg px-2 py-0.5 text-[10px] font-black uppercase tracking-wider shrink-0`}>
                            {statusTag.label}
                          </span>
                          <span className={`${pillBg} border-2 border-[#111111] shadow-[2px_2px_0_#111111] rounded-lg px-2 py-0.5 text-[10px] font-black uppercase tracking-wider shrink-0 max-w-[130px] truncate`}>
                            {event.category || 'FEATURED'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <ReminderButton eventId={event.id} googleEventId={event.googleCalendarEventId} className="scale-90" />
                        </div>
                      </div>

                      {/* Bottom Row: Date Stub + Event Title & Location */}
                      <div className="relative z-10 flex items-end gap-3 text-white">
                        <div className={`${accentBg} border-2 border-[#111111] shadow-[3px_3px_0_#111111] rounded-xl w-14 py-2 px-1 flex flex-col items-center justify-center shrink-0`}>
                          <span className="text-[9px] font-black tracking-wider leading-none">{dp.dow}</span>
                          <span className="text-2xl font-black leading-none my-0.5 tabular-nums">{dp.day}</span>
                          <span className="text-[9px] font-black tracking-wider leading-none">{dp.month}</span>
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5 pb-0.5">
                          <h3 className="text-lg font-black uppercase leading-tight tracking-tight text-white line-clamp-2 drop-shadow-sm">
                            {event.title}
                          </h3>
                          <p className="text-xs font-bold text-white/90 truncate flex items-center gap-1 tabular-nums">
                            {(() => {
                              const meta = getEventMetaTimeOrDays(event, formatTime);
                              return (
                                <>
                                  <span className="material-symbols-outlined text-[13px]">{meta.icon}</span>
                                  {meta.label} · {event.venue || event.location}
                                </>
                              );
                            })()}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Perforation Divider + Bottom Barcode Stub */}
                    <div className="ticket-perf shrink-0 px-4 py-2.5 flex items-center justify-between gap-2.5 bg-m-surface">
                      <div className="barcode-h h-7 w-24 sm:w-28 shrink-0 rounded-[1px] opacity-90" />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onSyncPhotos) onSyncPhotos(event.id);
                          else onNavigate('gallery');
                        }}
                        className="bg-neo-cobalt border-2 border-[#111111] shadow-[2px_2px_0_#111111] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-transform rounded-lg px-3 py-1.5 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shrink-0"
                      >
                        <span>Sync Photos</span>
                        <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ===================================================== */}
        {/* QUICK ACTIONS (BOLD PATTERNED BG: COBALT/LIME/CORAL)  */}
        {/* ===================================================== */}
        {!showAllFeatured && (
          <section className="grid grid-cols-3 gap-3">
            <button
              onClick={() => setIsCalendarOpen(true)}
              className="neo-pattern-grid border-2 border-[#111111] shadow-[4px_4px_0_#111111] hover:translate-x-[-2px] hover:translate-y-[-2px] hover:shadow-[6px_6px_0_#111111] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all rounded-2xl py-4 px-2 flex flex-col items-center gap-1.5"
            >
              <span className="size-10 rounded-xl bg-white/20 border-2 border-white/50 flex items-center justify-center">
                <span className="material-symbols-outlined text-[22px]">calendar_month</span>
              </span>
              <span className="text-[11px] font-black uppercase tracking-wider">Calendar</span>
            </button>

            <button
              onClick={() => setShowTicketsModal(true)}
              className="neo-pattern-stripes border-2 border-[#111111] shadow-[4px_4px_0_#111111] hover:translate-x-[-2px] hover:translate-y-[-2px] hover:shadow-[6px_6px_0_#111111] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all rounded-2xl py-4 px-2 flex flex-col items-center gap-1.5"
            >
              <span className="size-10 rounded-xl bg-white/75 border-2 border-[#111111] flex items-center justify-center">
                <span className="material-symbols-outlined text-[22px]">confirmation_number</span>
              </span>
              <span className="text-[11px] font-black uppercase tracking-wider">Tickets</span>
            </button>

            <button
              onClick={() => setShowInvitesModal(true)}
              className="neo-pattern-dots border-2 border-[#111111] shadow-[4px_4px_0_#111111] hover:translate-x-[-2px] hover:translate-y-[-2px] hover:shadow-[6px_6px_0_#111111] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all rounded-2xl py-4 px-2 flex flex-col items-center gap-1.5"
            >
              <span className="size-10 rounded-xl bg-black/20 border-2 border-white/50 flex items-center justify-center">
                <span className="material-symbols-outlined text-[22px]">groups</span>
              </span>
              <span className="text-[11px] font-black uppercase tracking-wider">Invites</span>
            </button>
          </section>
        )}

        {/* Brutalist Stats Strip (Clickable Filters) */}
        {!showAllFeatured && (
          <section className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setActiveFilter(prev => prev === 'this_week' ? 'all' : 'this_week')}
              className={`rounded-2xl p-3 text-left border-2 border-[#111111] cursor-pointer ${
                activeFilter === 'this_week'
                  ? 'bg-neo-cobalt text-white -translate-y-0.5 shadow-[5px_5px_0_#111111]'
                  : 'm-card hover:-translate-y-0.5'
              }`}
            >
              <p className={`text-[10px] font-black uppercase tracking-widest ${activeFilter === 'this_week' ? 'text-white/90' : 'text-[#3B82F6]'}`}>This Week</p>
              <p className={`text-2xl font-black tabular-nums mt-0.5 leading-none ${activeFilter === 'this_week' ? 'text-white' : 'text-m-ink'}`}>{thisWeekEvents.length + thisWeekTasks.length}</p>
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter(prev => prev === 'pending' ? 'all' : 'pending')}
              className={`rounded-2xl p-3 text-left border-2 border-[#111111] cursor-pointer ${
                activeFilter === 'pending'
                  ? 'bg-neo-coral text-white -translate-y-0.5 shadow-[5px_5px_0_#111111]'
                  : 'm-card hover:-translate-y-0.5'
              }`}
            >
              <p className={`text-[10px] font-black uppercase tracking-widest ${activeFilter === 'pending' ? 'text-white/90' : 'text-[#FF5C39]'}`}>Pending</p>
              <p className={`text-2xl font-black tabular-nums mt-0.5 leading-none ${activeFilter === 'pending' ? 'text-white' : 'text-m-ink'}`}>{stats.pendingTasks}</p>
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter(prev => prev === 'done' ? 'all' : 'done')}
              className={`rounded-2xl p-3 text-left border-2 border-[#111111] cursor-pointer ${
                activeFilter === 'done'
                  ? 'bg-neo-lime text-[#111111] -translate-y-0.5 shadow-[5px_5px_0_#111111]'
                  : 'm-card hover:-translate-y-0.5'
              }`}
            >
              <p className={`text-[10px] font-black uppercase tracking-widest ${activeFilter === 'done' ? 'text-[#111111]/85' : 'text-emerald-600'}`}>Done</p>
              <p className={`text-2xl font-black tabular-nums mt-0.5 leading-none ${activeFilter === 'done' ? 'text-[#111111]' : 'text-m-ink'}`}>{stats.completedTasks}</p>
            </button>
          </section>
        )}

        {/* Date Strip */}
        {!showAllFeatured && (
          <div ref={dateScrollerRef} className="flex gap-2 overflow-x-auto hide-scrollbar snap-x py-1">
            {dateScrollerDates.map((d, i) => {
              const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
              const isSelected = selectedDate === dateStr && activeFilter === 'date';
              const isToday = d.toDateString() === new Date().toDateString();
              const { hasEvent, hasTask } = dateHasActivity(d);
              const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

              return (
                <button
                  key={i}
                  onClick={() => {
                    if (selectedDate === dateStr && activeFilter === 'date') {
                      setActiveFilter('all');
                    } else {
                      setSelectedDate(dateStr);
                      setActiveFilter('date');
                    }
                  }}
                  className={`snap-center shrink-0 flex flex-col items-center gap-1 px-3 py-2 rounded-xl min-w-[54px] border-2 border-[#111111] transition-all cursor-pointer ${isSelected
                    ? 'bg-neo-cobalt text-white shadow-[3px_3px_0_#111111] -translate-y-0.5'
                    : isToday
                      ? 'bg-neo-lime text-[#111111] shadow-[2px_2px_0_#111111]'
                      : 'bg-m-surface shadow-[2px_2px_0_#111111] text-m-ink'
                    }`}
                >
                  <span className="text-[10px] font-black tracking-wider opacity-85">{dayNames[d.getDay()]}</span>
                  <span className="text-base font-black tabular-nums leading-none">{d.getDate()}</span>
                  <div className="flex gap-1 h-1 items-center mt-0.5">
                    {hasEvent && <div className="size-1 rounded-full bg-current" />}
                    {hasTask && <div className="size-1 rounded-full bg-[#FF5C39]" />}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Filtered Schedule / Tasks Section */}
        {!showAllFeatured && (
          <section className="space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-xs font-black uppercase tracking-widest text-m-ink flex items-center gap-2">
                <span className={`size-2.5 rounded-full border border-[#111111] ${
                  activeFilter === 'this_week' ? 'bg-neo-cobalt'
                    : activeFilter === 'pending' ? 'bg-neo-coral'
                    : activeFilter === 'done' ? 'bg-neo-lime'
                    : activeFilter === 'date' ? 'bg-neo-cobalt'
                    : 'bg-neo-lime'
                }`} />
                {activeFilter === 'this_week' && `This Week (${thisWeekEvents.length + thisWeekTasks.length})`}
                {activeFilter === 'pending' && `Pending Tasks (${stats.pendingTasks})`}
                {activeFilter === 'done' && `Completed Tasks (${stats.completedTasks})`}
                {activeFilter === 'date' && `${formatSelectedDateLabel(selectedDate)} (${selectedDateEvents.length + selectedDateTasks.length})`}
                {activeFilter === 'all' && 'Tasks'}
              </h3>
              {activeFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setActiveFilter('all')}
                  className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border-2 border-[#111111] bg-m-surface text-m-ink hover:bg-neo-lime hover:text-[#111111] transition-colors"
                >
                  Show All
                </button>
              ) : (
                <button onClick={() => onNavigate('dashboard')} className="text-[11px] font-black uppercase tracking-wider text-m-ink hover:underline">
                  View All
                </button>
              )}
            </div>

            {activeFilter === 'all' && stats.totalTasks > 0 && (
              <div className="m-card rounded-2xl p-3.5 flex items-center gap-3.5">
                <div className="size-11 rounded-xl bg-neo-lime border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0">
                  <span className="text-sm font-black tabular-nums">{taskProgress}%</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-black uppercase tracking-wider text-m-ink tabular-nums">
                    {stats.completedTasks} / {stats.totalTasks} Tasks Completed
                  </p>
                  <div className="w-full h-2.5 bg-m-surface-2 border-2 border-[#111111] rounded-full overflow-hidden mt-1.5">
                    <div className="h-full bg-neo-cobalt transition-all duration-500" style={{ width: `${taskProgress}%` }} />
                  </div>
                </div>
              </div>
            )}

            {/* This Week Events + Tasks View */}
            {activeFilter === 'this_week' && (
              <div className="space-y-3">
                {thisWeekEvents.length === 0 && thisWeekTasks.length === 0 ? (
                  <div className="m-card rounded-2xl p-6 text-center">
                    <p className="text-sm font-black uppercase text-m-ink">Nothing This Week</p>
                    <p className="text-xs font-semibold text-m-ink-3 mt-0.5">No events or tasks scheduled in the next 7 days.</p>
                  </div>
                ) : (
                  <>
                    {thisWeekEvents.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10px] font-black uppercase tracking-widest text-m-ink-3 px-0.5">
                          Events ({thisWeekEvents.length})
                        </p>
                        {thisWeekEvents.map((event, idx) => renderCompactTicketStub(event, idx))}
                      </div>
                    )}
                    {thisWeekTasks.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10px] font-black uppercase tracking-widest text-m-ink-3 px-0.5">
                          Tasks ({thisWeekTasks.length})
                        </p>
                        {thisWeekTasks.map(task => (
                          <TaskItem key={task.id} task={task} onUpdate={handleTaskUpdate} onDelete={confirmTaskDelete} />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Selected Date Events + Tasks View */}
            {activeFilter === 'date' && (
              <div className="space-y-3">
                {selectedDateEvents.length === 0 && selectedDateTasks.length === 0 ? (
                  <div className="m-card rounded-2xl p-6 text-center">
                    <p className="text-sm font-black uppercase text-m-ink">Nothing Scheduled</p>
                    <p className="text-xs font-semibold text-m-ink-3 mt-0.5">
                      No events or tasks on {formatSelectedDateLabel(selectedDate)}.
                    </p>
                  </div>
                ) : (
                  <>
                    {selectedDateEvents.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10px] font-black uppercase tracking-widest text-m-ink-3 px-0.5">
                          Events ({selectedDateEvents.length})
                        </p>
                        {selectedDateEvents.map((event, idx) => renderCompactTicketStub(event, idx))}
                      </div>
                    )}
                    {selectedDateTasks.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10px] font-black uppercase tracking-widest text-m-ink-3 px-0.5">
                          Tasks ({selectedDateTasks.length})
                        </p>
                        {selectedDateTasks.map(task => (
                          <TaskItem key={task.id} task={task} onUpdate={handleTaskUpdate} onDelete={confirmTaskDelete} />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Pending Tasks View */}
            {activeFilter === 'pending' && (
              <div className="flex flex-col gap-2.5">
                {tasks.filter(t => !t.isCompleted).length === 0 ? (
                  <div className="m-card rounded-2xl p-6 text-center">
                    <p className="text-sm font-black uppercase text-m-ink">All Caught Up!</p>
                    <p className="text-xs font-semibold text-m-ink-3 mt-0.5">No pending tasks remaining.</p>
                  </div>
                ) : (
                  tasks.filter(t => !t.isCompleted).map(task => (
                    <TaskItem key={task.id} task={task} onUpdate={handleTaskUpdate} onDelete={confirmTaskDelete} />
                  ))
                )}
              </div>
            )}

            {/* Completed Tasks View */}
            {activeFilter === 'done' && (
              <div className="flex flex-col gap-2.5">
                {tasks.filter(t => t.isCompleted).length === 0 ? (
                  <div className="m-card rounded-2xl p-6 text-center">
                    <p className="text-sm font-black uppercase text-m-ink">No Completed Tasks Yet</p>
                    <p className="text-xs font-semibold text-m-ink-3 mt-0.5">Check off a task to see it here.</p>
                  </div>
                ) : (
                  tasks.filter(t => t.isCompleted).map(task => (
                    <TaskItem key={task.id} task={task} onUpdate={handleTaskUpdate} onDelete={confirmTaskDelete} />
                  ))
                )}
              </div>
            )}

            {/* Default All View */}
            {activeFilter === 'all' && (
              <div className="flex flex-col gap-2.5">
                {tasks.filter(t => !t.isCompleted).length === 0 ? (
                  <div className="m-card rounded-2xl p-6 text-center">
                    <p className="text-sm font-black uppercase text-m-ink">All Caught Up!</p>
                    <p className="text-xs font-semibold text-m-ink-3 mt-0.5">No pending tasks remaining.</p>
                  </div>
                ) : (
                  tasks.filter(t => !t.isCompleted).slice(0, 4).map(task => (
                    <TaskItem key={task.id} task={task} onUpdate={handleTaskUpdate} onDelete={confirmTaskDelete} />
                  ))
                )}
              </div>
            )}
          </section>
        )}

        {/* More Events (Compact Ticket Stubs) */}
        {!showAllFeatured && recommendedEvents.length > 0 && (
          <section className="pt-2 space-y-3 pb-6">
            <h3 className="text-xs font-black uppercase tracking-widest text-m-ink px-0.5">More Passes</h3>
            <div className="space-y-3">
              {recommendedEvents.map((event, idx) => renderCompactTicketStub(event, idx + 1))}
            </div>
          </section>
        )}
      </div>

      {/* Featured Event Details Modal */}
      {selectedEventDetail && (() => {
        const dp = getDateParts(selectedEventDetail.date);
        const now = new Date();
        const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const eventKey = toLocalDateKey(selectedEventDetail.date);
        const completed = isEventCompleted(selectedEventDetail);
        const statusTag = completed
          ? { label: 'HOSTED', cls: 'bg-m-surface text-m-ink' }
          : eventKey === todayKey
            ? { label: 'TODAY', cls: 'bg-neo-coral text-white' }
            : { label: 'UPCOMING', cls: 'bg-neo-cobalt text-white' };

        return createPortal(
          <div
            data-theme={theme}
            className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6 animate-fade-in"
            onClick={() => setSelectedEventDetail(null)}
          >
            <div
              className="m-sheet w-full max-w-[400px] sm:max-w-md rounded-3xl overflow-hidden max-h-[82svh] sm:max-h-[86vh] flex flex-col animate-pop-in"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Cover Header */}
              <div className="relative h-40 sm:h-48 bg-black shrink-0 overflow-hidden">
                <img
                  src={selectedEventDetail.imageUrl}
                  alt={selectedEventDetail.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/30" />

                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`${statusTag.cls} border-2 border-[#111111] shadow-[2px_2px_0_#111111] rounded-lg px-2 py-0.5 text-[10px] font-black uppercase tracking-wider shrink-0`}>
                      {statusTag.label}
                    </span>
                    <span className="bg-neo-lime text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111] rounded-lg px-2 py-0.5 text-[10px] font-black uppercase tracking-wider truncate">
                      {selectedEventDetail.category || 'EVENT'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEventDetail(null)}
                    aria-label="Close event details"
                    className="size-8 rounded-lg bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                  </button>
                </div>

                <div className="absolute bottom-3 left-3 right-3 flex items-end gap-2.5 text-white">
                  <div className="bg-neo-cobalt border-2 border-[#111111] shadow-[3px_3px_0_#111111] rounded-xl w-13 py-1.5 px-1 flex flex-col items-center justify-center shrink-0">
                    <span className="text-[9px] font-black tracking-wider leading-none">{dp.dow}</span>
                    <span className="text-xl font-black leading-none my-0.5 tabular-nums">{dp.day}</span>
                    <span className="text-[9px] font-black tracking-wider leading-none">{dp.month}</span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-black uppercase leading-tight tracking-tight line-clamp-2 flex-1">
                    {selectedEventDetail.title}
                  </h2>
                </div>
              </div>

              {/* Scrollable Details Body */}
              <div className="flex-1 min-h-0 overflow-y-auto bg-m-surface border-t-2 border-m-line p-4 sm:p-5 space-y-3.5">
                <div className="space-y-2.5">
                  <div className="flex items-start gap-3">
                    <span className="size-9 rounded-xl bg-neo-lime text-[#111111] border-2 border-[#111111] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]">schedule</span>
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-widest text-m-ink-3">Date &amp; Time</p>
                      <p className="text-sm font-black text-m-ink tabular-nums">
                        {formatSelectedDateLabel(selectedEventDetail.date)}
                        {selectedEventDetail.endDate && selectedEventDetail.endDate !== selectedEventDetail.date
                          ? ` – ${formatSelectedDateLabel(selectedEventDetail.endDate)}`
                          : ''}
                        {` · ${getEventMetaTimeOrDays(selectedEventDetail, formatTime).label}`}
                      </p>
                    </div>
                  </div>

                  {selectedEventDetail.venue && (
                    <div className="flex items-start gap-3">
                      <span className="size-9 rounded-xl bg-neo-coral text-white border-2 border-[#111111] flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[18px]">apartment</span>
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-widest text-m-ink-3">Venue</p>
                        <p className="text-sm font-black text-m-ink break-words">{selectedEventDetail.venue}</p>
                      </div>
                    </div>
                  )}

                  {selectedEventDetail.location && (() => {
                    const rawLoc = selectedEventDetail.location.trim();
                    const isUrl = /^https?:\/\//i.test(rawLoc) || /^(maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\.|www\.google\.[a-z.]+\/maps|google\.[a-z.]+\/maps)/i.test(rawLoc);
                    const normalizedUrl = /^https?:\/\//i.test(rawLoc) ? rawLoc : `https://${rawLoc}`;
                    const queryText = [selectedEventDetail.venue?.trim(), isUrl ? '' : rawLoc].filter(Boolean).join(', ');
                    const mapHref = isUrl
                      ? normalizedUrl
                      : selectedEventDetail.mapLink
                        ? (/^https?:\/\//i.test(selectedEventDetail.mapLink) ? selectedEventDetail.mapLink : `https://${selectedEventDetail.mapLink}`)
                        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryText || rawLoc)}`;
                    return (
                      <div className="flex items-start gap-3">
                        <span className="size-9 rounded-xl bg-neo-cobalt text-white border-2 border-[#111111] flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-[18px]">location_on</span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-black uppercase tracking-widest text-m-ink-3">Location</p>
                          <a
                            href={mapHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-sm font-black text-neo-cobalt hover:underline break-words"
                          >
                            <span>{isUrl ? 'Open in Maps' : rawLoc}</span>
                            <span className="material-symbols-outlined text-[15px] shrink-0">open_in_new</span>
                          </a>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {selectedEventDetail.description && (
                  <div className="pt-3 border-t-2 border-dashed border-m-line">
                    <p className="text-[10px] font-black uppercase tracking-widest text-m-ink-3 mb-1.5">About</p>
                    <p className="text-sm font-medium text-m-ink-2 leading-relaxed whitespace-pre-wrap break-words">
                      {selectedEventDetail.description}
                    </p>
                  </div>
                )}
              </div>

              {/* Pinned Footer Actions */}
              <div className="shrink-0 grid grid-cols-2 gap-2.5 p-3.5 sm:p-4 border-t-2 border-m-line bg-m-surface">
                <button
                  type="button"
                  onClick={() => setSelectedEventDetail(null)}
                  className="m-btn-secondary py-2.5 rounded-xl text-xs font-black uppercase"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const evId = selectedEventDetail.id;
                    setSelectedEventDetail(null);
                    if (onSyncPhotos) onSyncPhotos(evId);
                    else onNavigate('gallery');
                  }}
                  className="m-btn-primary py-2.5 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-1"
                >
                  <span>Sync Photos</span>
                  <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {showTicketsModal && <TicketsListModal onClose={() => setShowTicketsModal(false)} />}
      {showInvitesModal && <InvitesModal events={allEvents} onClose={() => setShowInvitesModal(false)} />}
    </div>
  );
};

export default HomeScreen;
