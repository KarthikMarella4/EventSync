import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface WelcomeScreenProps {
  onGoToLogin: () => void;
  onGoToSignUp: () => void;
}

const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onGoToLogin, onGoToSignUp }) => {
  const { canInstall, isIOS, showBanner, promptInstall, dismissBanner } = usePWAInstall();
  const [showInstallHelp, setShowInstallHelp] = useState(false);

  const handleInstallClick = async () => {
    if (canInstall) {
      await promptInstall();
    } else {
      setShowInstallHelp((prev) => !prev);
    }
  };

  return (
    <div
      data-theme="light"
      className="min-h-[100dvh] w-full flex flex-col text-[#111111] overflow-x-clip antialiased"
      style={{
        backgroundColor: '#F7F5EE',
        backgroundImage: 'radial-gradient(rgba(17,17,17,0.08) 1.25px, transparent 1.25px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* ===== NAVBAR ===== */}
      <header className="w-full sticky top-0 z-50 bg-[#F7F5EE]/95 backdrop-blur-sm border-b-2 border-[#111111]">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-16 sm:h-[72px] flex items-center justify-between gap-4">
          {/* Brand */}
          <div className="flex items-center gap-2 min-w-0 shrink">
            <img
              src="/pwa-192x192.png"
              alt="EventSync"
              className="size-8 sm:size-10 rounded-xl border-2 border-[#111111] shadow-[2px_2px_0_#111111] bg-[#F7F5EE] shrink-0"
            />
            <span className="text-[15px] sm:text-xl font-black uppercase tracking-tight text-[#111111] truncate">
              EventSync
            </span>
          </div>

          {/* Auth Buttons */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onGoToLogin}
              className="h-9 sm:h-10 px-3 sm:px-5 bg-white text-[#111111] text-[11px] sm:text-xs font-black uppercase tracking-wider rounded-xl border-2 border-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#EFECE2] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all whitespace-nowrap"
            >
              Log in
            </button>
            <button
              type="button"
              onClick={onGoToSignUp}
              className="h-9 sm:h-10 px-3 sm:px-5 bg-[#D4F94E] text-[#111111] text-[11px] sm:text-xs font-black uppercase tracking-wider rounded-xl border-2 border-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#C2EB38] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all whitespace-nowrap"
            >
              Sign up
            </button>
          </div>
        </div>
      </header>

      {/* ===== HERO SECTION ===== */}
      <main className="flex-1 flex flex-col">
        <section className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-10 sm:pt-16 pb-12 sm:pb-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          {/* Left Copy */}
          <div className="lg:col-span-7 flex flex-col items-center lg:items-start text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#FF5C39] text-white border-2 border-[#111111] shadow-[3px_3px_0_#111111] -rotate-1 mb-6">
              <span className="material-symbols-outlined text-[15px]">sync</span>
              <span className="text-[11px] font-black uppercase tracking-widest">
                2-Way Google Sync
              </span>
            </div>

            <h1 className="text-[clamp(2.4rem,8vw,4.35rem)] font-black uppercase tracking-tight leading-[0.98] text-[#111111]">
              Sync your events,{' '}
              <span className="inline-block mt-1 px-2.5 py-0.5 bg-[#D4F94E] border-2 border-[#111111] shadow-[4px_4px_0_#111111] rounded-xl -rotate-[0.8deg]">
                stay organized
              </span>
            </h1>

            <p className="mt-6 text-base sm:text-lg font-semibold text-[#5A5851] max-w-xl leading-relaxed">
              Plan events, check off tasks, keep digital tickets, and collect shared event photos — all synced cleanly with Google Calendar & Tasks.
            </p>

            {/* Primary CTAs */}
            <div className="mt-8 w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={onGoToSignUp}
                className="h-13 sm:h-14 px-8 bg-[#2563EB] text-white rounded-2xl border-2 border-[#111111] shadow-[5px_5px_0_#111111] hover:bg-[#1D4ED8] hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[6px_6px_0_#111111] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all flex items-center justify-center gap-2 text-sm font-black uppercase tracking-widest"
              >
                <span>Get Started</span>
                <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
              </button>

              <button
                type="button"
                onClick={onGoToLogin}
                className="h-13 sm:h-14 px-7 bg-white text-[#111111] rounded-2xl border-2 border-[#111111] shadow-[4px_4px_0_#111111] hover:bg-[#EFECE2] hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[5px_5px_0_#111111] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all flex items-center justify-center text-sm font-black uppercase tracking-widest"
              >
                I have an account
              </button>
            </div>
          </div>

          {/* Right: Ticket-Stub Preview Pass */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <div className="w-full max-w-[360px] rotate-1 hover:rotate-0 transition-transform duration-200">
              <div className="bg-white border-2 border-[#111111] shadow-[7px_7px_0_#111111] rounded-3xl overflow-hidden">
                {/* Pass Header */}
                <div className="p-5 bg-white">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#FF5C39] text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-[10px] font-black uppercase tracking-wider">
                      FEATURED PASS
                    </span>
                    <span className="font-mono text-[11px] font-bold text-[#5A5851] tracking-wider">
                      #ES-8249
                    </span>
                  </div>

                  <div className="flex items-start gap-3.5">
                    <div className="bg-[#2563EB] text-white border-2 border-[#111111] shadow-[3px_3px_0_#111111] rounded-2xl w-16 py-2.5 flex flex-col items-center justify-center shrink-0">
                      <span className="text-[10px] font-black tracking-wider opacity-90">FRI</span>
                      <span className="text-2xl font-black leading-none my-0.5 tabular-nums">25</span>
                      <span className="text-[10px] font-black tracking-wider opacity-90">DEC</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-lg font-black uppercase leading-tight tracking-tight text-[#111111]">
                        Rooftop BBQ &amp; Jam Session
                      </h2>
                      <p className="text-xs font-bold text-[#5A5851] mt-1">
                        7:30 PM · Sunset Terrace
                      </p>
                      <span className="inline-flex items-center gap-1 mt-2 px-2 py-0.5 rounded-md bg-[#D4F94E] border-2 border-[#111111] text-[10px] font-black uppercase tracking-wider">
                        <span className="material-symbols-outlined text-[12px]">check_circle</span>
                        Synced
                      </span>
                    </div>
                  </div>
                </div>

                {/* Perforated Divider + Barcode */}
                <div className="ticket-perf px-5 py-3.5 bg-[#EFECE2] flex items-center justify-between gap-3">
                  <div className="barcode-h h-7 flex-1 max-w-[130px] opacity-85" />
                  <span className="px-3 py-1.5 rounded-xl bg-[#2563EB] text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-[10px] font-black uppercase tracking-wider">
                    Ready →
                  </span>
                </div>
              </div>

              {/* Mini Floating Task Pill */}
              <div className="mt-3.5 ml-4 mr-2 bg-white border-2 border-[#111111] shadow-[4px_4px_0_#111111] rounded-2xl p-3 flex items-center gap-3 -rotate-1">
                <span className="size-7 rounded-lg bg-[#D4F94E] border-2 border-[#111111] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[16px]">check</span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-black uppercase text-[#111111] truncate">Book DJ &amp; Drinks</p>
                  <p className="text-[10px] font-bold text-[#5A5851]">Reminder · 15 min before</p>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-[#FF5C39] text-white border border-[#111111] text-[9px] font-black uppercase">
                  Done
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* ===== FEATURE CARDS ===== */}
        <section className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-14">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="neo-pattern-grid border-2 border-[#111111] shadow-[5px_5px_0_#111111] rounded-2xl p-5 flex flex-col gap-3">
              <span className="size-11 rounded-xl bg-white/20 border-2 border-white/60 flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]">calendar_month</span>
              </span>
              <div>
                <h3 className="text-base font-black uppercase tracking-tight">Calendar Sync</h3>
                <p className="text-xs font-semibold text-white/90 mt-1 leading-relaxed">
                  Create, update, and delete events with automatic 2-way Google Calendar sync.
                </p>
              </div>
            </div>

            <div className="neo-pattern-stripes border-2 border-[#111111] shadow-[5px_5px_0_#111111] rounded-2xl p-5 flex flex-col gap-3">
              <span className="size-11 rounded-xl bg-white/80 border-2 border-[#111111] flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]">task_alt</span>
              </span>
              <div>
                <h3 className="text-base font-black uppercase tracking-tight">Smart Tasks</h3>
                <p className="text-xs font-semibold text-[#111111]/85 mt-1 leading-relaxed">
                  Track pending &amp; completed tasks with custom reminders and instant Google Tasks sync.
                </p>
              </div>
            </div>

            <div className="neo-pattern-dots border-2 border-[#111111] shadow-[5px_5px_0_#111111] rounded-2xl p-5 flex flex-col gap-3">
              <span className="size-11 rounded-xl bg-black/20 border-2 border-white/60 flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]">confirmation_number</span>
              </span>
              <div>
                <h3 className="text-base font-black uppercase tracking-tight">Tickets &amp; Photos</h3>
                <p className="text-xs font-semibold text-white/95 mt-1 leading-relaxed">
                  Store your event passes in one wallet and build shared photo galleries effortlessly.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ===== FOOTER ===== */}
      <footer className="w-full border-t-2 border-[#111111] bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="EventSync"
              className="size-7 rounded-lg border-2 border-[#111111] bg-[#F7F5EE]"
            />
            <span className="text-sm font-black uppercase tracking-tight text-[#111111]">
              EventSync
            </span>
          </div>
          <p className="text-xs font-bold text-[#5A5851]">
            © 2026 EventSync. All rights reserved.
          </p>
          <div className="flex items-center gap-5">
            <a href="#" onClick={(e) => e.preventDefault()} className="text-xs font-black uppercase tracking-wider text-[#5A5851] hover:text-[#111111]">
              Terms
            </a>
            <a href="#" onClick={(e) => e.preventDefault()} className="text-xs font-black uppercase tracking-wider text-[#5A5851] hover:text-[#111111]">
              Privacy
            </a>
            <a href="#" onClick={(e) => e.preventDefault()} className="text-xs font-black uppercase tracking-wider text-[#5A5851] hover:text-[#111111]">
              Contact
            </a>
          </div>
        </div>
      </footer>
      {/* ===== INSTALL EVENTSYNC POPUP (Mobile & PC) ===== */}
      {showBanner && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md animate-pop-in space-y-2">
          {showInstallHelp && !canInstall && (
            <div className="bg-white text-[#111111] border-2 border-[#111111] shadow-[4px_4px_0_#111111] rounded-2xl px-3.5 py-2.5 text-xs font-bold leading-snug">
              {isIOS
                ? 'On iPhone/iPad Safari: tap Share → Add to Home Screen.'
                : 'On Chrome/Edge: click the Install icon in the address bar (or ⋮ → Install EventSync).'}
            </div>
          )}
          <div className="bg-[#D4F94E] text-[#111111] border-2 border-[#111111] shadow-[5px_5px_0_#111111] rounded-2xl px-3.5 py-3 flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="EventSync"
              className="size-10 rounded-xl border-2 border-[#111111] shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-black uppercase tracking-tight leading-tight">
                Install EventSync
              </p>
              <p className="text-[11px] font-semibold opacity-85 truncate mt-0.5">
                {canInstall
                  ? 'Fast full-screen app for mobile & PC'
                  : isIOS
                    ? 'Tap Share → Add to Home Screen'
                    : 'Fast full-screen app for mobile & PC'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleInstallClick}
              className="px-3.5 py-2 rounded-xl bg-[#2563EB] text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-[11px] font-black uppercase tracking-wider shrink-0 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
            >
              Install
            </button>
            <button
              type="button"
              onClick={dismissBanner}
              aria-label="Close install popup"
              className="size-7 rounded-lg flex items-center justify-center hover:bg-black/10 shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default WelcomeScreen;
