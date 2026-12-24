/**
 * Domain types — the camelCase shapes the UI works with.
 *
 * These are deliberately *not* the database row types: those live in
 * `src/types/supabase.ts` and mirror the SQL schema's snake_case columns. The
 * mapping between the two happens at the fetch boundary in each screen.
 */

export type Screen = 'home' | 'dashboard' | 'create' | 'gallery' | 'profile';

export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  occupation?: string;
  isAuthenticated: boolean;
}

export interface Event {
  id: string;
  title: string;
  description?: string;
  /** `YYYY-MM-DD`, local wall-clock. Use `src/lib/date.ts` to read it. */
  date: string;
  /** Optional `YYYY-MM-DD` end date for multi-day events. */
  endDate?: string;
  /** `HH:MM`, 24-hour. */
  time: string;
  venue?: string;
  location: string;
  /** Optional Google Maps / map URL for the event location. */
  mapLink?: string;
  /** Empty string when the event has no image; screens render a fallback. */
  imageUrl: string;
  category: string;
  creatorId?: string;
  googleCalendarEventId?: string;
}

export interface Photo {
  id: string;
  url: string;
  eventId: string;
  eventTitle?: string;
  createdAt: string;
}

export interface Task {
  id: string;
  userId: string;
  title: string;
  description?: string;
  /** ISO timestamp. */
  dueDate?: string;
  isCompleted: boolean;
  /** ISO timestamp. */
  reminderTime?: string;
  createdAt: string;
  googleTaskId?: string;
  googleCalendarEventId?: string;
}

export type NotificationType = 'reminder' | 'invite' | 'update' | 'photo';

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  message: string;
  isRead: boolean;
  relatedId?: string;
  createdAt: string;
}
