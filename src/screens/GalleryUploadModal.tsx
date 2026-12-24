import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

interface GalleryUploadModalProps {
  onClose: () => void;
  onUploadComplete: () => void;
  initialEventId?: string | null;
}

export const GalleryUploadModal: React.FC<GalleryUploadModalProps> = ({ onClose, onUploadComplete, initialEventId }) => {
  const { user } = useAuth();
  const [events, setEvents] = useState<any[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>(initialEventId || '');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (user) fetchEvents();
  }, [user]);

  const fetchEvents = async () => {
    try {
      const { data, error } = await supabase.from('events').select('id, title, date').order('created_at', { ascending: false });
      if (error) throw error;
      if (data) {
        setEvents(data);
        if (initialEventId && data.some((e: any) => e.id === initialEventId)) {
          setSelectedEventId(initialEventId);
        } else if (data.length > 0) {
          setSelectedEventId(data[0].id);
        }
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

  const handleUpload = async () => {
    if (!file || !selectedEventId) return;
    setUploading(true);
    try {
      const fileName = `gallery/${selectedEventId}/${Math.random()}.${file.name.split('.').pop()}`;
      const { error: uploadError } = await supabase.storage.from('event-images').upload(fileName, file);
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('event-images').getPublicUrl(fileName);
      const { error: dbError } = await supabase.from('event_photos').insert({ event_id: selectedEventId, user_id: user?.id, photo_url: publicUrl });
      if (dbError) throw dbError;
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
    <div className="m-backdrop z-[60] flex items-center justify-center p-4 animate-fade-in">
      <div className="m-sheet rounded-3xl w-full max-w-sm overflow-hidden animate-pop-in">
        <div className="flex items-center justify-between p-4 border-b border-m-line">
          <h3 className="text-sm font-bold uppercase tracking-widest text-m-ink">Upload Photo</h3>
          <button onClick={onClose} className="m-btn-icon size-8">
            <span className="material-symbols-outlined text-[17px]">close</span>
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3 mb-1.5">Event</label>
            {loadingEvents ? (
              <div className="h-11 skeleton rounded-xl" />
            ) : events.length === 0 ? (
              <p className="text-xs text-red-500">No events found. Create an event first.</p>
            ) : (
              <div className="relative">
                <select value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)} className="m-input w-full h-11 pl-4 pr-9 rounded-xl outline-none appearance-none text-sm font-medium">
                  {events.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
                </select>
                <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-m-ink-3">
                  <span className="material-symbols-outlined text-[18px]">expand_more</span>
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3 mb-1.5">Photo</label>
            <div
              onClick={() => fileInputRef.current?.click()}
              className={`w-full aspect-video rounded-2xl border border-dashed flex flex-col items-center justify-center cursor-pointer transition-colors overflow-hidden relative group ${previewUrl ? 'border-m-line' : 'border-m-line bg-m-surface-2 hover:border-current'
                }`}
            >
              {previewUrl ? (
                <>
                  <img src={previewUrl} className="w-full h-full object-cover" alt="Preview" />
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="px-3.5 py-1.5 rounded-full bg-white text-black font-bold text-xs uppercase tracking-wider">Change</span>
                  </div>
                </>
              ) : (
                <div className="text-center p-4">
                  <span className="size-10 bg-m-primary text-m-primary-fg rounded-full flex items-center justify-center mx-auto mb-2">
                    <span className="material-symbols-outlined text-[20px]">add_photo_alternate</span>
                  </span>
                  <p className="text-xs font-bold uppercase tracking-wider text-m-ink-2">Select Photo</p>
                </div>
              )}
              <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
            </div>
          </div>

          <button onClick={handleUpload} disabled={uploading || !file || !selectedEventId} className="m-btn-primary w-full h-12 font-bold rounded-full disabled:opacity-45 flex items-center justify-center gap-2 text-xs uppercase tracking-widest">
            {uploading ? <span className="size-4 border-2 border-current/30 border-t-current rounded-full animate-spin" /> : (<><span className="material-symbols-outlined text-[18px]">cloud_upload</span><span>Upload</span></>)}
          </button>
        </div>
      </div>
    </div>
  );
};
