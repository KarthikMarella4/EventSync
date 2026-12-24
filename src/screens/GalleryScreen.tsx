import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

const GalleryScreen: React.FC = () => {
  const { user } = useAuth();
  const [photos, setPhotos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState('Recent');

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
      setLoading(true);
      const { data, error } = await supabase
        .from('event_photos')
        .select(`
          id,
          photo_url,
          created_at,
          user_id,
          events (title),
          profiles:user_id (full_name, avatar_url, username)
        `)
        .order('created_at', { ascending: false });
      if (error) throw error;
      if (data) {
        setPhotos(data.map((p: any) => ({
          id: p.id,
          url: p.photo_url,
          title: p.events?.title || 'Unknown Event',
          type: 'Upload',
          userId: p.user_id,
          createdAt: new Date(p.created_at).getTime(),
          user: {
            handle: p.profiles?.username || p.profiles?.full_name || 'User',
            avatar: p.profiles?.avatar_url,
            initials: (p.profiles?.full_name || 'U').charAt(0).toUpperCase(),
          }
        })));
      }
    } catch (error) {
      console.error('Unexpected error in fetchPhotos:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (photo: any) => {
    if (!window.confirm('Are you sure you want to delete this photo?')) return;
    setDeletingId(photo.id);
    try {
      const urlParts = photo.url.split('/event-images/');
      if (urlParts.length > 1) await supabase.storage.from('event-images').remove([urlParts[1]]);
      const { error } = await supabase.from('event_photos').delete().eq('id', photo.id);
      if (error) throw error;
      setPhotos(prev => prev.filter(p => p.id !== photo.id));
    } catch (error: any) {
      alert('Failed to delete photo: ' + error.message);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredPhotos = photos.filter(p => {
    if (activeTab === 'My Uploads' && p.userId !== user?.id) return false;
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return p.title.toLowerCase().includes(q) || p.user.handle.toLowerCase().includes(q);
  });

  return (
    <div className="flex flex-col h-full text-m-ink pb-28 min-h-screen relative">
      {selectedPhoto && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col animate-fade-in">
          <div className="p-4 flex justify-between items-center z-10">
            <button onClick={() => setSelectedPhoto(null)} className="flex items-center justify-center size-10 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors">
              <span className="material-symbols-outlined">close</span>
            </button>
            {user?.id === selectedPhoto.userId && (
              <button onClick={() => { handleDelete(selectedPhoto); setSelectedPhoto(null); }} className="flex items-center justify-center size-10 rounded-full bg-red-500 hover:bg-red-600 text-white transition-colors">
                <span className="material-symbols-outlined">delete</span>
              </button>
            )}
          </div>

          <div className="flex-1 flex items-center justify-center p-4">
            <img src={selectedPhoto.url} alt={selectedPhoto.title} className="max-w-full max-h-[78vh] object-contain rounded-2xl" />
          </div>

          <div className="p-5 flex items-center justify-center">
            <div className="flex items-center gap-3 border border-white/15 px-4 py-3 rounded-full max-w-md w-full text-white">
              {selectedPhoto.user.avatar ? (
                <img src={selectedPhoto.user.avatar} className="size-9 rounded-full object-cover shrink-0" alt="Avatar" />
              ) : (
                <div className="size-9 rounded-full bg-white text-black flex items-center justify-center font-bold text-sm shrink-0">
                  {selectedPhoto.user.initials}
                </div>
              )}
              <div className="min-w-0">
                <h2 className="text-sm font-bold truncate">{selectedPhoto.title}</h2>
                <p className="text-xs text-white/60 truncate">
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
              <h1 className="text-sm font-bold uppercase tracking-widest text-m-ink">Gallery</h1>
              <p className="text-xs text-m-ink-3 tabular-nums">{filteredPhotos.length} photos</p>
            </div>
            <span className="size-9 rounded-full bg-m-surface-2 border border-m-line text-m-ink flex items-center justify-center">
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
              className="m-input w-full h-10 pl-10 pr-4 rounded-full outline-none text-sm font-medium"
              placeholder="Search photos, events, or users..."
              type="text"
            />
          </div>
        </header>

        <section className="px-4 pt-4 pb-2">
          <div className="flex gap-2">
            <button onClick={() => setActiveTab('Recent')} className={`m-chip ${activeTab === 'Recent' ? 'm-chip-active' : ''}`}>
              All Photos
            </button>
            <button onClick={() => setActiveTab('My Uploads')} className={`m-chip ${activeTab === 'My Uploads' ? 'm-chip-active' : ''}`}>
              My Uploads
            </button>
          </div>
        </section>

        <div className="flex-1 px-4 pb-10 mt-3 space-y-7">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 text-m-ink-3 gap-3">
              <div className="size-6 border-2 border-m-line border-t-current rounded-full animate-spin" />
              <p className="text-xs font-bold uppercase tracking-widest">Loading</p>
            </div>
          ) : filteredPhotos.length === 0 ? (
            <div className="m-card rounded-2xl py-14 px-6 text-center flex flex-col items-center">
              <span className="material-symbols-outlined text-3xl text-m-ink-3 mb-2">image_search</span>
              <p className="text-sm font-bold text-m-ink">{searchQuery ? 'No matching photos.' : 'No photos yet.'}</p>
              <p className="text-xs text-m-ink-3 mt-1">Upload memories from your events to see them here.</p>
            </div>
          ) : (
            (() => {
              const groups: { [key: string]: typeof photos } = {};
              filteredPhotos.forEach(p => {
                const key = p.title || 'Ungrouped';
                if (!groups[key]) groups[key] = [];
                groups[key].push(p);
              });

              return Object.entries(groups).map(([groupTitle, groupPhotos]) => (
                <div key={groupTitle}>
                  <div className="flex items-center gap-2 mb-3 px-0.5">
                    <h3 className="text-xs font-bold uppercase tracking-widest text-m-ink truncate">{groupTitle}</h3>
                    <span className="text-[11px] font-bold bg-m-surface-2 text-m-ink-2 border border-m-line px-2 py-0.5 rounded-full tabular-nums">
                      {groupPhotos.length}
                    </span>
                  </div>

                  <div className="columns-2 md:columns-3 lg:columns-4 gap-3 space-y-3">
                    {groupPhotos.map(photo => (
                      <div
                        key={photo.id}
                        onClick={() => setSelectedPhoto(photo)}
                        className={`m-card m-card-interactive break-inside-avoid relative group overflow-hidden rounded-2xl cursor-pointer ${
                          deletingId === photo.id ? 'opacity-50 pointer-events-none' : ''
                        }`}
                      >
                        <img src={photo.url} className="w-full h-auto object-cover" alt={photo.title} loading="lazy" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-0 md:group-hover:opacity-100 transition-opacity duration-200">
                          {user?.id === photo.userId && (
                            <button onClick={(e) => { e.stopPropagation(); handleDelete(photo); }} className="absolute top-2.5 right-2.5 bg-red-500 hover:bg-red-600 rounded-full p-1.5 text-white">
                              <span className="material-symbols-outlined text-[15px]">delete</span>
                            </button>
                          )}
                          <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2">
                            {photo.user.avatar ? (
                              <img src={photo.user.avatar} className="size-5 rounded-full object-cover" alt="Avatar" />
                            ) : (
                              <div className="size-5 rounded-full bg-white text-black flex items-center justify-center text-[10px] font-bold">
                                {photo.user.initials}
                              </div>
                            )}
                            <span className="text-white text-[11px] font-semibold truncate">{photo.user.handle}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ));
            })()
          )}
        </div>
      </div>
    </div>
  );
};

export default GalleryScreen;
