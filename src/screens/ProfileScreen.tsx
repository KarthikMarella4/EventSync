import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import {
  GoogleCalendarInfo,
  getEnabledCalendarIds,
  listUserCalendars,
  setEnabledCalendarIds,
} from '../lib/googleCalendar';

const compressAvatar = (file: File, maxSize = 512, quality = 0.82): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxSize || height > maxSize) {
        if (width >= height) {
          height = Math.round((height * maxSize) / width);
          width = maxSize;
        } else {
          width = Math.round((width * maxSize) / height);
          height = maxSize;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Could not process image.'));
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Image compression failed.'))),
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid image file.'));
    };
    img.src = objectUrl;
  });

const REMINDER_STORAGE_KEY = 'eventsync_default_reminder';

const ProfileScreen: React.FC = () => {
  const { user, logout, refreshProfile, setUserAvatar, signInWithGoogle } = useAuth();
  const { theme, setTheme } = useTheme();
  const [uploading, setUploading] = useState(false);
  const [previewAvatar, setPreviewAvatar] = useState<string | null>(null);
  const [uploadMessage, setUploadMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(user?.name || '');
  const [loading, setLoading] = useState(false);

  // Real, working settings state
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [defaultReminder, setDefaultReminder] = useState<number>(() => {
    const saved = localStorage.getItem(REMINDER_STORAGE_KEY);
    const parsed = saved !== null ? parseInt(saved, 10) : 15;
    return Number.isNaN(parsed) ? 15 : parsed;
  });
  const [googleSyncConnected, setGoogleSyncConnected] = useState<boolean | null>(null);
  const [authProvider, setAuthProvider] = useState<string>('email');
  const [reconnectingGoogle, setReconnectingGoogle] = useState(false);
  const [extraCalendars, setExtraCalendars] = useState<GoogleCalendarInfo[]>([]);
  const [enabledCalendarIds, setEnabledCalendarIdsState] = useState<string[]>(() => getEnabledCalendarIds());
  const [loadingCalendars, setLoadingCalendars] = useState(false);
  const [showCalendarsDropdown, setShowCalendarsDropdown] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [cacheCount, setCacheCount] = useState<number>(0);
  const [settingsMessage, setSettingsMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  const showSettingsMsg = (text: string, isError = false) => {
    setSettingsMessage({ text, isError });
    window.setTimeout(() => {
      setSettingsMessage(prev => (prev?.text === text ? null : prev));
    }, 3500);
  };

  React.useEffect(() => {
    if (!user) return;
    setEditName(user.name);

    // Check live Google Calendar/Tasks sync token status & fetch subscribed calendars
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      const token = session?.provider_token;
      setGoogleSyncConnected(Boolean(token));
      const provider = session?.user?.app_metadata?.provider || 'email';
      setAuthProvider(provider);

      if (token) {
        setLoadingCalendars(true);
        const list = await listUserCalendars(token);
        if (list) {
          setExtraCalendars(list.filter((c) => !c.primary));
        }
        setLoadingCalendars(false);
      }
    });

    // Check cached tickets count
    try {
      const raw = localStorage.getItem(`eventsync_tickets_${user.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        setCacheCount(Array.isArray(parsed) ? parsed.length : 0);
      } else {
        setCacheCount(0);
      }
    } catch {
      setCacheCount(0);
    }
  }, [user]);

  const handleEnableNotifications = async () => {
    if (notifPermission === 'unsupported') {
      showSettingsMsg('Notifications are not supported in this browser.', true);
      return;
    }
    if (notifPermission === 'denied') {
      showSettingsMsg('Notifications are blocked in your browser settings.', true);
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result === 'granted') {
        new Notification('EventSync Notifications Enabled', {
          body: 'You will now receive reminders for upcoming events and tasks.',
        });
        showSettingsMsg('Notifications enabled!');
      } else {
        showSettingsMsg('Notification permission not granted.', true);
      }
    } catch {
      showSettingsMsg('Could not request notification permission.', true);
    }
  };

  const handleDefaultReminderChange = (val: number) => {
    setDefaultReminder(val);
    localStorage.setItem(REMINDER_STORAGE_KEY, String(val));
    showSettingsMsg('Default task reminder updated.');
  };

  const handleReconnectGoogle = async () => {
    try {
      setReconnectingGoogle(true);
      await signInWithGoogle();
    } catch (err: any) {
      showSettingsMsg(err?.message || 'Could not reconnect Google account.', true);
      setReconnectingGoogle(false);
    }
  };

  const handleClearTicketsCache = () => {
    if (!user?.id) return;
    localStorage.removeItem(`eventsync_tickets_${user.id}`);
    setCacheCount(0);
    showSettingsMsg('Tickets cache cleared. Fresh data will load next time.');
  };

  const handleExportData = async () => {
    if (!user?.id) return;
    try {
      setExporting(true);
      const [eventsRes, tasksRes] = await Promise.all([
        supabase.from('events').select('*').eq('creator_id', user.id).order('date', { ascending: true }),
        supabase.from('tasks').select('*').eq('user_id', user.id).order('due_date', { ascending: true }),
      ]);
      if (eventsRes.error) throw eventsRes.error;
      if (tasksRes.error) throw tasksRes.error;

      const payload = {
        exportedAt: new Date().toISOString(),
        account: { id: user.id, name: user.name, email: user.email },
        events: eventsRes.data || [],
        tasks: tasksRes.data || [],
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `eventsync-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showSettingsMsg(`Exported ${(eventsRes.data || []).length} events & ${(tasksRes.data || []).length} tasks.`);
    } catch (err: any) {
      showSettingsMsg(err?.message || 'Failed to export data.', true);
    } finally {
      setExporting(false);
    }
  };

  const uploadAvatar = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const localPreview = URL.createObjectURL(file);
    setPreviewAvatar(localPreview);
    setUploadMessage(null);
    setUploading(true);

    try {
      const userId = user?.id;
      if (!userId) throw new Error('You must be logged in to update your avatar.');

      const compressedBlob = await compressAvatar(file);
      const filePath = `${userId}/avatar-${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, compressedBlob, {
          contentType: 'image/jpeg',
          cacheControl: '31536000',
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('avatars').getPublicUrl(filePath);
      const publicUrl = `${data.publicUrl}?t=${Date.now()}`;

      // Update profile row (or insert if missing) and auth metadata in parallel
      const { data: updatedRows, error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select('id');

      if (updateError) throw updateError;

      if (!updatedRows || updatedRows.length === 0) {
        const { error: upsertError } = await supabase.from('profiles').upsert({
          id: userId,
          full_name: user.name,
          username: user.email,
          avatar_url: publicUrl,
          updated_at: new Date().toISOString(),
        });
        if (upsertError) throw upsertError;
      }

      // Immediately reflect the new avatar across the entire app
      setUserAvatar(publicUrl);

      // Keep auth metadata in sync without blocking UI update
      supabase.auth.updateUser({ data: { avatar_url: publicUrl } }).catch((err) => {
        console.warn('Auth metadata avatar sync warning:', err);
      });

      setUploadMessage({ text: 'Profile photo updated!' });
      setTimeout(() => setUploadMessage(null), 3000);
    } catch (error: any) {
      console.error('Avatar upload error:', error);
      setUploadMessage({ text: error?.message || 'Failed to upload photo.', isError: true });
    } finally {
      URL.revokeObjectURL(localPreview);
      setPreviewAvatar(null);
      setUploading(false);
    }
  };

  const saveProfile = async () => {
    try {
      setLoading(true);
      const { error } = await supabase.from('profiles').update({
        full_name: editName,
        updated_at: new Date().toISOString()
      }).eq('id', user?.id);
      if (error) throw error;
      await supabase.auth.updateUser({ data: { full_name: editName } });
      await refreshProfile();
      setIsEditing(false);
    } catch (error: any) {
      alert(`Error updating profile: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const deleteAvatar = async () => {
    if (!user?.id) return;
    if (!confirm('Are you sure you want to remove your profile picture?')) return;
    try {
      setUploading(true);
      setUploadMessage(null);
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: null, updated_at: new Date().toISOString() })
        .eq('id', user.id);
      if (error) throw error;

      setUserAvatar(undefined);
      supabase.auth.updateUser({ data: { avatar_url: '' } }).catch((err) => {
        console.warn('Auth metadata avatar clear warning:', err);
      });

      setUploadMessage({ text: 'Profile photo removed.' });
      setTimeout(() => setUploadMessage(null), 2500);
    } catch (error: any) {
      setUploadMessage({ text: error?.message || 'Failed to remove photo.', isError: true });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen pb-28 text-m-ink">
      <header className="sticky top-0 z-30 m-header px-4 py-3.5">
        <div className="flex items-center justify-between max-w-lg mx-auto">
          <h1 className="text-sm font-black uppercase tracking-widest text-m-ink">Profile</h1>
          {isEditing ? (
            <button onClick={() => setIsEditing(false)} className="m-btn-secondary px-4 py-1.5 rounded-xl text-xs font-black uppercase">
              Cancel
            </button>
          ) : (
            <span className="size-9 rounded-xl bg-neo-lime text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0" aria-hidden="true">
              <span className="material-symbols-outlined text-[18px]">settings</span>
            </span>
          )}
        </div>
      </header>

      <div className="max-w-lg mx-auto w-full pt-5 px-4 space-y-5">
        {/* Profile Card */}
        <div className="m-card rounded-2xl p-5">
          <div className="flex items-center gap-4">
            <div className="size-16 rounded-2xl border-2 border-[#111111] shadow-[2px_2px_0_#111111] bg-m-surface-2 overflow-hidden flex items-center justify-center shrink-0 relative">
              {previewAvatar || user?.avatar ? (
                <img
                  src={previewAvatar || user?.avatar}
                  alt="Profile"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="material-symbols-outlined text-3xl text-m-ink-3">person</span>
              )}
              {uploading && (
                <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                  <span className="size-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-lg font-black uppercase tracking-tight text-m-ink truncate">{user?.name}</h2>
              {user?.email && <p className="text-xs font-medium text-m-ink-3 truncate">{user.email}</p>}
            </div>
            {!isEditing && (
              <button onClick={() => setIsEditing(true)} className="m-btn-primary px-4 py-2 rounded-xl text-xs font-black uppercase shrink-0">
                Edit
              </button>
            )}
          </div>

          {isEditing && (
            <div className="mt-5 pt-5 hairline-t space-y-3">
              <div className="flex flex-wrap gap-2">
                <label className="m-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase cursor-pointer">
                  {uploading ? (
                    <span className="size-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                  ) : (
                    <span className="material-symbols-outlined text-[16px]">photo_camera</span>
                  )}
                  {uploading ? 'Uploading...' : 'Change Photo'}
                  <input type="file" accept="image/*" onChange={uploadAvatar} disabled={uploading} className="hidden" />
                </label>
                {user?.avatar && (
                  <button
                    onClick={deleteAvatar}
                    disabled={uploading}
                    className="m-btn-secondary inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-black uppercase text-[#FF5C39]"
                  >
                    <span className="material-symbols-outlined text-[16px]">delete</span>
                    Remove
                  </button>
                )}
              </div>

              {uploadMessage && (
                <p className={`text-xs font-bold ${uploadMessage.isError ? 'text-[#FF5C39]' : 'text-emerald-600'}`}>
                  {uploadMessage.text}
                </p>
              )}

              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-m-ink-3 mb-1">Full Name</label>
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="m-input w-full h-11 px-4 rounded-xl text-sm font-bold outline-none"
                  placeholder="Your Name"
                />
              </div>

              <button
                onClick={saveProfile}
                disabled={loading}
                className="m-btn-primary w-full py-2.5 rounded-xl font-black uppercase text-xs tracking-wider flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading ? <span className="size-4 border-2 border-current/30 border-t-current rounded-full animate-spin" /> : 'Save Changes'}
              </button>
            </div>
          )}
        </div>

        {/* Theme Mode */}
        {!isEditing && (
          <div>
            <h3 className="text-[11px] font-black text-m-ink-3 uppercase tracking-widest mb-2 px-0.5">Appearance</h3>
            <div className="m-card rounded-2xl p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 pl-1">
                <span className="size-9 rounded-xl bg-neo-lime border-2 border-[#111111] flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">
                    {theme === 'light' ? 'light_mode' : 'dark_mode'}
                  </span>
                </span>
                <div>
                  <p className="text-sm font-black uppercase text-m-ink">Theme</p>
                  <p className="text-xs font-semibold text-m-ink-3">{theme === 'light' ? 'Light' : 'Dark'}</p>
                </div>
              </div>
              <div className="m-segmented w-36 shrink-0">
                <button onClick={() => setTheme('light')} aria-selected={theme === 'light'} className="m-segmented-item !py-1.5 !px-2 text-xs">
                  Light
                </button>
                <button onClick={() => setTheme('dark')} aria-selected={theme === 'dark'} className="m-segmented-item !py-1.5 !px-2 text-xs">
                  Dark
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Useful App Settings */}
        {!isEditing && (
          <div className="space-y-4">
            {settingsMessage && (
              <div
                className={`m-card rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center gap-2 ${
                  settingsMessage.isError ? 'bg-neo-coral text-white' : 'bg-neo-lime text-[#111111]'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {settingsMessage.isError ? 'error' : 'check_circle'}
                </span>
                <span>{settingsMessage.text}</span>
              </div>
            )}

            {/* Notifications & Reminders */}
            <div>
              <h3 className="text-[11px] font-black text-m-ink-3 uppercase tracking-widest mb-2 px-0.5">
                Notifications & Reminders
              </h3>
              <div className="m-card rounded-2xl divide-y-2 divide-m-line overflow-hidden">
                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="size-9 rounded-xl bg-neo-coral text-white border-2 border-[#111111] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]">notifications</span>
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-black uppercase text-m-ink">Alerts</p>
                      <p className="text-xs font-semibold text-m-ink-3">
                        {notifPermission === 'granted'
                          ? 'Browser alerts active'
                          : notifPermission === 'denied'
                            ? 'Blocked in browser settings'
                            : notifPermission === 'unsupported'
                              ? 'Not supported here'
                              : 'Get event & task alerts'}
                      </p>
                    </div>
                  </div>
                  {notifPermission === 'granted' ? (
                    <span className="px-2.5 py-1 rounded-full bg-neo-lime text-[#111111] border-2 border-[#111111] text-[10px] font-black uppercase tracking-wider shrink-0">
                      On
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleEnableNotifications}
                      disabled={notifPermission === 'unsupported'}
                      className="m-btn-primary px-3 py-1.5 rounded-xl text-[11px] font-black uppercase shrink-0 disabled:opacity-50"
                    >
                      Enable
                    </button>
                  )}
                </div>

                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="size-9 rounded-xl bg-neo-lime text-[#111111] border-2 border-[#111111] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]">alarm</span>
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-black uppercase text-m-ink">Default Reminder</p>
                      <p className="text-xs font-semibold text-m-ink-3">Pre-selected for new tasks</p>
                    </div>
                  </div>
                  <select
                    aria-label="Default task reminder"
                    value={defaultReminder}
                    onChange={(e) => handleDefaultReminderChange(parseInt(e.target.value, 10))}
                    className="m-input h-9 px-2.5 rounded-xl text-xs font-black outline-none shrink-0 cursor-pointer"
                  >
                    <option value={-1}>None</option>
                    <option value={0}>At time</option>
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                    <option value={60}>1 hour</option>
                    <option value={1440}>1 day</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Google Calendar & Tasks Sync */}
            <div>
              <h3 className="text-[11px] font-black text-m-ink-3 uppercase tracking-widest mb-2 px-0.5">
                Google Sync
              </h3>
              <div className="m-card rounded-2xl divide-y-2 divide-m-line overflow-hidden">
                <div
                  role={googleSyncConnected ? 'button' : undefined}
                  tabIndex={googleSyncConnected ? 0 : undefined}
                  onClick={() => {
                    if (googleSyncConnected) setShowCalendarsDropdown((prev) => !prev);
                  }}
                  onKeyDown={(e) => {
                    if (googleSyncConnected && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setShowCalendarsDropdown((prev) => !prev);
                    }
                  }}
                  className={`p-3.5 flex items-center justify-between gap-3 ${googleSyncConnected ? 'cursor-pointer hover:bg-m-surface-2/60' : ''}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="size-9 rounded-xl bg-neo-cobalt text-white border-2 border-[#111111] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]">sync</span>
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-black uppercase text-m-ink">Calendar & Tasks</p>
                      <p className="text-xs font-semibold text-m-ink-3 truncate">
                        {googleSyncConnected === null
                          ? 'Checking status...'
                          : googleSyncConnected
                            ? `Connected · ${extraCalendars.length} extra ${extraCalendars.length === 1 ? 'calendar' : 'calendars'}`
                            : 'Session expired — reconnect to sync'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {googleSyncConnected ? (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleReconnectGoogle();
                          }}
                          disabled={reconnectingGoogle}
                          className="m-btn-secondary px-3 py-1.5 rounded-xl text-[11px] font-black uppercase shrink-0"
                        >
                          {reconnectingGoogle ? '...' : 'Refresh'}
                        </button>
                        <span
                          className={`material-symbols-outlined text-[20px] text-m-ink-3 transition-transform duration-150 ${
                            showCalendarsDropdown ? 'rotate-180' : ''
                          }`}
                        >
                          expand_more
                        </span>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={handleReconnectGoogle}
                        disabled={reconnectingGoogle}
                        className="m-btn-primary px-3 py-1.5 rounded-xl text-[11px] font-black uppercase shrink-0"
                      >
                        {reconnectingGoogle ? '...' : 'Connect'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Collapsible Subscribed Google Calendars Dropdown (e.g., F1, Holidays) */}
                {googleSyncConnected && showCalendarsDropdown && (
                  <div className="p-3.5 space-y-2.5 bg-m-surface-2/40">
                    <p className="text-[10px] font-black uppercase tracking-widest text-m-ink-3">
                      Subscribed Calendars (e.g. F1)
                    </p>
                    {loadingCalendars ? (
                      <p className="text-xs font-semibold text-m-ink-3">Loading your calendars...</p>
                    ) : extraCalendars.length === 0 ? (
                      <p className="text-xs font-semibold text-m-ink-3">
                        No extra subscribed calendars found in Google Calendar.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {extraCalendars.map((cal) => {
                          const enabled = enabledCalendarIds.includes(cal.id);
                          return (
                            <button
                              key={cal.id}
                              type="button"
                              onClick={() => {
                                const next = enabled
                                  ? enabledCalendarIds.filter((id) => id !== cal.id)
                                  : [...enabledCalendarIds, cal.id];
                                setEnabledCalendarIdsState(next);
                                setEnabledCalendarIds(next);
                                showSettingsMsg(
                                  enabled ? `Removed "${cal.summary}" from Home.` : `Syncing "${cal.summary}" to Home!`
                                );
                              }}
                              className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-m-surface border-2 border-m-line text-left"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className="size-3 rounded-full border border-[#111111] shrink-0"
                                  style={{ backgroundColor: cal.backgroundColor || '#2563EB' }}
                                />
                                <span className="text-xs font-black text-m-ink truncate">{cal.summary}</span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-md border border-[#111111] text-[10px] font-black uppercase shrink-0 ${
                                  enabled ? 'bg-neo-lime text-[#111111]' : 'bg-m-surface-2 text-m-ink-3'
                                }`}
                              >
                                {enabled ? 'On' : 'Off'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Storage & Data */}
            <div>
              <h3 className="text-[11px] font-black text-m-ink-3 uppercase tracking-widest mb-2 px-0.5">
                Data & Storage
              </h3>
              <div className="m-card rounded-2xl divide-y-2 divide-m-line overflow-hidden">
                <button
                  type="button"
                  onClick={handleExportData}
                  disabled={exporting}
                  className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-m-surface-2 transition-colors disabled:opacity-60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="size-9 rounded-xl bg-m-surface-2 border-2 border-[#111111] text-m-ink flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]">download</span>
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-black uppercase text-m-ink">Export Backup</p>
                      <p className="text-xs font-semibold text-m-ink-3">Download events & tasks as JSON</p>
                    </div>
                  </div>
                  {exporting ? (
                    <span className="size-4 border-2 border-m-line border-t-current rounded-full animate-spin shrink-0" />
                  ) : (
                    <span className="material-symbols-outlined text-m-ink-3 text-[18px] shrink-0">chevron_right</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleClearTicketsCache}
                  className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-m-surface-2 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="size-9 rounded-xl bg-m-surface-2 border-2 border-[#111111] text-m-ink flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]">cleaning_services</span>
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-black uppercase text-m-ink">Clear Tickets Cache</p>
                      <p className="text-xs font-semibold text-m-ink-3 tabular-nums">
                        {cacheCount} cached {cacheCount === 1 ? 'ticket' : 'tickets'} on device
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-black uppercase text-[#FF5C39] shrink-0">Clear</span>
                </button>
              </div>
            </div>

            <button
              onClick={logout}
              className="mt-2 w-full py-3 rounded-xl font-black text-xs uppercase tracking-widest bg-neo-coral text-white border-2 border-[#111111] shadow-[4px_4px_0_#111111] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none flex items-center justify-center gap-2 transition-all"
            >
              <span className="material-symbols-outlined text-[17px]">logout</span>
              Log Out
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ProfileScreen;
