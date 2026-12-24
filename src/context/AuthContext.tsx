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

const PROFILE_FETCH_TIMEOUT_MS = 4000;
const SESSION_INIT_TIMEOUT_MS = 8000;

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
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const userRef = React.useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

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

    // Never leave the app stuck on the splash spinner if the network hangs.
    const timeoutId = setTimeout(() => {
      if (mounted) {
        console.warn('Auth session check timed out; loading the app anyway.');
        setIsLoading(false);
      }
    }, SESSION_INIT_TIMEOUT_MS);

    const adopt = async (sbUser: SupabaseUser) => {
      await ensureProfileRow(sbUser);
      const domainUser = await mapSupabaseUserToDomainUser(sbUser);
      if (mounted) setUser(domainUser);
    };

    (async () => {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();
        if (error) throw error;

        if (session?.user) await adopt(session.user);
        else if (mounted) setUser(null);
      } catch (error) {
        console.error('Session initialization failed:', error);
        if (mounted) setUser(null);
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
        // OAuth redirects back with the tokens in the URL fragment; the client
        // has already consumed them, so drop the hash rather than leaving
        // access tokens sitting in the address bar and in history.
        if (window.location.hash) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }

        if (session?.user) {
          await adopt(session.user);
          if (mounted) setIsLoading(false);
        }
      }
    });

    return () => {
      mounted = false;
      clearTimeout(timeoutId);
      subscription.unsubscribe();
    };
  }, [ensureProfileRow, mapSupabaseUserToDomainUser]);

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
    const { error } = await withTimeout(
      supabase.auth.signInWithPassword({ email, password }),
      SESSION_INIT_TIMEOUT_MS,
      'Sign in'
    );
    if (error) throw error;
  };

  const signInWithGoogle = async () => {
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
  }, []);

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
