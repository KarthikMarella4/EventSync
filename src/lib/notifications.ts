/**
 * Web Notifications, routed through the service worker when one is available.
 *
 * Important limitation, so nobody mistakes this for push: everything here is
 * scheduled *in the page*. Close the tab and nothing fires. Durable reminders
 * come from Google Calendar's own reminder overrides, which is why
 * ReminderButton writes those too.
 */

let registrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

/**
 * Registers `/sw.js` once per page load. Needed for
 * `ServiceWorkerRegistration.showNotification()`, which is the only path that
 * works on Android and in installed PWAs.
 */
export const ensureServiceWorker = (): Promise<ServiceWorkerRegistration | null> => {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);

  registrationPromise ??= navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .catch((error) => {
      console.warn('Service worker registration failed:', error);
      return null;
    });

  return registrationPromise;
};

export type NotificationPermissionState = NotificationPermission | 'unsupported';

export const notificationPermission = (): NotificationPermissionState =>
  'Notification' in window ? Notification.permission : 'unsupported';

/** Prompts for permission. Returns the resulting state. */
export const requestNotificationPermission =
  async (): Promise<NotificationPermissionState> => {
    if (!('Notification' in window)) return 'unsupported';
    if (Notification.permission !== 'default') return Notification.permission;
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  };

/**
 * Shows a notification if permitted. Returns whether one was actually shown,
 * so callers can fall back to in-app UI rather than assuming it worked.
 */
export async function sendNotification(
  title: string,
  options?: NotificationOptions
): Promise<boolean> {
  if (!('Notification' in window)) return false;

  if (Notification.permission !== 'granted') {
    const state = await requestNotificationPermission();
    if (state !== 'granted') return false;
  }

  const defaultOptions: NotificationOptions = {
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    ...options,
  };

  const registration = await ensureServiceWorker();
  if (registration) {
    try {
      await registration.showNotification(title, defaultOptions);
      return true;
    } catch (error) {
      console.warn('Service worker notification failed, falling back:', error);
    }
  }

  try {
    new Notification(title, defaultOptions);
    return true;
  } catch (error) {
    console.error('Notification API error:', error);
    return false;
  }
}
