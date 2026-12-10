'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { EntitlementsProvider } from '@/lib/context/EntitlementsContext';

// Páginas que continuam acessíveis sem estar logado.
// '/c/' comprovante público, '/p/' portal do parceiro e avaliação, '/v/' vitrine.
const PUBLIC_PATHS = ['/login', '/reset-password', '/c/', '/p/', '/v/'];

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [checked, setChecked] = useState(false);
  const isPublicPath = PUBLIC_PATHS.some((p) => pathname?.startsWith(p));

  useEffect(() => {
    let active = true;

    async function checkSession() {
      const { data } = await supabase.auth.getSession();
      if (!active) return;

      if (!data.session && !isPublicPath) {
        router.replace('/login');
        return;
      }
      setChecked(true);
    }

    checkSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session && !isPublicPath) {
        router.replace('/login');
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Nas páginas públicas (login/redefinir senha), não bloqueia a renderização
  // e não mostra o menu flutuante de ações (não faria sentido sem estar logado).
  if (isPublicPath) return <>{children}</>;

  if (!checked) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-surface">
        <div className="w-10 h-10 border-4 border-primary-container border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <EntitlementsProvider>
      {children}
    </EntitlementsProvider>
  );
}
