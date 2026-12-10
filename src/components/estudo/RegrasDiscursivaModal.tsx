'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getDiscursivaConfig, salvarDiscursivaConfig,
  getCriteriosAvaliacao, createCriterioAvaliacao, updateCriterioAvaliacao, deleteCriterioAvaliacao,
  getZeradoresDiscursiva, createZeradorDiscursiva, deleteZeradorDiscursiva,
  getGuiaDiscursiva, createGuiaDiscursiva, deleteGuiaDiscursiva,
  getItensDiscursiva, createItemDiscursiva, updateItemDiscursiva, deleteItemDiscursiva,
  updateZeradorDiscursiva, updateGuiaDiscursiva,
  getCronogramaTemas, salvarCronogramaTemas, salvarLocalProva,
} from '@/lib/supabase/estudo';
import type {
  DiscursivaConfig, CriterioAvaliacao, ZeradorDiscursiva, GuiaDiscursiva, ItemDiscursiva,
  ModalidadeDiscursiva, EfeitoLinhasFora, EfeitoZerador, TipoGuiaDiscursiva, PesoOrigem, FormulaNota, GrupoCriterio,
  PropostaImportacao, ItemExtraidoEdital, CriterioExtraidoEdital, ZeradorExtraidoEdital, RegraAdicionalExtraida,
} from '@/types/estudo';

type Aba = 'importar' | 'regras' | 'itens' | 'criterios' | 'zeradores' | 'guia';

const MODALIDADES: { valor: ModalidadeDiscursiva; label: string }[] = [
  { valor: 'redacao', label: 'Redação' },
  { valor: 'questao_discursiva', label: 'Questão discursiva' },
  { valor: 'caso_concreto', label: 'Caso concreto' },
  { valor: 'peca', label: 'Peça profissional' },
  { valor: 'estudo_caso', label: 'Estudo de caso' },
];

const EFEITOS_LINHAS: { valor: EfeitoLinhasFora; label: string }[] = [
  { valor: 'nao_informado', label: 'Edital não informa' },
  { valor: 'desconta', label: 'Perde pontos' },
  { valor: 'zera', label: 'Zera a prova' },
  { valor: 'sem_efeito', label: 'Sem penalidade' },
];

const TIPOS_GUIA: { valor: TipoGuiaDiscursiva; label: string; placeholder: string }[] = [
  { valor: 'estrutura', label: 'Estrutura', placeholder: 'Ex: Introdução em 4–5 linhas: contextualização + tese' },
  { valor: 'conteudo', label: 'Conteúdo esperado', placeholder: 'Ex: Citar a LGPD ao falar de dados pessoais' },
  { valor: 'repertorio', label: 'Repertório', placeholder: 'Ex: Marco Civil da Internet (Lei 12.965/2014)' },
  { valor: 'orientacao_banca', label: 'Orientação da banca', placeholder: 'Ex: A banca penaliza texto em primeira pessoa' },
  { valor: 'modelo_referencia', label: 'Modelo de referência', placeholder: 'Cole uma redação nota alta ou trecho de referência' },
  { valor: 'regra_adicional', label: 'Regra do edital (fora dos campos)', placeholder: 'Ex: Título obrigatório; não pode usar dicionário' },
];

const PESO_ORIGEM_LABEL: Record<PesoOrigem, string> = {
  edital: 'Peso do edital',
  suposicao: 'Peso suposto por mim',
  nao_informado: 'Edital não informa',
};

const FORMULAS: { valor: FormulaNota; label: string; dica: string }[] = [
  { valor: 'soma_criterios', label: 'Soma dos critérios', dica: 'Cada critério vale pontos; a nota é a soma.' },
  { valor: 'cebraspe_nc_ne', label: 'NC − 2 × NE / TL', dica: 'Nota de conteúdo menos erros de língua por linha escrita (modelo usado pelo Cebraspe).' },
  { valor: 'media_itens', label: 'Média dos itens', dica: 'A nota da prova é a média das questões/itens.' },
  { valor: 'personalizada', label: 'Regra própria', dica: 'Descreva a fórmula do edital; a IA usa como referência.' },
];

/** Seletor "vale para": prova inteira ou um item específico. */
function SeletorItem({ itens, valor, onChange }: { itens: ItemDiscursiva[]; valor: string; onChange: (v: string) => void }) {
  if (itens.length === 0) return null;
  return (
    <select value={valor} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      <option value="">Vale para a prova inteira</option>
      {itens.map((i) => <option key={i.id} value={i.id}>Só: {i.titulo}</option>)}
    </select>
  );
}

function BadgeItem({ itens, itemId }: { itens: ItemDiscursiva[]; itemId: string | null | undefined }) {
  if (!itemId) return null;
  const item = itens.find((i) => i.id === itemId);
  return <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-secondary-fixed/50 text-on-surface font-bold">{item?.titulo || 'item'}</span>;
}

