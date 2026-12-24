/**
 * Ticket file storage.
 *
 * The `tickets` bucket holds boarding passes, train tickets and event PDFs —
 * documents with names, seat numbers and barcodes on them. It used to be a
 * public bucket, which meant every uploaded ticket was fetchable by anyone who
 * knew (or guessed) `<user-id>/<timestamp>.<ext>`, with no session required.
 *
 * The bucket is now private and reads go through short-lived signed URLs.
 * `tickets.file_url` stores the object *path*; `resolveTicketPath` also accepts
 * the full public URLs written by the old code so existing rows keep working.
 */

import { supabase } from './supabase';

const BUCKET = 'tickets';
const LEGACY_PUBLIC_MARKER = '/storage/v1/object/public/tickets/';
const SIGNED_MARKER = '/storage/v1/object/sign/tickets/';

/** Turns whatever is in `tickets.file_url` into a storage object path. */
export const resolveTicketPath = (fileUrl: string): string => {
  for (const marker of [LEGACY_PUBLIC_MARKER, SIGNED_MARKER]) {
    if (fileUrl.includes(marker)) {
      const tail = fileUrl.split(marker)[1] ?? '';
      return decodeURIComponent(tail.split('?')[0]);
    }
  }
  return fileUrl.replace(/^\/+/, '');
};

/** Uploads a ticket and returns the storage path to persist in the row. */
export const uploadTicketFile = async (userId: string, file: File): Promise<string> => {
  const extension = file.name.includes('.') ? file.name.split('.').pop() : 'bin';
  const path = `${userId}/${Date.now()}-${crypto.randomUUID()}.${extension}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '3600',
    contentType: file.type || undefined,
    upsert: false,
  });
  if (error) throw error;

  return path;
};

/**
 * Creates a temporary URL the browser can render.
 * @param expiresInSeconds defaults to 15 minutes — long enough to read a PDF,
 *        short enough that a copied link stops working quickly.
 */
export const getTicketViewUrl = async (
  fileUrl: string,
  expiresInSeconds = 900
): Promise<string> => {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(resolveTicketPath(fileUrl), expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Could not create a link for this ticket.');
  }
  return data.signedUrl;
};

/** Removes the stored object. Returns the storage error, if any, for logging. */
export const removeTicketFile = async (fileUrl: string) => {
  const { error } = await supabase.storage.from(BUCKET).remove([resolveTicketPath(fileUrl)]);
  return error;
};
