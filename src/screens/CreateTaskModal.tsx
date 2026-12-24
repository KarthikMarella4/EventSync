import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { insertGoogleTask } from '../lib/googleTasks';
import { createCalendarEvent } from '../lib/googleCalendar';
import { sendNotification } from '../lib/notifications';

interface CreateTaskModalProps {
  onClose: () => void;
  onTaskCreated?: () => void;
}

export const CreateTaskModal: React.FC<CreateTaskModalProps> = ({ onClose, onTaskCreated }) => {
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [timeHour, setTimeHour] = useState('12');
  const [timeMinute, setTimeMinute] = useState('00');
  const [timeAmPm, setTimeAmPm] = useState('PM');
  const [reminderOffset, setReminderOffset] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('eventsync_default_reminder');
      const parsed = saved !== null ? parseInt(saved, 10) : 15;
      return Number.isNaN(parsed) ? 15 : parsed;
    } catch {
      return 15;
    }
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  React.useEffect(() => {
    let hourInt = parseInt(timeHour, 10);
    if (timeAmPm === 'PM' && hourInt < 12) hourInt += 12;
    if (timeAmPm === 'AM' && hourInt === 12) hourInt = 0;
    setTime(`${hourInt.toString().padStart(2, '0')}:${timeMinute}`);
  }, [timeHour, timeMinute, timeAmPm]);

  const handleSubmit = async () => {
    if (!user) return alert('You must be logged in to create a task.');
    if (!title || !date || !time) return alert('Please fill in Title, Date and Time');

    setIsSubmitting(true);
    try {
      const dueDate = new Date(`${date}T${time}`).toISOString();
      const insertPromise = supabase.from('tasks').insert({
        user_id: user?.id, title, description, due_date: dueDate, is_completed: false,
        reminder_time: reminderOffset >= 0 ? new Date(new Date(dueDate).getTime() - reminderOffset * 60000).toISOString() : null
      }).select().single();
      const dbTimeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Database Request Timed Out (Check Connection)')), 10000));
      // @ts-ignore
      const { data: taskData, error } = await Promise.race([insertPromise, dbTimeoutPromise]);
      if (error) throw error;

      try {
        const { data: { session } } = await supabase.auth.getSession();
        const providerToken = session?.provider_token;
        if (providerToken) {
          const syncPromise = (async () => {
            const googleTaskId = await insertGoogleTask({ title, notes: description, due: dueDate }, providerToken);
            if (googleTaskId) await supabase.from('tasks').update({ google_task_id: googleTaskId }).eq('id', taskData.id);
            let googleCalendarEventId = null;
            try {
              const startDateTime = new Date(`${date}T${time}`);
              const endDateTime = new Date(startDateTime.getTime() + 30 * 60 * 1000);
              const reminders = reminderOffset >= 0 ? { useDefault: false, overrides: [{ method: 'popup', minutes: reminderOffset }] } : undefined;
              const googleEventId = await createCalendarEvent({
                title: `Task: ${title}`, description: description || '', location: '',
                startTime: startDateTime.toISOString(), endTime: endDateTime.toISOString(),
                // @ts-ignore
                reminders
              }, providerToken);
              googleCalendarEventId = googleEventId;
              if (googleCalendarEventId) await supabase.from('tasks').update({ google_calendar_event_id: googleCalendarEventId }).eq('id', taskData.id);
            } catch (e) { console.error('Cal sync error', e); }
            return { googleTaskId, googleCalendarEventId };
          })();
          const timeoutPromise = new Promise<{ googleTaskId: any; googleCalendarEventId: any }>((_, reject) => setTimeout(() => reject(new Error('Google Sync Timed Out')), 8000));
          await Promise.race([syncPromise, timeoutPromise]);
          alert('Task created & Synced!');
        }
      } catch (calError: any) {
        console.error('Google Tasks sync failed/timed out', calError);
      }

      if (Notification.permission === 'granted') {
        sendNotification('Task Created: ' + title, { body: `Due: ${date} at ${time}`, icon: '/pwa-192x192.png' });
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then(p => { if (p === 'granted') sendNotification('Task Created: ' + title, { body: `Due: ${date} at ${time}`, icon: '/pwa-192x192.png' }); });
      }
      if (onTaskCreated) onTaskCreated();
      onClose();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-m-surface text-m-ink overflow-hidden">
      <div className="px-5 py-4 border-b border-m-line flex items-center justify-between shrink-0">
        <button onClick={onClose} className="text-xs font-bold uppercase tracking-wider text-m-ink-3 hover:text-m-ink transition-colors">
          Cancel
        </button>
        <h2 className="text-sm font-bold uppercase tracking-widest text-m-ink">New Task</h2>
        <div className="w-12" />
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4 no-scrollbar">
        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">Task Title <span className="text-red-500">*</span></label>
          <input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Buy groceries" className="m-input w-full h-11 px-4 rounded-xl outline-none text-sm font-semibold" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">Due Date <span className="text-red-500">*</span></label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} className="m-input w-full h-11 px-4 rounded-xl outline-none text-sm font-semibold" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">
              Time <span className="text-red-500">*</span>
              <span className="text-m-ink font-black ml-1.5 tabular-nums">({timeHour}:{timeMinute.padStart(2, '0')} {timeAmPm})</span>
            </label>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 flex-1 min-w-0">
                <select
                  aria-label="Hour"
                  value={timeHour}
                  onChange={(e) => setTimeHour(e.target.value)}
                  className="m-input w-full h-11 px-2 rounded-xl text-sm font-black outline-none text-center tabular-nums cursor-pointer"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map(h => (
                    <option key={h} value={h.toString()}>{h.toString().padStart(2, '0')}</option>
                  ))}
                </select>
                <span className="font-black text-base text-m-ink shrink-0">:</span>
                <input
                  aria-label="Minute"
                  type="number"
                  min={0}
                  max={59}
                  value={timeMinute}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (isNaN(val)) setTimeMinute('');
                    else if (val > 59) setTimeMinute('59');
                    else if (val < 0) setTimeMinute('00');
                    else setTimeMinute(val.toString());
                  }}
                  onBlur={() => {
                    if (timeMinute === '' || isNaN(parseInt(timeMinute, 10))) setTimeMinute('00');
                    else setTimeMinute(parseInt(timeMinute, 10).toString().padStart(2, '0'));
                  }}
                  placeholder="00"
                  className="m-input w-full h-11 px-2 rounded-xl text-sm font-black outline-none text-center tabular-nums"
                />
              </div>

              <div className="grid grid-cols-2 p-1 rounded-xl border-2 border-[#111111] bg-m-surface-2 shadow-[2px_2px_0_#111111] shrink-0 h-11">
                {(['AM', 'PM'] as const).map(period => {
                  const active = timeAmPm === period;
                  return (
                    <button
                      key={period}
                      type="button"
                      onClick={() => setTimeAmPm(period)}
                      aria-pressed={active}
                      className={`px-2.5 rounded-lg text-xs font-black tracking-wider transition-all ${
                        active
                          ? period === 'AM'
                            ? 'bg-neo-lime text-[#111111] border border-[#111111]'
                            : 'bg-neo-cobalt text-white border border-[#111111]'
                          : 'text-m-ink-3 hover:text-m-ink'
                      }`}
                    >
                      {period}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">Remind Me</label>
          <select value={reminderOffset} onChange={(e) => setReminderOffset(parseInt(e.target.value))} className="m-input w-full h-11 px-4 rounded-xl outline-none text-sm font-medium appearance-none">
            <option value={-1}>None</option>
            <option value={0}>At time of event</option>
            <option value={15}>15 minutes before</option>
            <option value={30}>30 minutes before</option>
            <option value={60}>1 hour before</option>
            <option value={1440}>1 day before</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">Notes</label>
          <textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Add details..." className="m-input w-full p-4 rounded-xl outline-none text-sm min-h-[120px] resize-none" />
        </div>
      </div>

      <div className="p-4 border-t border-m-line bg-m-surface shrink-0">
        <button onClick={handleSubmit} disabled={isSubmitting} className="m-btn-primary w-full h-12 rounded-full font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-60">
          {isSubmitting ? <div className="size-4 border-2 border-current/30 border-t-current rounded-full animate-spin" /> : (<><span className="material-symbols-outlined text-[18px]">check</span>Create Task</>)}
        </button>
      </div>
    </div>
  );
};
