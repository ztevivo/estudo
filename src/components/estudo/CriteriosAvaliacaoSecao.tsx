'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getCriteriosAvaliacao, createCriterioAvaliacao, deleteCriterioAvaliacao,
  getUltimosRegistrosPorCriterio, createRegistroCriterio, getRegistrosCriterio,
} from '@/lib/supabase/estudo';

import type { CriterioAvaliacao, RegistroCriterio } from '@/types/estudo';
import { formatDate, hojeISOLocal } from '@/lib/utils/format';

const ICONES = [
  { valor: 'fitness_center', label: '🏋️ Força' },
  { valor: 'directions_run', label: '🏃 Corrida' },
  { valor: 'pool', label: '🏊 Natação' },
  { valor: 'sports_gymnastics', label: '🤸 Ginástica' },
  { valor: 'timer', label: '⏱️ Cronômetro' },
  { valor: 'my_location', label: '🎯 Alvo / Tiro' },
];

interface Props {
  faseId: string;
  /** Cada página (TAF ou Prova Prática) já sabe o próprio tipo — sem
   *  alternador de modo, diferente do mockup original. */
  tipo: 'taf' | 'pratica';
}

/** Critérios de Avaliação — pedido em 18/set/2026, usado
 *  no TAF (índice mínimo por sexo) e na Prova Prática (peso em
 *  pontos + nota de corte). Estrutura compartilhada: modalidade
 *  cadastrada + histórico de registros de simulado, com status
 *  calculado a partir do ÚLTIMO registro de cada uma. */
