'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // O Supabase abre uma sessão temporária de recuperação assim que a pessoa
    // clica no link do e-mail (convite ou "esqueci minha senha"). Aguardamos
    // esse evento antes de permitir a troca de senha.
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') {
        setReady(true);
      }
    });

    // Caso a sessão já exista quando a página carrega (comum em alguns navegadores)
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (password.length < 8) {
      setError('Use pelo menos 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('As senhas não coincidem.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError('Não foi possível redefinir. O link pode ter expirado — peça um novo.');
        return;
      }
      setDone(true);
      setTimeout(() => router.push('/'), 2000);
    } catch (err) {
      console.error('Reset password error:', err);
      setError('Algo deu errado. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen p-6 bg-surface relative overflow-hidden">
      <div className="hidden md:block absolute top-16 left-12 text-primary-container opacity-40 animate-float">
        <span className="material-symbols-outlined text-4xl">favorite</span>
      </div>
      <div className="hidden md:block absolute top-24 right-16 text-tertiary-container opacity-40 animate-float" style={{ animationDelay: '0.6s' }}>
        <span className="material-symbols-outlined text-3xl">grade</span>
      </div>
      <div className="hidden md:block absolute bottom-20 left-20 text-secondary-fixed opacity-40 animate-float" style={{ animationDelay: '1s' }}>
        <span className="material-symbols-outlined text-4xl">grade</span>
      </div>

      <main className="w-full max-w-[460px] z-10">
        <div className="bg-surface-container-lowest rounded-xl p-8 gummy-shadow flex flex-col items-center text-center relative overflow-hidden">
          <div className="mb-6 animate-float">
            <div className="w-28 h-28">
              <span className="material-symbols-outlined text-primary text-6xl" style={{ fontVariationSettings: "'FILL' 1" }}>school</span>
            </div>
          </div>

          <h1 className="font-headline-md text-headline-md text-primary tracking-tight mb-2">Estudo</h1>
          <p className="font-body-lg text-body-lg text-on-surface-variant mb-6">Crie uma nova senha</p>

          {done ? (
            <div className="py-4 space-y-3">
              <div className="w-16 h-16 bg-secondary-container rounded-full flex items-center justify-center mx-auto">
                <span className="material-symbols-outlined text-secondary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>
                  check_circle
                </span>
              </div>
              <p className="font-body-md text-body-md text-on-surface-variant">
                Senha redefinida! Levando você pro painel...
              </p>
            </div>
          ) : !ready ? (
            <div className="py-8 space-y-3">
              <p className="font-body-md text-body-md text-on-surface-variant">
                Abra esta página a partir do link enviado no seu e-mail para continuar.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="w-full space-y-4">
              <div className="text-left space-y-1">
                <label className="font-label-sm text-label-sm text-on-surface-variant ml-4 block">Nova Senha</label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-primary/60">lock</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full py-4 pl-12 pr-4 bg-surface-container-low rounded-full border-2 border-transparent focus:border-secondary-fixed focus:ring-0 font-body-md text-on-surface outline-none transition-all"
                  />
                </div>
              </div>

              <div className="text-left space-y-1">
                <label className="font-label-sm text-label-sm text-on-surface-variant ml-4 block">Confirmar Nova Senha</label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-primary/60">verified_user</span>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full py-4 pl-12 pr-4 bg-surface-container-low rounded-full border-2 border-transparent focus:border-secondary-fixed focus:ring-0 font-body-md text-on-surface outline-none transition-all"
                  />
                </div>
              </div>

              <div className="px-4 py-3 bg-secondary-container/30 rounded-lg flex items-start gap-3 text-left">
                <span className="material-symbols-outlined text-secondary text-[20px]">info</span>
                <p className="font-label-sm text-label-sm text-on-secondary-container leading-relaxed">
                  Use pelo menos 8 caracteres, misturando letras e números.
                </p>
              </div>

              {error && <p className="text-label-sm font-label-sm text-error text-center">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-4 bg-primary text-on-primary rounded-full font-body-lg text-body-lg shadow-md hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <span className="material-symbols-outlined">{loading ? 'refresh' : 'lock_reset'}</span>
                {loading ? 'Salvando...' : 'Redefinir Senha'}
              </button>
            </form>
          )}
        </div>

        <p className="text-center mt-6 font-body-md text-body-md text-primary/60 flex items-center justify-center gap-2">
          Seus dados estão protegidos com carinho
          <span className="material-symbols-outlined text-[18px]">security</span>
        </p>
      </main>
    </div>
  );
}
