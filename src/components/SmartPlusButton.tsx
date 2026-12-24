import React, { useState } from 'react';

interface SmartPlusButtonProps {
  onCreateEvent: () => void;
  onCreateTask: () => void;
  onAddPhoto: () => void;
}

export const SmartPlusButton: React.FC<SmartPlusButtonProps> = ({
  onCreateEvent,
  onCreateTask,
  onAddPhoto,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const handleSelect = (cb: () => void) => {
    setIsOpen(false);
    cb();
  };

  return (
    <>
      {isOpen && (
        <div
          onClick={() => setIsOpen(false)}
          className="m-backdrop z-40 animate-fade-in"
        />
      )}

      <div className="relative z-50 flex flex-col items-center">
        {/* Sharp Monochrome Action Menu */}
        <div
          className={`absolute bottom-full mb-3 flex flex-col items-center transition-all duration-150 origin-bottom ${
            isOpen
              ? 'opacity-100 translate-y-0 scale-100'
              : 'opacity-0 translate-y-3 scale-95 pointer-events-none'
          }`}
        >
          <div className="m-sheet rounded-2xl p-2 flex flex-col gap-1.5 w-48">
            <button
              onClick={() => handleSelect(onCreateEvent)}
              className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-left text-xs font-black uppercase tracking-wider text-m-ink border-2 border-transparent hover:border-[#111111] hover:bg-neo-cobalt/15 transition-all"
            >
              <span className="size-8 rounded-lg bg-neo-cobalt text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[17px]">calendar_add_on</span>
              </span>
              Create Event
            </button>

            <button
              onClick={() => handleSelect(onCreateTask)}
              className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-left text-xs font-black uppercase tracking-wider text-m-ink border-2 border-transparent hover:border-[#111111] hover:bg-neo-lime/25 transition-all"
            >
              <span className="size-8 rounded-lg bg-neo-lime text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[17px]">check_circle</span>
              </span>
              Create Task
            </button>

            <button
              onClick={() => handleSelect(onAddPhoto)}
              className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-left text-xs font-black uppercase tracking-wider text-m-ink border-2 border-transparent hover:border-[#111111] hover:bg-neo-coral/15 transition-all"
            >
              <span className="size-8 rounded-lg bg-neo-coral text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[17px]">add_a_photo</span>
              </span>
              Add Photo
            </button>
          </div>
        </div>

        {/* Center Plus Pill */}
        <button
          onClick={() => setIsOpen(!isOpen)}
          aria-label="Quick create menu"
          className={`size-11 rounded-full flex items-center justify-center border-2 border-[#111111] shadow-[3px_3px_0_#111111] transition-all duration-150 z-50 ${
            isOpen ? 'rotate-45 bg-m-surface text-m-ink' : 'bg-neo-coral text-white'
          }`}
        >
          <span className="material-symbols-outlined text-[24px] font-bold">add</span>
        </button>
      </div>
    </>
  );
};
