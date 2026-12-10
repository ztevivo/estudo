'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { getCurrentProfile } from '@/lib/supabase/profiles';

// No Estudo independente não há planos pagos: toda conta logada usa tudo.
// O papel de administrador vem de profiles.role = 'admin'.
interface EntitlementsContextValue {
  loading: boolean;
  planKey: string | null;
  isAdmin: boolean;
  viewAsPlan: string | null;
  isSimulating: boolean;
  setViewAsPlan: (plan: string | null) => void;
  hasFeature: (key: string) => boolean;
  getLimit: (key: string) => number | null;
  refresh: () => void;
}

const EntitlementsContext = createContext<EntitlementsContextValue>({
  loading: true,
  planKey: null,
  isAdmin: false,
  viewAsPlan: null,
  isSimulating: false,
  setViewAsPlan: () => {},
  hasFeature: () => true,
  getLimit: () => null,
  refresh: () => {},
});

export function EntitlementsProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [planKey, setPlanKey] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [reloadCounter, setReloadCounter] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const profile = await getCurrentProfile();
      if (!active) return;
      setPlanKey(profile ? 'livre' : null);
      setIsAdmin(profile?.role === 'admin');
      setLoading(false);
    }
    load();
    const { data: listener } = supabase.auth.onAuthStateChange(() => load());
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [reloadCounter]);

  return (
    <EntitlementsContext.Provider
      value={{
        loading,
        planKey,
        isAdmin,
        viewAsPlan: null,
        isSimulating: false,
        setViewAsPlan: () => {},
        hasFeature: () => true,
        getLimit: () => null,
        refresh: () => setReloadCounter((c) => c + 1),
      }}
    >
      {children}
    </EntitlementsContext.Provider>
  );
}

export function useEntitlements() {
  return useContext(EntitlementsContext);
}
