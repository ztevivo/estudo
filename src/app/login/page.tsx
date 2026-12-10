'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Preencha e-mail e senha.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        console.error('Login error detail:', signInError);
        setError(`${signInError.message} (código: ${signInError.status || '?'})`);
        return;
      }

      router.push('/');
      router.refresh();
    } catch (err) {
      console.error('Login error:', err);
      setError('Não foi possível entrar agora. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setError('Digite seu e-mail acima primeiro, depois toque em "Esqueci minha senha".');
      return;
    }
    setError('');
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetError) {
        console.error('Reset password error detail:', resetError);
        setError(`${resetError.message} (código: ${resetError.status || '?'})`);
        return;
      }
      setResetSent(true);
    } catch (err) {
      console.error('Reset password error:', err);
      setError('Não foi possível enviar o e-mail de redefinição.');
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen relative p-6 overflow-hidden bg-surface">
      {/* Decorações flutuantes */}
      <div className="hidden md:block absolute top-10 left-10 text-primary-container opacity-40 animate-float">
        <span className="material-symbols-outlined text-4xl">star</span>
      </div>
      <div className="hidden md:block absolute top-24 right-20 text-tertiary-container opacity-40 animate-float" style={{ animationDelay: '1.5s' }}>
        <span className="material-symbols-outlined text-3xl">favorite</span>
      </div>
      <div className="hidden md:block absolute bottom-20 left-20 text-secondary-container opacity-40 animate-float" style={{ animationDelay: '3s' }}>
        <span className="material-symbols-outlined text-3xl">spark</span>
      </div>
      <div className="hidden md:block absolute bottom-10 right-10 text-primary-container opacity-40 animate-float" style={{ animationDelay: '4.5s' }}>
        <span className="material-symbols-outlined text-5xl">star_half</span>
      </div>

      <main className="w-full max-w-[420px] z-10 flex flex-col items-center">
        <div className="mb-6 animate-float">
          <div className="w-28 h-28 rounded-full flex items-center justify-center bg-surface-container-lowest shadow-lg overflow-hidden border-4 border-primary-container">
            <span className="material-symbols-outlined text-primary text-6xl" style={{ fontVariationSettings: "'FILL' 1" }}>school</span>
          </div>
        </div>

        <div className="bg-surface-container-lowest w-full rounded-xl p-8 gummy-shadow space-y-6">
          <div className="text-center space-y-2">
            <h1 className="font-headline-md text-headline-md text-primary">Estudo</h1>
            <p className="font-body-md text-body-md text-on-surface-variant">Entre para organizar seus concursos, questões e simulados.</p>
          </div>

          {resetSent ? (
            <div className="text-center py-4 space-y-3">
              <div className="w-16 h-16 bg-secondary-container rounded-full flex items-center justify-center mx-auto">
                <span className="material-symbols-outlined text-secondary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>
                  mail
                </span>
              </div>
              <p className="font-body-md text-body-md text-on-surface-variant">
                Enviamos um link de redefinição de senha para <strong>{email}</strong>.
              </p>
              <button
                onClick={() => setResetSent(false)}
                className="text-label-sm font-label-sm text-primary hover:underline"
              >
                Voltar ao login
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1">
                <label className="font-label-sm text-label-sm text-on-surface-variant ml-2 uppercase tracking-widest">
                  E-mail
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-primary/40">
                    mail
                  </span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@email.com"
                    className="w-full pl-12 pr-4 py-4 bg-surface-container-low border-2 border-transparent rounded-lg font-body-md text-on-surface placeholder:text-outline-variant focus:border-tertiary-container focus:ring-0 outline-none transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-label-sm text-label-sm text-on-surface-variant ml-2 uppercase tracking-widest">
                  Senha
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-primary/40">
                    lock
                  </span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-12 pr-4 py-4 bg-surface-container-low border-2 border-transparent rounded-lg font-body-md text-on-surface focus:border-tertiary-container focus:ring-0 outline-none transition-all"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end px-1">
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="font-label-sm text-label-sm text-primary hover:underline transition-all"
                >
                  Esqueci minha senha
                </button>
              </div>

              {error && <p className="text-label-sm font-label-sm text-error text-center">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-4 bg-primary-container text-on-primary-container font-headline-md text-headline-md rounded-full shadow-md hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <span>{loading ? 'Entrando...' : 'Entrar'}</span>
                {!loading && <span className="material-symbols-outlined text-2xl">arrow_forward</span>}
              </button>
            </form>
          )}
        </div>

        <p className="mt-8 font-body-md text-body-md text-on-surface-variant text-center">
          Ainda não tem uma conta? Fale com quem administra este sistema para receber seu acesso.
        </p>
      </main>
    </div>
  );
}
