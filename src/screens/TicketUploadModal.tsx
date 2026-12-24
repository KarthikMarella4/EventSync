import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

interface TicketUploadModalProps {
  onClose: () => void;
  onUploadComplete: () => void;
}

export const TicketUploadModal: React.FC<TicketUploadModalProps> = ({ onClose, onUploadComplete }) => {
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [ticketType, setTicketType] = useState<string>('Movie');
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) setFile(e.target.files[0]);
  };

  const handleUpload = async () => {
    if (!file || !title || !user || !ticketType) return alert('Please fill in all fields (File, Title, Type).');
    setIsUploading(true);
    try {
      const fileName = `${user.id}/${Date.now()}.${file.name.split('.').pop()}`;
      const { error: uploadError } = await supabase.storage.from('tickets').upload(fileName, file);
      if (uploadError) throw new Error(`Storage: ${uploadError.message}`);
      const { data: { publicUrl } } = supabase.storage.from('tickets').getPublicUrl(fileName);
      const { error: dbError } = await supabase.from('tickets').insert({ user_id: user.id, title, type: ticketType.toLowerCase(), file_url: publicUrl });
      if (dbError) throw new Error(`Database: ${dbError.message}`);
      alert('Ticket uploaded successfully!');
      onUploadComplete();
      onClose();
    } catch (error: any) {
      alert(`Upload failed: ${error.message}`);
    } finally {
      setIsUploading(false);
    }
  };

  const suggestions = ['Movie', 'Train', 'Flight', 'Concert', 'Bus'];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center pointer-events-none">
      <div className="m-backdrop pointer-events-auto" onClick={onClose} />
      <div className="m-sheet w-full sm:w-[400px] rounded-t-3xl sm:rounded-3xl p-5 pointer-events-auto animate-sheet-up sm:animate-pop-in relative">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-sm font-bold uppercase tracking-widest text-m-ink">Upload Ticket</h2>
          <button onClick={onClose} className="m-btn-icon size-8">
            <span className="material-symbols-outlined text-[17px]">close</span>
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3 mb-2">Type</label>
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {suggestions.map(type => (
                <button key={type} type="button" onClick={() => setTicketType(type)} className={`m-chip ${ticketType.toLowerCase() === type.toLowerCase() ? 'm-chip-active' : ''}`}>
                  {type}
                </button>
              ))}
            </div>
            <input value={ticketType} onChange={e => setTicketType(e.target.value)} placeholder="Or type custom category..." className="m-input w-full h-10 px-4 rounded-xl outline-none text-sm font-medium" />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3 mb-1.5">Title</label>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Avengers Endgame" className="m-input w-full h-11 px-4 rounded-xl outline-none text-sm font-medium" />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-m-ink-3 mb-1.5">Attachment</label>
            <label className="flex flex-col items-center justify-center w-full h-28 border border-dashed border-m-line bg-m-surface-2 rounded-2xl cursor-pointer hover:border-current transition-colors">
              <input type="file" className="hidden" onChange={handleFileChange} accept="image/*,application/pdf" />
              {file ? (
                <div className="text-center p-3">
                  <span className="material-symbols-outlined text-emerald-500 text-2xl mb-1">check_circle</span>
                  <p className="text-xs font-semibold text-m-ink truncate max-w-[220px]">{file.name}</p>
                </div>
              ) : (
                <div className="text-center p-3 text-m-ink-3">
                  <span className="material-symbols-outlined text-2xl mb-1 text-m-ink">cloud_upload</span>
                  <p className="text-xs font-medium">Tap to upload Image or PDF</p>
                </div>
              )}
            </label>
          </div>

          <button onClick={handleUpload} disabled={isUploading} className="m-btn-primary w-full h-12 rounded-full font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-60">
            {isUploading ? <div className="size-4 border-2 border-current/30 border-t-current rounded-full animate-spin" /> : (<><span className="material-symbols-outlined text-[18px]">upload</span>Save Ticket</>)}
          </button>
        </div>
      </div>
    </div>
  );
};
