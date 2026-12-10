'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { getFases, getCargoById, getConcursoById, updateFase } from '@/lib/supabase/estudo';
import type { Fase, Cargo, Concurso } from '@/types/estudo';
import { formatDate, diasEntreHojeE, hojeISOLocal } from '@/lib/utils/format';

function linkDoMarco(concursoId: string, cargoId: string, fase: Fase): string {
  const base = `/estudo/${concursoId}/cargos/${cargoId}/fases/${fase.id}`;
  if (fase.modelo_pagina === 'prazo_administrativo') return `${base}/prazo`;
  if (fase.modelo_pagina === 'convocacao_resultado') return `${base}/convocacao`;
  return `${base}/editar`;
}

/** Fluxo do Concurso — pedido em 17/set/2026, replicando
 *  o mockup do Stitch. Diferente das telas de fase especializada,
 *  aqui a MAIOR parte é dado real: as fases administrativas
 *  (categoria='administrativa'), a situação de cada uma, o
 *  progresso calculado, e o próximo marco em aberto — tudo vindo do
 *  banco de verdade, sem cadeado (aqui não bloqueia nada). Só
 *  detalhes bem específicos do mockup (valor do boleto, número de
 *  protocolo, nome de arquivo) são exemplo, já que não existem
 *  campos dedicados pra isso ainda — marcados como tal. */
