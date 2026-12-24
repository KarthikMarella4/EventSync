/**
 * Hand-maintained mirror of `database/supabase_schema.sql`.
 *
 * This is what makes `supabase` a typed client instead of `any`: without it,
 * every misspelled column and every non-existent field in an `.insert()`
 * silently compiles and only fails at runtime against the real database.
 *
 * If you change the SQL schema, change this file in the same commit.
 *
 * Every row below is a `type` alias, never an `interface`. That is not a style
 * choice: supabase-js constrains each table to `Row: Record<string, unknown>`,
 * and TypeScript only gives *type aliases* an implicit index signature. Declare
 * a row as an `interface` and the whole schema silently fails that constraint,
 * `Schema` resolves to `never`, and every `.insert()` argument is rejected as
 * "not assignable to parameter of type 'never'".
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

/**
 * Builds the Row/Insert/Update triple PostgREST expects.
 * `Req` lists the columns that have no default and must be supplied on insert.
 */
type TableDef<Row extends Record<string, unknown>, Req extends keyof Row> = {
  Row: Row;
  Insert: Pick<Row, Req> & Partial<Omit<Row, Req>>;
  Update: Partial<Row>;
  Relationships: [];
};

export type ProfileRow = {
  id: string;
  updated_at: string | null;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  occupation: string | null;
  website: string | null;
};

export type EventRow = {
  id: string;
  created_at: string;
  title: string;
  description: string | null;
  category: string | null;
  /** `date` is a text column in the schema, not a Postgres date. Format: YYYY-MM-DD. */
  date: string | null;
  /** Optional `YYYY-MM-DD` end date for multi-day events. */
  end_date?: string | null;
  /** `time` is a text column too. Format: HH:MM. */
  time: string | null;
  venue?: string | null;
  location: string | null;
  map_link?: string | null;
  image_url: string | null;
  creator_id: string;
  google_calendar_event_id: string | null;
};

export type EventPhotoRow = {
  id: string;
  created_at: string;
  event_id: string | null;
  user_id: string;
  photo_url: string;
  folder_name?: string | null;
};

export type TaskRow = {
  id: string;
  created_at: string;
  user_id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  is_completed: boolean;
  is_overdue: boolean;
  google_task_id: string | null;
  google_calendar_event_id: string | null;
  reminder_time: string | null;
};

export type NotificationKind = 'reminder' | 'invite' | 'update' | 'photo';

export type NotificationRow = {
  id: string;
  created_at: string;
  user_id: string;
  type: NotificationKind;
  message: string;
  is_read: boolean;
  related_id: string | null;
};

export type TicketRow = {
  id: string;
  created_at: string;
  user_id: string;
  type: string;
  title: string;
  /**
   * Storage object path inside the private `tickets` bucket
   * (e.g. `<user-id>/1699999999.pdf`).
   *
   * Rows created before the bucket was made private hold a full public URL
   * instead; use `resolveTicketPath()` in `src/lib/tickets.ts` to read either.
   */
  file_url: string;
};

export type EventParticipantRow = {
  id: string;
  event_id: string;
  user_id: string;
  joined_at: string;
};

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '12';
  };
  public: {
    Tables: {
      profiles: TableDef<ProfileRow, 'id'>;
      events: TableDef<EventRow, 'title' | 'creator_id'>;
      event_photos: TableDef<EventPhotoRow, 'user_id' | 'photo_url'>;
      tasks: TableDef<TaskRow, 'user_id' | 'title'>;
      notifications: TableDef<NotificationRow, 'user_id' | 'type' | 'message'>;
      tickets: TableDef<TicketRow, 'user_id' | 'type' | 'title' | 'file_url'>;
      event_participants: TableDef<EventParticipantRow, 'event_id' | 'user_id'>;
    };
    Views: Record<never, never>;
    Functions: Record<never, never>;
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
