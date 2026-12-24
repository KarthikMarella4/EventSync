import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

const GALLERY_CACHE_KEY = 'eventsync_gallery_cache';

const readGalleryCache = (): any[] => {
  try {
    const raw = localStorage.getItem(GALLERY_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeGalleryCache = (items: any[]) => {
  try {
    localStorage.setItem(GALLERY_CACHE_KEY, JSON.stringify(items.slice(0, 60)));
  } catch {
    // ignore storage quota errors
  }
};

const GalleryScreen: React.FC = () => {
  const { user } = useAuth();
  const [photos, setPhotos] = useState<any[]>(() => readGalleryCache());
  const [loading, setLoading] = useState(() => readGalleryCache().length === 0);
  const [searchQuery, setSearchQuery] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<any | null>(null);
  const [confirmDeletePhoto, setConfirmDeletePhoto] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState('Recent');
  const [openFolder, setOpenFolder] = useState<string | null>(null);

  useEffect(() => {
    fetchPhotos();
    const channel = supabase
      .channel('gallery_updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_photos' }, () => fetchPhotos())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const fetchPhotos = async () => {
    try {
      const { data, error } = await supabase
        .from('event_photos')
        .select(`
          id,
          photo_url,
          created_at,
          user_id,
          folder_name,
          events (title),
          profiles:user_id (full_name, avatar_url, username)
        `)
        .order('created_at', { ascending: false });
      if (error) throw error;
      if (data) {
        const mapped = data.map((p: any) => ({
          id: p.id,
          url: p.photo_url,
          title: p.folder_name || p.events?.title || 'Memories',
          type: 'Upload',
          userId: p.user_id,
          createdAt: new Date(p.created_at).getTime(),
          user: {
            handle: p.profiles?.username || p.profiles?.full_name || 'User',
            avatar: p.profiles?.avatar_url,
            initials: (p.profiles?.full_name || 'U').charAt(0).toUpperCase(),
          },
        }));
        setPhotos(mapped);
        writeGalleryCache(mapped);
      }
    } catch (error) {
      console.error('Unexpected error in fetchPhotos:', error);
    } finally {
      setLoading(false);
    }
  };

  const performDelete = async (photo: any) => {
    if (!photo) return;
    setDeletingId(photo.id);
    setConfirmDeletePhoto(null);
    setSelectedPhoto(null);

    const previous = photos;
    const next = photos.filter((p) => p.id !== photo.id);
    setPhotos(next);
    writeGalleryCache(next);

    try {
      const urlParts = photo.url.split('/event-images/');
      if (urlParts.length > 1) {
        await supabase.storage.from('event-images').remove([urlParts[1]]).catch(() => { });
      }
      const { error } = await supabase.from('event_photos').delete().eq('id', photo.id);
      if (error) throw error;
    } catch (error: any) {
      setPhotos(previous);
      writeGalleryCache(previous);
      alert('Failed to delete photo: ' + error.message);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredPhotos = photos.filter((p) => {
    if (activeTab === 'My Uploads' && p.userId !== user?.id) return false;
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return p.title.toLowerCase().includes(q) || p.user.handle.toLowerCase().includes(q);
  });

  return (
    <div className="flex flex-col h-full text-m-ink pb-28 min-h-screen relative">
      {/* In-App Delete Confirmation Modal */}
      {confirmDeletePhoto && (
        <div
          className="m-backdrop z-[80] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setConfirmDeletePhoto(null)}
        >
          <div
            className="m-sheet rounded-2xl p-6 w-full max-w-sm animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center gap-3.5">
              <div className="size-12 rounded-xl bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]">delete</span>
              </div>
              <div>
                <h3 className="text-base font-black uppercase text-m-ink">Delete Photo?</h3>
                <p className="text-sm text-m-ink-3 mt-1 font-medium">
                  This will remove the photo from the gallery.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 w-full mt-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeletePhoto(null)}
                  className="m-btn-secondary w-full py-2.5 rounded-xl font-black uppercase text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => performDelete(confirmDeletePhoto)}
                  className="w-full py-2.5 rounded-xl font-black uppercase text-xs bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">delete</span>
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Photo Lightbox */}
      {selectedPhoto && (
        <div className="fixed inset-0 z-[70] bg-black flex flex-col animate-fade-in">
          <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 flex justify-between items-center z-10 gap-3">
            <button
              type="button"
              onClick={() => setSelectedPhoto(null)}
              aria-label="Close photo"
              className="flex items-center gap-1.5 px-3.5 h-10 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-black uppercase text-xs tracking-wider"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
              <span>Close</span>
            </button>
            {user?.id === selectedPhoto.userId && (
              <button
                type="button"
                onClick={() => setConfirmDeletePhoto(selectedPhoto)}
                aria-label="Delete photo"
                className="flex items-center gap-1.5 px-3.5 h-10 rounded-xl bg-neo-coral text-white border-2 border-white/90 font-black uppercase text-xs tracking-wider"
              >
                <span className="material-symbols-outlined text-[18px]">delete</span>
                <span>Delete</span>
              </button>
            )}
          </div>

          <div className="flex-1 flex items-center justify-center p-4 min-h-0">
            <img
              src={selectedPhoto.url}
              alt={selectedPhoto.title}
              className="max-w-full max-h-[75dvh] object-contain rounded-2xl"
            />
          </div>

          <div className="px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex items-center justify-center">
            <div className="flex items-center gap-3 border border-white/20 bg-white/10 px-4 py-3 rounded-2xl max-w-md w-full text-white">
              {selectedPhoto.user.avatar ? (
                <img src={selectedPhoto.user.avatar} className="size-9 rounded-full object-cover shrink-0" alt="Avatar" />
              ) : (
                <div className="size-9 rounded-full bg-white text-black flex items-center justify-center font-bold text-sm shrink-0">
                  {selectedPhoto.user.initials}
                </div>
              )}
              <div className="min-w-0">
                <h2 className="text-sm font-black uppercase truncate">{selectedPhoto.title}</h2>
                <p className="text-xs text-white/70 truncate">
                  {selectedPhoto.user.handle} · {new Date(selectedPhoto.createdAt).toLocaleDateString()}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto w-full flex flex-col h-full">
        <header className="sticky top-0 z-30 m-header px-4 py-3.5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <h1 className="text-sm font-black uppercase tracking-widest text-m-ink">Gallery</h1>
              <p className="text-xs text-m-ink-3 tabular-nums">{filteredPhotos.length} photos</p>
            </div>
            <span className="size-9 rounded-xl bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">photo_library</span>
            </span>
          </div>

          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-m-ink-3 pointer-events-none">
              <span className="material-symbols-outlined text-[18px]">search</span>
            </span>
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="m-input w-full h-10 pl-10 pr-4 rounded-xl outline-none text-sm font-bold"
              placeholder="Search photos, events, or users..."
              type="text"
            />
          </div>
        </header>

        <section className="px-4 pt-4 pb-2">
          {openFolder ? (
            <button
              type="button"
              onClick={() => setOpenFolder(null)}
              className="m-btn-secondary px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              Back to Folders
            </button>
          ) : (
            <div className="flex gap-2">
              <button onClick={() => setActiveTab('Recent')} className={`m-chip ${activeTab === 'Recent' ? 'm-chip-active' : ''}`}>
                All Folders
              </button>
              <button onClick={() => setActiveTab('My Uploads')} className={`m-chip ${activeTab === 'My Uploads' ? 'm-chip-active' : ''}`}>
                My Uploads
              </button>
            </div>
          )}
        </section>

        <div className="flex-1 px-4 pb-10 mt-3 space-y-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 text-m-ink-3 gap-3">
              <div className="size-6 border-2 border-m-line border-t-current rounded-full animate-spin" />
              <p className="text-xs font-bold uppercase tracking-widest">Loading</p>
            </div>
          ) : filteredPhotos.length === 0 ? (
            <div className="m-card rounded-2xl py-14 px-6 text-center flex flex-col items-center">
              <span className="material-symbols-outlined text-3xl text-m-ink-3 mb-2">image_search</span>
              <p className="text-sm font-black uppercase text-m-ink">{searchQuery ? 'No matching photos.' : 'No photos yet.'}</p>
              <p className="text-xs text-m-ink-3 mt-1">Upload memories from your events to see them here.</p>
            </div>
          ) : openFolder ? (
            (() => {
              const folderPhotos = filteredPhotos.filter((p) => (p.title || 'Ungrouped') === openFolder);
              return (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 px-0.5">
                    <span className="material-symbols-outlined text-[18px] text-[#2563EB]">folder_open</span>
                    <h3 className="text-xs font-black uppercase tracking-widest text-m-ink truncate">{openFolder}</h3>
                    <span className="text-[11px] font-black bg-neo-lime text-[#111111] border-2 border-[#111111] px-2 py-0.5 rounded-full tabular-nums">
                      {folderPhotos.length}
                    </span>
                  </div>

                  {folderPhotos.length === 0 ? (
                    <div className="m-card rounded-2xl p-8 text-center">
                      <p className="text-sm font-black uppercase text-m-ink">Folder is empty</p>
                      <button
                        type="button"
                        onClick={() => setOpenFolder(null)}
                        className="m-btn-primary mt-3 px-4 py-2 rounded-xl text-xs font-black uppercase"
                      >
                        Back to Folders
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {folderPhotos.map((photo) => (
                        <div
                          key={photo.id}
                          onClick={() => setSelectedPhoto(photo)}
                          className={`m-card m-card-interactive relative flex flex-col overflow-hidden rounded-2xl cursor-pointer ${deletingId === photo.id ? 'opacity-50 pointer-events-none' : ''
                            }`}
                        >
                          <div className="relative aspect-square w-full bg-m-surface-2 overflow-hidden">
                            <img
                              src={photo.url}
                              className="w-full h-full object-cover"
                              alt={photo.title}
                              loading="lazy"
                              decoding="async"
                            />
                            {user?.id === photo.userId && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeletePhoto(photo);
                                }}
                                aria-label="Delete photo"
                                className="absolute top-2 right-2 size-8 rounded-lg bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center z-10 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                              >
                                <span className="material-symbols-outlined text-[16px]">delete</span>
                              </button>
                            )}
                          </div>

                          <div className="ticket-perf bg-m-surface px-2.5 py-2 flex items-center gap-2">
                            {photo.user.avatar ? (
                              <img
                                src={photo.user.avatar}
                                className="size-6 rounded-lg border border-[#111111] object-cover shrink-0"
                                alt="Avatar"
                              />
                            ) : (
                              <div className="size-6 rounded-lg bg-neo-cobalt text-white border border-[#111111] flex items-center justify-center text-[10px] font-black shrink-0">
                                {photo.user.initials}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-black uppercase tracking-tight text-m-ink truncate leading-tight">
                                {photo.user.handle}
                              </p>
                              <p className="text-[10px] font-bold text-m-ink-3 tabular-nums leading-tight mt-0.5">
                                {new Date(photo.createdAt).toLocaleDateString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                })}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            (() => {
              const groups: { [key: string]: typeof photos } = {};
              filteredPhotos.forEach((p) => {
                const key = p.title || 'Ungrouped';
                if (!groups[key]) groups[key] = [];
                groups[key].push(p);
              });

              const folderColors = ['bg-neo-cobalt text-white', 'bg-neo-lime text-[#111111]', 'bg-neo-coral text-white'];

              return (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {Object.entries(groups).map(([folderName, folderPhotos], idx) => {
                    const tabCls = folderColors[idx % folderColors.length];
                    const previews = folderPhotos.slice(0, 4);

                    return (
                      <button
                        key={folderName}
                        type="button"
                        onClick={() => setOpenFolder(folderName)}
                        className="text-left group cursor-pointer focus:outline-none"
                      >
                        {/* Folder Tab */}
                        <div className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-t-xl border-2 border-b-0 border-[#111111] ${tabCls} text-[10px] font-black uppercase tracking-wider`}>
                          <span className="material-symbols-outlined text-[13px]">folder</span>
                          <span>{folderPhotos.length} {folderPhotos.length === 1 ? 'Photo' : 'Photos'}</span>
                        </div>

                        {/* Folder Body */}
                        <div className="m-card m-card-interactive rounded-2xl rounded-tl-none overflow-hidden flex flex-col">
                          <div className="relative aspect-square w-full bg-m-surface-2 overflow-hidden">
                            {previews.length === 1 && (
                              <img
                                src={previews[0].url}
                                alt={folderName}
                                className="w-full h-full object-cover"
                                loading="lazy"
                                decoding="async"
                              />
                            )}

                            {previews.length === 2 && (
                              <div className="grid grid-cols-2 gap-0.5 w-full h-full bg-[#111111]">
                                {previews.map((p) => (
                                  <img
                                    key={p.id}
                                    src={p.url}
                                    alt={folderName}
                                    className="w-full h-full object-cover"
                                    loading="lazy"
                                    decoding="async"
                                  />
                                ))}
                              </div>
                            )}

                            {previews.length === 3 && (
                              <div className="grid grid-cols-2 grid-rows-2 gap-0.5 w-full h-full bg-[#111111]">
                                <img
                                  src={previews[0].url}
                                  alt={folderName}
                                  className="row-span-2 w-full h-full object-cover"
                                  loading="lazy"
                                  decoding="async"
                                />
                                <img
                                  src={previews[1].url}
                                  alt={folderName}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                  decoding="async"
                                />
                                <img
                                  src={previews[2].url}
                                  alt={folderName}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                  decoding="async"
                                />
                              </div>
                            )}

                            {previews.length >= 4 && (
                              <div className="grid grid-cols-2 grid-rows-2 gap-0.5 w-full h-full bg-[#111111]">
                                {previews.map((p, i) => (
                                  <div key={p.id} className="relative w-full h-full overflow-hidden">
                                    <img
                                      src={p.url}
                                      alt={folderName}
                                      className="w-full h-full object-cover"
                                      loading="lazy"
                                      decoding="async"
                                    />
                                    {i === 3 && folderPhotos.length > 4 && (
                                      <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                                        <span className="text-white text-sm font-black tracking-tight tabular-nums">
                                          +{folderPhotos.length - 3}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="ticket-perf bg-m-surface px-3 py-2.5 flex items-center justify-between gap-2">
                            <p className="text-xs font-black uppercase tracking-tight text-m-ink truncate">
                              {folderName}
                            </p>
                            <span className="material-symbols-outlined text-[16px] text-m-ink-3 shrink-0">
                              chevron_right
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })()
          )}
        </div>
      </div>
    </div>
  );
};

export default GalleryScreen;
