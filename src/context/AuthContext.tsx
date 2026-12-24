import React, { createContext, useState, useEffect, useContext, useCallback } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { User } from '../types';

interface AuthContextType {
  user: User | null;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string) => Promise<void>;
  logout: () => Promise<void>;
  isLoading: boolean;
  signInWithGoogle: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setUserAvatar: (avatarUrl: string | undefined) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const CACHED_USER_KEY = 'eventsync_cached_user';
const PROFILE_FETCH_TIMEOUT_MS = 4000;
const SESSION_INIT_TIMEOUT_MS = 8000;

const readCachedUser = (): User | null => {
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.id === 'string' && parsed.isAuthenticated) {
      return parsed as User;
    }
  } catch {
    // Ignore storage parse errors
  }
  return null;
};

const writeCachedUser = (u: User | null) => {
  try {
    if (u) localStorage.setItem(CACHED_USER_KEY, JSON.stringify(u));
    else localStorage.removeItem(CACHED_USER_KEY);
  } catch {
    // Ignore storage quota errors
  }
};

/** Rejects instead of hanging forever if the network stalls. */
const withTimeout = <T,>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> =>
  Promise.race([
    Promise.resolve(promise),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out`)), ms)
    ),
  ]);

const metadataName = (sbUser: SupabaseUser): string => {
  const meta = sbUser.user_metadata ?? {};
  return (
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    sbUser.email?.split('@')[0] ||
    'User'
  );
};

const metadataAvatar = (sbUser: SupabaseUser): string | undefined => {
  const value = sbUser.user_metadata?.avatar_url;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
};

/**
 * Resolves the authentication redirect URL environment-aware:
 * 1. An explicit VITE_AUTH_REDIRECT_URL or VITE_SITE_URL environment variable if configured.
 * 2. Dynamic browser origin via window.location.origin (e.g. http://localhost:3000 or production Netlify URL).
 * 3. Fallback to default local URL.
 */
export const getAuthRedirectUrl = (): string => {
  const envUrl = import.meta.env.VITE_AUTH_REDIRECT_URL || import.meta.env.VITE_SITE_URL;
  if (envUrl) {
    return envUrl.replace(/\/$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost:3000';
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Hydrate immediately from localStorage so refresh is instant (0ms) and never flashes logout
  const [user, setUserState] = useState<User | null>(() => readCachedUser());
  const [isLoading, setIsLoading] = useState(false);
  const userRef = React.useRef<User | null>(user);

  const setUser = useCallback((next: User | null | ((prev: User | null) => User | null)) => {
    setUserState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      // Avoid redundant full-app re-renders when nothing actually changed
      if (
        prev &&
        resolved &&
        prev.id === resolved.id &&
        prev.email === resolved.email &&
        prev.name === resolved.name &&
        prev.avatar === resolved.avatar &&
        prev.occupation === resolved.occupation &&
        prev.isAuthenticated === resolved.isAuthenticated
      ) {
        return prev;
      }
      if (prev === null && resolved === null) return prev;
      userRef.current = resolved;
      writeCachedUser(resolved);
      return resolved;
    });
  }, []);

  /**
   * Makes sure a `profiles` row exists for this account.
   *
   * The schema now has a trigger that does this, but a database created from an
   * older copy of the SQL won't — and until this ran, Google sign-ins had no
   * profile row at all, so "Save changes" in Profile updated zero rows and still
   * reported success. `ignoreDuplicates` means an existing row is left alone, so
   * a name the user edited is never overwritten on sign-in.
   */
  const ensureProfileRow = useCallback(async (sbUser: SupabaseUser) => {
    const { error } = await supabase.from('profiles').upsert(
      {
        id: sbUser.id,
        full_name: metadataName(sbUser),
        username: sbUser.email ?? null,
        avatar_url: metadataAvatar(sbUser) ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );

    if (error) console.warn('Could not ensure profile row:', error.message);
  }, []);

  /**
   * Builds the app's `User` from the auth record plus the `profiles` row.
   *
   * The profiles row is authoritative when it loads: `avatar_url: null` means
   * "the user removed their picture", so it must NOT fall through to the OAuth
   * metadata avatar — that's what made avatar removal look broken. Cached values
   * are only used when the fetch itself failed, to avoid a flash of defaults.
   */
  const mapSupabaseUserToDomainUser = useCallback(
    async (sbUser: SupabaseUser): Promise<User> => {
      let profile: { full_name: string | null; avatar_url: string | null; occupation: string | null } | null =
        null;
      let profileLoaded = false;
      try {
        const { data, error } = await withTimeout(
          supabase
            .from('profiles')
            .select('full_name, avatar_url, occupation')
            .eq('id', sbUser.id)
            .maybeSingle(),
          PROFILE_FETCH_TIMEOUT_MS,
          'Profile fetch'
        );

        if (error) throw error;
        profile = data;
        profileLoaded = true;
      } catch (error) {
        console.warn(
          'Profile fetch failed, falling back to cached/metadata values:',
          error instanceof Error ? error.message : error
        );
      }

      const cached = userRef.current?.id === sbUser.id ? userRef.current : null;

      if (profileLoaded && profile) {
        return {
          id: sbUser.id,
          email: sbUser.email ?? '',
          isAuthenticated: true,
          name: profile.full_name?.trim() || metadataName(sbUser),
          occupation: profile.occupation?.trim() || 'Member',
          avatar: profile.avatar_url ?? undefined,
        };
      }

      if (cached) return { ...cached, email: sbUser.email ?? cached.email };

      return {
        id: sbUser.id,
        email: sbUser.email ?? '',
        isAuthenticated: true,
        name: metadataName(sbUser),
        occupation: 'Member',
        avatar: metadataAvatar(sbUser),
      };
    },
    []
  );

  useEffect(() => {
    let mounted = true;

    const adopt = async (sbUser: SupabaseUser) => {
      // Immediately reflect valid session without waiting for slow DB calls
      const cached = userRef.current?.id === sbUser.id ? userRef.current : null;
      if (mounted) {
        setUser(
          cached ?? {
            id: sbUser.id,
            email: sbUser.email ?? '',
            isAuthenticated: true,
            name: metadataName(sbUser),
            occupation: 'Member',
            avatar: metadataAvatar(sbUser),
          }
        );
      }

      // Refresh profile row & DB values in the background (non-blocking)
      ensureProfileRow(sbUser).catch(() => {});
      try {
        const domainUser = await mapSupabaseUserToDomainUser(sbUser);
        if (mounted) setUser(domainUser);
      } catch {
        // Keep current/cached user on transient network failure
      }
    };

    (async () => {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();
        if (error) {
          console.warn('Session check warning (keeping cached state):', error.message);
          return;
        }

        if (session?.user) {
          adopt(session.user);
        } else if (mounted) {
          // Only clear user when Supabase explicitly confirms there is no active session
          setUser(null);
        }
      } catch (error) {
        console.error('Session initialization failed:', error);
        // Do NOT log out on transient network/offline errors
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT') {
        if (mounted) {
          setUser(null);
          setIsLoading(false);
        }
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') {
        if (window.location.hash) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }

        if (session?.user) {
          adopt(session.user);
          if (mounted) setIsLoading(false);
        }
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [ensureProfileRow, mapSupabaseUserToDomainUser, setUser]);

  const signUp = async (email: string, password: string, name: string) => {
    const redirectUrl = getAuthRedirectUrl();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name },
        emailRedirectTo: redirectUrl,
      },
    });
    if (error) throw error;

    // The schema trigger normally creates this row; upsert-if-missing covers
    // databases without the trigger without clobbering an existing row.
    if (data.user) {
      const { error: profileError } = await supabase.from('profiles').upsert(
        {
          id: data.user.id,
          full_name: name,
          username: email,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id', ignoreDuplicates: true }
      );
      // The account exists either way, so surface this without failing sign-up.
      if (profileError) console.error('Error creating profile:', profileError.message);
    }
  };

  const signInWithPassword = async (email: string, password: string) => {
    try { localStorage.setItem('eventsync_current_screen', 'home'); } catch {}
    const { error } = await withTimeout(
      supabase.auth.signInWithPassword({ email, password }),
      SESSION_INIT_TIMEOUT_MS,
      'Sign in'
    );
    if (error) throw error;
  };

  const signInWithGoogle = async () => {
    try { localStorage.setItem('eventsync_current_screen', 'home'); } catch {}
    const redirectUrl = getAuthRedirectUrl();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        scopes: 'https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/tasks',
        redirectTo: redirectUrl,
      },
    });
    // Throw so the sign-in screen can show it, instead of appearing to hang.
    if (error) throw error;
  };

  const logout = async () => {
    try { localStorage.removeItem('eventsync_current_screen'); } catch {}
    setUser(null);
    setIsLoading(false);
    await supabase.auth.signOut();
  };

  const refreshProfile = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) return;
    setUser(await mapSupabaseUserToDomainUser(session.user));
  };

  const setUserAvatar = useCallback((avatarUrl: string | undefined) => {
    setUser((prev) => (prev ? { ...prev, avatar: avatarUrl } : prev));
  }, [setUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        signInWithPassword,
        signUp,
        logout,
        isLoading,
        signInWithGoogle,
        refreshProfile,
        setUserAvatar,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
