import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

interface GalleryUploadModalProps {
  onClose: () => void;
  onUploadComplete: () => void;
  initialEventId?: string | null;
}

const CUSTOM_FOLDER_VALUE = '__custom__';

export const GalleryUploadModal: React.FC<GalleryUploadModalProps> = ({
  onClose,
  onUploadComplete,
  initialEventId,
}) => {
  const { user } = useAuth();
  const [events, setEvents] = useState<any[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>(initialEventId || '');
  const [customFolderName, setCustomFolderName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (user) fetchEvents();
  }, [user]);

  const fetchEvents = async () => {
    if (!user?.id) {
      setLoadingEvents(false);
      return;
    }
    try {
      // Only fetch events created by THIS user (never other users' events)
      const { data: ownData, error } = await supabase
        .from('events')
        .select('id, title, date, creator_id')
        .eq('creator_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;

      const ownEvents = ownData || [];

      // Also include events this user explicitly joined via invite link
      let joinedEvents: any[] = [];
      try {
        const { data: memberships } = await supabase
          .from('event_participants')
          .select('event_id')
          .eq('user_id', user.id);
        const ownIds = new Set(ownEvents.map((e) => e.id));
        const missingIds = (memberships || [])
          .map((m) => m.event_id)
          .filter((id) => Boolean(id) && !ownIds.has(id));
        if (missingIds.length > 0) {
          const { data: joinedData } = await supabase
            .from('events')
            .select('id, title, date, creator_id')
            .in('id', missingIds);
          joinedEvents = joinedData || [];
        }
      } catch {
        // Safe fallback if event_participants table hasn't been created yet
      }

      const merged = [...ownEvents, ...joinedEvents];
      setEvents(merged);
      if (initialEventId && merged.some((e) => e.id === initialEventId)) {
        setSelectedEventId(initialEventId);
      } else if (merged.length > 0) {
        setSelectedEventId(merged[0].id);
      } else {
        setSelectedEventId(CUSTOM_FOLDER_VALUE);
      }
    } catch (error) {
      console.error('Error fetching events:', error);
    } finally {
      setLoadingEvents(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const f = e.target.files[0];
      setFile(f);
      setPreviewUrl(URL.createObjectURL(f));
    }
  };

  const isCustomFolder = selectedEventId === CUSTOM_FOLDER_VALUE;
  const canUpload =
    !uploading &&
    Boolean(file) &&
    (isCustomFolder ? Boolean(customFolderName.trim()) : Boolean(selectedEventId));

  const handleUpload = async () => {
    if (!user?.id || !file) return;
    if (isCustomFolder && !customFolderName.trim()) return;
    if (!isCustomFolder && !selectedEventId) return;

    setUploading(true);
    try {
      const ext = file.name.split('.').pop() || 'jpg';
      const folderSegment = isCustomFolder
        ? `custom/${user.id}`
        : selectedEventId;
      const fileName = `gallery/${folderSegment}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('event-images')
        .upload(fileName, file);
      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('event-images')
        .getPublicUrl(fileName);

      const payload = isCustomFolder
        ? {
            event_id: null,
            folder_name: customFolderName.trim(),
            user_id: user.id,
            photo_url: publicUrl,
          }
        : {
            event_id: selectedEventId,
            user_id: user.id,
            photo_url: publicUrl,
          };

      const { error: dbError } = await supabase.from('event_photos').insert(payload);
      if (dbError) {
        if (isCustomFolder) {
          throw new Error(
            `${dbError.message} (Run database/gallery_custom_folders.sql in Supabase SQL Editor once.)`
          );
        }
        throw dbError;
      }

      alert('Photo uploaded successfully!');
      onUploadComplete();
      onClose();
    } catch (error: any) {
      alert('Upload failed: ' + error.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="m-backdrop z-[65] flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="m-sheet rounded-3xl w-full max-w-sm overflow-hidden animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b-2 border-m-line">
          <h3 className="text-sm font-black uppercase tracking-widest text-m-ink">Upload Photo</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload modal"
            className="size-8 rounded-lg bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[17px]">close</span>
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          {/* Event or Custom Folder Dropdown */}
          <div className="space-y-2.5">
            <label className="block text-[11px] font-black uppercase tracking-wider text-m-ink-3">
              Event / Folder
            </label>
            {loadingEvents ? (
              <div className="h-11 skeleton rounded-xl" />
            ) : (
              <div className="relative">
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="m-input w-full h-11 pl-4 pr-9 rounded-xl outline-none appearance-none text-sm font-bold cursor-pointer"
                >
                  {events.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
                  <option value={CUSTOM_FOLDER_VALUE}>+ Add Custom Folder</option>
                </select>
                <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-m-ink-3">
                  <span className="material-symbols-outlined text-[18px]">expand_more</span>
                </span>
              </div>
            )}

            {isCustomFolder && (
              <input
                type="text"
                autoFocus
                value={customFolderName}
                onChange={(e) => setCustomFolderName(e.target.value)}
                placeholder="Type folder name (e.g. Trip, Memories)..."
                className="m-input w-full h-10 px-4 rounded-xl outline-none text-sm font-bold"
              />
            )}
          </div>

          {/* Photo File Picker */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-black uppercase tracking-wider text-m-ink-3">
              Photo
            </label>
            <div
              onClick={() => fileInputRef.current?.click()}
              className={`w-full aspect-video rounded-2xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer overflow-hidden relative ${
                previewUrl ? 'border-m-line bg-black' : 'border-m-line bg-m-surface-2'
              }`}
            >
              {previewUrl ? (
                <>
                  <img src={previewUrl} className="w-full h-full object-cover" alt="Preview" />
                  <span className="absolute bottom-2.5 right-2.5 px-3 py-1 rounded-lg bg-white text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111] font-black text-[10px] uppercase tracking-wider">
                    Change
                  </span>
                </>
              ) : (
                <div className="text-center p-4">
                  <span className="size-10 bg-neo-lime text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111] rounded-xl flex items-center justify-center mx-auto mb-2">
                    <span className="material-symbols-outlined text-[20px]">add_photo_alternate</span>
                  </span>
                  <p className="text-xs font-black uppercase tracking-wider text-m-ink-2">
                    Tap to Select Photo
                  </p>
                </div>
              )}
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="image/*"
                className="hidden"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleUpload}
            disabled={!canUpload}
            className="m-btn-primary w-full h-12 font-black rounded-xl disabled:opacity-45 flex items-center justify-center gap-2 text-xs uppercase tracking-widest"
          >
            {uploading ? (
              <span className="size-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
            ) : (
              <>
                <span className="material-symbols-outlined text-[18px]">cloud_upload</span>
                <span>Upload Photo</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
