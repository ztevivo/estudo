'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui';
import { getMeusGrupos, getConvitesPendentes, criarGrupo, aceitarConvite, recusarConviteOuSairDoGrupo, getMembrosDoGrupo } from '@/lib/supabase/estudo';
import type { Grupo, GrupoMembro, GrupoMembroComPerfil } from '@/types/estudo';

const ICONES_GRUPO = ['groups', 'menu_book', 'science', 'calculate', 'psychology', 'auto_stories'];

function corPorIndice(i: number) {
  const cores = [
    { bg: 'bg-primary-container', text: 'text-on-primary-container' },
    { bg: 'bg-secondary-container', text: 'text-on-secondary-container' },
    { bg: 'bg-surface-container-high', text: 'text-primary' },
  ];
  return cores[i % cores.length];
}

function AvatarMembro({ membro }: { membro: GrupoMembroComPerfil }) {
  if (membro.avatar_url) {
    return <img src={membro.avatar_url} alt={membro.display_name || ''} className="w-8 h-8 rounded-full border-2 border-surface-container-lowest object-cover" />;
  }
  return (
    <div className="w-8 h-8 rounded-full bg-surface-container-high border-2 border-surface-container-lowest flex items-center justify-center text-xs font-bold text-primary">
      {(membro.display_name || membro.email || '?').charAt(0).toUpperCase()}
    </div>
  );
}

