import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { createCalendarEvent } from '../lib/googleCalendar';
import { sendNotification } from '../lib/notifications';

interface CreateEventScreenProps {
  onClose: () => void;
  onEventCreated?: (date: string) => void;
  initialEvent?: any;
}

const CreateEventScreen: React.FC<CreateEventScreenProps> = ({ onClose, onEventCreated, initialEvent }) => {
  const { user } = useAuth();
  const [activeCategory, setActiveCategory] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);

  const [date, setDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [includeTime, setIncludeTime] = useState(false);
  const [time, setTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [venue, setVenue] = useState('');
  const [location, setLocation] = useState('');
  const [timeHour, setTimeHour] = useState('12');
  const [timeMinute, setTimeMinute] = useState('00');
  const [timeAmPm, setTimeAmPm] = useState<'AM' | 'PM'>('PM');
  const [endTimeHour, setEndTimeHour] = useState('1');
  const [endTimeMinute, setEndTimeMinute] = useState('00');
  const [endTimeAmPm, setEndTimeAmPm] = useState<'AM' | 'PM'>('PM');

  const to24Hour = (hourStr: string, minStr: string, period: 'AM' | 'PM') => {
    let hourInt = parseInt(hourStr, 10);
    if (period === 'PM' && hourInt < 12) hourInt += 12;
    if (period === 'AM' && hourInt === 12) hourInt = 0;
    const minPadded = (minStr === '' || isNaN(parseInt(minStr, 10)) ? '00' : parseInt(minStr, 10).toString().padStart(2, '0'));
    return `${hourInt.toString().padStart(2, '0')}:${minPadded}`;
  };

  React.useEffect(() => {
    if (initialEvent) {
      setTitle(initialEvent.title || '');
      setDescription(initialEvent.description || '');
      setActiveCategory(initialEvent.category || '');
      setDate(initialEvent.date || '');
      setEndDate(initialEvent.endDate || initialEvent.end_date || initialEvent.date || '');
      setVenue(initialEvent.venue || '');
      setLocation(initialEvent.location || '');
      setCoverImage(initialEvent.imageUrl || initialEvent.image_url || null);
      if (initialEvent.time) {
        setIncludeTime(true);
        const [h, m] = initialEvent.time.split(':');
        const hour = parseInt(h, 10);
        setTimeHour((hour % 12 || 12).toString());
        setTimeMinute(m || '00');
        setTimeAmPm(hour >= 12 ? 'PM' : 'AM');
        setTime(initialEvent.time);
        const endHour24 = (hour + 1) % 24;
        setEndTimeHour((endHour24 % 12 || 12).toString());
        setEndTimeMinute(m || '00');
        setEndTimeAmPm(endHour24 >= 12 ? 'PM' : 'AM');
      } else {
        setIncludeTime(false);
      }
    }
  }, [initialEvent]);

  React.useEffect(() => {
    setTime(to24Hour(timeHour, timeMinute, timeAmPm));
  }, [timeHour, timeMinute, timeAmPm]);

  React.useEffect(() => {
    setEndTime(to24Hour(endTimeHour, endTimeMinute, endTimeAmPm));
  }, [endTimeHour, endTimeMinute, endTimeAmPm]);

  const categories = ['Party', 'Music', 'Workshop', 'Business', 'Social'];

  const handleStartDateChange = (nextDate: string) => {
    setDate(nextDate);
    if (!endDate || endDate < nextDate) {
      setEndDate(nextDate);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 5 * 1024 * 1024) return alert('File size too large. Please select an image under 5MB.');
      setCoverFile(file);
      const reader = new FileReader();
      reader.onload = () => setCoverImage(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const publishEvent = async () => {
    if (!user) return alert('You must be logged in to create an event.');
    if (!title || !description || !date || !location || !activeCategory.trim() || (includeTime && (!time || !endTime))) {
      return alert('Please fill in all required fields (Title, Category, Location, Date, About' + (includeTime ? ', Start/End Time' : '') + ')');
    }
    const effectiveEndDate = endDate || date;
    if (effectiveEndDate < date) {
      return alert('Date To must be on or after Date From.');
    }
    if (includeTime) {
      const checkStart = new Date(`${date}T${time}`);
      const checkEnd = new Date(`${effectiveEndDate}T${endTime}`);
      // Handle overnight events (e.g., 7:00 PM → 12:59 AM or 10:00 PM → 2:00 AM)
      if (effectiveEndDate === date && checkEnd.getTime() <= checkStart.getTime()) {
        checkEnd.setDate(checkEnd.getDate() + 1);
      }
    }
    setIsPublishing(true);
    try {
      let imageUrl = coverImage;
      if (coverFile) {
        const filePath = `${Math.random()}.${coverFile.name.split('.').pop()}`;
        const { error: uploadError } = await supabase.storage.from('event-images').upload(filePath, coverFile);
        if (uploadError) throw uploadError;
        imageUrl = supabase.storage.from('event-images').getPublicUrl(filePath).data.publicUrl;
      }

      const eventData: Record<string, any> = {
        title,
        description,
        category: activeCategory.trim(),
        date,
        end_date: effectiveEndDate,
        time: includeTime ? time : null,
        venue: venue.trim() || null,
        location: location.trim(),
        image_url: imageUrl,
        creator_id: user.id,
      };
      const isMissingColError = (err: any) =>
        typeof err?.message === 'string' && err.message.includes('in the schema cache');
      const isTimeNotNullError = (err: any) =>
        typeof err?.message === 'string' && err.message.includes('column "time"') && err.message.includes('not-null constraint');
      const stripMissingCol = (payload: Record<string, any>, err: any) => {
        if (isTimeNotNullError(err) && payload.time === null) {
          return { ...payload, time: '00:00' };
        }
        const match = err?.message?.match(/'([^']+)' column/);
        if (match && match[1] in payload) {
          const next = { ...payload };
          delete next[match[1]];
          return next;
        }
        return null;
      };

      if (initialEvent) {
        let payload = eventData;
        let { error: updateError } = await supabase.from('events').update(payload as any).eq('id', initialEvent.id);
        for (let i = 0; i < 4 && updateError && (isMissingColError(updateError) || isTimeNotNullError(updateError)); i++) {
          const nextPayload = stripMissingCol(payload, updateError);
          if (!nextPayload) break;
          payload = nextPayload;
          ({ error: updateError } = await supabase.from('events').update(payload as any).eq('id', initialEvent.id));
        }
        if (updateError) throw updateError;
        alert('Event updated successfully!');
      } else {
        const doInsert = async (payload: Record<string, any>): Promise<any> => {
          const insertPromise = supabase.from('events').insert(payload as any).select().single();
          const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Request timed out - check your internet connection')), 10000));
          // @ts-ignore
          return await Promise.race([insertPromise, timeoutPromise]);
        };
        let payload = eventData;
        let { data: newSupabaseEvent, error: insertError } = await doInsert(payload);
        for (let i = 0; i < 4 && insertError && (isMissingColError(insertError) || isTimeNotNullError(insertError)); i++) {
          const nextPayload = stripMissingCol(payload, insertError);
          if (!nextPayload) break;
          payload = nextPayload;
          ({ data: newSupabaseEvent, error: insertError } = await doInsert(payload));
        }
        if (insertError) throw insertError;

        try {
          const { data: { session } } = await supabase.auth.getSession();
          const providerToken = session?.provider_token;
          if (providerToken) {
            const syncPromise = (async () => {
              let finalDesc = description;
              if (imageUrl) finalDesc += `\n\nEvent Image: ${imageUrl}`;
              const calendarLocation = [venue.trim(), location.trim()].filter(Boolean).join(', ');

              let googleEventId: string | undefined;
              if (includeTime) {
                const startDateTime = new Date(`${date}T${time}`);
                const endDateTime = new Date(`${effectiveEndDate}T${endTime}`);
                if (effectiveEndDate === date && endDateTime.getTime() <= startDateTime.getTime()) {
                  endDateTime.setDate(endDateTime.getDate() + 1);
                }
                googleEventId = await createCalendarEvent({
                  title,
                  description: finalDesc,
                  location: calendarLocation,
                  startTime: startDateTime.toISOString(),
                  endTime: endDateTime.toISOString(),
                }, providerToken);
              } else {
                googleEventId = await createCalendarEvent({
                  title,
                  description: finalDesc,
                  location: calendarLocation,
                  isAllDay: true,
                  startDate: date,
                  endDate: effectiveEndDate,
                }, providerToken);
              }
              if (googleEventId) await supabase.from('events').update({ google_calendar_event_id: googleEventId }).eq('id', newSupabaseEvent.id);
              return googleEventId;
            })();
            const googleTimeout = new Promise((_, reject) => setTimeout(() => reject(new Error('Google Sync Timeout')), 8000));
            await Promise.race([syncPromise, googleTimeout]);
            alert('Event published and added to your Google Calendar!');
          } else {
            alert('Event published! (Calendar sync skipped: No Google permission)');
          }
        } catch (calendarError) {
          console.error('Calendar Sync Error (Background)', calendarError);
        }
      }

      const dateLabel = effectiveEndDate !== date ? `${date} to ${effectiveEndDate}` : date;
      const bodyText = includeTime ? `Happening on ${dateLabel} at ${time}` : `All-day reminder on ${dateLabel}`;
      if (Notification.permission === 'granted') {
        sendNotification('Event Published: ' + title, { body: bodyText, icon: '/pwa-192x192.png' });
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then(p => { if (p === 'granted') sendNotification('Event Published: ' + title, { body: bodyText, icon: '/pwa-192x192.png' }); });
      }
      if (onEventCreated) onEventCreated(date);
      onClose();
    } catch (error: any) {
      if (error.message === 'Failed to fetch') {
        alert('Connection failed. Please check your internet connection and verify that your VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are correct in your .env file.');
      } else {
        alert(`Error saving event: ${error.message}`);
      }
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-m-surface text-m-ink">
      <header className="flex items-center justify-between px-5 py-4 border-b border-m-line shrink-0">
        <button onClick={onClose} className="text-xs font-bold uppercase tracking-wider text-m-ink-3 hover:text-m-ink transition-colors">
          Cancel
        </button>
        <h1 className="text-sm font-bold uppercase tracking-widest text-m-ink">
          {initialEvent ? 'Edit Event' : 'New Event'}
        </h1>
        <div className="w-12" />
      </header>

      <main className="flex-1 overflow-y-auto no-scrollbar px-5 pt-5 pb-6 space-y-5">
        <div>
          {coverImage ? (
            <div className="relative w-full h-48 rounded-2xl overflow-hidden border border-m-line">
              <img src={coverImage} className="w-full h-full object-cover" alt="Cover" />
              <button onClick={() => { setCoverImage(null); setCoverFile(null); }} className="absolute top-3 right-3 bg-black text-white size-8 rounded-full flex items-center justify-center hover:bg-red-500 transition-colors">
                <span className="material-symbols-outlined text-[17px]">close</span>
              </button>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center w-full h-44 border border-dashed border-m-line rounded-2xl bg-m-surface-2 hover:border-current transition-colors cursor-pointer">
              <span className="size-10 rounded-full bg-m-primary text-m-primary-fg flex items-center justify-center mb-2">
                <span className="material-symbols-outlined text-[20px]">add_a_photo</span>
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-m-ink">Add Cover Photo</span>
              <p className="text-[11px] text-m-ink-3 mt-0.5">16:9 recommended · max 5MB</p>
              <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            </label>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">Event Name</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="m-input w-full h-11 px-4 rounded-xl text-sm font-semibold outline-none" placeholder="e.g., Summer Rooftop Party" type="text" />
        </div>

        <div className="space-y-2">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">Category</label>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {categories.map(cat => (
              <button key={cat} type="button" onClick={() => setActiveCategory(cat)} className={`m-chip ${activeCategory === cat ? 'm-chip-active' : ''}`}>
                {cat}
              </button>
            ))}
          </div>
          <input value={activeCategory} onChange={(e) => setActiveCategory(e.target.value)} className="m-input w-full h-10 px-4 rounded-xl text-sm font-medium outline-none" placeholder="Or type custom category..." type="text" />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">Venue</label>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-m-ink-3 material-symbols-outlined text-[18px]">apartment</span>
            <input value={venue} onChange={(e) => setVenue(e.target.value)} className="m-input w-full h-11 pl-10 pr-4 rounded-xl text-sm font-medium outline-none" placeholder="e.g. Sunset Rooftop Terrace" type="text" />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">Location</label>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-m-ink-3 material-symbols-outlined text-[18px]">location_on</span>
            <input value={location} onChange={(e) => setLocation(e.target.value)} className="m-input w-full h-11 pl-10 pr-4 rounded-xl text-sm font-medium outline-none" placeholder="e.g. Central Park, NY or Google Maps link" type="text" />
          </div>
        </div>

        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">Date From</label>
              <input
                type="date"
                value={date}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="m-input w-full h-11 px-4 rounded-xl text-sm font-semibold outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">Date To</label>
              <input
                type="date"
                value={endDate}
                min={date || undefined}
                onChange={(e) => setEndDate(e.target.value)}
                className="m-input w-full h-11 px-4 rounded-xl text-sm font-semibold outline-none"
              />
            </div>
          </div>

          {/* Optional Time Checkbox */}
          <label className="flex items-center gap-3 p-3 rounded-xl border-2 border-[#111111] bg-m-surface-2 shadow-[2px_2px_0_#111111] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeTime}
              onChange={(e) => setIncludeTime(e.target.checked)}
              className="size-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-wider text-m-ink leading-tight">Add specific time</p>
              <p className="text-[11px] font-medium text-m-ink-3 leading-tight mt-0.5">
                {includeTime ? 'Set start and end time below' : 'Unchecked: all-day reminder only on Calendar'}
              </p>
            </div>
          </label>

          {includeTime && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Start Time */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">
                Starts <span className="text-m-ink font-black ml-1 tabular-nums">({timeHour}:{(timeMinute || '00').padStart(2, '0')} {timeAmPm})</span>
              </label>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 flex-1 min-w-0">
                  <select
                    aria-label="Start hour"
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
                    aria-label="Start minute"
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
                        className={`px-2.5 rounded-lg text-xs font-black tracking-wider ${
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

            {/* End Time */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">
                Ends <span className="text-m-ink font-black ml-1 tabular-nums">({endTimeHour}:{(endTimeMinute || '00').padStart(2, '0')} {endTimeAmPm})</span>
                {(!endDate || endDate === date) && time && endTime && endTime <= time && (
                  <span className="ml-1.5 text-[10px] font-black text-[#2563EB]">+1 day</span>
                )}
              </label>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 flex-1 min-w-0">
                  <select
                    aria-label="End hour"
                    value={endTimeHour}
                    onChange={(e) => setEndTimeHour(e.target.value)}
                    className="m-input w-full h-11 px-2 rounded-xl text-sm font-black outline-none text-center tabular-nums cursor-pointer"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map(h => (
                      <option key={h} value={h.toString()}>{h.toString().padStart(2, '0')}</option>
                    ))}
                  </select>
                  <span className="font-black text-base text-m-ink shrink-0">:</span>
                  <input
                    aria-label="End minute"
                    type="number"
                    min={0}
                    max={59}
                    value={endTimeMinute}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (isNaN(val)) setEndTimeMinute('');
                      else if (val > 59) setEndTimeMinute('59');
                      else if (val < 0) setEndTimeMinute('00');
                      else setEndTimeMinute(val.toString());
                    }}
                    onBlur={() => {
                      if (endTimeMinute === '' || isNaN(parseInt(endTimeMinute, 10))) setEndTimeMinute('00');
                      else setEndTimeMinute(parseInt(endTimeMinute, 10).toString().padStart(2, '0'));
                    }}
                    placeholder="00"
                    className="m-input w-full h-11 px-2 rounded-xl text-sm font-black outline-none text-center tabular-nums"
                  />
                </div>

                <div className="grid grid-cols-2 p-1 rounded-xl border-2 border-[#111111] bg-m-surface-2 shadow-[2px_2px_0_#111111] shrink-0 h-11">
                  {(['AM', 'PM'] as const).map(period => {
                    const active = endTimeAmPm === period;
                    return (
                      <button
                        key={period}
                        type="button"
                        onClick={() => setEndTimeAmPm(period)}
                        aria-pressed={active}
                        className={`px-2.5 rounded-lg text-xs font-black tracking-wider ${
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
          )}
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3">About</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="m-input w-full p-4 rounded-xl text-sm min-h-[110px] resize-none outline-none" placeholder="What should guests expect?" />
        </div>
      </main>

      <div className="p-4 border-t border-m-line bg-m-surface shrink-0">
        <button onClick={publishEvent} disabled={isPublishing} className="m-btn-primary w-full h-12 flex items-center justify-center gap-2 font-bold text-xs uppercase tracking-widest rounded-full disabled:opacity-60">
          {isPublishing ? (
            <span className="size-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
          ) : (
            <>
              <span>{initialEvent ? 'Save Changes' : 'Publish Event'}</span>
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export default CreateEventScreen;
