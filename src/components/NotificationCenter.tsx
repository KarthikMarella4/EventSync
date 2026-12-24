import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import type { Notification } from '../types';

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  /** Lets the owning screen refresh its unread badge after rows change. */
  onChanged?: () => void;
}

const ICONS: Record<Notification['type'], { icon: string; tint: string }> = {
  reminder: { icon: 'alarm', tint: 'text-m-ink' },
  invite: { icon: 'mail', tint: 'text-m-ink-2' },
  update: { icon: 'sync', tint: 'text-m-ink-3' },
  photo: { icon: 'photo_camera', tint: 'text-m-ink' },
};

const relativeTime = (iso: string): string => {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60_000);
  if (Number.isNaN(mins)) return '';
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
};

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  isOpen,
  onClose,
  onChanged,
}) => {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);

    const { data, error: fetchError } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (fetchError) {
      // An empty inbox and a failed request are different things; saying so beats
      // inventing sample notifications, which is what this used to do.
      setError(fetchError.message);
      setNotifications([]);
    } else {
      setNotifications(
        (data ?? []).map((n) => ({
          id: n.id,
          userId: n.user_id,
          type: n.type,
          message: n.message,
          isRead: n.is_read,
          relatedId: n.related_id ?? undefined,
          createdAt: n.created_at,
        }))
      );
    }
    setLoading(false);
  }, [user]);

  const markAllRead = useCallback(async () => {
    if (!user) return;
    // Optimistically clear unread UI + red dot immediately
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    onChanged?.();

    const { error: updateError } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', user.id)
      .eq('is_read', false);

    if (updateError) {
      setError(updateError.message);
      void fetchNotifications();
      onChanged?.();
    }
  }, [user, onChanged, fetchNotifications]);

  useEffect(() => {
    if (isOpen && user) void fetchNotifications();
  }, [isOpen, user, fetchNotifications]);

  const clearAll = async () => {
    if (!user || notifications.length === 0) return;
    const { error: deleteError } = await supabase
      .from('notifications')
      .delete()
      .eq('user_id', user.id);

    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setNotifications([]);
    onChanged?.();
  };

  if (!isOpen) return null;

  const unread = notifications.filter((n) => !n.isRead).length;

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />

      <div
        role="dialog"
        aria-label="Notifications"
        className="material-thick animate-pop-in absolute right-0 top-[calc(100%+0.75rem)] z-50 w-[min(21rem,calc(100vw-2rem))] origin-top-right overflow-hidden rounded-3xl border border-hairline shadow-sheet"
      >
        <div className="hairline-b flex items-center justify-between px-4 py-3">
          <h3 className="text-headline text-label">Notifications</h3>
          <button
            onClick={markAllRead}
            disabled={unread === 0}
            className="text-footnote font-semibold text-accent transition-opacity disabled:opacity-35"
          >
            Mark all read
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto">
          {loading ? (
            <div className="flex flex-col gap-3 p-4">
              <div className="skeleton h-11 rounded-xl" />
              <div className="skeleton h-11 rounded-xl" />
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-2 p-8 text-center">
              <span className="material-symbols-outlined text-[28px] text-accent-red">cloud_off</span>
              <p className="text-footnote text-label-2">Couldn’t load notifications.</p>
              <button onClick={fetchNotifications} className="btn btn-sm btn-tinted mt-1">
                Try again
              </button>
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-9 text-center">
              <span className="material-symbols-outlined text-[30px] text-label-3">
                notifications_off
              </span>
              <p className="text-footnote text-label-2">You’re all caught up.</p>
            </div>
          ) : (
            <div>
              {notifications.map((n) => {
                const { icon, tint } = ICONS[n.type] ?? ICONS.update;
                return (
                  <div
                    key={n.id}
                    className={`hairline-b flex gap-3 px-4 py-3 last:border-b-0 ${n.isRead ? '' : 'bg-accent/[0.07]'
                      }`}
                  >
                    <span
                      className={`material-symbols-outlined mt-0.5 shrink-0 text-[19px] ${tint}`}
                      aria-hidden="true"
                    >
                      {icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-footnote leading-snug text-label">{n.message}</p>
                      <p className="mt-1 text-caption2 uppercase tracking-wider text-label-3">
                        {n.type} · {relativeTime(n.createdAt)}
                      </p>
                    </div>
                    {!n.isRead && (
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {notifications.length > 0 && (
          <div className="hairline-t px-4 py-2.5">
            <button
              onClick={clearAll}
              className="text-footnote font-semibold text-accent-red transition-opacity active:opacity-60"
            >
              Clear all
            </button>
          </div>
        )}
      </div>
    </>
  );
};