export default function FluxoDoConcursoPage({ params }: { params: { id: string; cargoId: string } }) {
  const [fases, setFases] = useState<Fase[]>([]);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState<'todos' | 'pendentes' | 'concluidos'>('todos');
  const [processando, setProcessando] = useState<string | null>(null);
  const [menuAbertoId, setMenuAbertoId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [todasFases, cg] = await Promise.all([getFases(params.cargoId), getCargoById(params.cargoId)]);
    let administrativas = todasFases.filter((f) => f.categoria === 'administrativa');

    // Pedido em 18/set/2026: quando um marco administrativo
    // já passou da data e ainda estava "Aguardando", o sistema marca
    // como Realizado sozinho — sem isso, a contagem regressiva ficava
    // travada no marco vencido em vez de avançar pro próximo de
    // verdade. Só mexe no que já venceu; o usuário sempre pode trocar
    // manualmente depois (inclusive pra "Não se Aplica").
    const hojeISO = hojeISOLocal();
    const vencidasNaoMarcadas = administrativas.filter((f) => f.situacao_usuario === 'aguardando' && f.data_fase && f.data_fase < hojeISO);
    if (vencidasNaoMarcadas.length > 0) {
      await Promise.all(vencidasNaoMarcadas.map((f) => updateFase(f.id, { situacao_usuario: 'fez_a_prova' })));
      administrativas = administrativas.map((f) => (vencidasNaoMarcadas.some((v) => v.id === f.id) ? { ...f, situacao_usuario: 'fez_a_prova' as const } : f));
    }

    setFases(administrativas);
    setCargo(cg);
    if (cg) setConcurso(await getConcursoById(cg.concurso_id));
    setLoading(false);
  }, [params.cargoId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    if (!menuAbertoId) return;
    const fechar = () => setMenuAbertoId(null);
    document.addEventListener('click', fechar);
    return () => document.removeEventListener('click', fechar);
  }, [menuAbertoId]);

  async function handleAtualizarSituacao(fase: Fase, novaSituacao: Fase['situacao_usuario']) {
    setProcessando(fase.id);
    try {
      await updateFase(fase.id, { situacao_usuario: novaSituacao });
      await carregar();
    } catch (err) {
      console.error('Erro ao atualizar marco administrativo:', err);
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  async function handleMarcarRealizado(fase: Fase) {
    await handleAtualizarSituacao(fase, fase.situacao_usuario === 'fez_a_prova' ? 'aguardando' : 'fez_a_prova');
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  const concluidos = fases.filter((f) => f.situacao_usuario === 'fez_a_prova');
  const pendentesComData = fases.filter((f) => f.situacao_usuario !== 'fez_a_prova' && f.data_fase);
  const proximoMarco = pendentesComData.length > 0 ? pendentesComData.reduce((a, b) => (a.data_fase! < b.data_fase! ? a : b)) : fases.find((f) => f.situacao_usuario !== 'fez_a_prova') || null;
  const progresso = fases.length > 0 ? Math.round((concluidos.length / fases.length) * 100) : 0;

  const fasesFiltradas = fases.filter((f) => {
    if (filtro === 'pendentes') return f.situacao_usuario !== 'fez_a_prova';
    if (filtro === 'concluidos') return f.situacao_usuario === 'fez_a_prova';
    return true;
  });

  return (
    <div className="pt-6 pb-16 space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Trilha" className="flex flex-wrap items-center gap-1.5 text-xs text-on-surface-variant">
        <Link href={`/estudo/${params.id}`} className="hover:text-primary transition-colors flex items-center gap-1">
          <span className="material-symbols-outlined text-sm">school</span> {concurso?.nome || 'Concurso'}
        </Link>
        <span className="material-symbols-outlined text-xs text-outline-variant">chevron_right</span>
        <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`} className="hover:text-primary transition-colors">{cargo?.nome_cargo || 'Cargo'}</Link>
        <span className="material-symbols-outlined text-xs text-outline-variant">chevron_right</span>
        <span className="text-primary font-bold">Fluxo do Concurso</span>
      </nav>

      {/* Cabeçalho + tabs */}
      <div className="bg-surface-container-lowest rounded-2xl p-6 md:p-8 estudo-shadow border border-outline-variant/30 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          {concurso?.banca && (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-secondary-fixed text-on-secondary-fixed mb-2">
              <span className="material-symbols-outlined text-xs">shield_person</span> Banca {concurso.banca}
            </span>
          )}
          <h1 className="text-xl md:text-2xl font-headline font-extrabold text-on-surface tracking-tight">Fluxo do Concurso &amp; Marcos Administrativos</h1>
          <p className="text-on-surface-variant text-sm mt-1 max-w-2xl">
            Acompanhe os prazos burocráticos, datas de edital, pagamentos e publicações. Marque na sua ordem — aqui nada tem cadeado.
          </p>
        </div>
        <div className="flex bg-surface-container-low p-1.5 rounded-full border border-outline-variant/30 shrink-0">
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`} className="px-4 py-2 rounded-full text-xs font-bold text-on-surface-variant hover:text-primary transition-all flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm">lock_clock</span> Jornada de Provas
          </Link>
          <span className="px-4 py-2 rounded-full text-xs font-bold bg-surface-container-lowest text-primary estudo-shadow flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm">calendar_month</span> Fluxo do Concurso
          </span>
        </div>
      </div>

      {fases.length === 0 ? (
        <div className="bg-surface-container rounded-2xl p-8 border border-dashed border-outline-variant/60 text-center">
          <span className="material-symbols-outlined text-3xl text-outline">event_note</span>
          <p className="text-on-surface-variant text-sm mt-2">Nenhum marco administrativo cadastrado ainda pra esse cargo.</p>
        </div>
      ) : (
        <>
          {/* Destaque + resumo */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 bg-gradient-to-br from-primary-container/30 via-surface-container-lowest to-surface-container-low rounded-2xl p-6 md:p-8 border border-primary-container estudo-shadow flex flex-col justify-between">
              {proximoMarco ? (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-xl">event_note</span>
                      </div>
                      <div>
                        <span className="text-xs uppercase tracking-wider text-primary font-bold">Próximo Marco em Aberto</span>
                        <h2 className="text-lg font-headline font-bold text-on-surface">{proximoMarco.tipo_fase.replace(/_/g, ' ')}</h2>
                      </div>
                    </div>
                    {proximoMarco.data_fase && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-on-primary text-sm font-bold self-start sm:self-auto">
                        <span className="material-symbols-outlined text-sm">hourglass_top</span>
                        {Math.max(0, diasEntreHojeE(proximoMarco.data_fase))} dias restantes
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pt-4 mt-4">
                    <button
                      type="button"
                      disabled={processando === proximoMarco.id}
                      onClick={() => handleMarcarRealizado(proximoMarco!)}
                      className="px-4 py-2 rounded-full bg-primary text-on-primary text-sm font-bold flex items-center gap-1.5 hover:opacity-90 transition-all disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-sm">check_circle</span> Marcar como Realizado
                    </button>
                    {concurso?.link_oficial && (
                      <a href={concurso.link_oficial} target="_blank" rel="noreferrer" className="px-4 py-2 rounded-full bg-secondary-fixed text-on-secondary-fixed text-sm font-bold flex items-center gap-1.5 hover:opacity-90 transition-all">
                        Abrir Portal Oficial <span className="material-symbols-outlined text-sm">open_in_new</span>
                      </a>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-on-surface-variant text-sm">Todos os marcos administrativos já foram marcados como realizados. 🎉</p>
              )}
            </div>

            <div className="lg:col-span-4 bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/30 estudo-shadow flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-on-surface">Visão Geral</h3>
                <span className="px-2.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed text-xs font-bold">{fases.length} etapas</span>
              </div>
              <div className="space-y-2 mb-4">
                <div className="flex justify-between text-xs">
                  <span className="text-on-surface-variant">Progresso Administrativo</span>
                  <span className="text-primary font-bold">{progresso}%</span>
                </div>
                <div className="w-full h-2.5 bg-surface-container rounded-full overflow-hidden">
                  <div className="h-full bg-primary rounded-full" style={{ width: `${progresso}%` }} />
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-2 rounded-lg bg-surface-container-low text-sm">
                  <span className="flex items-center gap-2 text-on-surface"><span className="w-2 h-2 rounded-full bg-secondary" /> Realizados</span>
                  <span className="font-bold text-on-surface">{concluidos.length}</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-surface-container-low text-sm">
                  <span className="flex items-center gap-2 text-on-surface-variant"><span className="w-2 h-2 rounded-full bg-outline-variant" /> Pendentes</span>
                  <span className="font-bold text-outline">{fases.length - concluidos.length}</span>
                </div>
              </div>
              <p className="text-xs text-on-surface-variant mt-4 pt-3 border-t border-outline-variant/20 flex items-center gap-1">
                <span className="material-symbols-outlined text-sm text-primary">lock_open_right</span> Sem bloqueios — marque em qualquer ordem
              </p>
            </div>
          </div>

          {/* Filtros */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {([
              ['todos', `Todos os Marcos (${fases.length})`],
              ['pendentes', `Pendentes (${fases.length - concluidos.length})`],
              ['concluidos', `Realizados (${concluidos.length})`],
            ] as const).map(([valor, label]) => (
              <button
                key={valor}
                type="button"
                onClick={() => setFiltro(valor)}
                className={`px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${filtro === valor ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest border border-outline-variant/30 text-on-surface-variant hover:bg-surface-container'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Lista de marcos */}
          <div className="space-y-3">
            {fasesFiltradas.map((f, i) => {
              const feito = f.situacao_usuario === 'fez_a_prova';
              const naoSeAplica = f.situacao_usuario === 'nao_fez';
              const ehProximo = proximoMarco?.id === f.id;
              const badgeInfo = feito
                ? { label: 'Realizado', cor: 'bg-secondary-container text-on-secondary-container', icon: 'check_circle' }
                : naoSeAplica
                ? { label: 'Não se Aplica', cor: 'bg-surface-container-highest text-on-surface-variant', icon: 'block' }
                : { label: 'Aguardando', cor: 'bg-surface-container text-on-surface-variant', icon: 'schedule' };
              return (
                <article key={f.id} className={`bg-surface-container-lowest rounded-2xl p-4 sm:p-5 border estudo-shadow ${ehProximo ? 'border-2 border-primary' : 'border-outline-variant/20'} ${naoSeAplica ? 'opacity-60' : ''}`}>
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-start gap-3">
                      <div className="relative">
                        <button
                          type="button"
                          disabled={processando === f.id}
                          onClick={(e) => { e.stopPropagation(); setMenuAbertoId(menuAbertoId === f.id ? null : f.id); }}
                          className={`mt-0.5 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all disabled:opacity-50 ${feito ? 'bg-primary border-primary' : naoSeAplica ? 'bg-surface-container-highest border-outline-variant' : 'border-outline-variant'}`}
                          aria-label="Mudar situação"
                        >
                          {feito && <span className="material-symbols-outlined text-white text-sm">done</span>}
                          {naoSeAplica && <span className="material-symbols-outlined text-outline text-sm">remove</span>}
                        </button>
                        {menuAbertoId === f.id && (
                          <div className="absolute left-0 top-8 z-20 rounded-xl bg-surface-container-lowest shadow-xl overflow-hidden" style={{ minWidth: 170 }} onClick={(e) => e.stopPropagation()}>
                            <button type="button" onClick={() => { handleAtualizarSituacao(f, 'aguardando'); setMenuAbertoId(null); }} className="w-full text-left px-4 py-2.5 text-xs font-bold hover:bg-surface-container flex items-center gap-2">
                              <span className="material-symbols-outlined text-sm">schedule</span> Aguardando
                            </button>
                            <button type="button" onClick={() => { handleAtualizarSituacao(f, 'fez_a_prova'); setMenuAbertoId(null); }} className="w-full text-left px-4 py-2.5 text-xs font-bold hover:bg-surface-container flex items-center gap-2">
                              <span className="material-symbols-outlined text-sm">check_circle</span> Realizado
                            </button>
                            <button type="button" onClick={() => { handleAtualizarSituacao(f, 'nao_fez'); setMenuAbertoId(null); }} className="w-full text-left px-4 py-2.5 text-xs font-bold hover:bg-surface-container flex items-center gap-2">
                              <span className="material-symbols-outlined text-sm">block</span> Não se Aplica
                            </button>
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-outline">{String(i + 1).padStart(2, '0')}.</span>
                          <Link href={linkDoMarco(params.id, params.cargoId, f)} className="font-bold text-on-surface hover:underline">{f.tipo_fase.replace(/_/g, ' ')}</Link>
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${badgeInfo.cor}`}>
                            <span className="material-symbols-outlined text-xs">{badgeInfo.icon}</span> {badgeInfo.label}
                          </span>
                        </div>
                        {f.resultado_status && <p className="text-sm text-on-surface-variant mt-1">{f.resultado_status}</p>}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-outline px-2.5 py-1 rounded-lg bg-surface-container-low shrink-0">
                      {f.data_fase ? formatDate(f.data_fase) : 'Sem data'}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Painel lateral simplificado embaixo (dica + link oficial) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-primary-fixed/20 rounded-2xl p-5 border border-primary-container estudo-shadow flex items-start gap-3">
          <span className="material-symbols-outlined text-primary text-2xl shrink-0">tips_and_updates</span>
          <div>
            <span className="text-xs uppercase font-bold text-primary">Dica</span>
            <p className="text-sm text-on-surface-variant mt-1">
              Aqui no Fluxo do Concurso você marca do seu jeito — diferente da Jornada de Provas, nada aqui tem cadeado.
            </p>
          </div>
        </div>
        {concurso?.link_oficial && (
          <a href={concurso.link_oficial} target="_blank" rel="noreferrer" className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 estudo-shadow flex items-center justify-between hover:bg-surface-container-low transition-all">
            <span className="flex items-center gap-2 text-sm font-bold text-on-surface">
              <span className="material-symbols-outlined text-primary text-lg">language</span> Portal Oficial do Concurso
            </span>
            <span className="material-symbols-outlined text-outline text-sm">open_in_new</span>
          </a>
        )}
      </div>
    </div>
  );
}
