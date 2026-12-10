'use client';

import { useEffect, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { DesempenhoNode } from '@/components/estudo/DesempenhoNode';
import { getCargoById, getDesempenhoPorTopico, getResultadosDisciplinaDoCargo, getDesempenhoPorBancaDoCargo } from '@/lib/supabase/estudo';
import type { DesempenhoBanca } from '@/lib/supabase/estudo';
import type { Cargo, ConteudoItemComFilhos, EstatisticaTopico } from '@/types/estudo';

const CORES_BANCA = [
  { badge: 'bg-primary-container text-primary', barra: 'bg-primary' },
  { badge: 'bg-secondary-container text-on-secondary-container', barra: 'bg-secondary' },
  { badge: 'bg-tertiary-container text-tertiary', barra: 'bg-tertiary' },
  { badge: 'bg-primary-fixed text-on-primary-fixed-variant', barra: 'bg-primary' },
] as const;

function frasePorDesempenho(percentualGeral: number | null): string {
  if (percentualGeral === null) return 'Assim que você começar a treinar, seu desempenho por matéria aparece aqui. Bora começar?';
  if (percentualGeral >= 70) return 'Você está indo muito bem! Continue praticando e veja seus números crescerem. ✨';
  if (percentualGeral >= 45) return 'Progredindo bem! Foca um pouco mais nos tópicos com barra mais clara pra subir ainda mais.';
  return 'Todo mundo começa de algum lugar — o importante é continuar treinando.';
}

export default function DesempenhoPage({ params }: { params: { id: string; cargoId: string } }) {
  const router = useRouter();
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [arvore, setArvore] = useState<ConteudoItemComFilhos[]>([]);
  const [estatisticas, setEstatisticas] = useState<Record<string, EstatisticaTopico>>({});
  const [resultadosOficiais, setResultadosOficiais] = useState<Record<string, { acertos: number; erros: number }>>({});
  const [bancas, setBancas] = useState<DesempenhoBanca[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [cg, desempenho, oficiais, porBanca] = await Promise.all([
        getCargoById(params.cargoId),
        getDesempenhoPorTopico(params.cargoId),
        getResultadosDisciplinaDoCargo(params.cargoId),
        getDesempenhoPorBancaDoCargo(params.cargoId),
      ]);
      setCargo(cg);
      setArvore(desempenho.arvore);
      setEstatisticas(desempenho.estatisticasPorTopico);
      setResultadosOficiais(oficiais);
      setBancas(porBanca);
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

  const temAlgumDado = Object.keys(estatisticas).length > 0;
  const disciplinasOficiais = arvore.filter((d) => resultadosOficiais[d.id]);

  // Percentual geral (raiz da árvore) pra escolher a frase de incentivo.
  let geralCorretas = 0;
  let geralTotal = 0;
  Object.values(estatisticas).forEach((s) => { geralCorretas += s.corretas; geralTotal += s.corretas + s.erradas; });
  const percentualGeral = geralTotal > 0 ? Math.round((geralCorretas / geralTotal) * 100) : null;

  return (
    <div className="pt-6 pb-8 space-y-8">
      <Link href={`/estudo/${params.id}/cargos/${cargo.id}`} className="text-primary text-sm font-bold flex items-center gap-1">
        <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao cargo
      </Link>

      <section className="bg-primary-container/20 border border-primary-fixed-dim/30 rounded-3xl p-6 md:p-8 flex items-center justify-between gap-6 relative overflow-hidden">
        <div className="absolute -top-10 -right-10 w-40 h-40 bg-primary-container rounded-full blur-3xl opacity-50" />
        <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-secondary-container rounded-full blur-3xl opacity-40" />
        <div className="relative z-10">
          <h1 className="font-headline font-extrabold text-2xl md:text-3xl mb-2">Seu Desempenho — {cargo.nome_cargo}</h1>
          <p className="text-on-surface-variant max-w-md">{frasePorDesempenho(percentualGeral)}</p>
        </div>
        <div className="w-24 h-24 md:w-32 md:h-32 shrink-0 relative z-10 hidden sm:block">
          <IconeEstudo icone="monitoring" tamanho={52} className="w-full h-full" />
        </div>
      </section>

      {disciplinasOficiais.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-headline font-bold text-lg flex items-center gap-2">
            <span className="material-symbols-outlined text-primary">emoji_events</span> Resultado Oficial das Provas
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {disciplinasOficiais.map((d) => {
              const r = resultadosOficiais[d.id];
              const total = r.acertos + r.erros;
              const pct = total > 0 ? Math.round((r.acertos / total) * 100) : 0;
              return (
                <div key={d.id} className="bg-surface-container-lowest rounded-xl p-5 estudo-shadow relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-16 h-16 bg-primary-container/30 rounded-bl-full -z-0" />
                  <div className="flex justify-between items-start mb-3 relative z-10">
                    <div>
                      <p className="text-label-sm text-on-surface-variant uppercase" style={{ letterSpacing: '0.04em' }}>Resultado oficial</p>
                      <h4 className="font-headline font-bold text-lg text-primary mt-0.5">{d.texto}</h4>
                    </div>
                    <div className="w-12 h-12 rounded-full bg-surface-container flex items-center justify-center shadow-sm shrink-0">
                      <span className="font-headline font-bold">{pct}%</span>
                    </div>
                  </div>
                  <div className="w-full h-3 bg-surface-variant rounded-full overflow-hidden relative z-10">
                    <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-on-surface-variant text-sm mt-2 relative z-10">{r.acertos} acertos / {r.erros} erros</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="font-headline font-bold text-lg flex items-center gap-2">
          <span className="material-symbols-outlined text-primary">account_tree</span> Desempenho em Treinos e Simulados
        </h2>

        {arvore.length === 0 ? (
          <p className="text-on-surface-variant text-sm">Esse cargo ainda não tem conteúdo programático cadastrado.</p>
        ) : !temAlgumDado ? (
          <div className="bg-surface-container-lowest rounded-xl estudo-shadow p-6">
            <p className="text-on-surface-variant text-center py-6">
              Ainda não tem nenhum treino ou simulado respondido nesse cargo. Assim que você praticar, o desempenho por matéria/tópico aparece aqui.
            </p>
          </div>
        ) : (
          <div className="bg-surface-container-lowest rounded-xl estudo-shadow p-6">
            <p className="text-on-surface-variant text-sm mb-4">Acompanhe seu progresso por disciplina, tópico e sub-tópico. Explore a árvore pra ver onde pode melhorar.</p>
            <div className="space-y-2">
              {arvore.map((no) => (
                <DesempenhoNode key={no.id} no={no} profundidade={0} estatisticas={estatisticas} />
              ))}
            </div>
          </div>
        )}
      </section>

      {bancas.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-headline font-bold text-lg flex items-center gap-2">
            <span className="material-symbols-outlined text-primary">account_balance</span> Desempenho por Banca de Origem
          </h2>
          <p className="text-on-surface-variant text-sm -mt-2">De qual banca vieram as questões que você já treinou. Questões sem vínculo com nenhuma prova cadastrada entram como &quot;Sem banca identificada&quot;.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {bancas.map((b, i) => {
              const pct = b.respondidas > 0 ? Math.round((b.corretas / b.respondidas) * 100) : 0;
              const cor = CORES_BANCA[i % CORES_BANCA.length];
              return (
                <div key={b.banca} className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/20 estudo-shadow flex items-center gap-4">
                  <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 font-bold text-sm ${cor.badge}`}>{pct}%</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm text-on-surface truncate">{b.banca}</p>
                    <p className="text-xs text-on-surface-variant">{b.corretas} de {b.respondidas} corretas</p>
                    <div className="w-full bg-surface-container h-1.5 rounded-full overflow-hidden mt-1">
                      <div className={`h-full rounded-full ${cor.barra}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
