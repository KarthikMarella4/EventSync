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
import { JoinEventModal } from './screens/JoinEventModal';

const SCREEN_STORAGE_KEY = 'eventsync_current_screen';

const readInitialScreen = (): Screen => {
  try {
    // Always land on Home after a fresh Google OAuth login redirect
    const hash = window.location.hash || '';
    const search = window.location.search || '';
    if (hash.includes('access_token=') || search.includes('code=')) {
      localStorage.setItem(SCREEN_STORAGE_KEY, 'home');
      return 'home';
    }
    const saved = localStorage.getItem(SCREEN_STORAGE_KEY);
    if (saved === 'home' || saved === 'dashboard' || saved === 'gallery' || saved === 'profile') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'home';
};

const AppContent: React.FC = () => {
  const [currentScreen, setCurrentScreen] = useState<Screen>(() => readInitialScreen());

  useEffect(() => {
    try {
      localStorage.setItem(SCREEN_STORAGE_KEY, currentScreen);
    } catch {
      // ignore storage errors
    }
  }, [currentScreen]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [targetDate, setTargetDate] = useState<string | null>(null);
  const [eventToEdit, setEventToEdit] = useState<any>(null);
  const [uploadEventId, setUploadEventId] = useState<string | null>(null);
  const [inviteEventId, setInviteEventId] = useState<string | null>(null);

  // Capture ?invite=<eventId> even before login so OAuth/sign-in doesn't lose the invite
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const invite = params.get('invite');
    if (invite) {
      try {
        localStorage.setItem('eventsync_pending_invite', invite);
      } catch {
        // ignore storage errors
      }
      setInviteEventId(invite);
      params.delete('invite');
      const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
    } else {
      try {
        const stored = localStorage.getItem('eventsync_pending_invite');
        if (stored) setInviteEventId(stored);
      } catch {
        // ignore
      }
    }
  }, []);

  const clearPendingInvite = () => {
    setInviteEventId(null);
    try {
      localStorage.removeItem('eventsync_pending_invite');
    } catch {
      // ignore
    }
  };
  const { user, isLoading } = useAuth();
  const { theme } = useTheme();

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

  const navigateTo = (screen: Screen) => {
    if (screen === currentScreen) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setCurrentScreen(screen);
    window.scrollTo(0, 0);
  };

  const navTabClass = (active: boolean) =>
    `flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full text-xs touch-manipulation ${active
      ? 'bg-m-primary text-m-primary-fg font-bold'
      : 'text-m-ink-3 hover:text-m-ink hover:bg-m-surface-2 font-medium'
    }`;

  return (
    <div
      data-theme={theme}
      className="w-full min-h-screen relative overflow-x-hidden flex flex-col bg-m-base text-m-ink"
    >
      {/* Main Content (content-visibility keeps hidden tabs cached for instant 1-frame switching) */}
      <div className="flex-1 w-full flex justify-center">
        <div className="w-full max-w-6xl min-h-screen">
          <div className={currentScreen === 'home' ? 'screen-pane-active' : 'screen-pane-hidden'}>
            <HomeScreen
              onNavigate={navigateTo}
              initialSelectedDate={targetDate}
              onSyncPhotos={(eventId) => {
                setUploadEventId(eventId);
                setShowUploadModal(true);
              }}
            />
          </div>
          <div className={currentScreen === 'dashboard' ? 'screen-pane-active' : 'screen-pane-hidden'}>
            <DashboardScreen onEditEvent={handleEditEvent} />
          </div>
          <div className={currentScreen === 'gallery' ? 'screen-pane-active' : 'screen-pane-hidden'}>
            <GalleryScreen />
          </div>
          <div className={currentScreen === 'profile' ? 'screen-pane-active' : 'screen-pane-hidden'}>
            <ProfileScreen />
          </div>
        </div>
      </div>

      {/* Floating Bottom Dock (Safe-Area Aware) */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 pointer-events-auto w-[calc(100%-1.5rem)] sm:w-[calc(100%-2rem)] max-w-md">
        <nav className="m-dock rounded-full p-1.5 flex items-center justify-between gap-1">
          <button type="button" onClick={() => navigateTo('home')} className={navTabClass(currentScreen === 'home')}>
            <span className={`material-symbols-outlined text-[19px] leading-none ${currentScreen === 'home' ? 'icon-filled' : ''}`}>home</span>
            {currentScreen === 'home' && <span>Home</span>}
          </button>

          <button type="button" onClick={() => navigateTo('dashboard')} className={navTabClass(currentScreen === 'dashboard')}>
            <span className={`material-symbols-outlined text-[19px] leading-none ${currentScreen === 'dashboard' ? 'icon-filled' : ''}`}>calendar_month</span>
            {currentScreen === 'dashboard' && <span>Calendar</span>}
          </button>

          <div className="px-0.5 shrink-0">
            <SmartPlusButton
              onCreateEvent={() => { setEventToEdit(null); setShowCreateModal(true); }}
              onCreateTask={() => setShowCreateTaskModal(true)}
              onAddPhoto={() => { setUploadEventId(null); setShowUploadModal(true); }}
            />
          </div>

          <button type="button" onClick={() => navigateTo('gallery')} className={navTabClass(currentScreen === 'gallery')}>
            <span className={`material-symbols-outlined text-[19px] leading-none ${currentScreen === 'gallery' ? 'icon-filled' : ''}`}>photo_library</span>
            {currentScreen === 'gallery' && <span>Gallery</span>}
          </button>

          <button type="button" onClick={() => navigateTo('profile')} className={navTabClass(currentScreen === 'profile')}>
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
          initialEventId={uploadEventId}
          onClose={() => { setShowUploadModal(false); setUploadEventId(null); }}
          onUploadComplete={() => {
            setUploadEventId(null);
            setCurrentScreen('gallery');
          }}
        />
      )}

      {/* Event Invite Join Modal */}
      {inviteEventId && (
        <JoinEventModal
          eventId={inviteEventId}
          onClose={clearPendingInvite}
          onJoined={() => {
            window.dispatchEvent(new CustomEvent('eventsync:events-updated'));
            setCurrentScreen('home');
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
