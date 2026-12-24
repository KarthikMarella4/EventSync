import React, { useState, useRef, useEffect } from 'react';
import { updateCalendarEvent } from '../lib/googleCalendar';
import { supabase } from '../lib/supabase';

interface CalendarReminders {
  useDefault: boolean;
  overrides?: { method: 'email' | 'popup'; minutes: number }[];
}

interface ReminderButtonProps {
  eventId: string;
  googleEventId?: string;
  className?: string;
  defaultTime?: number;
}

const OPTIONS = [
  { label: '10 minutes before', val: 10 },
  { label: '30 minutes before', val: 30 },
  { label: '1 hour before', val: 60 },
  { label: '1 day before', val: 1440 },
];

/**
 * Bell toggle for an event reminder.
 *
 * Tap toggles, long-press (or right-click) opens the lead-time menu.
 *
 * The reminder is written to Google Calendar as a `popup` override when the
 * event is linked to one, which is the only way it survives the tab closing.
 * Without a linked Google event there is nothing durable to write to, so the
 * UI says so rather than implying a notification will arrive.
 */
export const ReminderButton: React.FC<ReminderButtonProps> = ({
  eventId,
  googleEventId,
  className,
  defaultTime = 30,
}) => {
  const [active, setActive] = useState(false);
  const [minutes, setMinutes] = useState(defaultTime);
  const [showMenu, setShowMenu] = useState(false);
  const [customVal, setCustomVal] = useState('10');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPress = useRef(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stored = localStorage.getItem(`reminder_${eventId}`);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as { active?: boolean; minutes?: number };
      setActive(Boolean(parsed.active));
      setMinutes(parsed.minutes ?? defaultTime);
    } catch {
      localStorage.removeItem(`reminder_${eventId}`);
    }
  }, [eventId, defaultTime]);

  useEffect(() => {
    if (!showMenu) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setShowMenu(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowMenu(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showMenu]);

  const syncToGoogle = async (isActive: boolean, min: number) => {
    if (!googleEventId) return;
    setSyncing(true);
    setSyncError(null);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.provider_token;
      if (!token) {
        setSyncError('Sign in with Google to make this reminder stick.');
        return;
      }

      const reminders: CalendarReminders = isActive
        ? { useDefault: false, overrides: [{ method: 'popup', minutes: min }] }
        : { useDefault: false, overrides: [] };

      await updateCalendarEvent(googleEventId, { reminders }, token);
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : 'Could not update Google Calendar.');
    } finally {
      setSyncing(false);
    }
  };

  const saveState = (newActive: boolean, newMinutes: number) => {
    setActive(newActive);
    setMinutes(newMinutes);
    localStorage.setItem(
      `reminder_${eventId}`,
      JSON.stringify({ active: newActive, minutes: newMinutes })
    );
    void syncToGoogle(newActive, newMinutes);
  };

  const handlePressStart = () => {
    isLongPress.current = false;
    timerRef.current = setTimeout(() => {
      isLongPress.current = true;
      setShowMenu(true);
    }, 450);
  };

  const handlePressEnd = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLongPress.current) return;
    saveState(!active, minutes);
  };

  const handleOptionSelect = (min: number) => {
    saveState(true, min);
    setShowMenu(false);
  };

  const label = active ? `Reminder ${minutes} min before` : 'Set a reminder';

  return (
    <div
      className={`relative z-30 ${className ?? ''}`}
      onMouseDown={handlePressStart}
      onMouseUp={handlePressEnd}
      onMouseLeave={handlePressEnd}
      onTouchStart={handlePressStart}
      onTouchEnd={handlePressEnd}
      onContextMenu={(e) => {
        e.preventDefault();
        setShowMenu(true);
      }}
    >
      <button
        onClick={handleClick}
        title={label}
        aria-label={label}
        aria-pressed={active}
        className={`flex size-8 items-center justify-center rounded-full border backdrop-blur-xl transition-all duration-300 active:scale-90 ${
          active
            ? 'border-accent-yellow/50 bg-accent-yellow text-black shadow-[0_2px_12px_rgba(255,214,10,0.35)]'
            : 'border-white/20 bg-black/45 text-white hover:bg-black/65'
        }`}
      >
        {syncing ? (
          <span className="size-3.5 animate-spin rounded-full border-2 border-current/30 border-t-current" />
        ) : (
          <span
            className={`material-symbols-outlined text-[18px] leading-none ${active ? 'icon-filled' : ''}`}
          >
            {active ? 'notifications_active' : 'notifications'}
          </span>
        )}
      </button>

      {showMenu && (
        <div
          ref={menuRef}
          role="menu"
          className="material-thick animate-pop-in absolute right-0 top-10 z-50 w-56 origin-top-right rounded-2xl border border-hairline p-2 shadow-sheet"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2 py-1.5 text-caption2 font-semibold uppercase tracking-wider text-label-3">
            Remind me
          </div>

          {OPTIONS.map((opt) => {
            const selected = active && minutes === opt.val;
            return (
              <button
                key={opt.val}
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => handleOptionSelect(opt.val)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-footnote font-medium transition-colors ${
                  selected ? 'bg-accent/15 text-accent' : 'text-label hover:bg-fill-2'
                }`}
              >
                <span>{opt.label}</span>
                {selected && (
                  <span className="material-symbols-outlined text-[16px] leading-none">check</span>
                )}
              </button>
            );
          })}

          <div className="hairline-t my-1.5" />

          <div className="px-3 pb-1 pt-0.5">
            <label className="mb-1.5 block text-caption2 font-semibold uppercase tracking-wider text-label-3">
              Custom (minutes)
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                inputMode="numeric"
                className="field-input h-9 flex-1 px-2.5 py-0 text-footnote"
                value={customVal}
                onChange={(e) => setCustomVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleOptionSelect(Number(customVal) || 10);
                }}
              />
              <button
                onClick={() => handleOptionSelect(Number(customVal) || 10)}
                className="btn btn-sm btn-filled"
              >
                Set
              </button>
            </div>
          </div>

          {active && (
            <button
              onClick={() => {
                saveState(false, minutes);
                setShowMenu(false);
              }}
              className="mt-1 w-full rounded-xl px-3 py-2 text-left text-footnote font-medium text-accent-red transition-colors hover:bg-accent-red/12"
            >
              Turn off reminder
            </button>
          )}

          {!googleEventId && (
            <p className="px-3 pb-1 pt-2 text-caption2 leading-snug text-label-3">
              This event isn’t linked to Google Calendar, so the reminder is saved on this device
              only.
            </p>
          )}

          {syncError && (
            <p className="px-3 pb-1 pt-2 text-caption2 leading-snug text-accent-red">{syncError}</p>
          )}
        </div>
      )}
    </div>
  );
};