function numOuNull(v: string): number | null {
  const n = parseFloat(v.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Regras da Prova Discursiva — pedido em 23/set/2026.
 *  Tudo que o edital define pra discursiva (formato, linhas, notas,
 *  barreira, critérios, zeradores) e o guia do aluno (estrutura,
 *  conteúdo, repertório, orientação da banca, modelos). É o que a
 *  correção por IA e a redação modelo passam a seguir. */
export function RegrasDiscursivaModal({ faseId, onClose, onSalvo }: { faseId: string; onClose: () => void; onSalvo: () => void }) {
  const [aba, setAba] = useState<Aba>('regras');
  const [carregando, setCarregando] = useState(true);
  const [config, setConfig] = useState<DiscursivaConfig | null>(null);
  const [criterios, setCriterios] = useState<CriterioAvaliacao[]>([]);
  const [zeradores, setZeradores] = useState<ZeradorDiscursiva[]>([]);
  const [guia, setGuia] = useState<GuiaDiscursiva[]>([]);
  const [itens, setItens] = useState<ItemDiscursiva[]>([]);

  const carregar = useCallback(async () => {
    const [c, cr, z, g, it] = await Promise.all([getDiscursivaConfig(faseId), getCriteriosAvaliacao(faseId), getZeradoresDiscursiva(faseId), getGuiaDiscursiva(faseId), getItensDiscursiva(faseId)]);
    setItens(it);
    setConfig(c);
    setCriterios(cr);
    setZeradores(z);
    setGuia(g);
    setCarregando(false);
  }, [faseId]);

  useEffect(() => { carregar(); }, [carregar]);

  const abas: { id: Aba; label: string; icon: string; qtd?: number }[] = [
    { id: 'importar', label: 'Ler edital', icon: 'upload_file' },
    { id: 'regras', label: 'Regras', icon: 'gavel' },
    { id: 'itens', label: 'Itens da prova', icon: 'format_list_numbered', qtd: itens.length },
    { id: 'criterios', label: 'Critérios', icon: 'checklist', qtd: criterios.length },
    { id: 'zeradores', label: 'Nota zero', icon: 'block', qtd: zeradores.length },
    { id: 'guia', label: 'Guia', icon: 'menu_book', qtd: guia.length },
  ];

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-2xl w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div>
          <h3 className="font-bold text-lg flex items-center gap-2"><span className="material-symbols-outlined text-primary">gavel</span> Regras da Prova Discursiva</h3>
          <p className="text-xs text-on-surface-variant mt-1">O que o edital define para esta prova. A correção por IA e a redação modelo seguem exatamente o que estiver aqui — o que ficar em branco é tratado como &quot;o edital não informa&quot;.</p>
        </div>

        <div className="flex gap-1.5 flex-wrap">
          {abas.map((a) => (
            <button key={a.id} type="button" onClick={() => setAba(a.id)} className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 transition-colors ${aba === a.id ? 'bg-primary text-on-primary' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'}`}>
              <span className="material-symbols-outlined text-sm">{a.icon}</span> {a.label}{a.qtd != null && a.qtd > 0 ? ` (${a.qtd})` : ''}
            </button>
          ))}
        </div>

        {carregando ? (
          <div className="animate-pulse h-40 bg-surface-container-high rounded-lg" />
        ) : (
          <>
            {aba === 'importar' && <AbaImportar faseId={faseId} itens={itens} onAplicado={async () => { await carregar(); onSalvo(); }} />}
            {aba === 'regras' && <AbaRegras key={config?.updated_at || 'novo'} faseId={faseId} config={config} onSalvo={async () => { await carregar(); onSalvo(); }} />}
            {aba === 'itens' && <AbaItens faseId={faseId} itens={itens} onMudou={async () => { await carregar(); onSalvo(); }} />}
            {aba === 'criterios' && <AbaCriterios faseId={faseId} criterios={criterios} itens={itens} notaMaxima={config?.nota_maxima ?? null} onMudou={carregar} />}
            {aba === 'zeradores' && <AbaZeradores faseId={faseId} zeradores={zeradores} itens={itens} onMudou={carregar} />}
            {aba === 'guia' && <AbaGuia faseId={faseId} guia={guia} itens={itens} onMudou={carregar} />}
          </>
        )}

        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-full bg-surface-container text-on-surface text-xs font-bold">Fechar</button>
        </div>
      </div>
    </div>
  );
}

function Campo({ label, children, dica }: { label: string; children: React.ReactNode; dica?: string }) {
  return (
    <div>
      <label className="text-xs text-on-surface-variant block mb-1">{label}</label>
      {children}
      {dica && <span className="text-[11px] text-outline block mt-0.5">{dica}</span>}
    </div>
  );
}

const inputCls = 'w-full bg-surface-container-low rounded-lg px-2.5 py-1.5 text-xs';

function AbaRegras({ faseId, config, onSalvo }: { faseId: string; config: DiscursivaConfig | null; onSalvo: () => void }) {
  const [modalidade, setModalidade] = useState<ModalidadeDiscursiva>(config?.modalidade || 'redacao');
  const [tipoTexto, setTipoTexto] = useState(config?.tipo_texto || '');
  const [estrutura, setEstrutura] = useState((config?.estrutura_exigida || []).join(', '));
  const [linhasMin, setLinhasMin] = useState(config?.linhas_min != null ? String(config.linhas_min) : '');
  const [linhasMax, setLinhasMax] = useState(config?.linhas_max != null ? String(config.linhas_max) : '');
  const [efeitoLinhas, setEfeitoLinhas] = useState<EfeitoLinhasFora>(config?.efeito_linhas_fora || 'nao_informado');
  const [penalidadeLinhas, setPenalidadeLinhas] = useState(config?.penalidade_linhas_texto || '');
  const [linhasNoCaderno, setLinhasNoCaderno] = useState(config?.linhas_definidas_no_caderno ?? false);
  const [notaMaxima, setNotaMaxima] = useState(config?.nota_maxima != null ? String(config.nota_maxima) : '');
  const [notaMinima, setNotaMinima] = useState(config?.nota_minima != null ? String(config.nota_minima) : '');
  const [notaMinimaTipo, setNotaMinimaTipo] = useState<'pontos' | 'percentual'>(config?.nota_minima_tipo || 'pontos');
  const [barreiraPos, setBarreiraPos] = useState(config?.barreira_posicao_max != null ? String(config.barreira_posicao_max) : '');
  const [barreiraTexto, setBarreiraTexto] = useState(config?.barreira_texto || '');
  const [duracao, setDuracao] = useState(config?.duracao_minutos != null ? String(config.duracao_minutos) : '');
  const [tempoCompartilhado, setTempoCompartilhado] = useState(config?.tempo_compartilhado ?? false);
  const [manuscrita, setManuscrita] = useState(config?.manuscrita ?? true);
  const [instrumento, setInstrumento] = useState(config?.instrumento || '');
  const [rascunhoConta, setRascunhoConta] = useState(config?.rascunho_conta ?? false);
  const [pesoNotaFinal, setPesoNotaFinal] = useState(config?.peso_nota_final_texto || '');
  const [recurso, setRecurso] = useState(config?.recurso_texto || '');
  const [trecho, setTrecho] = useState(config?.trecho_edital || '');
  const [formula, setFormula] = useState<FormulaNota>(config?.formula_nota || 'soma_criterios');
  const [formulaTexto, setFormulaTexto] = useState(config?.formula_texto || '');
  const [descontoErro, setDescontoErro] = useState(config?.desconto_por_erro != null ? String(config.desconto_por_erro) : '');
  const [salvando, setSalvando] = useState(false);
  const [salvoOk, setSalvoOk] = useState(false);

  async function handleSalvar() {
    setSalvando(true);
    setSalvoOk(false);
    try {
      await salvarDiscursivaConfig(faseId, {
        modalidade,
        tipo_texto: tipoTexto.trim() || null,
        estrutura_exigida: estrutura.split(',').map((s) => s.trim()).filter(Boolean),
        linhas_min: numOuNull(linhasMin),
        linhas_max: numOuNull(linhasMax),
        efeito_linhas_fora: efeitoLinhas,
        penalidade_linhas_texto: penalidadeLinhas.trim() || null,
        linhas_definidas_no_caderno: linhasNoCaderno,
        nota_maxima: numOuNull(notaMaxima),
        nota_minima: numOuNull(notaMinima),
        nota_minima_tipo: notaMinimaTipo,
        barreira_posicao_max: numOuNull(barreiraPos),
        barreira_texto: barreiraTexto.trim() || null,
        duracao_minutos: numOuNull(duracao),
        tempo_compartilhado: tempoCompartilhado,
        manuscrita,
        instrumento: instrumento.trim() || null,
        rascunho_conta: rascunhoConta,
        peso_nota_final_texto: pesoNotaFinal.trim() || null,
        recurso_texto: recurso.trim() || null,
        trecho_edital: trecho.trim() || null,
        formula_nota: formula,
        formula_texto: formulaTexto.trim() || null,
        desconto_por_erro: numOuNull(descontoErro),
      });
      setSalvoOk(true);
      onSalvo();
    } catch (err) {
      console.error('Erro salvando regras da discursiva:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="border border-outline-variant/20 p-3 rounded-xl space-y-2">
        <span className="text-xs font-bold text-primary uppercase">Formato</span>
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Modalidade">
            <select value={modalidade} onChange={(e) => setModalidade(e.target.value as ModalidadeDiscursiva)} className={inputCls}>
              {MODALIDADES.map((m) => <option key={m.valor} value={m.valor}>{m.label}</option>)}
            </select>
          </Campo>
          <Campo label="Tipo de texto exigido">
            <input value={tipoTexto} onChange={(e) => setTipoTexto(e.target.value)} placeholder="Ex: dissertativo-argumentativo" className={inputCls} />
          </Campo>
        </div>
        <Campo label="Estrutura exigida pelo edital (separe por vírgula)" dica="Só o que o edital pede — não inclua partes de outros exames.">
          <input value={estrutura} onChange={(e) => setEstrutura(e.target.value)} placeholder="Ex: introdução, desenvolvimento, conclusão" className={inputCls} />
        </Campo>
      </div>

      <div className="border border-outline-variant/20 p-3 rounded-xl space-y-2">
        <span className="text-xs font-bold text-primary uppercase">Linhas</span>
        <div className="grid grid-cols-3 gap-3">
          <Campo label="Mínimo"><input value={linhasMin} onChange={(e) => setLinhasMin(e.target.value.replace(/[^0-9]/g, ''))} placeholder="25" className={inputCls} /></Campo>
          <Campo label="Máximo"><input value={linhasMax} onChange={(e) => setLinhasMax(e.target.value.replace(/[^0-9]/g, ''))} placeholder="30" className={inputCls} /></Campo>
          <Campo label="Fora do limite">
            <select value={efeitoLinhas} onChange={(e) => setEfeitoLinhas(e.target.value as EfeitoLinhasFora)} className={inputCls}>
              {EFEITOS_LINHAS.map((x) => <option key={x.valor} value={x.valor}>{x.label}</option>)}
            </select>
          </Campo>
        </div>
        {efeitoLinhas === 'desconta' && (
          <Campo label="Quanto desconta (se o edital disser)"><input value={penalidadeLinhas} onChange={(e) => setPenalidadeLinhas(e.target.value)} placeholder="Deixe vazio se o edital não quantifica" className={inputCls} /></Campo>
        )}
        <label className="flex items-center gap-2 text-xs text-on-surface-variant">
          <input type="checkbox" checked={linhasNoCaderno} onChange={(e) => setLinhasNoCaderno(e.target.checked)} className="w-4 h-4" />
          O número de linhas só aparece no caderno de prova (o edital não diz)
        </label>
      </div>

      <div className="border border-outline-variant/20 p-3 rounded-xl space-y-2">
        <span className="text-xs font-bold text-primary uppercase">Nota e barreiras</span>
        <div className="grid grid-cols-3 gap-3">
          <Campo label="Nota máxima"><input value={notaMaxima} onChange={(e) => setNotaMaxima(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="100" className={inputCls} /></Campo>
          <Campo label="Nota mínima"><input value={notaMinima} onChange={(e) => setNotaMinima(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="60" className={inputCls} /></Campo>
          <Campo label="Mínima em">
            <select value={notaMinimaTipo} onChange={(e) => setNotaMinimaTipo(e.target.value as 'pontos' | 'percentual')} className={inputCls}>
              <option value="pontos">Pontos</option>
              <option value="percentual">% da máxima</option>
            </select>
          </Campo>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Campo label="Só corrigem até a posição" dica="Cláusula de barreira"><input value={barreiraPos} onChange={(e) => setBarreiraPos(e.target.value.replace(/[^0-9]/g, ''))} placeholder="588" className={inputCls} /></Campo>
          <div className="col-span-2">
            <Campo label="Como funciona a barreira"><input value={barreiraTexto} onChange={(e) => setBarreiraTexto(e.target.value)} placeholder="Ex: 2× o cadastro reserva, pela nota da objetiva" className={inputCls} /></Campo>
          </div>
        </div>
        <Campo label="Como a banca calcula a nota" dica={FORMULAS.find((f) => f.valor === formula)?.dica}>
          <select value={formula} onChange={(e) => setFormula(e.target.value as FormulaNota)} className={inputCls}>
            {FORMULAS.map((f) => <option key={f.valor} value={f.valor}>{f.label}</option>)}
          </select>
        </Campo>
        {formula === 'personalizada' && (
          <Campo label="Fórmula do edital" dica="Use NC (pontos dos critérios), NE (erros de língua), TL (linhas escritas) e NMAX (nota máxima), com + − × ÷ e parênteses. Ex.: NC * (1 - NE/TL)"><input value={formulaTexto} onChange={(e) => setFormulaTexto(e.target.value)} placeholder="Ex: NP = NC * (1 - NE/TL)" className={inputCls} /></Campo>
        )}
        {formula !== 'cebraspe_nc_ne' && (
          <Campo label="Desconto por erro de língua (se houver)" dica="Algumas bancas tiram um valor fixo por erro. Deixe vazio se o edital não prevê."><input value={descontoErro} onChange={(e) => setDescontoErro(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="Ex: 0,25" className={inputCls} /></Campo>
        )}
        <Campo label="Peso na nota final"><input value={pesoNotaFinal} onChange={(e) => setPesoNotaFinal(e.target.value)} placeholder="Ex: NF = objetiva (80) + redação (100) + curso (100)" className={inputCls} /></Campo>
      </div>

      <div className="border border-outline-variant/20 p-3 rounded-xl space-y-2">
        <span className="text-xs font-bold text-primary uppercase">Aplicação</span>
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Duração (min)"><input value={duracao} onChange={(e) => setDuracao(e.target.value.replace(/[^0-9]/g, ''))} placeholder="330" className={inputCls} /></Campo>
          <Campo label="Instrumento"><input value={instrumento} onChange={(e) => setInstrumento(e.target.value)} placeholder="Ex: caneta preta, corpo transparente" className={inputCls} /></Campo>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-on-surface-variant">
          <label className="flex items-center gap-2"><input type="checkbox" checked={tempoCompartilhado} onChange={(e) => setTempoCompartilhado(e.target.checked)} className="w-4 h-4" /> Tempo dividido com a objetiva</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={manuscrita} onChange={(e) => setManuscrita(e.target.checked)} className="w-4 h-4" /> Manuscrita</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={rascunhoConta} onChange={(e) => setRascunhoConta(e.target.checked)} className="w-4 h-4" /> Rascunho conta na correção</label>
        </div>
      </div>

      <Campo label="Recurso e espelho de correção"><textarea value={recurso} onChange={(e) => setRecurso(e.target.value)} rows={2} placeholder="Ex: banca divulga espelho individual; no recurso a nota pode diminuir" className={`${inputCls} resize-none`} /></Campo>
      <Campo label="Trecho original do edital (cole a seção da discursiva)" dica="Fica guardado como fonte — a IA consulta quando precisar confirmar uma regra."><textarea value={trecho} onChange={(e) => setTrecho(e.target.value)} rows={4} className={`${inputCls} resize-y`} /></Campo>

      <div className="flex justify-end">
        <button type="button" onClick={handleSalvar} disabled={salvando} className="px-4 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-50">
          {salvando ? 'Salvando...' : salvoOk ? 'Regras salvas ✓' : 'Salvar regras'}
        </button>
      </div>
    </div>
  );
}

// ============================================
// Padrão compacto de lista (24/set/2026) — cabeçalho com "Adicionar",
// formulário só quando aberto, linhas enxutas com editar/excluir.
// ============================================

function CabecalhoLista({ texto, aberto, onAdicionar }: { texto: string; aberto: boolean; onAdicionar: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs text-on-surface-variant">{texto}</p>
      {!aberto && (
        <button type="button" onClick={onAdicionar} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-primary-container text-on-primary-container text-xs font-bold hover:opacity-90 shrink-0">
          <span className="material-symbols-outlined text-sm">add</span> Adicionar
        </button>
      )}
    </div>
  );
}

function AcoesLinha({ onEditar, onExcluir }: { onEditar: () => void; onExcluir: () => void }) {
  return (
    <div className="flex items-center shrink-0">
      <button type="button" onClick={onEditar} title="Editar" className="w-7 h-7 rounded-full text-outline hover:text-primary hover:bg-surface-container flex items-center justify-center"><span className="material-symbols-outlined text-base">edit</span></button>
      <button type="button" onClick={onExcluir} title="Excluir" className="w-7 h-7 rounded-full text-outline hover:text-error hover:bg-surface-container flex items-center justify-center"><span className="material-symbols-outlined text-base">delete</span></button>
    </div>
  );
}

function CaixaForm({ children, salvando, podeSalvar, onCancelar, onSalvar, editando }: { children: React.ReactNode; salvando: boolean; podeSalvar: boolean; onCancelar: () => void; onSalvar: () => void; editando: boolean }) {
  return (
    <div className="bg-surface-container-low rounded-xl p-3 space-y-2">
      {children}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancelar} className="px-3 py-1 rounded-full text-xs font-bold text-on-surface-variant hover:bg-surface-container">Cancelar</button>
        <button type="button" onClick={onSalvar} disabled={!podeSalvar || salvando} className="px-3 py-1 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-50">{salvando ? 'Salvando...' : editando ? 'Salvar' : 'Adicionar'}</button>
      </div>
    </div>
  );
}

const inputSm = 'w-full bg-surface-container-lowest rounded-lg px-2.5 py-1.5 text-xs';
const chip = 'px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant text-[10px] font-bold';

function useFormLista<T>() {
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<T | null>(null);
  const [salvando, setSalvando] = useState(false);
  return {
    aberto, editando, salvando, setSalvando,
    abrirNovo: () => { setEditando(null); setAberto(true); },
    abrirEdicao: (x: T) => { setEditando(x); setAberto(true); },
    fechar: () => { setAberto(false); setEditando(null); },
  };
}

async function executar(f: { setSalvando: (v: boolean) => void; fechar: () => void }, acao: () => Promise<unknown>, onMudou: () => void) {
  f.setSalvando(true);
  try {
    await acao();
    f.fechar();
    onMudou();
  } catch (err) {
    console.error('Erro salvando:', err);
    alert('Não deu pra salvar agora. Tenta de novo em instantes.');
  } finally {
    f.setSalvando(false);
  }
}

// ---------------- Critérios ----------------

function FormCriterio({ inicial, itens, onCancelar, onSalvar, salvando }: { inicial: CriterioAvaliacao | null; itens: ItemDiscursiva[]; onCancelar: () => void; onSalvar: (v: { nome: string; descricao: string | null; peso_pontos: number | null; peso_origem: PesoOrigem; item_edital: string | null; item_id: string | null; grupo: GrupoCriterio | null }) => void; salvando: boolean }) {
  const [nome, setNome] = useState(inicial?.nome || '');
  const [descricao, setDescricao] = useState(inicial?.descricao || '');
  const [peso, setPeso] = useState(inicial?.peso_pontos != null ? String(inicial.peso_pontos) : '');
  const [pesoOrigem, setPesoOrigem] = useState<PesoOrigem>(inicial?.peso_origem || 'nao_informado');
  const [item, setItem] = useState(inicial?.item_edital || '');
  const [itemId, setItemId] = useState(inicial?.item_id || '');
  const [grupo, setGrupo] = useState<GrupoCriterio | ''>(inicial?.grupo || '');
  return (
    <CaixaForm editando={!!inicial} salvando={salvando} podeSalvar={!!nome.trim()} onCancelar={onCancelar} onSalvar={() => {
      const pesoNum = numOuNull(peso);
      onSalvar({ nome: nome.trim(), descricao: descricao.trim() || null, peso_pontos: pesoNum, peso_origem: pesoNum == null ? 'nao_informado' : pesoOrigem === 'nao_informado' ? 'edital' : pesoOrigem, item_edital: item.trim() || null, item_id: itemId || null, grupo: grupo || null });
    }}>
      <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do critério" className={inputSm} autoFocus />
      <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Descrição (opcional)" className={inputSm} />
      <div className="grid grid-cols-3 gap-2">
        <input value={peso} onChange={(e) => setPeso(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="Peso" className={inputSm} />
        <select value={pesoOrigem} onChange={(e) => setPesoOrigem(e.target.value as PesoOrigem)} className={inputSm}>
          {(Object.keys(PESO_ORIGEM_LABEL) as PesoOrigem[]).map((k) => <option key={k} value={k}>{PESO_ORIGEM_LABEL[k]}</option>)}
        </select>
        <input value={item} onChange={(e) => setItem(e.target.value)} placeholder="Item edital" className={inputSm} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select value={grupo} onChange={(e) => setGrupo(e.target.value as GrupoCriterio | '')} className={inputSm}>
          <option value="">Sem grupo</option>
          <option value="conteudo">Conteúdo</option>
          <option value="expressao">Expressão / língua</option>
        </select>
        {itens.length > 0 ? (
          <select value={itemId} onChange={(e) => setItemId(e.target.value)} className={inputSm}>
            <option value="">Prova inteira</option>
            {itens.map((i) => <option key={i.id} value={i.id}>{i.titulo}</option>)}
          </select>
        ) : <span />}
      </div>
    </CaixaForm>
  );
}

function AbaCriterios({ faseId, criterios, itens, notaMaxima, onMudou }: { faseId: string; criterios: CriterioAvaliacao[]; itens: ItemDiscursiva[]; notaMaxima: number | null; onMudou: () => void }) {
  const f = useFormLista<CriterioAvaliacao>();
  const somaPesos = criterios.reduce((acc, c) => acc + (c.peso_pontos || 0), 0);
  const semPeso = criterios.filter((c) => c.peso_pontos == null).length;
  const resumo = criterios.length === 0 ? 'Um critério por item do edital. Sem peso no edital? Deixe em branco.' : `${criterios.length} critério(s) · soma ${somaPesos}${notaMaxima != null ? `/${notaMaxima}` : ''}${semPeso > 0 ? ` · ${semPeso} sem peso` : ''}`;
  return (
    <div className="space-y-2">
      <CabecalhoLista texto={resumo} aberto={f.aberto} onAdicionar={f.abrirNovo} />
      {f.aberto && (
        <FormCriterio key={f.editando?.id || 'novo'} inicial={f.editando} itens={itens} salvando={f.salvando} onCancelar={f.fechar} onSalvar={(v) => executar(f, () => (f.editando ? updateCriterioAvaliacao(f.editando.id, v) : createCriterioAvaliacao({ fase_id: faseId, ...v })), onMudou)} />
      )}
      <ul className="divide-y divide-outline-variant/15">
        {criterios.map((c) => (
          <li key={c.id} className="py-2 flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <p className="text-sm text-on-surface font-medium">{c.nome}</p>
              <div className="flex flex-wrap gap-1 mt-0.5">
                <span className={chip}>{c.peso_pontos != null ? `peso ${c.peso_pontos}` : 'sem peso'}{c.peso_origem === 'suposicao' ? ' (suposto)' : ''}</span>
                {c.grupo && <span className={chip}>{c.grupo === 'conteudo' ? 'conteúdo' : 'expressão'}</span>}
                {c.item_edital && <span className={chip}>item {c.item_edital}</span>}
                <BadgeItem itens={itens} itemId={c.item_id} />
              </div>
            </div>
            <AcoesLinha onEditar={() => f.abrirEdicao(c)} onExcluir={async () => { if (confirm(`Excluir o critério "${c.nome}"?`)) { await deleteCriterioAvaliacao(c.id); onMudou(); } }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------- Nota zero ----------------

function FormZerador({ inicial, itens, onCancelar, onSalvar, salvando }: { inicial: ZeradorDiscursiva | null; itens: ItemDiscursiva[]; onCancelar: () => void; onSalvar: (v: { descricao: string; efeito: EfeitoZerador; verificavel_por_ia: boolean; item_edital: string | null; item_id: string | null }) => void; salvando: boolean }) {
  const [descricao, setDescricao] = useState(inicial?.descricao || '');
  const [efeito, setEfeito] = useState<EfeitoZerador>(inicial?.efeito || 'zera');
  const [verificavel, setVerificavel] = useState(inicial?.verificavel_por_ia ?? true);
  const [item, setItem] = useState(inicial?.item_edital || '');
  const [itemId, setItemId] = useState(inicial?.item_id || '');
  return (
    <CaixaForm editando={!!inicial} salvando={salvando} podeSalvar={!!descricao.trim()} onCancelar={onCancelar} onSalvar={() => onSalvar({ descricao: descricao.trim(), efeito, verificavel_por_ia: verificavel, item_edital: item.trim() || null, item_id: itemId || null })}>
      <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex: Fugir ao tema proposto" className={inputSm} autoFocus />
      <div className="grid grid-cols-3 gap-2">
        <select value={efeito} onChange={(e) => setEfeito(e.target.value as EfeitoZerador)} className={inputSm}>
          <option value="zera">Zera</option>
          <option value="desconta">Desconta</option>
          <option value="elimina">Elimina</option>
        </select>
        <input value={item} onChange={(e) => setItem(e.target.value)} placeholder="Item edital" className={inputSm} />
        {itens.length > 0 ? (
          <select value={itemId} onChange={(e) => setItemId(e.target.value)} className={inputSm}>
            <option value="">Prova inteira</option>
            {itens.map((i) => <option key={i.id} value={i.id}>{i.titulo}</option>)}
          </select>
        ) : <span />}
      </div>
      <label className="flex items-center gap-2 text-xs text-on-surface-variant"><input type="checkbox" checked={verificavel} onChange={(e) => setVerificavel(e.target.checked)} className="w-3.5 h-3.5" /> A IA consegue verificar pelo texto</label>
    </CaixaForm>
  );
}

function AbaZeradores({ faseId, zeradores, itens, onMudou }: { faseId: string; zeradores: ZeradorDiscursiva[]; itens: ItemDiscursiva[]; onMudou: () => void }) {
  const f = useFormLista<ZeradorDiscursiva>();
  return (
    <div className="space-y-2">
      <CabecalhoLista texto={zeradores.length === 0 ? 'Situações que zeram, descontam ou eliminam.' : `${zeradores.length} regra(s)`} aberto={f.aberto} onAdicionar={f.abrirNovo} />
      {f.aberto && (
        <FormZerador key={f.editando?.id || 'novo'} inicial={f.editando} itens={itens} salvando={f.salvando} onCancelar={f.fechar} onSalvar={(v) => executar(f, () => (f.editando ? updateZeradorDiscursiva(f.editando.id, v) : createZeradorDiscursiva({ fase_id: faseId, ...v })), onMudou)} />
      )}
      <ul className="divide-y divide-outline-variant/15">
        {zeradores.map((z) => (
          <li key={z.id} className="py-2 flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <p className="text-sm text-on-surface">{z.descricao}</p>
              <div className="flex flex-wrap gap-1 mt-0.5">
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${z.efeito === 'desconta' ? 'bg-tertiary-fixed/60 text-on-tertiary-container' : 'bg-error-container/60 text-on-error-container'}`}>{z.efeito}</span>
                <span className={chip}>{z.verificavel_por_ia ? 'IA verifica' : 'IA não verifica'}</span>
                {z.item_edital && <span className={chip}>item {z.item_edital}</span>}
                <BadgeItem itens={itens} itemId={z.item_id} />
              </div>
            </div>
            <AcoesLinha onEditar={() => f.abrirEdicao(z)} onExcluir={async () => { if (confirm('Excluir esta regra?')) { await deleteZeradorDiscursiva(z.id); onMudou(); } }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------- Guia ----------------

function FormGuia({ inicial, itens, onCancelar, onSalvar, salvando }: { inicial: GuiaDiscursiva | null; itens: ItemDiscursiva[]; onCancelar: () => void; onSalvar: (v: { tipo: TipoGuiaDiscursiva; titulo: string; conteudo: string | null; item_id: string | null }) => void; salvando: boolean }) {
  const [tipo, setTipo] = useState<TipoGuiaDiscursiva>(inicial?.tipo || 'estrutura');
  const [titulo, setTitulo] = useState(inicial?.titulo || '');
  const [conteudo, setConteudo] = useState(inicial?.conteudo || '');
  const [itemId, setItemId] = useState(inicial?.item_id || '');
  const tipoAtual = TIPOS_GUIA.find((t) => t.valor === tipo) || TIPOS_GUIA[0];
  return (
    <CaixaForm editando={!!inicial} salvando={salvando} podeSalvar={!!titulo.trim()} onCancelar={onCancelar} onSalvar={() => onSalvar({ tipo, titulo: titulo.trim(), conteudo: conteudo.trim() || null, item_id: itemId || null })}>
      <div className="grid grid-cols-2 gap-2">
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoGuiaDiscursiva)} className={inputSm}>
          {TIPOS_GUIA.map((t) => <option key={t.valor} value={t.valor}>{t.label}</option>)}
        </select>
        {itens.length > 0 ? (
          <select value={itemId} onChange={(e) => setItemId(e.target.value)} className={inputSm}>
            <option value="">Prova inteira</option>
            {itens.map((i) => <option key={i.id} value={i.id}>{i.titulo}</option>)}
          </select>
        ) : <span />}
      </div>
      <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={tipoAtual.placeholder} className={inputSm} autoFocus />
      <textarea value={conteudo} onChange={(e) => setConteudo(e.target.value)} rows={tipo === 'modelo_referencia' ? 5 : 2} placeholder="Detalhes (opcional)" className={`${inputSm} resize-y`} />
    </CaixaForm>
  );
}

function AbaGuia({ faseId, guia, itens, onMudou }: { faseId: string; guia: GuiaDiscursiva[]; itens: ItemDiscursiva[]; onMudou: () => void }) {
  const f = useFormLista<GuiaDiscursiva>();
  return (
    <div className="space-y-2">
      <CabecalhoLista texto={guia.length === 0 ? 'Estrutura, conteúdo, repertório, orientação da banca, modelos e regras extras do edital.' : `${guia.length} item(ns) no guia`} aberto={f.aberto} onAdicionar={f.abrirNovo} />
      {f.aberto && (
        <FormGuia key={f.editando?.id || 'novo'} inicial={f.editando} itens={itens} salvando={f.salvando} onCancelar={f.fechar} onSalvar={(v) => executar(f, () => (f.editando ? updateGuiaDiscursiva(f.editando.id, v) : createGuiaDiscursiva({ fase_id: faseId, ...v })), onMudou)} />
      )}
      {TIPOS_GUIA.map((t) => {
        const doTipo = guia.filter((g) => g.tipo === t.valor);
        if (doTipo.length === 0) return null;
        return (
          <div key={t.valor}>
            <p className="text-[10px] uppercase font-bold text-outline mt-2">{t.label}</p>
            <ul className="divide-y divide-outline-variant/15">
              {doTipo.map((g) => (
                <li key={g.id} className="py-2 flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-on-surface">{g.titulo}<BadgeItem itens={itens} itemId={g.item_id} /></p>
                    {g.conteudo && <p className="text-xs text-on-surface-variant line-clamp-2 whitespace-pre-wrap">{g.conteudo}</p>}
                  </div>
                  <AcoesLinha onEditar={() => f.abrirEdicao(g)} onExcluir={async () => { if (confirm('Excluir este item?')) { await deleteGuiaDiscursiva(g.id); onMudou(); } }} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

// ---------------- Itens da prova ----------------

function FormItem({ inicial, onCancelar, onSalvar, salvando }: { inicial: ItemDiscursiva | null; onCancelar: () => void; onSalvar: (v: Omit<CreateItemPayload, 'fase_id'>) => void; salvando: boolean }) {
  const [titulo, setTitulo] = useState(inicial?.titulo || '');
  const [modalidade, setModalidade] = useState<ModalidadeDiscursiva | ''>(inicial?.modalidade || '');
  const [linhasMin, setLinhasMin] = useState(inicial?.linhas_min != null ? String(inicial.linhas_min) : '');
  const [linhasMax, setLinhasMax] = useState(inicial?.linhas_max != null ? String(inicial.linhas_max) : '');
  const [efeitoLinhas, setEfeitoLinhas] = useState<EfeitoLinhasFora | ''>(inicial?.efeito_linhas_fora || '');
  const [notaMaxima, setNotaMaxima] = useState(inicial?.nota_maxima != null ? String(inicial.nota_maxima) : '');
  const [notaMinima, setNotaMinima] = useState(inicial?.nota_minima != null ? String(inicial.nota_minima) : '');
  const [disciplinas, setDisciplinas] = useState((inicial?.disciplinas || []).join(', '));
  const [orientacao, setOrientacao] = useState(inicial?.orientacao || '');
  const [itemEdital, setItemEdital] = useState(inicial?.item_edital || '');
  return (
    <CaixaForm editando={!!inicial} salvando={salvando} podeSalvar={!!titulo.trim()} onCancelar={onCancelar} onSalvar={() => onSalvar({
      titulo: titulo.trim(), modalidade: modalidade || null, linhas_min: numOuNull(linhasMin), linhas_max: numOuNull(linhasMax), efeito_linhas_fora: efeitoLinhas || null,
      nota_maxima: numOuNull(notaMaxima), nota_minima: numOuNull(notaMinima), disciplinas: disciplinas.split(',').map((d) => d.trim()).filter(Boolean), orientacao: orientacao.trim() || null, item_edital: itemEdital.trim() || null,
    })}>
      <div className="grid grid-cols-3 gap-2">
        <div className="col-span-2"><input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex: Questão 1 – Direito Penal" className={inputSm} autoFocus /></div>
        <input value={itemEdital} onChange={(e) => setItemEdital(e.target.value)} placeholder="Item edital" className={inputSm} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select value={modalidade} onChange={(e) => setModalidade(e.target.value as ModalidadeDiscursiva | '')} className={inputSm}>
          <option value="">Modalidade (igual à prova)</option>
          {MODALIDADES.map((m) => <option key={m.valor} value={m.valor}>{m.label}</option>)}
        </select>
        <select value={efeitoLinhas} onChange={(e) => setEfeitoLinhas(e.target.value as EfeitoLinhasFora | '')} className={inputSm}>
          <option value="">Fora das linhas (igual à prova)</option>
          {EFEITOS_LINHAS.map((x) => <option key={x.valor} value={x.valor}>{x.label}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-4 gap-2">
        <input value={linhasMin} onChange={(e) => setLinhasMin(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Lin. mín." className={inputSm} />
        <input value={linhasMax} onChange={(e) => setLinhasMax(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Lin. máx." className={inputSm} />
        <input value={notaMaxima} onChange={(e) => setNotaMaxima(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="Vale" className={inputSm} />
        <input value={notaMinima} onChange={(e) => setNotaMinima(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="Mínimo" className={inputSm} />
      </div>
      <input value={disciplinas} onChange={(e) => setDisciplinas(e.target.value)} placeholder="Assuntos, separados por vírgula" className={inputSm} />
      <input value={orientacao} onChange={(e) => setOrientacao(e.target.value)} placeholder="O que o edital diz sobre este item (opcional)" className={inputSm} />
    </CaixaForm>
  );
}

type CreateItemPayload = Parameters<typeof createItemDiscursiva>[0];

function AbaItens({ faseId, itens, onMudou }: { faseId: string; itens: ItemDiscursiva[]; onMudou: () => void }) {
  const f = useFormLista<ItemDiscursiva>();
  return (
    <div className="space-y-2">
      <CabecalhoLista texto={itens.length === 0 ? 'Só para provas com mais de um texto (ex.: 2 questões + 1 redação). Campos vazios seguem as Regras.' : `${itens.length} item(ns) na prova`} aberto={f.aberto} onAdicionar={f.abrirNovo} />
      {f.aberto && (
        <FormItem key={f.editando?.id || 'novo'} inicial={f.editando} salvando={f.salvando} onCancelar={f.fechar} onSalvar={(v) => executar(f, () => (f.editando ? updateItemDiscursiva(f.editando.id, v) : createItemDiscursiva({ fase_id: faseId, ...v })), onMudou)} />
      )}
      <ul className="divide-y divide-outline-variant/15">
        {itens.map((i) => (
          <li key={i.id} className="py-2 flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <p className="text-sm text-on-surface font-medium">{i.titulo}</p>
              <div className="flex flex-wrap gap-1 mt-0.5">
                {i.modalidade && <span className={chip}>{MODALIDADES.find((m) => m.valor === i.modalidade)?.label}</span>}
                {(i.linhas_min != null || i.linhas_max != null) && <span className={chip}>{i.linhas_min ?? '—'}–{i.linhas_max ?? '—'} linhas</span>}
                {i.nota_maxima != null && <span className={chip}>vale {i.nota_maxima}{i.nota_minima != null ? ` · mín. ${i.nota_minima}` : ''}</span>}
                {i.item_edital && <span className={chip}>item {i.item_edital}</span>}
              </div>
              {i.disciplinas && i.disciplinas.length > 0 && <p className="text-xs text-on-surface-variant mt-0.5 truncate">{i.disciplinas.join(', ')}</p>}
            </div>
            <AcoesLinha onEditar={() => f.abrirEdicao(i)} onExcluir={async () => { if (confirm(`Excluir o item "${i.titulo}"? Critérios, regras e guia ligados só a ele também saem; os temas continuam, sem item.`)) { await deleteItemDiscursiva(i.id); onMudou(); } }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const LABEL_CAMPO: Record<string, string> = {
  modalidade: 'Modalidade', tipo_texto: 'Tipo de texto', estrutura_exigida: 'Estrutura exigida', linhas_min: 'Linhas mínimas', linhas_max: 'Linhas máximas',
  efeito_linhas_fora: 'Fora do limite de linhas', penalidade_linhas_texto: 'Desconto por linhas', linhas_definidas_no_caderno: 'Linhas só no caderno',
  nota_maxima: 'Nota máxima', nota_minima: 'Nota mínima', nota_minima_tipo: 'Nota mínima em', barreira_posicao_max: 'Barreira (posição)', barreira_texto: 'Como funciona a barreira',
  duracao_minutos: 'Duração (min)', tempo_compartilhado: 'Tempo dividido com a objetiva', manuscrita: 'Manuscrita', instrumento: 'Instrumento', rascunho_conta: 'Rascunho conta',
  peso_nota_final_texto: 'Peso na nota final', recurso_texto: 'Recurso', formula_nota: 'Cálculo da nota', formula_texto: 'Fórmula do edital', desconto_por_erro: 'Desconto por erro',
};

function mostrar(v: unknown): string {
  if (v == null) return '—';
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function descreverProposta(p: PropostaImportacao): { titulo: string; detalhe: string } {
  if (p.tipo === 'config') return { titulo: LABEL_CAMPO[p.campo || ''] || p.campo || '', detalhe: p.situacao === 'divergente' ? `Sistema: ${mostrar(p.atual)} → Edital: ${mostrar(p.novo)}` : mostrar(p.novo) };
  if (p.tipo === 'item') { const i = p.novo as ItemExtraidoEdital; return { titulo: `Item: ${i.titulo}`, detalhe: [i.modalidade, i.linhas_max != null ? `${i.linhas_min ?? '—'}–${i.linhas_max} linhas` : null, i.nota_maxima != null ? `vale ${i.nota_maxima}` : null, i.disciplinas?.length ? i.disciplinas.join(', ') : null].filter(Boolean).join(' · ') }; }
  if (p.tipo === 'criterio') {
    if (p.situacao === 'so_no_sistema') return { titulo: `Critério: ${mostrar(p.atual)}`, detalhe: 'Cadastrado, mas não achei no edital. Marque para excluir.' };
    const c = p.novo as CriterioExtraidoEdital;
    return { titulo: `Critério: ${c.nome}`, detalhe: p.situacao === 'divergente' ? `Peso no sistema: ${mostrar(p.atual)} → no edital: ${c.peso}` : [c.descricao, c.peso != null ? `peso ${c.peso}` : 'sem peso no edital', c.item_titulo ? `só para ${c.item_titulo}` : null].filter(Boolean).join(' · ') };
  }
  if (p.tipo === 'zerador') {
    if (p.situacao === 'so_no_sistema') return { titulo: `Regra de nota zero: ${mostrar(p.atual)}`, detalhe: 'Cadastrada, mas não achei no edital. Marque para excluir.' };
    const z = p.novo as ZeradorExtraidoEdital;
    return { titulo: `Nota zero/desconto: ${z.descricao}`, detalhe: `${z.efeito}${z.verificavel_por_ia ? ' · IA verifica' : ' · IA não verifica'}` };
  }
  if (p.tipo === 'eixos') return { titulo: 'Eixos temáticos novos', detalhe: (p.novo as string[]).join('; ') };
  if (p.tipo === 'regras_dia') return { titulo: 'Regras do dia da prova (vão para Locais de Prova)', detalhe: String(p.novo).slice(0, 220) + (String(p.novo).length > 220 ? '…' : '') };
  const r = p.novo as RegraAdicionalExtraida;
  return { titulo: `Regra adicional: ${r.titulo}`, detalhe: r.conteudo || '' };
}

/** Ler o edital (24/set/2026): cola ou sobe o edital em .md/.txt, a IA
 *  extrai as regras da discursiva DESTE cargo e compara com o
 *  cadastrado. O usuário marca o que aplicar — nada muda sozinho. */
function AbaImportar({ faseId, itens, onAplicado }: { faseId: string; itens: ItemDiscursiva[]; onAplicado: () => void }) {
  const [texto, setTexto] = useState('');
  const [analisando, setAnalisando] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [resultado, setResultado] = useState<{ observacao: string | null; propostas: PropostaImportacao[]; referencias: Record<string, string>; trecho: string | null; formulaNaoSuportada: boolean; encontrou: boolean } | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [mensagem, setMensagem] = useState<string | null>(null);

  async function lerArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    if (!/\.(md|txt|markdown)$/i.test(arquivo.name)) { alert('Envie o edital em .md ou .txt. Se tiver só o PDF, converta para texto ou cole a parte da discursiva.'); return; }
    setTexto(await arquivo.text());
  }

  async function analisar() {
    setAnalisando(true);
    setResultado(null);
    setMensagem(null);
    try {
      const resp = await fetch('/api/estudo/importar-regras-edital', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ faseId, texto }) });
      const json = await resp.json();
      if (!json.ok) { setMensagem(json.motivo || 'Não deu pra analisar agora.'); return; }
      setResultado(json);
      // Registra a sincronização (hub da fase mostra "Última sincronização do edital").
      // Só atualiza config existente — criar config aqui ligaria a correção com regras vazias.
      if (await getDiscursivaConfig(faseId)) await salvarDiscursivaConfig(faseId, { edital_lido_em: new Date().toISOString() });
      setMarcadas(new Set((json.propostas as PropostaImportacao[]).filter((p) => p.situacao !== 'so_no_sistema').map((p) => p.id)));
    } catch (err) {
      console.error('Erro analisando edital:', err);
      setMensagem('Não deu pra conectar agora.');
    } finally {
      setAnalisando(false);
    }
  }

  async function aplicar() {
    if (!resultado) return;
    setAplicando(true);
    try {
      const escolhidas = resultado.propostas.filter((p) => marcadas.has(p.id));
      // 1) itens primeiro, pra ligar critérios a eles
      const mapaItens = new Map(itens.map((i) => [i.titulo.toLowerCase(), i.id]));
      for (const p of escolhidas.filter((x) => x.tipo === 'item')) {
        const i = p.novo as ItemExtraidoEdital;
        const id = await createItemDiscursiva({ fase_id: faseId, titulo: i.titulo, modalidade: i.modalidade, linhas_min: i.linhas_min, linhas_max: i.linhas_max, nota_maxima: i.nota_maxima, nota_minima: i.nota_minima, disciplinas: i.disciplinas || [], orientacao: i.orientacao, item_edital: i.item_edital });
        mapaItens.set(i.titulo.toLowerCase(), id);
      }
      // 2) config (um único salvamento)
      const cfg: Record<string, unknown> = {};
      const refs: Record<string, string> = {};
      for (const p of escolhidas.filter((x) => x.tipo === 'config' && x.campo)) {
        cfg[p.campo!] = p.novo;
        if (p.item_edital) refs[p.campo!] = p.item_edital;
      }
      if (Object.keys(cfg).length > 0) {
        const atual = await getDiscursivaConfig(faseId);
        await salvarDiscursivaConfig(faseId, { ...cfg, edital_lido_em: new Date().toISOString(), referencias_edital: { ...(atual?.referencias_edital || {}), ...refs }, ...(resultado.trecho && !atual?.trecho_edital ? { trecho_edital: resultado.trecho } : {}) });
      }
      // 3) critérios
      for (const p of escolhidas.filter((x) => x.tipo === 'criterio')) {
        if (p.situacao === 'so_no_sistema' && p.alvo_id) { await deleteCriterioAvaliacao(p.alvo_id); continue; }
        const c = p.novo as CriterioExtraidoEdital;
        if (p.situacao === 'divergente' && p.alvo_id) { await updateCriterioAvaliacao(p.alvo_id, { peso_pontos: c.peso, peso_origem: 'edital' }); continue; }
        await createCriterioAvaliacao({ fase_id: faseId, nome: c.nome, descricao: c.descricao, peso_pontos: c.peso, peso_origem: c.peso != null ? 'edital' : 'nao_informado', grupo: c.grupo, item_edital: c.item_edital, item_id: c.item_titulo ? mapaItens.get(c.item_titulo.toLowerCase()) || null : null });
      }
      // 4) zeradores
      for (const p of escolhidas.filter((x) => x.tipo === 'zerador')) {
        if (p.situacao === 'so_no_sistema' && p.alvo_id) { await deleteZeradorDiscursiva(p.alvo_id); continue; }
        const z = p.novo as ZeradorExtraidoEdital;
        await createZeradorDiscursiva({ fase_id: faseId, descricao: z.descricao, efeito: z.efeito, verificavel_por_ia: z.verificavel_por_ia, item_edital: z.item_edital });
      }
      // 5) eixos e regras adicionais
      const eixos = escolhidas.find((x) => x.tipo === 'eixos');
      if (eixos) {
        const crono = await getCronogramaTemas(faseId);
        await salvarCronogramaTemas(faseId, { temas_edital: [...(crono?.temas_edital || []), ...(eixos.novo as string[])] });
      }
      for (const p of escolhidas.filter((x) => x.tipo === 'regra_adicional')) {
        const r = p.novo as RegraAdicionalExtraida;
        await createGuiaDiscursiva({ fase_id: faseId, tipo: 'regra_adicional', titulo: r.titulo, conteudo: [r.conteudo, r.item_edital ? `(item ${r.item_edital})` : null].filter(Boolean).join(' ') || null });
      }
      const regrasDia = escolhidas.find((x) => x.tipo === 'regras_dia');
      if (regrasDia) await salvarLocalProva(faseId, { regras_dia: String(regrasDia.novo) });
      setMensagem(`${escolhidas.length} alteração(ões) aplicada(s). Confira nas outras abas.`);
      setResultado(null);
      onAplicado();
    } catch (err) {
      console.error('Erro aplicando regras do edital:', err);
      setMensagem('Parte das alterações pode não ter sido salva. Confira as abas e tente de novo.');
    } finally {
      setAplicando(false);
    }
  }

  const grupos: { titulo: string; filtro: (p: PropostaImportacao) => boolean; cor: string }[] = [
    { titulo: 'Novas no edital', filtro: (p) => p.situacao === 'novo', cor: 'border-l-secondary' },
    { titulo: 'Diferentes do que está cadastrado', filtro: (p) => p.situacao === 'divergente', cor: 'border-l-tertiary' },
    { titulo: 'Só no sistema (não achei no edital)', filtro: (p) => p.situacao === 'so_no_sistema', cor: 'border-l-error' },
  ];

  return (
    <div className="space-y-3">
      <p className="text-xs text-on-surface-variant">Cole o edital (ou só a parte da prova discursiva) ou envie o arquivo em Markdown/texto. A IA lê as regras do seu cargo, compara com o que está cadastrado e mostra o que é novo, o que está diferente e o que só existe no sistema. Você marca o que aplicar — nada muda sozinho.</p>
      <label className="flex items-center gap-2 text-xs font-bold text-secondary cursor-pointer w-fit">
        <span className="material-symbols-outlined text-sm">attach_file</span> Enviar arquivo .md ou .txt
        <input type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" className="hidden" onChange={(e) => lerArquivo(e.target.files?.[0])} />
      </label>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={6} placeholder="Cole aqui o texto do edital..." className={`${inputCls} resize-y font-mono text-xs`} />
      {texto && <p className="text-[11px] text-outline">{texto.length.toLocaleString('pt-BR')} caracteres{texto.length > 400000 ? ' — só os primeiros 400 mil serão lidos; se puder, cole só a parte da discursiva' : ''}</p>}
      <div className="flex justify-end">
        <button type="button" onClick={analisar} disabled={analisando || texto.trim().length < 200} className="px-4 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-50 flex items-center gap-1">
        <span className="material-symbols-outlined text-sm">auto_awesome</span> {analisando ? 'Lendo o edital...' : 'Analisar Edital'}
      </button>
      </div>
      {mensagem && <p className="text-xs bg-surface-container-low p-2.5 rounded-lg text-on-surface">{mensagem}</p>}

      {resultado && (
        <div className="space-y-3">
          {resultado.observacao && <p className="text-xs text-on-surface-variant bg-surface-container-low p-2.5 rounded-lg"><strong>Resumo da IA:</strong> {resultado.observacao}</p>}
          {resultado.formulaNaoSuportada && <p className="text-xs bg-tertiary-fixed/30 p-2.5 rounded-lg text-on-surface">Este edital usa uma fórmula de nota que o sistema ainda não calcula sozinho. Ela fica registrada e a IA considera, mas a nota exibida será a soma dos critérios como referência.</p>}
          {resultado.propostas.length === 0 && <p className="text-xs text-secondary font-bold">Tudo o que o edital define já está cadastrado igual.</p>}
          {grupos.map((g) => {
            const lista = resultado.propostas.filter(g.filtro);
            if (lista.length === 0) return null;
            return (
              <div key={g.titulo} className="space-y-1.5">
                <span className="text-[11px] uppercase font-bold text-outline">{g.titulo} ({lista.length})</span>
                {lista.map((p) => {
                  const d = descreverProposta(p);
                  return (
                    <label key={p.id} className={`flex items-start gap-2 bg-surface-container-low p-2.5 rounded-lg border-l-4 ${g.cor} cursor-pointer`}>
                      <input type="checkbox" className="w-4 h-4 mt-0.5 shrink-0" checked={marcadas.has(p.id)} onChange={(e) => setMarcadas((atual) => { const n = new Set(atual); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} />
                      <span className="text-xs">
                        <span className="font-bold text-on-surface block">{d.titulo}{p.item_edital ? <span className="font-normal text-outline"> · item {p.item_edital}</span> : null}</span>
                        <span className="text-on-surface-variant">{d.detalhe}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            );
          })}
          {resultado.propostas.length > 0 && (
            <button type="button" onClick={aplicar} disabled={aplicando || marcadas.size === 0} className="ml-auto block w-fit px-4 py-1.5 rounded-full bg-secondary text-on-secondary text-xs font-bold disabled:opacity-50">
              {aplicando ? 'Aplicando...' : `Aplicar ${marcadas.size} alteração(ões)`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
