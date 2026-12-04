import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { registerSessionTokenGetter } from '../lib/apiClient';
import { DB_CHANGED_EVENT, dbApiFetch } from '../services/dbClient';
import { ADMIN_EMAIL, fetchStudentBundle } from '../services/studyDb';
import type { AdminPermission, UserProfile, UserRole } from '../types/study';

export interface ActiveSessionUser {
  uid: string;
  email: string;
  displayName: string;
}

interface AuthContextValue {
  user: ActiveSessionUser | null;
  firebaseUser: User | null;
  profile: UserProfile | null;
  role: UserRole;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isStudent: boolean;
  mustChangePassword: boolean;
  hasPermission: (permission: AdminPermission) => boolean;
  sessionToken: string | null;
  adminSessionToken: string | null;
  setAdminSessionToken: (token: string | null) => void;
  loading: boolean;
  profileLoading: boolean;
  authError: string | null;
  signInWithCredentials: (params: {
    identifier: string;
    password: string;
    securityKey?: string;
    portal?: 'student' | 'admin';
  }) => Promise<{ user: UserProfile; mustChangePassword: boolean }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  switchGoogleAccount: () => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const sessionTokenRef = useRef<string | null>(null);
  sessionTokenRef.current = sessionToken;

  useEffect(() => {
    registerSessionTokenGetter(() => sessionTokenRef.current);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!sessionTokenRef.current && !auth.currentUser) return;
    try {
      const me = await dbApiFetch<{ user: UserProfile | null }>('/api/auth/me');
      if (me.user) {
        setProfile(me.user);
      } else {
        const bundle = await fetchStudentBundle();
        setProfile(bundle.profile);
      }
      setAuthError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to verify session.';
      if (msg.toLowerCase().includes('self-registration') || msg.toLowerCase().includes('disabled')) {
        setAuthError(msg);
        setProfile(null);
        await firebaseSignOut(auth).catch(() => {});
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser && !sessionTokenRef.current) {
        setProfileLoading(true);
        try {
          const idToken = await fbUser.getIdToken();
          const res = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          const data = (await res.json().catch(() => ({}))) as {
            user?: UserProfile | null;
            error?: string;
          };
          if (!res.ok) {
            setAuthError(
              data.error ||
                'Self-registration is disabled. Student accounts must be issued by an administrator.'
            );
            setProfile(null);
            await firebaseSignOut(auth).catch(() => {});
          } else {
            setProfile(data.user || null);
          }
        } catch {
          setProfile(null);
        } finally {
          setProfileLoading(false);
          setLoading(false);
        }
      } else {
        if (!fbUser && !sessionTokenRef.current) {
          setProfile(null);
          setProfileLoading(false);
        }
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!sessionToken && !firebaseUser) return;
    const handler = () => {
      void refreshProfile();
    };
    window.addEventListener(DB_CHANGED_EVENT, handler);
    return () => window.removeEventListener(DB_CHANGED_EVENT, handler);
  }, [sessionToken, firebaseUser, refreshProfile]);

  const signInWithCredentials = async (params: {
    identifier: string;
    password: string;
    securityKey?: string;
    portal?: 'student' | 'admin';
  }): Promise<{ user: UserProfile; mustChangePassword: boolean }> => {
    setAuthError(null);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      user?: UserProfile;
      mustChangePassword?: boolean;
      error?: string;
    };

    if (!res.ok || !data.token || !data.user) {
      const message = data.error || 'Invalid credentials.';
      setAuthError(message);
      throw new Error(message);
    }

    sessionTokenRef.current = data.token;
    setSessionToken(data.token);
    setProfile(data.user);
    if (data.user.role === 'admin' || data.user.role === 'super_admin') {
      setAdminSessionToken(data.token);
    }
    return { user: data.user, mustChangePassword: Boolean(data.mustChangePassword) };
  };

  const changePassword = async (currentPassword: string, newPassword: string): Promise<void> => {
    setAuthError(null);
    const res = await dbApiFetch<{ ok: boolean; user: UserProfile }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (res.user) {
      setProfile(res.user);
    }
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      googleProvider.setCustomParameters({});
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      setAuthError(msg);
      throw err;
    }
  };

  const switchGoogleAccount = async () => {
    setAuthError(null);
    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to switch Google account.';
      setAuthError(msg);
      throw err;
    }
  };

  const signOut = async () => {
    if (sessionTokenRef.current) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionTokenRef.current}` },
      }).catch(() => {});
    }
    sessionTokenRef.current = null;
    setSessionToken(null);
    setAdminSessionToken(null);
    setProfile(null);
    setAuthError(null);
    if (auth.currentUser) {
      await firebaseSignOut(auth).catch(() => {});
    }
  };

  const activeUser: ActiveSessionUser | null = profile
    ? {
        uid: profile.uid,
        email: profile.email,
        displayName: profile.fullName || profile.username || 'User',
      }
    : firebaseUser
      ? {
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || 'User',
        }
      : null;

  const role: UserRole =
    profile?.role ||
    (activeUser?.email?.toLowerCase() === ADMIN_EMAIL ? 'super_admin' : 'student');

  const isSuperAdmin = Boolean(activeUser && role === 'super_admin');
  const isAdmin = Boolean(activeUser && (role === 'admin' || role === 'super_admin'));
  const isStudent = Boolean(activeUser && role === 'student');
  const mustChangePassword = Boolean(profile?.mustChangePassword);

  const hasPermission = useCallback(
    (permission: AdminPermission): boolean => {
      if (!activeUser) return false;
      if (role === 'super_admin') return true;
      if (role !== 'admin') return false;
      return Boolean(profile?.permissions?.includes(permission));
    },
    [activeUser, role, profile?.permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        user: activeUser,
        firebaseUser,
        profile,
        role,
        isSuperAdmin,
        isAdmin,
        isStudent,
        mustChangePassword,
        hasPermission,
        sessionToken,
        adminSessionToken,
        setAdminSessionToken,
        loading,
        profileLoading,
        authError,
        signInWithCredentials,
        changePassword,
        refreshProfile,
        signInWithGoogle,
        switchGoogleAccount,
        signOut,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
