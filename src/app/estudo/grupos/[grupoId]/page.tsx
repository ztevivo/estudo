'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Card } from '@/components/ui';
import { getGoalColorClasses } from '@/lib/utils/goalColors';
import { getMeusGrupos, getMembrosDoGrupo, convidarParaGrupo, recusarConviteOuSairDoGrupo } from '@/lib/supabase/estudo';
import { supabase } from '@/lib/supabase/client';
import type { Grupo, GrupoMembroComPerfil } from '@/types/estudo';

const ATALHOS = [
  { sufixo: 'ranking', icon: 'leaderboard', label: 'Ranking', colorKey: 'primary-light' },
  { sufixo: 'duelos', icon: 'swords', label: 'Duelos', colorKey: 'tertiary-light' },
] as const;

export default function DetalheGrupoPage({ params }: { params: { grupoId: string } }) {
  const router = useRouter();
  const [grupo, setGrupo] = useState<Grupo | null>(null);
  const [membros, setMembros] = useState<GrupoMembroComPerfil[]>([]);
  const [meuId, setMeuId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [convidarAberto, setConvidarAberto] = useState(false);
  const [emailConvite, setEmailConvite] = useState('');
  const [convidando, setConvidando] = useState(false);

  const carregar = useCallback(async () => {
    const [{ data: userData }, gs, ms] = await Promise.all([
      supabase.auth.getUser(),
      getMeusGrupos(),
      getMembrosDoGrupo(params.grupoId),
    ]);
    setMeuId(userData.user?.id || null);
    setGrupo(gs.find((g) => g.id === params.grupoId) || null);
    setMembros(ms);
    setLoading(false);
  }, [params.grupoId]);

  useEffect(() => { carregar(); }, [carregar]);

  async function handleConvidar() {
    if (!emailConvite.trim()) return;
    setConvidando(true);
    try {
      await convidarParaGrupo(params.grupoId, emailConvite.trim());
      setEmailConvite('');
      setConvidarAberto(false);
      await carregar();
    } catch (err: any) {
      console.error('Erro ao convidar:', err);
      alert(err?.message || 'Não deu pra convidar agora. Tenta de novo em instantes.');
    } finally {
      setConvidando(false);
    }
  }

  async function handleRemoverMembro(membroId: string) {
    if (!confirm('Remover esse membro do grupo?')) return;
    try {
      await recusarConviteOuSairDoGrupo(membroId);
      await carregar();
    } catch (err) {
      console.error('Erro ao remover membro:', err);
      alert('Não deu pra remover agora. Tenta de novo em instantes.');
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!grupo) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Grupo não encontrado</p>
        <Button variant="primary" onClick={() => router.push('/estudo/grupos')}>Voltar</Button>
      </div>
    );
  }

  const souCriador = grupo.criado_por === meuId;

  return (
    <div className="pt-6 space-y-6">
      <Link href="/estudo/grupos" className="text-primary text-sm font-bold flex items-center gap-1">
        <span className="material-symbols-outlined text-base">arrow_back</span> Voltar aos grupos
      </Link>

      <section className="relative bg-surface-container-lowest rounded-3xl p-6 md:p-8 shadow-[0_10px_40px_rgba(122,83,101,0.06)] border border-outline-variant/20 overflow-hidden flex items-center gap-4">
        <div className="absolute -top-16 -right-16 w-48 h-48 bg-secondary-container/30 rounded-full blur-3xl pointer-events-none" />
        <div className="w-16 h-16 rounded-2xl bg-surface-container flex items-center justify-center shadow-inner shrink-0 z-10">
          <span className="material-symbols-outlined text-primary text-3xl">groups</span>
        </div>
        <div className="z-10">
          <h1 className="font-headline font-extrabold text-2xl text-primary">{grupo.nome}</h1>
          <p className="text-on-surface-variant text-sm mt-1">{membros.filter((m) => m.status === 'aceito').length} membro(s)</p>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3">
        {ATALHOS.map((a) => {
          const { bg, text } = getGoalColorClasses(a.colorKey);
          return (
            <Link
              key={a.sufixo}
              href={`/estudo/grupos/${params.grupoId}/${a.sufixo}`}
              className={`bubbly-card rounded-xl p-4 flex flex-col items-center gap-1.5 text-center shadow-sm border border-black/5 ${bg}`}
            >
              <span className={`material-symbols-outlined text-2xl ${text}`}>{a.icon}</span>
              <span className={`text-label-sm font-bold ${text}`}>{a.label}</span>
            </Link>
          );
        })}
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-headline font-bold text-lg">Membros</h2>
          {souCriador && (
            <Button variant="ghost" size="sm" icon="person_add" onClick={() => setConvidarAberto((v) => !v)}>Convidar</Button>
          )}
        </div>

        {convidarAberto && (
          <Card className="mb-3">
            <label className="text-label-sm font-bold text-on-surface-variant">Convidar por e-mail</label>
            <div className="flex gap-2 mt-1">
              <input
                type="email"
                value={emailConvite}
                onChange={(e) => setEmailConvite(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleConvidar()}
                placeholder="email@exemplo.com"
                className="flex-1 px-4 py-3 rounded-lg bg-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <Button onClick={handleConvidar} isLoading={convidando}>Convidar</Button>
            </div>
          </Card>
        )}

        <div className="space-y-2">
          {membros.map((m) => (
            <Card key={m.id} className="flex items-center justify-between">
              <div>
                <p className="font-bold">{m.display_name || m.email || 'Sem nome'}</p>
                {m.status === 'pendente' && <p className="text-label-sm text-on-surface-variant">Convite pendente</p>}
              </div>
              {(souCriador || m.user_id === meuId) && m.user_id !== grupo.criado_por && (
                <button type="button" onClick={() => handleRemoverMembro(m.id)} className="text-error" aria-label="Remover">
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              )}
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
