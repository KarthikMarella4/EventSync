import React, { useEffect, useState } from 'react';
import { Screen } from './types';
import HomeScreen from './screens/HomeScreen';
import DashboardScreen from './screens/DashboardScreen';
import CreateEventScreen from './screens/CreateEventScreen';
import GalleryScreen from './screens/GalleryScreen';
import ProfileScreen from './screens/ProfileScreen';
import LoginScreen from './screens/LoginScreen';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { SmartPlusButton } from './components/SmartPlusButton';
import { CreateTaskModal } from './screens/CreateTaskModal';
import { GalleryUploadModal } from './screens/GalleryUploadModal';
import { usePWAInstall } from './hooks/usePWAInstall';

const AppContent: React.FC = () => {
  const [currentScreen, setCurrentScreen] = useState<Screen>('home');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [targetDate, setTargetDate] = useState<string | null>(null);
  const [eventToEdit, setEventToEdit] = useState<any>(null);
  const { user, isLoading } = useAuth();
  const { theme } = useTheme();
  const { canInstall, isIOS, showBanner, promptInstall, dismissBanner } = usePWAInstall();

  // Handle PWA home screen / taskbar shortcut actions (?action=...)
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    if (!action) return;
    if (action === 'create-event') {
      setEventToEdit(null);
      setShowCreateModal(true);
    } else if (action === 'create-task') {
      setShowCreateTaskModal(true);
    } else if (action === 'gallery') {
      setCurrentScreen('gallery');
    }
    params.delete('action');
    const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);
  }, [user]);

  if (isLoading) {
    return (
      <div data-theme={theme} className="min-h-screen flex items-center justify-center bg-m-base text-m-ink">
        <div className="m-card rounded-full px-5 py-3 flex items-center gap-3">
          <div className="animate-spin rounded-full h-4 w-4 border-2 border-m-line border-t-current" />
          <span className="text-xs font-semibold uppercase tracking-widest text-m-ink-2">Loading</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const handleEditEvent = (event: any) => {
    setEventToEdit(event);
    setShowCreateModal(true);
  };

  const navTabClass = (active: boolean) =>
    `flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full text-xs transition-all duration-150 ${active
      ? 'bg-m-primary text-m-primary-fg font-bold'
      : 'text-m-ink-3 hover:text-m-ink hover:bg-m-surface-2 font-medium'
    }`;

  return (
    <div
      data-theme={theme}
      className="w-full min-h-screen relative overflow-x-hidden flex flex-col bg-m-base text-m-ink transition-colors duration-200"
    >
      {/* Main Content */}
      <div className="flex-1 w-full flex justify-center">
        <div className="w-full max-w-6xl min-h-screen">
          <div style={{ display: currentScreen === 'home' ? 'block' : 'none' }} className="h-full">
            <HomeScreen onNavigate={(s) => setCurrentScreen(s)} initialSelectedDate={targetDate} />
          </div>
          <div style={{ display: currentScreen === 'dashboard' ? 'block' : 'none' }} className="h-full">
            <DashboardScreen onEditEvent={handleEditEvent} />
          </div>
          <div style={{ display: currentScreen === 'gallery' ? 'block' : 'none' }} className="h-full">
            <GalleryScreen />
          </div>
          <div style={{ display: currentScreen === 'profile' ? 'block' : 'none' }} className="h-full">
            <ProfileScreen />
          </div>
        </div>
      </div>

      {/* Mobile / PC PWA Install Banner */}
      {showBanner && (
        <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md animate-pop-in">
          <div className="m-card rounded-2xl px-3.5 py-2.5 flex items-center gap-3 bg-neo-lime text-[#111111]">
            <img src="/pwa-192x192.png" alt="EventSync" className="size-9 rounded-xl border-2 border-[#111111] shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-black uppercase tracking-tight leading-tight">Install EventSync</p>
              <p className="text-[11px] font-semibold opacity-80 truncate">
                {canInstall
                  ? 'Fast full-screen app for mobile & PC'
                  : isIOS
                    ? 'Tap Share → Add to Home Screen'
                    : 'Use as a standalone app'}
              </p>
            </div>
            {canInstall && (
              <button
                type="button"
                onClick={promptInstall}
                className="px-3 py-1.5 rounded-lg bg-[#111111] text-white text-[11px] font-black uppercase tracking-wider shrink-0 active:scale-95 transition-transform"
              >
                Install
              </button>
            )}
            <button
              type="button"
              onClick={dismissBanner}
              aria-label="Dismiss install banner"
              className="size-7 rounded-lg flex items-center justify-center hover:bg-black/10 shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating Bottom Dock (Safe-Area Aware) */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 pointer-events-auto w-[calc(100%-1.5rem)] sm:w-[calc(100%-2rem)] max-w-md">
        <nav className="m-dock rounded-full p-1.5 flex items-center justify-between gap-1">
          <button onClick={() => setCurrentScreen('home')} className={navTabClass(currentScreen === 'home')}>
            <span className={`material-symbols-outlined text-[19px] leading-none ${currentScreen === 'home' ? 'icon-filled' : ''}`}>home</span>
            {currentScreen === 'home' && <span>Home</span>}
          </button>

          <button onClick={() => setCurrentScreen('dashboard')} className={navTabClass(currentScreen === 'dashboard')}>
            <span className={`material-symbols-outlined text-[19px] leading-none ${currentScreen === 'dashboard' ? 'icon-filled' : ''}`}>calendar_month</span>
            {currentScreen === 'dashboard' && <span>Calendar</span>}
          </button>

          <div className="px-0.5 shrink-0">
            <SmartPlusButton
              onCreateEvent={() => { setEventToEdit(null); setShowCreateModal(true); }}
              onCreateTask={() => setShowCreateTaskModal(true)}
              onAddPhoto={() => setShowUploadModal(true)}
            />
          </div>

          <button onClick={() => setCurrentScreen('gallery')} className={navTabClass(currentScreen === 'gallery')}>
            <span className={`material-symbols-outlined text-[19px] leading-none ${currentScreen === 'gallery' ? 'icon-filled' : ''}`}>photo_library</span>
            {currentScreen === 'gallery' && <span>Gallery</span>}
          </button>

          <button onClick={() => setCurrentScreen('profile')} className={navTabClass(currentScreen === 'profile')}>
            <span className={`material-symbols-outlined text-[19px] leading-none ${currentScreen === 'profile' ? 'icon-filled' : ''}`}>person</span>
            {currentScreen === 'profile' && <span>Profile</span>}
          </button>
        </nav>
      </div>

      {/* Create / Edit Event Modal */}
      {showCreateModal && (
        <div className="m-backdrop z-[60] flex items-end sm:items-center justify-center sm:p-4 animate-fade-in">
          <div className="m-sheet w-full h-[92dvh] sm:h-[85vh] sm:max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden animate-sheet-up sm:animate-pop-in flex flex-col">
            <CreateEventScreen
              initialEvent={eventToEdit}
              onClose={() => { setShowCreateModal(false); setEventToEdit(null); }}
              onEventCreated={(date) => {
                setTargetDate(date);
                setCurrentScreen('home');
              }}
            />
          </div>
        </div>
      )}

      {/* Task Modal */}
      {showCreateTaskModal && (
        <div className="m-backdrop z-[60] flex items-end sm:items-center justify-center sm:p-4 animate-fade-in">
          <div className="m-sheet w-full h-[90dvh] sm:h-[85vh] sm:max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden animate-sheet-up sm:animate-pop-in flex flex-col">
            <CreateTaskModal
              onClose={() => setShowCreateTaskModal(false)}
              onTaskCreated={() => {
                setCurrentScreen('home');
              }}
            />
          </div>
        </div>
      )}

      {/* Gallery Upload Modal */}
      {showUploadModal && (
        <GalleryUploadModal
          onClose={() => setShowUploadModal(false)}
          onUploadComplete={() => {
            setCurrentScreen('gallery');
          }}
        />
      )}
    </div>
  );
};

const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