export default function GruposPage() {
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [membrosPorGrupo, setMembrosPorGrupo] = useState<Record<string, GrupoMembroComPerfil[]>>({});
  const [convites, setConvites] = useState<(GrupoMembro & { grupo_nome: string })[]>([]);
  const [loading, setLoading] = useState(true);

  const [novoNome, setNovoNome] = useState('');
  const [criando, setCriando] = useState(false);
  const [processandoConviteId, setProcessandoConviteId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [gs, cs] = await Promise.all([getMeusGrupos(), getConvitesPendentes()]);
    setGrupos(gs);
    setConvites(cs);

    const listasDeMembros = await Promise.all(gs.map((g) => getMembrosDoGrupo(g.id)));
    const mapa: Record<string, GrupoMembroComPerfil[]> = {};
    gs.forEach((g, i) => { mapa[g.id] = listasDeMembros[i].filter((m) => m.status === 'aceito'); });
    setMembrosPorGrupo(mapa);

    setLoading(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  async function handleCriar() {
    if (!novoNome.trim()) return;
    setCriando(true);
    try {
      await criarGrupo(novoNome.trim());
      setNovoNome('');
      await carregar();
    } catch (err) {
      console.error('Erro ao criar grupo:', err);
      alert('Não deu pra criar agora. Tenta de novo em instantes.');
    } finally {
      setCriando(false);
    }
  }

  async function handleAceitar(membroId: string) {
    setProcessandoConviteId(membroId);
    try {
      await aceitarConvite(membroId);
      await carregar();
    } catch (err) {
      console.error('Erro ao aceitar convite:', err);
      alert('Não deu pra aceitar agora. Tenta de novo em instantes.');
    } finally {
      setProcessandoConviteId(null);
    }
  }

  async function handleRecusar(membroId: string) {
    setProcessandoConviteId(membroId);
    try {
      await recusarConviteOuSairDoGrupo(membroId);
      await carregar();
    } catch (err) {
      console.error('Erro ao recusar convite:', err);
      alert('Não deu pra recusar agora. Tenta de novo em instantes.');
    } finally {
      setProcessandoConviteId(null);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  return (
    <div className="pt-6 pb-8 space-y-10">
      {convites.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-headline font-bold text-lg text-primary flex items-center gap-2">
            <span className="material-symbols-outlined">mail</span> Convites Pendentes
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {convites.map((c, i) => {
              const cor = corPorIndice(i);
              return (
                <div key={c.id} className="bg-surface-container-lowest p-6 rounded-xl estudo-shadow flex flex-col justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className={`w-12 h-12 rounded-lg ${cor.bg} ${cor.text} flex items-center justify-center font-headline font-bold text-xl shrink-0`}>
                      {c.grupo_nome.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="font-bold text-on-surface">{c.grupo_nome}</h3>
                      <p className="text-on-surface-variant text-sm">Você foi convidado pra esse grupo</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" className="flex-1" onClick={() => handleAceitar(c.id)} isLoading={processandoConviteId === c.id}>Aceitar</Button>
                    <Button size="sm" variant="secondary" className="flex-1" onClick={() => handleRecusar(c.id)} isLoading={processandoConviteId === c.id}>Recusar</Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-1">
          <div className="bg-primary-container rounded-xl p-6 estudo-shadow relative overflow-hidden h-full flex flex-col justify-between" style={{ minHeight: 280 }}>
            <div className="absolute -right-10 -bottom-10 w-48 h-48 bg-white/20 rounded-full blur-2xl" />
            <div className="relative z-10 space-y-3">
              <div className="w-12 h-12 bg-surface rounded-full flex items-center justify-center shadow-sm text-primary">
                <span className="material-symbols-outlined">add_circle</span>
              </div>
              <h2 className="font-headline font-bold text-lg text-on-primary-container">Criar Novo Grupo</h2>
              <p className="text-on-primary-container/80 text-sm">Reúna seus colegas e estudem juntos!</p>
            </div>
            <div className="relative z-10 space-y-3 mt-6">
              <input
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCriar()}
                placeholder="Ex: Turma do concurso X"
                className="w-full bg-surface border-0 rounded-lg px-4 py-3 text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:outline-none shadow-inner"
              />
              <button
                type="button"
                onClick={handleCriar}
                disabled={criando}
                className="w-full bg-primary text-on-primary font-bold py-3 rounded-full estudo-shadow active:scale-95 transition-transform hover:opacity-90 flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {criando ? 'Criando...' : 'Criar Grupo'} <span className="material-symbols-outlined text-lg">arrow_forward</span>
              </button>
            </div>
          </div>
        </section>

        <section className="lg:col-span-2 space-y-4">
          <h2 className="font-headline font-bold text-lg text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-secondary">dataset</span> Meus Grupos
          </h2>
          {grupos.length === 0 ? (
            <div className="bg-surface-container rounded-2xl p-6 border border-dashed border-outline-variant/60 flex flex-col items-center text-center gap-2">
              <span className="material-symbols-outlined text-3xl text-outline">groups</span>
              <p className="text-on-surface-variant text-sm">Você ainda não tem nenhum grupo.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {grupos.map((g, i) => {
                const membros = membrosPorGrupo[g.id] || [];
                const visiveis = membros.slice(0, 3);
                const resto = membros.length - visiveis.length;
                return (
                  <Link
                    key={g.id}
                    href={`/estudo/grupos/${g.id}`}
                    className="bubbly-card bg-surface-container-lowest p-5 rounded-xl estudo-shadow flex flex-col gap-4 hover:border-primary-container transition-colors border border-transparent"
                  >
                    <div className="flex justify-between items-start">
                      <div className="w-14 h-14 rounded-2xl bg-surface-container-high text-primary flex items-center justify-center">
                        <span className="material-symbols-outlined text-3xl">{ICONES_GRUPO[i % ICONES_GRUPO.length]}</span>
                      </div>
                      <span className="bg-secondary-container text-on-secondary-container px-3 py-1 rounded-full text-label-sm font-bold">
                        {membros.length} {membros.length === 1 ? 'membro' : 'membros'}
                      </span>
                    </div>
                    <h3 className="font-headline font-bold text-lg text-on-surface">{g.nome}</h3>
                    <div className="flex items-center justify-between mt-2 pt-3 border-t border-surface-variant">
                      {membros.length > 0 ? (
                        <div className="flex -space-x-2">
                          {visiveis.map((m) => <AvatarMembro key={m.id} membro={m} />)}
                          {resto > 0 && (
                            <div className="w-8 h-8 rounded-full bg-surface-variant border-2 border-surface-container-lowest flex items-center justify-center text-xs font-bold text-on-surface-variant">
                              +{resto}
                            </div>
                          )}
                        </div>
                      ) : <span />}
                      <span className="text-primary flex items-center gap-1 text-sm font-bold shrink-0">
                        Abrir <span className="material-symbols-outlined text-base">arrow_forward</span>
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
