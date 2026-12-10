'use client';

import { useEffect, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';
import { getCargoById, getTentativasDoCargo, getEstatisticasTentativas, getMeusDuelos } from '@/lib/supabase/estudo';
import type { Cargo, Duelo, Tentativa } from '@/types/estudo';

const TIPO_INFO: Record<string, { label: string; icon: string; barra: string; iconeBg: string; iconeCor: string }> = {
  simulado_completo: { label: 'Simulado Completo', icon: 'assignment', barra: 'bg-primary', iconeBg: 'bg-primary-container/30', iconeCor: 'text-primary' },
  treino_avulso: { label: 'Treino Avulso', icon: 'model_training', barra: 'bg-tertiary', iconeBg: 'bg-tertiary-container/30', iconeCor: 'text-tertiary' },
  duelo: { label: 'Duelo', icon: 'swords', barra: 'bg-secondary', iconeBg: 'bg-secondary-container/30', iconeCor: 'text-secondary' },
};

export default function TentativasDoCargoPage({ params }: { params: { id: string; cargoId: string } }) {
  const router = useRouter();
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [tentativas, setTentativas] = useState<Tentativa[]>([]);
  const [estatisticas, setEstatisticas] = useState<Record<string, { respondidas: number; corretas: number }>>({});
  const [meusDuelos, setMeusDuelos] = useState<Duelo[]>([]);
  const [meuId, setMeuId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [{ data: userData }, cg, ts] = await Promise.all([
        supabase.auth.getUser(),
        getCargoById(params.cargoId),
        getTentativasDoCargo(params.cargoId),
      ]);
      setMeuId(userData.user?.id || null);
      setCargo(cg);
      setTentativas(ts);
      const [stats, duelos] = await Promise.all([
        getEstatisticasTentativas(ts.map((t) => t.id)),
        getMeusDuelos(),
      ]);
      setEstatisticas(stats);
      setMeusDuelos(duelos);
      setLoading(false);
    }
    load();
  }, [params.cargoId]);

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!cargo) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Cargo não encontrado</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}`)}>Voltar</Button>
      </div>
    );
  }

  return (
    <div className="pt-6 pb-8 space-y-8">
      <Link href={`/estudo/${params.id}/cargos/${cargo.id}`} className="text-primary text-sm font-bold flex items-center gap-1">
        <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao cargo
      </Link>

      <section className="bg-primary-container/20 border border-primary-fixed-dim/30 rounded-3xl p-6 md:p-8 flex items-center justify-between gap-6 relative overflow-hidden">
        <div className="absolute -top-10 -right-10 w-40 h-40 bg-primary-container rounded-full blur-3xl opacity-50" />
        <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-secondary-container rounded-full blur-3xl opacity-40" />
        <div className="relative z-10">
          <h1 className="font-headline font-extrabold text-2xl md:text-3xl mb-2">Minhas Tentativas</h1>
          <p className="text-on-surface-variant max-w-md">{cargo.nome_cargo} — cada treino é um passo a mais rumo à aprovação. ✨</p>
        </div>
        <div className="w-24 h-24 md:w-32 md:h-32 shrink-0 relative z-10 hidden sm:block">
          <IconeEstudo icone="history_edu" tamanho={52} className="w-full h-full" />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-headline font-bold text-lg flex items-center gap-2">
          <span className="material-symbols-outlined text-primary">history</span> Histórico
        </h2>

        {tentativas.length === 0 ? (
          <div className="bg-surface-container rounded-2xl p-6 border border-dashed border-outline-variant/60 flex flex-col items-center text-center gap-2">
            <span className="material-symbols-outlined text-3xl text-outline">history</span>
            <p className="text-on-surface-variant text-sm">Nenhuma tentativa ainda.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {tentativas.map((t) => {
              const questaoIds = (t.filtros_aplicados as { questao_ids?: string[] } | null)?.questao_ids || [];
              const info = TIPO_INFO[t.tipo] || TIPO_INFO.treino_avulso;
              const stat = estatisticas[t.id];
              const concluida = !!t.finalizado_em;

              const duelo = t.tipo === 'duelo' ? meusDuelos.find((d) => d.tentativa_desafiante_id === t.id || d.tentativa_desafiado_id === t.id) : null;
              const venceu = duelo?.status === 'concluido' && duelo.vencedor_id === meuId;
              const perdeu = duelo?.status === 'concluido' && duelo.vencedor_id !== null && duelo.vencedor_id !== meuId;

              return (
                <Link
                  key={t.id}
                  href={`/estudo/${params.id}/cargos/${params.cargoId}/tentativas/${t.id}`}
                  className="bg-surface-container-lowest border border-surface-variant rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col md:flex-row md:items-center gap-4 relative overflow-hidden"
                >
                  <div className={`absolute left-0 top-0 bottom-0 w-2 ${info.barra}`} />
                  <div className="flex-1 flex flex-col gap-1 pl-4 md:pl-2">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      {concluida ? (
                        <span className="text-label-sm px-2 py-1 bg-secondary-container text-on-secondary-container rounded-full inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-sm">check_circle</span> Concluído
                        </span>
                      ) : (
                        <span className="text-label-sm px-2 py-1 bg-surface-variant text-on-surface-variant rounded-full inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-sm">pending</span> Em andamento
                        </span>
                      )}
                      {venceu && (
                        <span className="text-label-sm px-2 py-1 bg-primary-container text-on-primary-container rounded-full inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-sm">emoji_events</span> Vitória
                        </span>
                      )}
                      {perdeu && <span className="text-label-sm px-2 py-1 bg-surface-variant text-on-surface-variant rounded-full">Derrota</span>}
                      <span className="text-label-sm text-on-surface-variant">{new Date(t.iniciado_em).toLocaleDateString('pt-BR')}</span>
                    </div>
                    <h3 className="font-headline font-bold flex items-center gap-2">
                      <span className={`material-symbols-outlined ${info.iconeBg} ${info.iconeCor} p-2 rounded-xl`}>{info.icon}</span>
                      {info.label}
                    </h3>
                  </div>

                  {concluida ? (
                    <div className="flex items-center gap-6 bg-surface-container-low px-6 py-3 rounded-xl border border-surface-variant md:ml-auto shrink-0">
                      <div className="flex flex-col items-center">
                        <span className="font-headline font-bold">{questaoIds.length}</span>
                        <span className="text-label-sm text-on-surface-variant">Questões</span>
                      </div>
                      <div className="w-px h-8 bg-outline-variant" />
                      <div className="flex flex-col items-center">
                        <span className="font-headline font-bold text-primary">{stat?.corretas ?? 0}</span>
                        <span className="text-label-sm text-primary">Acertos</span>
                      </div>
                    </div>
                  ) : (
                    <div className="w-full md:w-64 flex flex-col gap-2 md:ml-auto bg-surface-container-low p-4 rounded-xl border border-surface-variant shrink-0">
                      <div className="flex justify-between items-center text-label-sm">
                        <span>Progresso</span>
                        <span className="font-bold text-tertiary">{stat?.respondidas ?? 0} / {questaoIds.length}</span>
                      </div>
                      <div className="h-3 w-full bg-surface-variant rounded-full overflow-hidden">
                        <div className="h-full bg-tertiary rounded-full" style={{ width: `${questaoIds.length > 0 ? ((stat?.respondidas ?? 0) / questaoIds.length) * 100 : 0}%` }} />
                      </div>
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
