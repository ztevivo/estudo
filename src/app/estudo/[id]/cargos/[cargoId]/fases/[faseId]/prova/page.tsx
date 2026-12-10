'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  getFaseById, getCargoById, getConcursoById, getDesempenhoPorTopico, getContagemQuestoesPorTopico,
  getTentativasDoCargo, getEstatisticasTentativas,
} from '@/lib/supabase/estudo';
import type { Fase, Cargo, Concurso, ConteudoItemComFilhos, EstatisticaTopico, Tentativa } from '@/types/estudo';
import { FORMATO_QUESTOES_LABEL } from '@/types/estudo';
import { formatDate, formatDateExtenso, diasEntreHojeE } from '@/lib/utils/format';
import { RegrasAprovacaoSecao } from '@/components/estudo/RegrasAprovacaoSecao';
import { ChecklistItensSecao } from '@/components/estudo/ChecklistItensSecao';
import { ModeloBancaCard } from '@/components/estudo/ModeloBancaCard';
import { ConfigNotaFinalSecao } from '@/components/estudo/ConfigNotaFinalSecao';

const CORES_DISCIPLINA = [
  { badge: 'bg-primary-container text-primary', acerto: 'text-secondary', barra: 'bg-secondary' },
  { badge: 'bg-secondary-container text-on-secondary-container', acerto: 'text-primary', barra: 'bg-primary' },
  { badge: 'bg-tertiary-container text-tertiary', acerto: 'text-secondary', barra: 'bg-secondary' },
  { badge: 'bg-primary-fixed text-on-primary-fixed-variant', acerto: 'text-tertiary', barra: 'bg-tertiary' },
  { badge: 'bg-secondary-fixed-dim text-on-secondary-fixed-variant', acerto: 'text-primary', barra: 'bg-primary' },
  { badge: 'bg-tertiary-fixed text-on-tertiary-fixed-variant', acerto: 'text-secondary', barra: 'bg-secondary' },
  { badge: 'bg-primary-fixed-dim text-on-primary-fixed-variant', acerto: 'text-tertiary', barra: 'bg-tertiary' },
  { badge: 'bg-tertiary-fixed-dim text-on-tertiary-fixed-variant', acerto: 'text-primary', barra: 'bg-primary' },
] as const;

/** Modelo "questoes" (Prova Objetiva, Discursiva com correção
 *  própria) — pedido em 17/set/2026, replicando o
 *  mockup do Stitch. Diferente das outras fases especializadas,
 *  aqui a maior parte do conteúdo É real: disciplinas/desempenho e
 *  cadernos/simulados vêm do banco de verdade. Só os CRITÉRIOS DA
 *  FASE (quantidade de questões, alternativas, penalização, nota de
 *  corte, meta) são protótipo — isso é exatamente a "regra de
 *  aprovação por cargo" que o dono pediu pra deixar pra depois.
 *  Importação de questões NÃO fica mais aqui — só pelo Banco de
 *  Questões, como pedido. */
