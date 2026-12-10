'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRegrasAprovacao, createRegraAprovacao, updateRegraAprovacao, deleteRegraAprovacao,
  getMateriasDaRegra, calcularResultadoRegras, getConteudoProgramatico, getFaseById, updateFase,
} from '@/lib/supabase/estudo';
import { BLOCOS_PADRAO, blocosDasDisciplinas, normalizarNomeBloco } from '@/lib/supabase/estudo-grupos';
import { FORMULA_NOTA_FINAL_LABEL } from '@/types/estudo';
import type { RegraAprovacao, ResultadoRegraAprovacao, ConteudoItem, ResultadoNotaFase } from '@/types/estudo';

type TipoMinimo = 'percentual' | 'acertos' | 'pontos';

function fmt(n: number) {
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

function textoMinimo(regra: RegraAprovacao): string | null {
  const partes: string[] = [];
  if (regra.minimo_percentual != null) partes.push(`${fmt(regra.minimo_percentual)}%`);
  if (regra.minimo_acertos != null) partes.push(`${regra.minimo_acertos} acertos`);
  if (regra.minimo_pontos != null) partes.push(`${fmt(regra.minimo_pontos)} pts`);
  return partes.length > 0 ? partes.join(' · ') : null;
}

/** Regras de Aprovação — pedido em 22/set/2026, design
 *  aprovado a partir do mockup do Stitch (só essa seção + modal —
 *  o resto do HTML que ele mandou era redesenho da página, que não
 *  foi usado). Cálculo automático a partir do cartão-resposta real
 *  já registrado na fase. */
export function RegrasAprovacaoSecao({ faseId, versao }: { faseId: string; /** Incrementada por outro componente quando a configuração da nota muda — força recálculo. */ versao?: number }) {
  const [regras, setRegras] = useState<RegraAprovacao[]>([]);
  const [resultados, setResultados] = useState<ResultadoRegraAprovacao[]>([]);
  const [nota, setNota] = useState<ResultadoNotaFase | null>(null);
  /** regra_id -> ids das disciplinas vinculadas (pra mostrar "já em: X"). */
  const [vinculos, setVinculos] = useState<Record<string, string[]>>({});
  const [notaMinimaGeral, setNotaMinimaGeralState] = useState<number | null>(null);
  const [materias, setMaterias] = useState<ConteudoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalAberto, setModalAberto] = useState<RegraAprovacao | 'novo' | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Campos do modal
  const [nome, setNome] = useState('');
  const [peso, setPeso] = useState('1');
  const [questoesPrevistas, setQuestoesPrevistas] = useState('');
  const [pontosPorAcerto, setPontosPorAcerto] = useState('1');
  const [descontoPorErro, setDescontoPorErro] = useState('0');
  const [tipoMinimo, setTipoMinimo] = useState<TipoMinimo>('percentual');
  const [minimoValor, setMinimoValor] = useState('');
  const [materiaIdsSelecionadas, setMateriaIdsSelecionadas] = useState<string[]>([]);
  const [clausulaLivre, setClausulaLivre] = useState('');
  // Auto-marcação pelo nome do bloco: qual bloco já foi aplicado e quais
  // ids entraram AUTOMATICAMENTE (os marcados à mão nunca são tirados).
  const [blocoAplicado, setBlocoAplicado] = useState<string | null>(null);
  const autoIdsRef = useRef<string[]>([]);

  const carregar = useCallback(async () => {
    const fase = await getFaseById(faseId);
    setNotaMinimaGeralState(fase?.nota_minima_geral ?? null);
    const rs = await getRegrasAprovacao(faseId);
    setRegras(rs);
    const [resultadoNota, listaVinculos] = await Promise.all([
      calcularResultadoRegras(faseId),
      Promise.all(rs.map(async (r) => [r.id, await getMateriasDaRegra(r.id)] as const)),
    ]);
    setResultados(resultadoNota.resultados);
    setNota(resultadoNota);
    setVinculos(Object.fromEntries(listaVinculos));
    if (fase?.cargo_id) setMaterias((await getConteudoProgramatico(fase.cargo_id)).filter((m) => !m.parent_id));
    setLoading(false);
  }, [faseId]);

  useEffect(() => {
    carregar();
  }, [carregar, versao]);

  const notaFinal = nota?.notaFinal ?? null;
  const eliminadoGeral = nota?.eliminadoGeral ?? false;

  // Blocos conhecidos (padrão + usados nas disciplinas do cargo).
  const blocos = useMemo(() => {
    const out: string[] = [];
    const vistos = new Set<string>();
    for (const b of [...blocosDasDisciplinas(materias), ...BLOCOS_PADRAO]) {
      const n = normalizarNomeBloco(b);
      if (!vistos.has(n)) { vistos.add(n); out.push(b); }
    }
    return out;
  }, [materias]);
  const blocosComDisciplinas = useMemo(() => blocosDasDisciplinas(materias), [materias]);

  // Disciplinas agrupadas por bloco pro modal ("Sem bloco" por último).
  const materiasPorBloco = useMemo(() => {
    const mapa = new Map<string, { titulo: string | null; itens: ConteudoItem[] }>();
    for (const m of materias) {
      const chave = normalizarNomeBloco(m.grupo);
      if (!mapa.has(chave)) mapa.set(chave, { titulo: chave ? m.grupo!.trim() : null, itens: [] });
      mapa.get(chave)!.itens.push(m);
    }
    return Array.from(mapa.entries())
      .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : 0))
      .map(([chave, g]) => ({ chave, ...g }));
  }, [materias]);

  const idsDoBloco = useCallback(
    (bloco: string) => materias.filter((m) => normalizarNomeBloco(m.grupo) === normalizarNomeBloco(bloco)).map((m) => m.id),
    [materias]
  );

  // Bloco cujo nome bate com o nome digitado (e que tem disciplinas).
  const blocoDoNome = useMemo(() => {
    const n = normalizarNomeBloco(nome);
    if (!n) return null;
    return blocosComDisciplinas.find((b) => normalizarNomeBloco(b) === n) ?? null;
  }, [nome, blocosComDisciplinas]);

  useEffect(() => {
    if (!modalAberto) return;
    if (blocoDoNome === blocoAplicado) return;
    const anteriores = autoIdsRef.current;
    const novosDoBloco = blocoDoNome ? idsDoBloco(blocoDoNome) : [];
    setMateriaIdsSelecionadas((atual) => {
      const semAuto = atual.filter((id) => !anteriores.includes(id));
      const adicionados = novosDoBloco.filter((id) => !semAuto.includes(id));
      autoIdsRef.current = adicionados;
      return [...semAuto, ...adicionados];
    });
    setBlocoAplicado(blocoDoNome);
  }, [blocoDoNome, blocoAplicado, modalAberto, idsDoBloco]);

  /** materia_id -> nomes das OUTRAS regras (não a que está aberta) que já a cobrem. */
  const outrasRegrasPorMateria = useMemo(() => {
    const idAberta = modalAberto && modalAberto !== 'novo' ? modalAberto.id : null;
    const mapa: Record<string, string[]> = {};
    for (const r of regras) {
      if (r.id === idAberta) continue;
      for (const mid of vinculos[r.id] || []) (mapa[mid] ||= []).push(r.nome);
    }
    return mapa;
  }, [regras, vinculos, modalAberto]);

  function limparForm() {
    setNome(''); setPeso('1'); setQuestoesPrevistas(''); setPontosPorAcerto('1'); setDescontoPorErro('0');
    setTipoMinimo('percentual'); setMinimoValor(''); setMateriaIdsSelecionadas([]); setClausulaLivre('');
    setBlocoAplicado(null); autoIdsRef.current = [];
  }

  async function abrirModalNovo() {
    limparForm();
    setModalAberto('novo');
  }

  async function abrirModalEditar(regra: RegraAprovacao) {
    setNome(regra.nome);
    setPeso(String(regra.peso));
    setQuestoesPrevistas(regra.questoes_previstas != null ? String(regra.questoes_previstas) : '');
    setPontosPorAcerto(String(regra.pontos_por_acerto));
    setDescontoPorErro(String(regra.pontos_desconto_por_erro));
    if (regra.minimo_percentual != null) { setTipoMinimo('percentual'); setMinimoValor(String(regra.minimo_percentual)); }
    else if (regra.minimo_acertos != null) { setTipoMinimo('acertos'); setMinimoValor(String(regra.minimo_acertos)); }
    else if (regra.minimo_pontos != null) { setTipoMinimo('pontos'); setMinimoValor(String(regra.minimo_pontos)); }
    else { setTipoMinimo('percentual'); setMinimoValor(''); }
    setBlocoAplicado(null); autoIdsRef.current = [];
    setMateriaIdsSelecionadas(await getMateriasDaRegra(regra.id));
    setClausulaLivre(regra.clausula_livre || '');
    setModalAberto(regra);
  }

  async function handleSalvar() {
    if (!nome.trim()) return;
    setSalvando(true);
    try {
      const payload = {
        fase_id: faseId,
        nome: nome.trim(),
        peso: parseFloat(peso.replace(',', '.')) || 1,
        questoes_previstas: questoesPrevistas ? parseInt(questoesPrevistas, 10) : null,
        pontos_por_acerto: parseFloat(pontosPorAcerto.replace(',', '.')) || 1,
        pontos_desconto_por_erro: parseFloat(descontoPorErro.replace(',', '.')) || 0,
        minimo_percentual: tipoMinimo === 'percentual' && minimoValor ? parseFloat(minimoValor.replace(',', '.')) : null,
        minimo_acertos: tipoMinimo === 'acertos' && minimoValor ? parseInt(minimoValor, 10) : null,
        minimo_pontos: tipoMinimo === 'pontos' && minimoValor ? parseFloat(minimoValor.replace(',', '.')) : null,
        clausula_livre: clausulaLivre.trim() || null,
        materia_ids: materiaIdsSelecionadas,
      };
      if (modalAberto === 'novo') await createRegraAprovacao(payload);
      else if (modalAberto) await updateRegraAprovacao(modalAberto.id, payload);
      setModalAberto(null);
      await carregar();
    } catch (err) {
      console.error('Erro ao salvar regra de aprovação:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleExcluir(regra: RegraAprovacao) {
    if (!confirm(`Excluir a regra "${regra.nome}"?`)) return;
    await deleteRegraAprovacao(regra.id);
    await carregar();
  }

  async function handleSalvarNotaMinimaGeral(valor: string) {
    const num = valor ? parseFloat(valor.replace(',', '.')) : null;
    setNotaMinimaGeralState(num);
    await updateFase(faseId, { nota_minima_geral: num });
    await carregar();
  }

  function toggleMateria(id: string) {
    // Mexeu à mão: deixa de ser "automática" (não some se o nome mudar).
    autoIdsRef.current = autoIdsRef.current.filter((m) => m !== id);
    setMateriaIdsSelecionadas((atual) => (atual.includes(id) ? atual.filter((m) => m !== id) : [...atual, id]));
  }

  function marcarBloco(bloco: string) {
    const ids = idsDoBloco(bloco);
    autoIdsRef.current = autoIdsRef.current.filter((m) => !ids.includes(m));
    setMateriaIdsSelecionadas((atual) => [...atual, ...ids.filter((id) => !atual.includes(id))]);
  }

  if (loading) return <div className="h-32 bg-surface-container-high rounded-xl animate-pulse" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-sm text-on-surface flex items-center gap-1.5">
          <span className="material-symbols-outlined text-primary text-lg">rule</span> Regras de Aprovação
        </h2>
        <button type="button" onClick={abrirModalNovo} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold hover:opacity-90 transition-all">
          <span className="material-symbols-outlined text-sm">add</span> Nova Regra
        </button>
      </div>

      {regras.length === 0 ? (
        <div className="bg-surface-container-low rounded-2xl p-6 border border-dashed border-outline-variant/50 text-center">
          <p className="text-on-surface-variant text-sm">Nenhuma regra cadastrada ainda.</p>
        </div>
      ) : (
        <>
          <div className="bg-surface-container-low p-4 rounded-2xl border border-outline-variant/20 flex flex-col gap-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <span className="text-xs text-outline block">Nota Final Calculada</span>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl font-headline font-bold text-on-surface">{notaFinal != null ? fmt(notaFinal) : '—'}</span>
                  <span className="text-sm text-outline">pts</span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-xs text-outline block mb-1">Status Geral</span>
                <span className={`inline-flex items-center gap-1.5 font-bold px-3 py-1 rounded-full text-xs ${notaFinal == null && !eliminadoGeral ? 'bg-surface-container text-outline' : eliminadoGeral ? 'bg-error-container text-on-error-container' : 'bg-secondary-container text-on-secondary-container'}`}>
                  {notaFinal == null && !eliminadoGeral ? 'Aguardando resultado' : eliminadoGeral ? 'Eliminado' : 'Aprovado na Fase'}
                </span>
              </div>
            </div>
            {nota && (
              <>
                <p className="text-xs text-on-surface-variant flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm text-primary">function</span>
                  {FORMULA_NOTA_FINAL_LABEL[nota.formula] ?? nota.formula}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-surface-container-lowest rounded-xl p-2.5 border border-outline-variant/20">
                    <span className="text-[11px] font-bold uppercase text-outline block">PO · Objetiva</span>
                    <span className="font-headline font-bold text-on-surface">{nota.notaObjetiva != null ? fmt(nota.notaObjetiva) : '—'}</span>
                    {nota.notaObjetivaMaxima != null && <span className="text-xs text-outline"> de {fmt(nota.notaObjetivaMaxima)}</span>}
                  </div>
                  <div className="bg-surface-container-lowest rounded-xl p-2.5 border border-outline-variant/20">
                    <span className="text-[11px] font-bold uppercase text-outline block">PD · Discursiva</span>
                    {nota.notaDiscursiva != null ? (
                      <>
                        <span className="font-headline font-bold text-on-surface">{fmt(nota.notaDiscursiva)}</span>
                        {nota.origemNotaDiscursiva && <span className="text-[11px] text-outline block">{nota.origemNotaDiscursiva}</span>}
                      </>
                    ) : (
                      <span className="text-xs text-outline">PD ainda não lançada</span>
                    )}
                  </div>
                </div>
                {nota.motivosEliminacao.length > 0 && (
                  <ul className="bg-error-container/40 rounded-xl p-2.5 text-xs text-on-error-container flex flex-col gap-0.5">
                    {nota.motivosEliminacao.map((m, i) => (
                      <li key={i} className="flex items-start gap-1">
                        <span className="material-symbols-outlined text-sm">error</span> {m}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>

          <div className="bg-surface-container/60 p-3.5 rounded-2xl border border-outline-variant/20 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p className="font-bold text-on-surface text-sm">Nota mínima geral da fase</p>
              <p className="text-outline text-xs">Opcional — além do mínimo de cada regra</p>
            </div>
            <input
              type="text"
              inputMode="decimal"
              defaultValue={notaMinimaGeral != null ? String(notaMinimaGeral) : ''}
              onBlur={(e) => handleSalvarNotaMinimaGeral(e.target.value)}
              placeholder="Ex: 40"
              className="w-24 bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-1.5 text-sm text-center"
            />
          </div>

          <div className="space-y-2">
            {resultados.map(({ regra, acertos, erros, pontuacao, eliminado }) => (
              <div key={regra.id} className="bg-surface-container-low/70 p-3.5 rounded-2xl border border-outline-variant/20 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-bold text-sm text-on-surface">{regra.nome}</h4>
                      <span className="bg-primary-container text-on-primary-container text-xs font-bold px-2 py-0.5 rounded-full">Peso {regra.peso}</span>
                    </div>
                    {textoMinimo(regra) && (
                      <p className="text-xs text-outline mt-0.5">Mínimo eliminatório: {textoMinimo(regra)}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => abrirModalEditar(regra)} className="p-1 text-outline hover:text-primary rounded-lg transition-colors" title="Editar regra">
                      <span className="material-symbols-outlined text-base">edit</span>
                    </button>
                    <button type="button" onClick={() => handleExcluir(regra)} className="p-1 text-outline hover:text-error rounded-lg transition-colors" title="Excluir regra">
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-outline-variant/15 text-xs flex-wrap gap-1">
                  <div className="text-on-surface-variant">
                    <span className="font-semibold text-primary">{acertos} acertos</span> · {erros} erros
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-on-surface">{pontuacao.toFixed(1)} pts</span>
                    <span className={`font-bold text-xs px-2 py-0.5 rounded-full ${eliminado ? 'bg-error-container text-on-error-container' : 'bg-secondary-container/60 text-on-secondary-container'}`}>
                      {eliminado ? '✕ Eliminado neste bloco' : '✓ Aprovado'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {modalAberto && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalAberto(null)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg">{modalAberto === 'novo' ? 'Adicionar' : 'Editar'} Regra de Aprovação</h3>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Nome do bloco/disciplina *</label>
              <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Conhecimentos Específicos" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" autoFocus />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div><label className="text-xs text-on-surface-variant block mb-1">Peso</label><input value={peso} onChange={(e) => setPeso(e.target.value.replace(/[^0-9,.]/g, ''))} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" /></div>
              <div><label className="text-xs text-on-surface-variant block mb-1">Questões previstas</label><input value={questoesPrevistas} onChange={(e) => setQuestoesPrevistas(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Opcional" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" /></div>
              <div><label className="text-xs text-on-surface-variant block mb-1">Pontos/acerto</label><input value={pontosPorAcerto} onChange={(e) => setPontosPorAcerto(e.target.value.replace(/[^0-9,.]/g, ''))} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" /></div>
            </div>
            <div className="bg-surface-container-low/80 p-3 rounded-xl flex items-center justify-between gap-3">
              <div>
                <label className="text-xs font-bold text-on-surface block">Desconto por erro</label>
                <p className="text-xs text-outline">Estilo Cebraspe — errada anula uma certa</p>
              </div>
              <input value={descontoPorErro} onChange={(e) => setDescontoPorErro(e.target.value.replace(/[^0-9,.]/g, ''))} className="w-20 bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-2 py-1.5 text-sm text-center" />
            </div>
            <div>
              <label className="text-xs font-bold text-on-surface block mb-1.5">Critério eliminatório mínimo</label>
              <div className="grid grid-cols-3 gap-1.5 mb-2">
                {([['percentual', 'Mínimo Percentual (%)'], ['acertos', 'Mínimo de Acertos'], ['pontos', 'Mínimo em pontos']] as const).map(([tipo, rotulo]) => (
                  <button key={tipo} type="button" onClick={() => setTipoMinimo(tipo)} className={`py-1.5 rounded-lg text-xs font-bold transition-colors ${tipoMinimo === tipo ? 'bg-primary-fixed text-on-primary-container' : 'bg-surface-container text-on-surface-variant'}`}>{rotulo}</button>
                ))}
              </div>
              <input value={minimoValor} onChange={(e) => setMinimoValor(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder={tipoMinimo === 'percentual' ? 'Ex: 50' : tipoMinimo === 'acertos' ? 'Ex: 22' : 'Ex: 12,5'} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
            </div>
            {materias.length > 0 && (
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1.5">Disciplinas cobertas por essa regra</label>
                {blocoDoNome && (
                  <p className="text-xs text-secondary font-bold mb-1.5 flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm">auto_awesome</span>
                    Disciplinas do bloco {blocoDoNome} marcadas automaticamente
                  </p>
                )}
                {blocosComDisciplinas.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {blocos.filter((b) => idsDoBloco(b).length > 0).map((b) => (
                      <button key={b} type="button" onClick={() => marcarBloco(b)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-container/50 text-on-secondary-container text-[11px] font-bold hover:opacity-90">
                        <span className="material-symbols-outlined text-sm">done_all</span> Marcar bloco: {b}
                      </button>
                    ))}
                  </div>
                )}
                <div className="bg-surface-container-low p-3 rounded-xl border border-outline-variant/20 max-h-64 overflow-y-auto flex flex-col gap-3">
                  {materiasPorBloco.map((g) => (
                    <div key={g.chave || 'sem-bloco'}>
                      {(materiasPorBloco.length > 1 || g.chave) && (
                        <p className="text-[11px] font-bold uppercase text-outline mb-1" style={{ letterSpacing: '0.05em' }}>{g.titulo ?? 'Sem bloco'}</p>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {g.itens.map((m) => {
                          const outras = outrasRegrasPorMateria[m.id];
                          return (
                            <label key={m.id} className="flex items-start gap-2 text-sm cursor-pointer">
                              <input type="checkbox" className="mt-1" checked={materiaIdsSelecionadas.includes(m.id)} onChange={() => toggleMateria(m.id)} />
                              <span className="min-w-0">
                                <span>{m.texto}</span>
                                {m.grupo && (
                                  <span className="ml-1.5 inline-block text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-secondary-container/60 text-on-secondary-container align-middle">{m.grupo}</span>
                                )}
                                {outras && outras.length > 0 && (
                                  <span className="block text-[11px] text-tertiary">já em: {outras.join(', ')}</span>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Cláusula adicional (opcional)</label>
              <textarea value={clausulaLivre} onChange={(e) => setClausulaLivre(e.target.value)} rows={2} placeholder="Ex: não há arredondamento de notas..." className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm resize-none" />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setModalAberto(null)} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
              <button type="button" onClick={handleSalvar} disabled={!nome.trim() || salvando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">
                {salvando ? 'Salvando...' : 'Salvar Regra'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
