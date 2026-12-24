import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { TicketUploadModal } from './TicketUploadModal';

interface TicketsListModalProps {
  onClose: () => void;
}

const ticketsMemoryCache = new Map<string, any[]>();
const cacheKey = (userId: string) => `eventsync_tickets_${userId}`;

const readCachedTickets = (userId?: string): any[] => {
  if (!userId) return [];
  const mem = ticketsMemoryCache.get(userId);
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        ticketsMemoryCache.set(userId, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return [];
};

const writeCachedTickets = (userId: string, rows: any[]) => {
  ticketsMemoryCache.set(userId, rows);
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(rows));
  } catch {
    // Ignore quota/storage errors
  }
};

export const prefetchTickets = async (userId?: string) => {
  if (!userId) return;
  const { data } = await supabase
    .from('tickets')
    .select('id, title, type, file_url, created_at, user_id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (data) writeCachedTickets(userId, data);
};

export const TicketsListModal: React.FC<TicketsListModalProps> = ({ onClose }) => {
  const { user } = useAuth();
  const initialCached = readCachedTickets(user?.id);
  const [tickets, setTickets] = useState<any[]>(initialCached);
  const [isLoading, setIsLoading] = useState(initialCached.length === 0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [previewFile, setPreviewFile] = useState<{ url: string; type: string; title: string } | null>(null);

  const fetchTickets = useCallback(async (showSpinner = false) => {
    if (!user?.id) return;
    if (showSpinner) setIsLoading(true);
    else setIsRefreshing(true);
    const { data } = await supabase
      .from('tickets')
      .select('id, title, type, file_url, created_at, user_id')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (data) {
      setTickets(data);
      writeCachedTickets(user.id, data);
    }
    setIsLoading(false);
    setIsRefreshing(false);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    const cached = readCachedTickets(user.id);
    if (cached.length > 0) {
      setTickets(cached);
      setIsLoading(false);
      fetchTickets(false);
    } else {
      fetchTickets(true);
    }
  }, [user?.id, fetchTickets]);

  const handleDelete = async (ticket: any) => {
    if (!confirm('Are you sure you want to delete this ticket?')) return;
    const previous = tickets;
    const next = tickets.filter(t => t.id !== ticket.id);
    setTickets(next);
    if (user?.id) writeCachedTickets(user.id, next);

    try {
      const dbPromise = supabase.from('tickets').delete().eq('id', ticket.id);
      const storagePath = ticket.file_url?.split('/storage/v1/object/public/tickets/')[1];
      const storagePromise = storagePath
        ? supabase.storage.from('tickets').remove([storagePath])
        : Promise.resolve();
      const [{ error: dbError }] = await Promise.all([dbPromise, storagePromise]);
      if (dbError) throw dbError;
    } catch (error: any) {
      setTickets(previous);
      if (user?.id) writeCachedTickets(user.id, previous);
      alert('Failed to delete ticket: ' + error.message);
    }
  };

  const handlePreview = (ticket: any) => {
    setPreviewFile({
      url: ticket.file_url,
      type: ticket.file_url.toLowerCase().endsWith('.pdf') ? 'pdf' : 'image',
      title: ticket.title
    });
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'movie': return 'movie';
      case 'train': return 'train';
      case 'flight': return 'flight';
      default: return 'confirmation_number';
    }
  };

  return (
    <div className="m-backdrop z-50 flex items-center justify-center p-4 animate-fade-in">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="m-sheet w-full max-w-md h-[80vh] rounded-2xl overflow-hidden flex flex-col relative z-50 animate-pop-in">
        <div className="p-4 border-b-2 border-m-line flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-sm font-black uppercase tracking-widest text-m-ink flex items-center gap-2">
              Tickets
              {isRefreshing && <span className="size-3 border-2 border-m-line border-t-current rounded-full animate-spin" />}
            </h2>
            <p className="text-xs font-bold text-m-ink-3 tabular-nums">{tickets.length} saved</p>
          </div>
          <div className="flex gap-2 items-center">
            <button onClick={() => setShowUpload(true)} className="m-btn-primary py-1.5 px-3.5 rounded-xl flex items-center gap-1 text-xs font-black uppercase">
              <span className="material-symbols-outlined text-[15px]">add</span>
              New
            </button>
            <button onClick={onClose} className="m-btn-icon size-8">
              <span className="material-symbols-outlined text-[17px]">close</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 no-scrollbar">
          {isLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="m-card rounded-2xl overflow-hidden">
                  <div className="skeleton h-28 rounded-none" />
                  <div className="ticket-perf p-3.5 flex items-center justify-between">
                    <div className="space-y-1.5 flex-1">
                      <div className="skeleton h-4 w-2/3" />
                      <div className="skeleton h-3 w-1/3" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : tickets.length === 0 ? (
            <div className="text-center py-14 text-m-ink-3 flex flex-col items-center">
              <span className="material-symbols-outlined text-3xl mb-2">confirmation_number</span>
              <p className="text-sm font-black uppercase text-m-ink-2">No tickets saved.</p>
              <p className="text-xs mt-1 font-medium">Tap New to add a pass or PDF.</p>
            </div>
          ) : (
            tickets.map((ticket, idx) => {
              const isPdf = ticket.file_url.toLowerCase().endsWith('.pdf');
              const badgeClass = idx % 3 === 0 ? 'bg-neo-lime' : idx % 3 === 1 ? 'bg-neo-coral' : 'bg-neo-cobalt';
              return (
                <div key={ticket.id} onClick={() => handlePreview(ticket)} className="m-card m-card-interactive relative w-full rounded-2xl overflow-hidden group cursor-pointer">
                  <div className="relative h-28 overflow-hidden bg-m-surface-2">
                    {isPdf ? (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="material-symbols-outlined text-5xl text-m-ink-4">picture_as_pdf</span>
                      </div>
                    ) : (
                      <img
                        src={ticket.file_url}
                        alt={ticket.title}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDelete(ticket); }}
                      className="absolute top-2.5 left-2.5 size-8 bg-neo-coral border-2 border-[#111111] rounded-lg flex items-center justify-center shadow-[2px_2px_0_#111111]"
                    >
                      <span className="material-symbols-outlined text-[16px]">delete</span>
                    </button>
                    <div className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 border-2 border-[#111111] rounded-md shadow-[2px_2px_0_#111111] ${badgeClass}`}>
                      <p className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                        <span className="material-symbols-outlined text-[13px]">{getIcon(ticket.type)}</span>
                        {ticket.type}
                      </p>
                    </div>
                  </div>
                  <div className="ticket-perf p-3.5 flex items-center justify-between gap-3 bg-m-surface">
                    <div className="min-w-0">
                      <h4 className="text-m-ink text-sm font-black uppercase tracking-tight truncate">{ticket.title}</h4>
                      <p className="text-m-ink-3 text-[11px] font-bold uppercase tracking-wider mt-0.5">Tap to open pass</p>
                    </div>
                    <span className="size-8 rounded-lg bg-m-surface-2 border-2 border-m-line flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {showUpload && <TicketUploadModal onClose={() => setShowUpload(false)} onUploadComplete={() => fetchTickets(false)} />}
      </div>

      {previewFile && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="m-backdrop" onClick={() => setPreviewFile(null)} />
          <div className="m-sheet relative w-full max-w-4xl h-[82vh] rounded-2xl overflow-hidden flex flex-col animate-pop-in">
            <div className="p-4 border-b-2 border-m-line flex justify-between items-center shrink-0">
              <h3 className="font-black uppercase text-sm truncate pr-4 text-m-ink">{previewFile.title}</h3>
              <button onClick={() => setPreviewFile(null)} className="m-btn-icon size-8">
                <span className="material-symbols-outlined text-[17px]">close</span>
              </button>
            </div>
            <div className="flex-1 bg-m-base overflow-hidden flex items-center justify-center">
              {previewFile.type === 'pdf' ? (
                <iframe src={previewFile.url} className="w-full h-full border-none" />
              ) : (
                <img src={previewFile.url} alt="Preview" decoding="async" className="max-w-full max-h-full object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
