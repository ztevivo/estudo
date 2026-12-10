'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui';
import { getFaseById, updateFase, getComunicadoFase, salvarComunicadoFase } from '@/lib/supabase/estudo';
import { parseNumeroBR } from '@/lib/estudo/parseMarkdownRegrasProva';
import { FORMULA_NOTA_FINAL_LABEL, type FormulaNotaFinal } from '@/types/estudo';

const FORMULAS_COM_PD: FormulaNotaFinal[] = ['soma_objetiva_discursiva', 'media_objetiva_discursiva'];
const campo = 'bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 focus:border-secondary focus:outline-none text-sm';

const numStr = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));

/** "Como a nota é calculada" (02/out/2026) — mais uma forma de calcular,
 *  sem mudar o desenho do cálculo: por padrão continua a média ponderada
 *  das regras; aqui dá pra escolher outra fórmula (PF = PO + PD etc.),
 *  pesos, mínimo global da objetiva, anulada e desempate. Normalmente vem
 *  preenchido pelo modelo da banca; editar aqui é opcional. */
export function ConfigNotaFinalSecao({ faseId, versao, onSalvo }: { faseId: string; versao?: number; onSalvo?: () => void }) {
  const [carregando, setCarregando] = useState(true);
  const [aberto, setAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  const [formula, setFormula] = useState<FormulaNotaFinal | ''>('');
  const [pesoPO, setPesoPO] = useState('');
  const [pesoPD, setPesoPD] = useState('');
  const [minValor, setMinValor] = useState('');
  const [minTipo, setMinTipo] = useState<'pontos' | 'percentual'>('percentual');
  const [anulada, setAnulada] = useState(false);
  const [composicao, setComposicao] = useState<'soma' | 'media_ponderada'>('soma');
  const [criterios, setCriterios] = useState<string[]>([]);
  const [novoCriterio, setNovoCriterio] = useState('');
  const [notaPD, setNotaPD] = useState('');

  const carregar = useCallback(async () => {
    const [f, com] = await Promise.all([getFaseById(faseId), getComunicadoFase(faseId)]);
    setFormula(f?.formula_nota_final ?? '');
    setPesoPO(numStr(f?.peso_nota_objetiva));
    setPesoPD(numStr(f?.peso_nota_discursiva));
    setMinValor(numStr(f?.minimo_objetiva_valor));
    setMinTipo(f?.minimo_objetiva_tipo ?? 'percentual');
    setAnulada(!!f?.anulada_conta_acerto);
    setComposicao(f?.composicao_nota_objetiva ?? 'soma');
    setCriterios(f?.criterios_desempate ?? []);
    setNotaPD(numStr(com?.nota_discursiva));
    setCarregando(false);
  }, [faseId]);

  useEffect(() => {
    carregar();
  }, [carregar, versao]);

  const usaPD = !!formula && FORMULAS_COM_PD.includes(formula);

  function mover(i: number, delta: number) {
    const j = i + delta;
    if (j < 0 || j >= criterios.length) return;
    const nova = [...criterios];
    [nova[i], nova[j]] = [nova[j], nova[i]];
    setCriterios(nova);
  }

  function adicionarCriterio() {
    const t = novoCriterio.trim();
    if (!t) return;
    setCriterios([...criterios, t]);
    setNovoCriterio('');
  }

  async function salvar() {
    setSalvando(true);
    setErro(null);
    setOk(false);
    try {
      const minimo = parseNumeroBR(minValor);
      await updateFase(faseId, {
        formula_nota_final: formula || null,
        peso_nota_objetiva: usaPD ? parseNumeroBR(pesoPO) : null,
        peso_nota_discursiva: usaPD ? parseNumeroBR(pesoPD) : null,
        minimo_objetiva_valor: minimo,
        minimo_objetiva_tipo: minimo != null ? minTipo : null,
        anulada_conta_acerto: anulada,
        composicao_nota_objetiva: composicao === 'media_ponderada' ? 'media_ponderada' : null,
        criterios_desempate: criterios.length > 0 ? criterios : null,
      });
      if (usaPD) await salvarComunicadoFase(faseId, { nota_discursiva: parseNumeroBR(notaPD) });
      setOk(true);
      setTimeout(() => setOk(false), 2500);
      onSalvo?.();
    } catch (e) {
      console.error('Erro salvando configuração da nota final:', e);
      setErro('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <div className="h-16 rounded-xl bg-surface-container-high animate-pulse" />;

  const resumo = [
    formula ? FORMULA_NOTA_FINAL_LABEL[formula] : 'Média ponderada das regras (padrão)',
    usaPD && (pesoPO || pesoPD) ? `pesos PO ${pesoPO || '1'} / PD ${pesoPD || '1'}` : null,
    minValor ? `mín. objetiva ${minValor}${minTipo === 'percentual' ? '%' : ' pts'}` : null,
    composicao === 'media_ponderada' ? 'PO = média ponderada das regras' : null,
    anulada ? 'anulada conta acerto' : null,
    criterios.length ? `${criterios.length} critério(s) de desempate` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="space-y-4">
      <button type="button" onClick={() => setAberto((v) => !v)} className="w-full flex items-start justify-between gap-3 text-left">
        <div>
          <h2 className="font-bold text-sm text-on-surface flex items-center gap-1.5">
            <span className="material-symbols-outlined text-secondary text-lg">calculate</span> Como a nota é calculada
            <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-[11px] font-bold">opcional</span>
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">{resumo}</p>
        </div>
        <span className="material-symbols-outlined text-on-surface-variant">{aberto ? 'expand_less' : 'expand_more'}</span>
      </button>

      {aberto && (
        <div className="space-y-4">
          <p className="text-xs text-on-surface-variant bg-surface-container-low rounded-xl p-3">
            Sem mexer aqui, a nota continua sendo a <strong>média ponderada das regras</strong> abaixo. Use só quando o edital calcula de outro
            jeito — normalmente isso já vem preenchido pelo modelo da banca.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-xs text-outline font-bold">Fórmula da nota final</span>
              <select value={formula} onChange={(e) => setFormula(e.target.value as FormulaNotaFinal | '')} className={campo}>
                <option value="">Média ponderada das regras (padrão)</option>
                {(Object.keys(FORMULA_NOTA_FINAL_LABEL) as FormulaNotaFinal[]).filter((k) => k !== 'media_ponderada').map((k) => (
                  <option key={k} value={k}>{FORMULA_NOTA_FINAL_LABEL[k]}</option>
                ))}
              </select>
            </label>

            {usaPD && (
              <>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">Peso da objetiva (PO)</span>
                  <input inputMode="decimal" value={pesoPO} onChange={(e) => setPesoPO(e.target.value)} placeholder="1" className={campo} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">Peso da discursiva (PD)</span>
                  <input inputMode="decimal" value={pesoPD} onChange={(e) => setPesoPD(e.target.value)} placeholder="1" className={campo} />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs text-outline font-bold">Nota da discursiva (PD)</span>
                  <input inputMode="decimal" value={notaPD} onChange={(e) => setNotaPD(e.target.value)} placeholder="Sua nota na discursiva, quando sair" className={campo} />
                </label>
              </>
            )}

            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-xs text-outline font-bold">Nota da objetiva (PO)</span>
              <select value={composicao} onChange={(e) => setComposicao(e.target.value as 'soma' | 'media_ponderada')} className={campo}>
                <option value="soma">Soma dos pontos das regras (padrão)</option>
                <option value="media_ponderada">Média ponderada das regras (ex.: FCC — cada prova 0 a 10, peso 1 e 2)</option>
              </select>
            </label>

            <div className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-xs text-outline font-bold">Mínimo da objetiva (global)</span>
              <div className="flex gap-2">
                <input inputMode="decimal" value={minValor} onChange={(e) => setMinValor(e.target.value)} placeholder="Ex.: 50" className={`${campo} flex-1`} />
                <select value={minTipo} onChange={(e) => setMinTipo(e.target.value as 'pontos' | 'percentual')} className={campo}>
                  <option value="percentual">% do total</option>
                  <option value="pontos">pontos</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer sm:col-span-2">
              <input type="checkbox" checked={anulada} onChange={(e) => setAnulada(e.target.checked)} />
              <span>Questão anulada conta como acerto para todos</span>
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-xs text-outline font-bold">Critérios de desempate (na ordem do edital)</p>
            {criterios.length > 0 && (
              <ol className="space-y-1.5">
                {criterios.map((c, i) => (
                  <li key={`${i}-${c}`} className="flex items-center gap-2 bg-surface-container-low rounded-lg px-3 py-1.5 text-sm">
                    <span className="text-outline text-xs w-5">{i + 1}.</span>
                    <span className="flex-1">{c}</span>
                    <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} className="text-on-surface-variant disabled:opacity-30" aria-label="Subir">
                      <span className="material-symbols-outlined text-base">arrow_upward</span>
                    </button>
                    <button type="button" onClick={() => mover(i, 1)} disabled={i === criterios.length - 1} className="text-on-surface-variant disabled:opacity-30" aria-label="Descer">
                      <span className="material-symbols-outlined text-base">arrow_downward</span>
                    </button>
                    <button type="button" onClick={() => setCriterios(criterios.filter((_, k) => k !== i))} className="text-error" aria-label="Remover">
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
            <div className="flex gap-2">
              <input
                value={novoCriterio}
                onChange={(e) => setNovoCriterio(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionarCriterio(); } }}
                placeholder="Ex.: maior nota na prova objetiva"
                className={`${campo} flex-1`}
              />
              <Button size="sm" variant="secondary" icon="add" onClick={adicionarCriterio} disabled={!novoCriterio.trim()}>Adicionar</Button>
            </div>
          </div>

          {erro && <p className="text-error text-sm bg-error-container/40 rounded-lg p-3">{erro}</p>}
          <div className="flex items-center gap-3">
            <Button size="sm" icon={ok ? 'check' : 'save'} onClick={salvar} isLoading={salvando}>{ok ? 'Salvo!' : 'Salvar'}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
