import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { AppRole } from '@/lib/types';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  role: AppRole | null;
  hasPassword: boolean | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);

  const fetchRole = async (userId: string): Promise<AppRole> => {
    const { data, error } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', userId);

    if (error || !data?.length) return 'student';

    const roles = data.map((row) => row.role as AppRole);
    if (roles.includes('super_admin')) return 'super_admin';
    if (roles.includes('admin')) return 'admin';
    if (roles.includes('driver')) return 'driver';
    return 'student';
  };

  const prevUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    const applySession = (nextSession: Session | null) => {
      if (!isMounted) return;
      const nextUserId = nextSession?.user?.id ?? null;
      // Only show loading spinner if user actually changed (not just token refresh)
      const userChanged = nextUserId !== prevUserIdRef.current;
      if (userChanged) {
        setLoading(true);
      }
      prevUserIdRef.current = nextUserId;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      applySession(nextSession);
    });

    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      applySession(initialSession);
      if (isMounted) setAuthReady(true);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const fetchHasPassword = async (userId: string): Promise<boolean> => {
    const { data } = await supabase
      .from('profiles')
      .select('has_password')
      .eq('user_id', userId)
      .maybeSingle();
    return (data as any)?.has_password ?? false;
  };

  const refreshProfile = async () => {
    if (!user) return;
    const hp = await fetchHasPassword(user.id);
    setHasPassword(hp);
  };

  useEffect(() => {
    let isMounted = true;

    const syncRole = async () => {
      if (!authReady) return;

      if (!user) {
        setRole(null);
        setHasPassword(null);
        setLoading(false);
        return;
      }

      // Only show loading if role isn't already known for this user
      if (role === null) setLoading(true);
      const [nextRole, hp] = await Promise.all([
        fetchRole(user.id),
        fetchHasPassword(user.id),
      ]);
      if (!isMounted) return;
      setRole(nextRole);
      setHasPassword(hp);
      setLoading(false);
    };

    syncRole();

    return () => {
      isMounted = false;
    };
  }, [authReady, user?.id]);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error as Error | null };
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: window.location.origin,
      },
    });
    return { error: error as Error | null };
  };

  const signOut = async () => {
    setSession(null);
    setUser(null);
    setRole(null);
    setHasPassword(null);
    try {
      await supabase.auth.signOut();
    } catch (_) {
      // ignore errors
    }
    window.location.replace('/');
  };

  return (
    <AuthContext.Provider value={{ session, user, role, hasPassword, loading, signIn, signUp, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

