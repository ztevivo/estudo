'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEntitlements } from '@/lib/context/EntitlementsContext';
import { Header } from '@/components/layout';
import { Toast } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';
import { getCurrentProfile, updateProfile } from '@/lib/supabase/profiles';
import { uploadImage } from '@/lib/supabase/storage';
import { getInitials } from '@/lib/utils/format';
import { Profile } from '@/types';

export default function SettingsPage() {
  const { isAdmin } = useEntitlements();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(true);
  const [notLoggedIn, setNotLoggedIn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState({ message: '', subtitle: '', type: 'success' as 'success' | 'error' });

  useEffect(() => {
    async function load() {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        setNotLoggedIn(true);
        setLoading(false);
        return;
      }
      setEmail(userData.user.email || '');

      const data = await getCurrentProfile();
      if (data) {
        setProfile(data);
        setDisplayName(data.display_name || '');
        setAvatarUrl(data.avatar_url);
      }
      setLoading(false);
    }
    load();
  }, []);

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarFile(file);
    setAvatarUrl(URL.createObjectURL(file));
  };

  const handleSave = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      let finalAvatarUrl = profile.avatar_url;
      if (avatarFile) {
        finalAvatarUrl = await uploadImage(avatarFile, 'profile');
      }

      const updated = await updateProfile(profile.id, {
        display_name: displayName.trim() || email,
        avatar_url: finalAvatarUrl,
      });

      setProfile(updated);
      setAvatarFile(null);
      setToastMessage({ message: 'Alterações salvas!', subtitle: '', type: 'success' });
      setShowToast(true);
      setTimeout(() => setShowToast(false), 2500);
    } catch (error) {
      console.error('Error saving profile:', error);
      setToastMessage({ message: 'Erro ao salvar', subtitle: 'Tente novamente mais tarde.', type: 'error' });
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  if (loading) {
    return (
      <>
        <Header title="Configurações" />
        <main className="flex-1 px-container-padding pb-24 max-w-5xl mx-auto w-full">
          <div className="animate-pulse h-64 bg-surface-container-high rounded-lg" />
        </main>
      </>
    );
  }

  if (notLoggedIn) {
    return (
      <>
        <Header title="Configurações" />
        <main className="flex-1 px-container-padding pb-24 max-w-5xl mx-auto w-full text-center py-16">
          <p className="text-body-md text-outline mb-4">Faça login para ver suas configurações.</p>
          <Link href="/login" className="text-primary font-bold hover:underline">
            Ir para o Login
          </Link>
        </main>
      </>
    );
  }

  return (
    <>
      <Header title="Configurações" />

      <main className="flex-1 px-container-padding pb-24 max-w-5xl mx-auto w-full space-y-6">
        {/* Perfil */}
        <section className="bg-surface-container-lowest rounded-lg gummy-shadow p-6 md:p-8">
          <div className="flex flex-col md:flex-row gap-8 items-start">
            <div className="relative shrink-0 mx-auto md:mx-0">
              <div className="w-28 h-28 rounded-full overflow-hidden border-4 border-primary-container shadow-inner flex items-center justify-center bg-primary-fixed text-primary text-3xl font-bold">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  getInitials(displayName || email || 'G')
                )}
              </div>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-0 right-0 bg-primary text-on-primary p-2 rounded-full shadow-lg border-2 border-surface hover:scale-105 transition-transform"
                title="Trocar foto"
              >
                <span className="material-symbols-outlined text-sm">edit</span>
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
            </div>

            <div className="flex-1 w-full space-y-6">
              <h3 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
                <span className="material-symbols-outlined">person</span>
                Meu Perfil
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="font-label-sm text-label-sm text-on-surface-variant block px-1 uppercase">
                    Nome de Exibição
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full bg-surface-container-low border-2 border-transparent rounded-lg p-4 font-body-md text-on-surface focus:border-primary-container focus:ring-0 outline-none transition-all"
                    placeholder="Como você quer ser chamado?"
                  />
                </div>
                <div className="space-y-2">
                  <label className="font-label-sm text-label-sm text-on-surface-variant block px-1 uppercase">
                    E-mail
                  </label>
                  <input
                    type="email"
                    disabled
                    value={email}
                    className="w-full bg-surface-container-low border-2 border-transparent rounded-lg p-4 font-body-md text-outline outline-none opacity-60 cursor-not-allowed"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Notificações */}
        <section className="bg-surface-container-lowest rounded-lg gummy-shadow p-6 md:p-8">
          <h3 className="font-headline-md text-headline-md text-primary mb-6 flex items-center gap-2">
            <span className="material-symbols-outlined">notifications_active</span>
            Notificações
          </h3>
          <div className="space-y-4">
            <p className="font-body-md text-body-md text-on-surface-variant">
              Escolha quais avisos chegam por e-mail ou Telegram, se chegam na hora ou num resumo diário, e personalize o texto de cada um
              (lembretes de prazo das etapas e resumo diário).
            </p>
            <Link href="/settings/notificacoes" className="kawaii-press inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary text-on-primary font-bold text-sm">
              <span className="material-symbols-outlined text-[18px]">tune</span>
              Personalizar notificações
            </Link>
          </div>
        </section>

        {/* Barra de salvar */}
        <div className="flex flex-col md:flex-row items-center justify-between bg-surface-container-high/40 p-6 rounded-lg gap-4">
          <p className="font-body-md text-body-md text-on-surface-variant text-center md:text-left">
            Suas alterações ficam salvas na sua conta.
          </p>
          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full md:w-auto px-12 py-4 bg-primary text-on-primary font-headline-md text-body-lg rounded-full shadow-lg hover:opacity-90 active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <span className="material-symbols-outlined">{saving ? 'refresh' : 'save_as'}</span>
            {saving ? 'Salvando...' : 'Salvar Alterações'}
          </button>
        </div>

        {isAdmin && (
          <div className="flex justify-center">
            <Link href="/admin" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-surface-container text-on-surface font-bold text-sm">
              <span className="material-symbols-outlined text-[18px]">admin_panel_settings</span>
              Administração
            </Link>
          </div>
        )}

        {/* Sair */}
        <div className="flex justify-center pt-2">
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-6 py-3 text-error font-bold hover:bg-error-container/20 rounded-full transition-colors"
          >
            <span className="material-symbols-outlined">logout</span>
            Sair da conta
          </button>
        </div>
      </main>

      {showToast && (
        <Toast message={toastMessage.message} subtitle={toastMessage.subtitle} type={toastMessage.type} onClose={() => setShowToast(false)} />
      )}
    </>
  );
}