export default function ProvaComQuestoesPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [loading, setLoading] = useState(true);
  /** Incrementada quando o modelo da banca é aplicado ou a fórmula muda — recarrega o cálculo. */
  const [versaoRegras, setVersaoRegras] = useState(0);

  const [arvore, setArvore] = useState<ConteudoItemComFilhos[]>([]);
  const [estatisticasPorTopico, setEstatisticasPorTopico] = useState<Record<string, EstatisticaTopico>>({});
  const [contagemPorTopico, setContagemPorTopico] = useState<Record<string, number>>({});
  const [tentativasFase, setTentativasFase] = useState<Tentativa[]>([]);
  const [estatisticasTentativas, setEstatisticasTentativas] = useState<Record<string, { respondidas: number; corretas: number }>>({});

  const carregar = useCallback(async () => {
    const [f, cg] = await Promise.all([getFaseById(params.faseId), getCargoById(params.cargoId)]);
    setFase(f);
    setCargo(cg);
    if (cg) setConcurso(await getConcursoById(cg.concurso_id));

    const [desempenho, contagem, todasTentativas] = await Promise.all([
      getDesempenhoPorTopico(params.cargoId),
      getContagemQuestoesPorTopico(params.cargoId),
      getTentativasDoCargo(params.cargoId),
    ]);
    setArvore(desempenho.arvore);
    setEstatisticasPorTopico(desempenho.estatisticasPorTopico);
    setContagemPorTopico(contagem);
    const daFase = todasTentativas.filter((t) => t.fase_id === params.faseId).sort((a, b) => new Date(b.iniciado_em).getTime() - new Date(a.iniciado_em).getTime());
    setTentativasFase(daFase);
    setEstatisticasTentativas(await getEstatisticasTentativas(daFase.filter((t) => t.finalizado_em).map((t) => t.id)));
    setLoading(false);
  }, [params.faseId, params.cargoId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  const diasRestantes = fase?.data_fase ? diasEntreHojeE(fase.data_fase) : null;

  return (
    <div className="pt-6 pb-16 space-y-6">
      {/* Breadcrumb + ações — real. Importação de questões acontece
          só pelo Banco de Questões, como pedido — aqui é só um link. */}
      <div className="space-y-3">
        <nav aria-label="Trilha" className="flex flex-wrap items-center gap-1.5 text-xs text-on-surface-variant">
          <Link href={`/estudo/${params.id}`} className="hover:text-primary transition-colors flex items-center gap-1">
            <span className="material-symbols-outlined text-sm">home</span> {concurso?.nome || 'Concurso'}
          </Link>
          <span className="text-outline-variant">›</span>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`} className="hover:text-primary transition-colors">{cargo?.nome_cargo || 'Cargo'}</Link>
          <span className="text-outline-variant">›</span>
          <span className="text-primary font-bold">{fase?.tipo_fase.replace(/_/g, ' ') || 'Fase'}</span>
        </nav>
        <div className="flex items-center flex-wrap gap-3">
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container-lowest border border-outline-variant/30 text-on-surface text-sm font-bold hover:bg-surface-container transition-all">
            <span className="material-symbols-outlined text-sm">arrow_back</span> Voltar ao Cargo
          </Link>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}`} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container-lowest border border-outline-variant/40 text-on-surface-variant text-sm font-bold hover:bg-surface-container-low transition-all">
            <span className="material-symbols-outlined text-sm">tune</span> Editar Dados / Anexos
          </Link>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes`} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary-container text-on-secondary-container text-sm font-bold hover:opacity-90 transition-all">
            <span className="material-symbols-outlined text-sm">timer</span> Simular Prova Completa
          </Link>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes/importar`} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-container text-on-primary-container text-sm font-bold hover:opacity-90 transition-all">
            <span className="material-symbols-outlined text-sm">upload_file</span> Cadastrar / Importar no Banco de Questões
          </Link>
        </div>
      </div>

      {/* Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-surface-container-lowest rounded-2xl p-6 md:p-8 border border-outline-variant/30 estudo-shadow flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 bg-primary-container text-on-primary-container px-3.5 py-1.5 rounded-full text-xs font-bold mb-3">
              <span className="w-2 h-2 rounded-full bg-primary" /> <span>{fase?.tipo_fase.replace(/_/g, ' ') || 'Prova'}</span>{concurso?.banca ? ` — Banca ${concurso.banca}` : ''}
            </div>
            <h1 className="text-xl md:text-2xl font-headline font-bold text-on-surface tracking-tight">Estrutura e Gestão da Prova</h1>
            {/* 02/out/2026 — formato das questões da prova inteira (C/E,
                A–E, A–D, discursiva), definido na edição da fase. */}
            {fase?.formato_questoes ? (
              <span className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container text-xs font-bold">
                <span className="material-symbols-outlined text-sm">checklist</span>
                Questões: {fase.formato_questoes === 'multipla_a_e' ? 'A a E' : fase.formato_questoes === 'multipla_a_d' ? 'A a D' : FORMATO_QUESTOES_LABEL[fase.formato_questoes]}
              </span>
            ) : (
              <Link
                href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/editar`}
                className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-full border border-dashed border-outline-variant text-on-surface-variant text-xs font-bold hover:bg-surface-container-low transition-colors"
              >
                <span className="material-symbols-outlined text-sm">edit</span> Formato das questões: não informado — definir
              </Link>
            )}
            <p className="text-on-surface-variant text-sm mt-1">{cargo?.nome_cargo || 'Cargo'}{concurso?.nome ? ` — ${concurso.nome}` : ''}</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 mt-4 border-t border-outline-variant/20">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-secondary-container flex items-center justify-center text-secondary shrink-0"><span className="material-symbols-outlined text-lg">psychology</span></div>
              <div><p className="text-xs text-outline">Banca</p><p className="text-sm font-bold text-on-surface">{concurso?.banca || '—'}</p></div>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-tertiary-container flex items-center justify-center text-tertiary shrink-0"><span className="material-symbols-outlined text-lg">event</span></div>
              <div><p className="text-xs text-outline">Data da Fase</p><p className="text-sm font-bold text-on-surface">{fase?.data_fase ? formatDate(fase.data_fase) : 'Sem data'}</p></div>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-primary-container flex items-center justify-center text-primary shrink-0"><span className="material-symbols-outlined text-lg">quiz</span></div>
              <div><p className="text-xs text-outline">Questões no Acervo</p><p className="text-sm font-bold text-on-surface">{Object.values(contagemPorTopico).reduce((s, n) => s + n, 0)}</p></div>
            </div>
            {concurso?.valor_inscricao != null && (
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-secondary-fixed flex items-center justify-center text-secondary shrink-0"><span className="material-symbols-outlined text-lg">payments</span></div>
                <div><p className="text-xs text-outline">Valor da Inscrição</p><p className="text-sm font-bold text-on-surface">R$ {concurso.valor_inscricao.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p></div>
              </div>
            )}
          </div>
        </div>
        <div className="lg:col-span-4 bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 estudo-shadow flex flex-col justify-between gap-4">
          <div className="bg-surface-container-low p-3.5 rounded-xl border border-outline-variant/15">
            <span className="text-xs text-on-surface-variant block mb-1">Contagem Regressiva</span>
            {diasRestantes !== null ? (
              <>
                <p className="text-2xl font-headline font-bold text-primary">{diasRestantes >= 0 ? diasRestantes : 0} dias</p>
                <span className="text-xs text-outline">{formatDateExtenso(fase!.data_fase!)}</span>
              </>
            ) : (
              <p className="text-sm text-on-surface-variant">Sem data marcada ainda</p>
            )}
          </div>
          <div className="bg-tertiary-container/30 p-3.5 rounded-xl border border-tertiary-container flex items-start gap-2">
            <span className="material-symbols-outlined text-tertiary text-base mt-0.5">gavel</span>
            <p className="text-xs text-on-tertiary-container">
              <strong>Critérios de aprovação (exemplo):</strong> ainda não configurados de verdade pra esse cargo — isso é o que combinamos deixar pra
              construir depois.
            </p>
          </div>
        </div>
      </section>

      {/* Disciplinas — real */}
      {arvore.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-lg font-headline font-bold text-on-surface">Distribuição de Disciplinas &amp; Desempenho</h2>
              <p className="text-xs text-on-surface-variant">Considerando todo o acervo do cargo (não só essa fase)</p>
            </div>
            <span className="text-xs bg-surface-container px-3 py-1 rounded-full text-outline font-bold">{arvore.length} disciplina(s)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {arvore.map((materia, i) => {
              const stat = estatisticasPorTopico[materia.id];
              const totalResp = stat ? stat.corretas + stat.erradas : 0;
              const pct = totalResp > 0 ? Math.round((stat!.corretas / totalResp) * 100) : null;
              const qtd = contagemPorTopico[materia.id] || 0;
              const cor = CORES_DISCIPLINA[i % CORES_DISCIPLINA.length];
              return (
                <div key={materia.id} className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 estudo-shadow space-y-3">
                  <div className="flex justify-between items-start">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${cor.badge}`}>{qtd} questão(ões)</span>
                    {pct !== null && <span className={`text-sm font-bold ${cor.acerto}`}>{pct}%</span>}
                  </div>
                  <h3 className="font-bold text-on-surface text-sm">{materia.texto}</h3>
                  {pct !== null && (
                    <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${cor.barra}`} style={{ width: `${pct}%` }} />
                    </div>
                  )}
                  <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/treino?materiaId=${materia.id}`} className="w-full py-2 rounded-full bg-surface-container text-on-surface hover:bg-primary hover:text-on-primary text-xs font-bold transition-all flex items-center justify-center gap-1">
                    Praticar <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Simulados dessa fase — real */}
      <section className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/30 estudo-shadow space-y-4">
        <div>
          <h2 className="text-lg font-headline font-bold text-on-surface">Cadernos e Simulados dessa Fase</h2>
          <p className="text-xs text-on-surface-variant">Tentativas reais vinculadas a essa fase específica</p>
        </div>
        {tentativasFase.length === 0 ? (
          <div className="bg-surface-container-low rounded-2xl p-6 border border-dashed border-outline-variant/50 text-center">
            <p className="text-on-surface-variant text-sm">Nenhum simulado registrado nessa fase ainda.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {tentativasFase.map((t, i) => {
              const stat = t.finalizado_em ? estatisticasTentativas[t.id] : null;
              const pct = stat && stat.respondidas > 0 ? Math.round((stat.corretas / stat.respondidas) * 100) : null;
              return (
                <div key={t.id} className="bg-surface-container-low p-4 rounded-2xl border border-outline-variant/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-secondary-container text-secondary flex items-center justify-center font-headline font-bold text-sm shrink-0">{String(tentativasFase.length - i).padStart(2, '0')}</div>
                    <div>
                      <h4 className="font-bold text-sm text-on-surface">{t.tipo === 'simulado_completo' ? 'Simulado' : 'Treino'}{t.finalizado_em ? '' : ' (em andamento)'}</h4>
                      <p className="text-xs text-outline">{formatDate(t.iniciado_em)}{t.tempo_total_segundos ? ` · ${Math.round(t.tempo_total_segundos / 60)}min` : ''}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {stat && stat.respondidas > 0 ? (
                      <div className="text-right">
                        <span className="text-lg font-headline font-bold text-primary">{stat.corretas}/{stat.respondidas}</span>
                        <span className="text-xs text-outline block">({pct}%)</span>
                      </div>
                    ) : (
                      <span className="text-xs text-outline">Sem respostas ainda</span>
                    )}
                    <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/tentativas/${t.id}`} className="px-3 py-1.5 rounded-full bg-surface-container-lowest border border-outline-variant/30 text-xs font-bold text-on-surface hover:bg-surface-container transition-all">
                      Ver Detalhes
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modelo da banca (02/out/2026) — regras registradas por banca/certame/UF/ano. */}
      {fase && (
        <ModeloBancaCard
          fase={fase}
          concurso={concurso}
          cargoId={params.cargoId}
          importarHref={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/prova/importar`}
          onAplicado={async () => {
            await carregar();
            setVersaoRegras((v) => v + 1);
          }}
        />
      )}

      {/* Importar regras da prova por Markdown (02/out/2026) — edital em
          PDF convertido no Gemini, preenche fase + regras + discursiva. */}
      <div className="flex justify-end -mb-3">
        <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/prova/importar`} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container-lowest border border-outline-variant/40 text-primary text-sm font-bold hover:bg-surface-container-low transition-all">
          <span className="material-symbols-outlined text-sm">upload_file</span> Importar regras da prova (Markdown)
        </Link>
      </div>

      {/* Regras de Aprovação — real, pedido em 22/set/2026,
          design aprovado a partir do mockup do Stitch. Substitui o
          protótipo desabilitado que existia aqui antes. */}
      <section className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/30 estudo-shadow">
        <ConfigNotaFinalSecao faseId={params.faseId} versao={versaoRegras} onSalvo={() => setVersaoRegras((v) => v + 1)} />
      </section>
      <section className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/30 estudo-shadow">
        <RegrasAprovacaoSecao faseId={params.faseId} versao={versaoRegras} />
      </section>

      {/* Cláusulas de Barreira Informais — separadas das Regras de
          Aprovação de propósito: aqui entram exceções interpretativas
          que dependem de dado que não temos (ex: média dos aprovados),
          sem cálculo automático — só um registro manual que o usuário
          marca quando descobrir o resultado. Reaproveita o mesmo
          componente de checklist já usado em outras fases. */}
      <section className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/30 estudo-shadow space-y-3">
        <div>
          <h2 className="font-bold text-sm text-on-surface flex items-center gap-1.5">
            <span className="material-symbols-outlined text-tertiary text-lg">gavel</span> Cláusulas de Barreira Informais
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Exceções do edital que dependem de dado que só sai depois (ex: média dos aprovados) — sem cálculo automático, você mesmo marca quando souber.
          </p>
        </div>
        <ChecklistItensSecao
          faseId={params.faseId}
          rotuloItem="Cláusula"
          categoriasSugeridas={['Desempate', 'Eliminação por média', 'Outras exceções']}
        />
      </section>
    </div>
  );
}