export function CriteriosAvaliacaoSecao({ faseId, tipo }: Props) {
  const [criterios, setCriterios] = useState<CriterioAvaliacao[]>([]);
  const [ultimosRegistros, setUltimosRegistros] = useState<Record<string, RegistroCriterio>>({});
  const [loading, setLoading] = useState(true);
  const [modalNovo, setModalNovo] = useState(false);
  const [modalSimulado, setModalSimulado] = useState<CriterioAvaliacao | null>(null);
  const [historicoAberto, setHistoricoAberto] = useState<{ criterio: CriterioAvaliacao; registros: RegistroCriterio[] } | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Campos do modal "Adicionar Modalidade/Critério"
  const [nome, setNome] = useState('');
  const [icone, setIcone] = useState(ICONES[0].valor);
  const [descricao, setDescricao] = useState('');
  const [regra, setRegra] = useState('');
  const [indiceMasc, setIndiceMasc] = useState('');
  const [indiceFem, setIndiceFem] = useState('');
  const [pesoPontos, setPesoPontos] = useState('');
  const [notaCorte, setNotaCorte] = useState('');

  // Campos do modal "Registrar Simulado"
  const [dataSimulado, setDataSimulado] = useState(hojeISOLocal());
  const [resultadoObtido, setResultadoObtido] = useState('');
  const [atingiuIndice, setAtingiuIndice] = useState(true);
  const [observacoes, setObservacoes] = useState('');

  const carregar = useCallback(async () => {
    const cs = await getCriteriosAvaliacao(faseId);
    setCriterios(cs);
    setUltimosRegistros(await getUltimosRegistrosPorCriterio(faseId));
    setLoading(false);
  }, [faseId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  function limparFormNovo() {
    setNome(''); setIcone(ICONES[0].valor); setDescricao(''); setRegra('');
    setIndiceMasc(''); setIndiceFem(''); setPesoPontos(''); setNotaCorte('');
  }

  async function handleSalvarCriterio() {
    if (!nome.trim()) return;
    setSalvando(true);
    try {
      await createCriterioAvaliacao({
        fase_id: faseId,
        nome: nome.trim(),
        icone,
        descricao: descricao.trim() || null,
        regra: regra.trim() || null,
        indice_masculino: tipo === 'taf' ? (indiceMasc.trim() || null) : null,
        indice_feminino: tipo === 'taf' ? (indiceFem.trim() || null) : null,
        peso_pontos: tipo === 'pratica' && pesoPontos ? parseFloat(pesoPontos.replace(',', '.')) : null,
        nota_corte: tipo === 'pratica' && notaCorte ? parseFloat(notaCorte.replace(',', '.')) : null,
      });
      limparFormNovo();
      setModalNovo(false);
      await carregar();
    } catch (err) {
      console.error('Erro ao salvar critério:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleExcluir(criterio: CriterioAvaliacao) {
    if (!confirm(`Excluir "${criterio.nome}"? Os registros de simulado dessa modalidade também somem.`)) return;
    try {
      await deleteCriterioAvaliacao(criterio.id);
      await carregar();
    } catch (err) {
      console.error('Erro ao excluir critério:', err);
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    }
  }

  function abrirModalSimulado(criterio: CriterioAvaliacao) {
    setModalSimulado(criterio);
    setDataSimulado(hojeISOLocal());
    setResultadoObtido('');
    setAtingiuIndice(true);
    setObservacoes('');
  }

  async function handleSalvarSimulado() {
    if (!modalSimulado || !resultadoObtido.trim()) return;
    setSalvando(true);
    try {
      await createRegistroCriterio({
        criterio_id: modalSimulado.id,
        data_simulado: dataSimulado,
        resultado_obtido: resultadoObtido.trim(),
        atingiu_indice: atingiuIndice,
        observacoes: observacoes.trim() || null,
      });
      setModalSimulado(null);
      await carregar();
    } catch (err) {
      console.error('Erro ao registrar simulado:', err);
      alert('Não deu pra registrar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function abrirHistorico(criterio: CriterioAvaliacao) {
    setHistoricoAberto({ criterio, registros: await getRegistrosCriterio(criterio.id) });
  }

  if (loading) {
    return <div className="h-32 bg-surface-container-high rounded-xl animate-pulse" />;
  }

  const comRegistro = criterios.filter((c) => ultimosRegistros[c.id]);
  const aptos = comRegistro.filter((c) => ultimosRegistros[c.id].atingiu_indice).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h2 className="font-bold text-sm text-on-surface">Modalidades Cadastradas</h2>
          {comRegistro.length > 0 && (
            <p className="text-xs text-on-surface-variant">{aptos} de {comRegistro.length} {tipo === 'taf' ? 'aptas' : 'com critério atingido'} no último registro</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setModalNovo(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold hover:opacity-90 transition-all"
        >
          <span className="material-symbols-outlined text-sm">add</span> Adicionar Modalidade
        </button>
      </div>

      {criterios.length === 0 ? (
        <div className="bg-surface-container-low rounded-2xl p-6 border border-dashed border-outline-variant/50 text-center">
          <p className="text-on-surface-variant text-sm">Nenhuma modalidade cadastrada ainda.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {criterios.map((c) => {
            const ultimo = ultimosRegistros[c.id];
            return (
              <div key={c.id} className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/20 estudo-shadow space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-secondary-container/60 text-secondary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-xl">{c.icone || 'sports_score'}</span>
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-on-surface">{c.nome}</h3>
                      {c.descricao && <p className="text-xs text-on-surface-variant">{c.descricao}</p>}
                    </div>
                  </div>
                  {ultimo && (
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${ultimo.atingiu_indice ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}`}>
                      {ultimo.atingiu_indice ? 'Atingido' : 'Atenção'}
                    </span>
                  )}
                </div>

                {c.regra && <p className="text-xs text-on-surface-variant bg-surface-container-low p-2.5 rounded-lg">{c.regra}</p>}

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {tipo === 'taf' ? (
                    <>
                      <div className="p-2 rounded-lg bg-surface-container-low"><span className="text-outline block text-[10px] uppercase font-bold">Masc. Mínimo</span><span className="font-bold text-on-surface">{c.indice_masculino || '—'}</span></div>
                      <div className="p-2 rounded-lg bg-surface-container-low"><span className="text-outline block text-[10px] uppercase font-bold">Fem. Mínimo</span><span className="font-bold text-on-surface">{c.indice_feminino || '—'}</span></div>
                    </>
                  ) : (
                    <>
                      <div className="p-2 rounded-lg bg-surface-container-low"><span className="text-outline block text-[10px] uppercase font-bold">Peso</span><span className="font-bold text-on-surface">{c.peso_pontos != null ? `${c.peso_pontos} pts` : '—'}</span></div>
                      <div className="p-2 rounded-lg bg-surface-container-low"><span className="text-outline block text-[10px] uppercase font-bold">Nota de Corte</span><span className="font-bold text-on-surface">{c.nota_corte != null ? c.nota_corte : '—'}</span></div>
                    </>
                  )}
                </div>

                {ultimo && (
                  <button type="button" onClick={() => abrirHistorico(c)} className="w-full text-left py-2 px-2.5 rounded-lg bg-surface-container-low text-xs flex items-center justify-between hover:bg-surface-container transition-colors">
                    <span>Último: <strong>{ultimo.resultado_obtido}</strong></span>
                    <span className="text-outline">{formatDate(ultimo.data_simulado)} · ver histórico</span>
                  </button>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-outline-variant/15">
                  <button type="button" onClick={() => abrirModalSimulado(c)} className="px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold hover:bg-primary hover:text-on-primary transition-all flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm">edit_note</span> Registrar Simulado
                  </button>
                  <button type="button" onClick={() => handleExcluir(c)} className="w-7 h-7 rounded-full flex items-center justify-center text-outline hover:text-error hover:bg-error-container/30 transition-all">
                    <span className="material-symbols-outlined text-sm">delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal 1 — Adicionar Modalidade/Critério */}
      {modalNovo && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalNovo(false)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg">Adicionar Modalidade / Critério</h3>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="text-xs text-on-surface-variant block mb-1">Nome *</label>
                <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Corrida de 12 minutos" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" autoFocus />
              </div>
              <div>
                <label className="text-xs text-on-surface-variant block mb-1">Ícone</label>
                <select value={icone} onChange={(e) => setIcone(e.target.value)} className="w-full bg-surface-container-low rounded-lg px-2 py-2 text-sm">
                  {ICONES.map((i) => <option key={i.valor} value={i.valor}>{i.label}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Descrição curta</label>
              <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex: Resistência aeróbica geral" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Regra de execução</label>
              <textarea value={regra} onChange={(e) => setRegra(e.target.value)} rows={3} placeholder="Explique postura, penalidades e critérios do edital..." className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm resize-none" />
            </div>
            {tipo === 'taf' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-on-surface-variant block mb-1">Índice mínimo masculino</label>
                  <input value={indiceMasc} onChange={(e) => setIndiceMasc(e.target.value)} placeholder="Ex: 5 repetições" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-on-surface-variant block mb-1">Índice mínimo feminino</label>
                  <input value={indiceFem} onChange={(e) => setIndiceFem(e.target.value)} placeholder="Ex: 15 segundos" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-on-surface-variant block mb-1">Peso / pontuação máxima</label>
                  <input value={pesoPontos} onChange={(e) => setPesoPontos(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="Ex: 25" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-on-surface-variant block mb-1">Nota de corte mínima</label>
                  <input value={notaCorte} onChange={(e) => setNotaCorte(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="Ex: 15" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
                </div>
              </div>
            )}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setModalNovo(false)} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
              <button type="button" onClick={handleSalvarCriterio} disabled={!nome.trim() || salvando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">
                {salvando ? 'Salvando...' : 'Salvar Modalidade'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2 — Registrar Simulado */}
      {modalSimulado && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalSimulado(null)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg">{modalSimulado.nome} · Registro de Simulado</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-on-surface-variant block mb-1">Data</label>
                <input type="date" value={dataSimulado} onChange={(e) => setDataSimulado(e.target.value)} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-on-surface-variant block mb-1">Resultado obtido *</label>
                <input value={resultadoObtido} onChange={(e) => setResultadoObtido(e.target.value)} placeholder="Ex: 2.450m ou 6 reps" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" autoFocus />
              </div>
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1.5">Atingiu o índice do edital?</label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setAtingiuIndice(true)} className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${atingiuIndice ? 'bg-secondary text-on-secondary' : 'bg-surface-container text-outline'}`}>
                  <span className="material-symbols-outlined text-base">check_circle</span> SIM
                </button>
                <button type="button" onClick={() => setAtingiuIndice(false)} className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${!atingiuIndice ? 'bg-error text-on-error' : 'bg-surface-container text-outline'}`}>
                  <span className="material-symbols-outlined text-base">cancel</span> NÃO
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Observações (opcional)</label>
              <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} placeholder="Clima, sensação, condições do dia..." className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm resize-none" />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setModalSimulado(null)} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
              <button type="button" onClick={handleSalvarSimulado} disabled={!resultadoObtido.trim() || salvando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">
                {salvando ? 'Salvando...' : 'Salvar Registro'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Histórico de registros de um critério */}
      {historicoAberto && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setHistoricoAberto(null)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-md w-full space-y-3 max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg">Histórico — {historicoAberto.criterio.nome}</h3>
            {historicoAberto.registros.length === 0 ? (
              <p className="text-sm text-on-surface-variant">Nenhum registro ainda.</p>
            ) : (
              <div className="space-y-2">
                {historicoAberto.registros.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-surface-container-low flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-on-surface">{r.resultado_obtido}</p>
                      <p className="text-xs text-on-surface-variant">{formatDate(r.data_simulado)}{r.observacoes ? ` · ${r.observacoes}` : ''}</p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${r.atingiu_indice ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}`}>
                      {r.atingiu_indice ? 'Atingiu' : 'Não atingiu'}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <button type="button" onClick={() => setHistoricoAberto(null)} className="w-full py-2 rounded-full bg-surface-container text-on-surface text-sm font-bold">Fechar</button>
          </div>
        </div>
      )}
    </div>
  );
}
