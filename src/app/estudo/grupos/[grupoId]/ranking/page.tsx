'use client';

import { useEffect, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, InfoTooltip } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';
import { getMeusGrupos, getRankingGrupo } from '@/lib/supabase/estudo';
import type { Grupo, RankingMembro } from '@/types/estudo';

const MEDALHA_COR: Record<number, string> = {
  0: '#FFD700',
  1: '#C0C0C0',
  2: '#CD7F32',
};

function Avatar({ nome, avatarUrl, tamanho = 'w-12 h-12', corBorda = 'border-outline-variant' }: { nome: string; avatarUrl: string | null; tamanho?: string; corBorda?: string }) {
  if (avatarUrl) {
    return <img src={avatarUrl} alt={nome} className={`${tamanho} rounded-full object-cover border-4 ${corBorda}`} />;
  }
  return (
    <div className={`${tamanho} rounded-full bg-surface-container-highest text-primary flex items-center justify-center font-bold border-4 ${corBorda}`}>
      {nome.charAt(0).toUpperCase()}
    </div>
  );
}

export default function RankingGrupoPage({ params }: { params: { grupoId: string } }) {
  const router = useRouter();
  const [grupo, setGrupo] = useState<Grupo | null>(null);
  const [ranking, setRanking] = useState<RankingMembro[]>([]);
  const [meuId, setMeuId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [{ data: userData }, gs, rk] = await Promise.all([
        supabase.auth.getUser(),
        getMeusGrupos(),
        getRankingGrupo(params.grupoId),
      ]);
      setMeuId(userData.user?.id || null);
      setGrupo(gs.find((g) => g.id === params.grupoId) || null);
      setRanking(rk);
      setLoading(false);
    }
    load();
  }, [params.grupoId]);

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

  const podio = ranking.slice(0, 3);
  const resto = ranking.slice(3);
  const primeiro = podio[0];
  const segundo = podio[1];
  const terceiro = podio[2];

  return (
    <div className="pt-6 pb-8">
      <Link href={`/estudo/grupos/${params.grupoId}`} className="text-primary text-sm font-bold flex items-center gap-1 mb-4">
        <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao grupo
      </Link>

      <div className="mb-10 text-center relative">
        <h1 className="font-headline font-extrabold text-2xl md:text-3xl text-primary mb-1 inline-flex items-center gap-1">
          Ranking
          <InfoTooltip texto="O Score de cada pessoa é calculado assim: 50% pelo percentual de acerto, 30% pela velocidade média por questão, e 20% pela constância (quantos dias diferentes ela praticou). Não é só quem acertou mais." />
        </h1>
        <p className="text-on-surface-variant">{grupo.nome}</p>
        <div className="absolute right-0 top-0 hidden md:block">
          <div className="relative w-24 h-24 animate-float">
            <IconeEstudo icone="leaderboard" tamanho={44} className="w-full h-full" />
            <span className="material-symbols-outlined absolute -bottom-1 -right-1 text-2xl" style={{ color: '#FFD700' }}>emoji_events</span>
          </div>
        </div>
      </div>

      {ranking.length === 0 ? (
        <div className="bg-surface-container rounded-2xl p-6 border border-dashed border-outline-variant/60 flex flex-col items-center text-center gap-2">
          <span className="material-symbols-outlined text-3xl text-outline">leaderboard</span>
          <p className="text-on-surface-variant text-sm">Ainda sem dados de ranking.</p>
        </div>
      ) : (
        <>
          {/* Pódio */}
          <div className="flex flex-col md:flex-row justify-center items-end gap-4 md:gap-8 mb-12">
            {segundo && (
              <div className="flex flex-col items-center order-2 md:order-1 w-full md:w-1/3 max-w-[200px]">
                <div className="relative mb-3">
                  <Avatar nome={segundo.display_name || '?'} avatarUrl={segundo.avatar_url} tamanho="w-16 h-16" corBorda="border-surface-container-highest" />
                  <div className="absolute -bottom-1 -right-1 text-white w-7 h-7 rounded-full flex items-center justify-center font-bold text-sm shadow-md border-2 border-white" style={{ backgroundColor: MEDALHA_COR[1] }}>2</div>
                </div>
                <div className="bg-surface-container-high rounded-t-xl w-full flex flex-col items-center pt-5 pb-3 px-2" style={{ height: 120 }}>
                  <span className="font-bold text-center line-clamp-1">{segundo.display_name || 'Sem nome'}</span>
                  <span className="text-primary bg-primary-container px-2 py-1 rounded-full text-sm font-bold mt-1">{segundo.score}</span>
                </div>
              </div>
            )}
            {primeiro && (
              <div className="flex flex-col items-center order-1 md:order-2 w-full md:w-1/3 max-w-[220px] z-10">
                <div className="relative mb-4">
                  <span className="material-symbols-outlined absolute -top-9 left-1/2 -translate-x-1/2 text-4xl" style={{ color: MEDALHA_COR[0] }}>emoji_events</span>
                  <Avatar nome={primeiro.display_name || '?'} avatarUrl={primeiro.avatar_url} tamanho="w-24 h-24" corBorda="border-[3px]" />
                </div>
                <div className="bg-primary-container rounded-t-xl w-full flex flex-col items-center pt-6 pb-3 px-2" style={{ height: 150 }}>
                  <span className="font-headline font-bold text-lg text-on-primary-container text-center">{primeiro.display_name || 'Sem nome'}</span>
                  <span className="bg-surface px-3 py-1.5 rounded-full text-sm font-bold mt-2">{primeiro.score}</span>
                </div>
              </div>
            )}
            {terceiro && (
              <div className="flex flex-col items-center order-3 w-full md:w-1/3 max-w-[200px]">
                <div className="relative mb-3">
                  <Avatar nome={terceiro.display_name || '?'} avatarUrl={terceiro.avatar_url} tamanho="w-14 h-14" corBorda="border-surface-container-highest" />
                  <div className="absolute -bottom-1 -right-1 text-white w-7 h-7 rounded-full flex items-center justify-center font-bold text-sm shadow-md border-2 border-white" style={{ backgroundColor: MEDALHA_COR[2] }}>3</div>
                </div>
                <div className="bg-surface-container rounded-t-xl w-full flex flex-col items-center pt-5 pb-3 px-2" style={{ height: 95 }}>
                  <span className="text-center line-clamp-1">{terceiro.display_name || 'Sem nome'}</span>
                  <span className="text-secondary bg-secondary-container px-2 py-1 rounded-full text-sm font-bold mt-1">{terceiro.score}</span>
                </div>
              </div>
            )}
          </div>

          {/* Tabela do restante */}
          {resto.length > 0 && (
            <div className="bg-white/70 backdrop-blur-md border border-white/50 rounded-xl overflow-hidden shadow-[0_10px_40px_rgba(122,83,101,0.05)]">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface-container-low border-b border-outline-variant">
                      <th className="py-3 px-4 text-label-sm text-on-surface-variant w-14 text-center">Pos</th>
                      <th className="py-3 px-4 text-label-sm text-on-surface-variant">Membro</th>
                      <th className="py-3 px-4 text-label-sm text-on-surface-variant text-center hidden sm:table-cell">Precisão</th>
                      <th className="py-3 px-4 text-label-sm text-on-surface-variant text-center hidden md:table-cell">Vel. Média</th>
                      <th className="py-3 px-4 text-label-sm text-on-surface-variant text-center hidden lg:table-cell">Dias ativos</th>
                      <th className="py-3 px-4 text-label-sm text-on-surface-variant text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/30">
                    {resto.map((r, i) => {
                      const posicao = i + 4;
                      const souEu = r.user_id === meuId;
                      const precisao = r.avaliaveis > 0 ? Math.round((r.corretas / r.avaliaveis) * 100) : 0;
                      return (
                        <tr key={r.user_id} className={souEu ? 'bg-primary-fixed/20 border-l-4 border-primary' : 'hover:bg-surface-bright transition-colors'}>
                          <td className={`py-3 px-4 text-center font-bold ${souEu ? 'text-primary' : 'text-on-surface-variant'}`}>{posicao}</td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <Avatar nome={r.display_name || '?'} avatarUrl={r.avatar_url} tamanho="w-8 h-8" corBorda={souEu ? 'border-primary' : 'border-transparent'} />
                              <span className={souEu ? 'text-primary font-bold' : ''}>{souEu ? 'Você' : r.display_name || 'Sem nome'}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center hidden sm:table-cell">
                            <div className="flex items-center justify-center gap-2">
                              <span className="text-secondary font-bold">{precisao}%</span>
                              <div className="w-16 h-2 bg-surface-container rounded-full overflow-hidden">
                                <div className="bg-secondary h-full rounded-full" style={{ width: `${precisao}%` }} />
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center text-on-surface-variant hidden md:table-cell">{r.tempo_medio_segundos}s</td>
                          <td className="py-3 px-4 text-center hidden lg:table-cell">
                            <div className="flex items-center justify-center gap-1 text-primary">
                              <span className="material-symbols-outlined text-sm">local_fire_department</span>
                              <span>{r.dias_distintos}</span>
                            </div>
                          </td>
                          <td className={`py-3 px-4 text-right font-headline font-bold ${souEu ? 'text-primary' : ''}`}>{r.score}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
