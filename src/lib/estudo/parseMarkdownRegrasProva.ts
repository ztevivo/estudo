/** Importação das REGRAS DA PROVA a partir de Markdown — pedido por
 *  o dono em 02/out/2026: o edital vem em PDF, ele converte por fora
 *  (Gemini) num Markdown no formato combinado e cola aqui. O parser é
 *  propositalmente TOLERANTE: chaves com/sem acento, maiúsculas,
 *  negrito do Markdown, números com vírgula, "50%" / "50 pontos" /
 *  "4 acertos", lista com "-", "*" ou "a)", e até uma tabela Markdown
 *  (Disciplina | Questões | Pontos ...) no lugar das seções "##".
 *
 *  Puro (sem Supabase) — dá pra testar com `npx tsx`. */

import type {
  FormatoQuestoesFase, FormulaNotaFinal, ModalidadeDiscursiva, EfeitoLinhasFora,
  EfeitoZerador, GrupoCriterio, FormulaNota, TipoGuiaDiscursiva,
} from '@/types/estudo';

// ============================================================
// Tipos de saída
// ============================================================

export type ProvaImportada = {
  formato_questoes: FormatoQuestoesFase | null;
  formula_nota_final: FormulaNotaFinal | null;
  /** Texto original da fórmula, como veio no MD. */
  formula_texto: string | null;
  peso_nota_objetiva: number | null;
  peso_nota_discursiva: number | null;
  minimo_objetiva_valor: number | null;
  minimo_objetiva_tipo: 'pontos' | 'percentual' | null;
  nota_minima_geral: number | null;
  /** null = não informado no MD (não mexe no valor atual da fase). */
  anulada_conta_acerto: boolean | null;
  /** Como a PO é composta: soma dos pontos das regras ou média
   *  ponderada delas (FCC: cada prova 0–10, PO = (1·CG + 2·CE)/3). */
  composicao_nota_objetiva: 'soma' | 'media_ponderada' | null;
  criterios_desempate: string[];
};

export type RegraImportada = {
  nome: string;
  /** Disciplinas (ou nomes de BLOCO) que a regra cobre. Vazio = usa o
   *  próprio nome da regra. */
  disciplinas: string[];
  questoes: number | null;
  pontos_por_acerto: number | null;
  desconto_por_erro: number | null;
  peso: number | null;
  minimo_acertos: number | null;
  minimo_percentual: number | null;
  minimo_pontos: number | null;
  observacao: string | null;
  /** questoes × pontos_por_acerto (null se faltar algum dos dois). */
  total_pontos: number | null;
};

export type CriterioDiscursivaImportado = {
  nome: string;
  pontos: number | null;
  /** Percentual da nota, se o MD trouxe (ex.: "80%"). */
  percentual: number | null;
  grupo: GrupoCriterio | null;
};

export type ZeradorImportado = { descricao: string; efeito: EfeitoZerador };

/** Item do guia da discursiva (estudo_fase_discursiva_guia) — 02/out/2026. */
export type GuiaImportado = { tipo: TipoGuiaDiscursiva; titulo: string; conteudo: string | null };

export type DiscursivaImportada = {
  modalidade: ModalidadeDiscursiva | null;
  tipo_texto: string | null;
  quantidade_textos: number | null;
  nota_maxima: number | null;
  nota_minima: number | null;
  nota_minima_tipo: 'pontos' | 'percentual' | null;
  linhas_min: number | null;
  linhas_max: number | null;
  efeito_linhas_fora: EfeitoLinhasFora | null;
  /** Texto original da regra de linhas fora do limite. */
  linhas_fora_texto: string | null;
  duracao_minutos: number | null;
  barreira_texto: string | null;
  formula_nota: FormulaNota | null;
  formula_texto: string | null;
  desconto_por_erro: number | null;
  peso_nota_final_texto: string | null;
  observacao: string | null;
  criterios: CriterioDiscursivaImportado[];
  zeradores: ZeradorImportado[];
  // ---- Contexto da IA de redação (02/out/2026) ----
  /** Eixos/assuntos que o edital diz que a discursiva cobra → cronograma de temas (temas_edital). */
  eixos: string[];
  /** Estrutura exigida (ex.: introdução, desenvolvimento, conclusão) → config.estrutura_exigida. */
  estrutura: string[];
  /** Disciplinas cobradas no item da discursiva → estudo_fase_discursiva_item.disciplinas. */
  disciplinas_cobradas: string[];
  orientacao_item: string | null;
  titulo_item: string | null;
  /** Orientações da banca, regras adicionais, orientações de estrutura e repertório. */
  guia: GuiaImportado[];
  instrumento: string | null;
  manuscrita: boolean | null;
  rascunho_conta: boolean | null;
  tempo_compartilhado: boolean | null;
};

export type RegrasProvaImportadas = {
  prova: ProvaImportada;
  regras: RegraImportada[];
  discursiva: DiscursivaImportada | null;
  avisos: string[];
};

// ============================================================
// Helpers de texto/número
// ============================================================

/** minúsculas, sem acento, só letras/números separados por 1 espaço. */
export function normalizarTexto(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();
}

/** Primeiro número do texto: "2,0" → 2, "1.000,5" → 1000.5, "50%" → 50. */
export function parseNumeroBR(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = s.match(/-?\d+(?:[.,]\d+)*/);
  if (!m) return null;
  let t = m[0];
  if (t.includes('.') && t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (t.includes(',')) t = t.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function todosNumeros(s: string): number[] {
  return (s.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => Number(x.replace(',', '.'))).filter((n) => Number.isFinite(n));
}

function arred(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function ehNegativo(v: string): boolean {
  const n = normalizarTexto(v);
  return /^(nao|n|no|false|nenhum|nenhuma|sem|nao ha|inexistente|nao se aplica|0)\b/.test(n) && !/^nao (informado|consta)/.test(n);
}

function ehVazioOuNaoInformado(v: string): boolean {
  const n = normalizarTexto(v);
  return !n || /^(nao informado|nao consta|nao especificado|n a|na|indefinido|)$/.test(n) || n === '' || /^[-–—?]+$/.test(v.trim());
}

function limparMarkdown(s: string): string {
  return s.replace(/\*\*|__/g, '').replace(/`/g, '').trim();
}

// ============================================================
// Interpretação de valores
// ============================================================

type Minimo = { tipo: 'percentual' | 'acertos' | 'pontos'; valor: number } | null;

function parseMinimo(v: string, avisos: string[], contexto: string): Minimo {
  if (ehVazioOuNaoInformado(v) || ehNegativo(v)) return null;
  const n = parseNumeroBR(v);
  if (n == null) return null;
  const t = normalizarTexto(v);
  if (v.includes('%') || /percent|por cento/.test(t)) return { tipo: 'percentual', valor: n };
  if (/acerto|questo|questao|itens|item/.test(t)) return { tipo: 'acertos', valor: n };
  if (/ponto|pts|pt\b/.test(t)) return { tipo: 'pontos', valor: n };
  avisos.push(`${contexto}: mínimo "${v}" sem unidade — interpretei como pontos. Use "50%", "4 acertos" ou "8 pontos" pra deixar claro.`);
  return { tipo: 'pontos', valor: n };
}

function parseFormato(v: string): FormatoQuestoesFase | null {
  const t = normalizarTexto(v);
  if (/certo|errado|\bc e\b|\bc ou e\b|julgamento|cebraspe|cespe/.test(t)) return 'certo_errado';
  const faixa = t.match(/\ba (?:a|ate) ([de])\b/);
  if (faixa) return faixa[1] === 'e' ? 'multipla_a_e' : 'multipla_a_d';
  if (/\b(5|cinco) (alternativas|opcoes|opções)/.test(t) || /\ba b c d e\b/.test(t)) return 'multipla_a_e';
  if (/\b(4|quatro) (alternativas|opcoes)/.test(t) || /\ba b c d\b/.test(t)) return 'multipla_a_d';
  if (/\ba e\b$/.test(t)) return 'multipla_a_e';
  if (/\ba d\b$/.test(t)) return 'multipla_a_d';
  if (/discursiv|dissertativ|redacao/.test(t)) return 'discursiva';
  return null;
}

type FormulaParse = { formula: FormulaNotaFinal | null; pesoPO: number | null; pesoPD: number | null };

function parseFormula(v: string): FormulaParse {
  const t = normalizarTexto(v);
  const temPO = /\bpo\b|\bnpo\b|objetiva/.test(t);
  const temPD = /\bpd\b|\bnpd\b|discursiva|redacao/.test(t);
  const up = v.toUpperCase().replace(/,/g, '.');
  const pesoAntes = (sig: string) => {
    const m = up.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*[*X×·.]?\\s*\\(?\\s*N?${sig}\\b`));
    return m ? Number(m[1]) : null;
  };
  const pesoDepois = (sig: string) => {
    const m = up.match(new RegExp(`\\bN?${sig}\\s*\\)?\\s*[*X×·]\\s*(\\d+(?:\\.\\d+)?)`));
    return m ? Number(m[1]) : null;
  };
  let pesoPO = pesoAntes('PO') ?? pesoDepois('PO');
  let pesoPD = pesoAntes('PD') ?? pesoDepois('PD');
  // "peso 2 na discursiva" / "peso 1 na objetiva"
  const pesoTxt = (palavra: string) => {
    const m = t.match(new RegExp(`peso (\\d+(?: \\d+)?) (?:na |para a |da )?(?:prova )?${palavra}`)) || t.match(new RegExp(`${palavra}\\w* (?:com )?peso (\\d+(?: \\d+)?)`));
    return m ? Number(m[1].replace(' ', '.')) : null;
  };
  pesoPO = pesoPO ?? pesoTxt('objetiva');
  pesoPD = pesoPD ?? pesoTxt('discursiva');

  if (temPO && temPD) {
    const ehMedia = /media|\//.test(t) || v.includes('/');
    return { formula: ehMedia ? 'media_objetiva_discursiva' : 'soma_objetiva_discursiva', pesoPO, pesoPD };
  }
  if (/soma/.test(t) || /pf po\b/.test(t) || /\bpf (?:=\s*)?po$/.test(t)) return { formula: 'soma_regras', pesoPO: null, pesoPD: null };
  if (/media ponderada|ponderad/.test(t)) return { formula: 'media_ponderada', pesoPO: null, pesoPD: null };
  if (/media/.test(t)) return { formula: 'media_ponderada', pesoPO: null, pesoPD: null };
  if (/\bnc\b.*\bne\b|certas.*erradas/.test(t)) return { formula: 'soma_regras', pesoPO: null, pesoPD: null };
  return { formula: null, pesoPO: null, pesoPD: null };
}

function parseSimNao(v: string): boolean | null {
  const t = normalizarTexto(v);
  if (!t || ehVazioOuNaoInformado(v)) return null;
  if (/^(nao|n|false|no)\b/.test(t) || /nao (conta|pontua|sera atribuid)/.test(t)) return false;
  if (/^(sim|s|true|yes)\b/.test(t) || /todos|conta|pontua|atribuid/.test(t)) return true;
  return null;
}

function parseModalidade(v: string): ModalidadeDiscursiva | null {
  const t = normalizarTexto(v);
  if (/estudo (de )?caso/.test(t)) return 'estudo_caso';
  if (/caso (concreto|pratico)|situacao problema/.test(t)) return 'caso_concreto';
  if (/\bpeca\b|pratico profissional/.test(t)) return 'peca';
  if (/redacao|dissertac|texto dissertativo/.test(t)) return 'redacao';
  if (/questo|questao|resposta/.test(t)) return 'questao_discursiva';
  return null;
}

function parseEfeitoLinhas(v: string): EfeitoLinhasFora | null {
  const t = normalizarTexto(v);
  if (!t || ehVazioOuNaoInformado(v)) return 'nao_informado';
  if (/zer|nota 0|eliminad/.test(t)) return 'zera';
  if (/descont|perde|penaliz|deduz|reduc/.test(t)) return 'desconta';
  if (/desconsider|ignorad|nao (serao|sera) (corrigid|considerad|avaliad)|sem efeito|nenhum efeito/.test(t)) return 'sem_efeito';
  return null;
}

function parseEfeitoZerador(v: string): EfeitoZerador {
  const t = normalizarTexto(v);
  if (/elimina/.test(t)) return 'elimina';
  if (/descont|perde .*ponto|deduz/.test(t)) return 'desconta';
  return 'zera';
}

function parseLinhas(v: string): { min: number | null; max: number | null } {
  const t = normalizarTexto(v);
  const nums = todosNumeros(t);
  if (nums.length >= 2) return { min: Math.min(nums[0], nums[1]), max: Math.max(nums[0], nums[1]) };
  if (nums.length === 1) {
    if (/maxim|ate\b|no max/.test(t)) return { min: null, max: nums[0] };
    if (/minim|pelo menos/.test(t)) return { min: nums[0], max: null };
    return { min: null, max: nums[0] };
  }
  return { min: null, max: null };
}

function parseDuracao(v: string): number | null {
  const t = normalizarTexto(v);
  const h = t.match(/(\d+(?: \d+)?)\s*(?:h\b|hora|horas|h(?=\d))/);
  const m = t.match(/(\d+)\s*(?:min|minutos?)\b/);
  const hm = t.match(/(\d+)\s*h\s*(\d{1,2})\b/);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  let total = 0;
  let achou = false;
  if (h) { total += Number(h[1].replace(' ', '.')) * 60; achou = true; }
  if (m) { total += Number(m[1]); achou = true; }
  if (achou) return Math.round(total);
  const n = parseNumeroBR(v);
  return n != null ? Math.round(n) : null;
}

function parseCriterio(item: string): CriterioDiscursivaImportado {
  const txt = limparMarkdown(item);
  // Pontos explícitos ("24 pontos", "24 pts", "valendo 24") — pega o último.
  const ptsAll = Array.from(txt.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:\([^)]*\)\s*)?(?:pontos?|pts?\.?)(?![a-z])/gi));
  const pctMatch = txt.match(/(\d+(?:[.,]\d+)?)\s*%/);
  let pontos: number | null = ptsAll.length ? Number(ptsAll[ptsAll.length - 1][1].replace(',', '.')) : null;
  const percentual = pctMatch ? Number(pctMatch[1].replace(',', '.')) : null;
  let nome = txt;
  // Corta o nome no primeiro separador seguido de número/peso.
  // 1º tenta o ÚLTIMO separador cujo resto é só a pontuação ("— 1,5 pontos"),
  // pra não cortar nomes com travessão no meio ("Gramatical — Crase (−0,15 por desvio) — 1,5 pontos").
  let corte = -1;
  const seps = Array.from(txt.matchAll(/\s+[—–-]\s+/g));
  for (let i = seps.length - 1; i >= 0; i--) {
    const resto = txt.slice((seps[i].index ?? 0) + seps[i][0].length);
    if (/^(?:peso|valor|valendo|ate)?\s*:?\s*\d+(?:[.,]\d+)?\s*(?:pontos?|pts?\.?)?(?:\s*\([^)]*\))?\s*[.;]?$/i.test(resto)) { corte = seps[i].index ?? -1; break; }
  }
  if (corte < 0) corte = txt.search(/\s+[—–-]\s+(?=[^—–-]*\d)|\s*:\s*(?=[^:]*\d)|\s*\((?=[^)]*\d[^)]*\)\s*$)|\s*[—–-]?\s*(?:peso|valor|valendo|ate)\s*:?\s*\d/i);
  if (corte > 2) nome = txt.slice(0, corte).trim();
  if (pontos == null && percentual == null) {
    const fim = txt.match(/[—–:\-(]\s*(\d+(?:[.,]\d+)?)\s*\)?\s*$/);
    if (fim) pontos = Number(fim[1].replace(',', '.'));
  }
  nome = nome.replace(/^[a-z]\)\s+/i, '').replace(/[;,.]\s*(e)?$/i, '').trim();
  const n = normalizarTexto(nome);
  const grupo: GrupoCriterio = /expressao|escrita|linguistic|gramat|lingua portuguesa|norma culta|ortografi|coesao|coerencia|redacao|aspectos formais|estrutura textual|linguagem|norma padrao|vocabular|morfossintax|gramatical/.test(n) && !/conhecimento tecnico|dominio do conteudo|dominio do conhecimento/.test(n) ? 'expressao' : 'conteudo';
  return { nome, pontos, percentual, grupo };
}

// ============================================================
// Classificação de chaves
// ============================================================

type ChaveProva = 'formato' | 'formula' | 'composicao' | 'minimo_objetiva' | 'nota_minima_geral' | 'anulada' | 'desempate' | 'peso_po' | 'peso_pd'
  | 'pontos_padrao' | 'desconto_padrao' | 'total_questoes' | 'pontuacao_total' | 'banca' | 'duracao_objetiva';
type ChaveRegra = 'disciplinas' | 'questoes' | 'pontos' | 'desconto' | 'peso' | 'minimo' | 'observacao' | 'total' | 'bloco';
type ChaveDisc = 'modalidade' | 'tipo_texto' | 'quantidade' | 'nota_maxima' | 'nota_minima' | 'linhas' | 'linhas_min' | 'linhas_max' | 'linhas_fora'
  | 'criterios' | 'zeradores' | 'barreira' | 'duracao' | 'formula' | 'desconto' | 'peso' | 'observacao'
  | 'eixos' | 'estrutura' | 'disciplinas_cobradas' | 'orientacao_item' | 'titulo_item'
  | 'guia_orientacao_banca' | 'guia_regra_adicional' | 'guia_estrutura' | 'guia_repertorio'
  | 'instrumento' | 'manuscrita' | 'rascunho_conta' | 'tempo_compartilhado';

/** Chaves da discursiva que viram item do guia, e o tipo correspondente. */
const GUIA_POR_CHAVE: Partial<Record<ChaveDisc, TipoGuiaDiscursiva>> = {
  guia_orientacao_banca: 'orientacao_banca', guia_regra_adicional: 'regra_adicional', guia_estrutura: 'estrutura', guia_repertorio: 'repertorio',
};
/** Chaves da discursiva que aceitam lista ("- " em linhas seguintes). */
const CHAVES_DISC_LISTA: ChaveDisc[] = ['criterios', 'zeradores', 'observacao', 'barreira', 'eixos', 'estrutura', 'disciplinas_cobradas', 'orientacao_item',
  'guia_orientacao_banca', 'guia_regra_adicional', 'guia_estrutura', 'guia_repertorio'];

function chaveProva(k: string): ChaveProva | null {
  if (/^(formato|tipo de questao|tipo das questoes|tipo de prova|estilo|modelo das questoes)/.test(k)) return 'formato';
  if (/^(composicao|nota|calculo) (da |de )?(nota (da |de )?)?(prova )?objetiva$|^po\b|^nota da po$/.test(k)) return 'composicao';
  if (/^formula|^nota final$|^calculo da nota|^pontuacao final|^pf\b/.test(k)) return 'formula';
  if (/minim\w* (da |na |de )?(prova )?objetiva|nota minima (da |na )?(prova )?objetiva|corte (da |na )?objetiva/.test(k)) return 'minimo_objetiva';
  if (/(nota )?minim\w* (geral|final|global|total)|nota de corte geral|nota minima$/.test(k)) return 'nota_minima_geral';
  if (/anulad/.test(k)) return 'anulada';
  if (/desempate/.test(k)) return 'desempate';
  if (/peso (da |na |de )?(prova )?objetiva|peso po\b|peso da po/.test(k)) return 'peso_po';
  if (/peso (da |na |de )?(prova )?discursiva|peso pd\b|peso da pd/.test(k)) return 'peso_pd';
  if (/^(pontos por acerto|valor (de cada |da )?questao|peso das questoes|pontos por questao|pontuacao por questao)/.test(k)) return 'pontos_padrao';
  if (/^(desconto|penalidade|pontos descontados)/.test(k)) return 'desconto_padrao';
  if (/^(total de questoes|numero de questoes|quantidade de questoes|questoes)$/.test(k)) return 'total_questoes';
  if (/^(pontuacao (maxima|total)|total de pontos|nota maxima)/.test(k)) return 'pontuacao_total';
  if (/^banca/.test(k)) return 'banca';
  if (/^(duracao|tempo)/.test(k)) return 'duracao_objetiva';
  return null;
}

function chaveRegra(k: string): ChaveRegra | null {
  if (/^(disciplina|disciplinas|materia|materias|conteudo|conteudos|abrange)/.test(k)) return 'disciplinas';
  if (/^bloco|^grupo/.test(k)) return 'bloco';
  if (/^(questoes|numero de questoes|quantidade de questoes|qtd|qtde|n de questoes|no de questoes|total de questoes|itens|quantidade)/.test(k)) return 'questoes';
  if (/^(pontos por acerto|peso das questoes|peso da questao|peso de cada questao|valor da questao|valor de cada questao|valor das questoes|valor por questao|pontos por questao|pontuacao por questao|pontos por item|valor do item|pontos$|valor$)/.test(k)) return 'pontos';
  if (/^(desconto|penalidade|pontos descontados|erro anula|desconto por erro)/.test(k)) return 'desconto';
  if (/^peso( da regra| na media| do bloco| da disciplina)?$/.test(k)) return 'peso';
  if (/^(minimo|nota minima|minimo exigido|nota de corte|corte|minimo de acertos|minimo de pontos|acertos minimos|pontuacao minima)/.test(k)) return 'minimo';
  if (/^(observ|obs|clausula|nota$|notas|regra)/.test(k)) return 'observacao';
  if (/^(total|pontuacao maxima|pontuacao total|total de pontos|maximo)/.test(k)) return 'total';
  return null;
}

function chaveDisc(k: string): ChaveDisc | null {
  // Contexto da IA de redação (02/out/2026) — antes das antigas, porque
  // "tempo compartilhado" cairia em "duracao" e "orientacoes de estrutura" em "estrutura".
  if (/^(eixos|eixos tematicos|temas do edital|temas da (redacao|discursiva)|assuntos da (redacao|discursiva)|assuntos cobrados)\b/.test(k)) return 'eixos';
  if (/^(orientacoes?|orientacao) (da|de|pela) banca|^orientacoes? gerais/.test(k)) return 'guia_orientacao_banca';
  if (/^(orientacoes?|orientacao) (de|da|sobre a?) ?estrutura/.test(k)) return 'guia_estrutura';
  if (/^(orientacoes?|orientacao) do item|^orientacao da questao|^comando do item/.test(k)) return 'orientacao_item';
  if (/^regras? adicion|^regras? extras?|^outras regras/.test(k)) return 'guia_regra_adicional';
  if (/^repertorio/.test(k)) return 'guia_repertorio';
  if (/^(estrutura|estrutura exigida|estrutura do texto|partes do texto)$/.test(k)) return 'estrutura';
  if (/^disciplinas?( cobradas?| exigidas?| da discursiva| do item)?$|^materias cobradas/.test(k)) return 'disciplinas_cobradas';
  if (/^(item|titulo do item|nome do item)$/.test(k)) return 'titulo_item';
  if (/^(instrumento|caneta|instrumento de escrita)/.test(k)) return 'instrumento';
  if (/^(prova )?manuscrit/.test(k)) return 'manuscrita';
  if (/^rascunho/.test(k)) return 'rascunho_conta';
  if (/^tempo compartilhado|^duracao compartilhada|^mesmo tempo da objetiva/.test(k)) return 'tempo_compartilhado';
  if (/^(modalidade|tipo de prova|formato|tipo$)/.test(k)) return 'modalidade';
  if (/^(tipo de texto|genero|tipologia)/.test(k)) return 'tipo_texto';
  if (/^(quantidade|numero de textos|numero de questoes|qtd|textos|questoes)/.test(k)) return 'quantidade';
  if (/^(nota maxima|pontuacao maxima|valor|escala|nota total|pontuacao total|maximo)/.test(k)) return 'nota_maxima';
  if (/^(nota minima|minimo|pontuacao minima|corte|nota de corte)/.test(k)) return 'nota_minima';
  if (/^(linhas fora|linhas excedentes|fora do limite|excesso de linhas|extrapolar|ultrapassar|linhas alem|efeito)/.test(k)) return 'linhas_fora';
  if (/^(minimo de linhas|linhas minimas)/.test(k)) return 'linhas_min';
  if (/^(maximo de linhas|linhas maximas)/.test(k)) return 'linhas_max';
  if (/^(linhas|numero de linhas|extensao|tamanho)/.test(k)) return 'linhas';
  if (/^(criterio|criterios|avaliacao|correcao$|barema|aspectos avaliados|quesitos)/.test(k)) return 'criterios';
  if (/^(nota zero|zera|zeradores|sera atribuida nota zero|atribui nota zero|hipoteses de nota zero|eliminacao|motivos de zero)/.test(k)) return 'zeradores';
  if (/^(barreira|clausula de barreira|correcao (das|so|somente)|serao corrigidas|corrigidas)/.test(k)) return 'barreira';
  if (/^(duracao|tempo)/.test(k)) return 'duracao';
  if (/^(formula|calculo|nota da discursiva|nd\b|pd\b)/.test(k)) return 'formula';
  if (/^(desconto|penalidade|erros)/.test(k)) return 'desconto';
  if (/^peso/.test(k)) return 'peso';
  if (/^(observ|obs)/.test(k)) return 'observacao';
  return null;
}

// ============================================================
// Parser principal
// ============================================================

type Secao = 'prova' | 'regra' | 'discursiva' | 'ignorar';

type RegraBruta = {
  nome: string;
  disciplinas: string[];
  questoes: number | null;
  pontos: number | null;
  desconto: number | null;
  descontoAnula: boolean;
  peso: number | null;
  minimo: Minimo;
  observacao: string[];
  total: number | null;
};

function novaRegra(nome: string): RegraBruta {
  return { nome, disciplinas: [], questoes: null, pontos: null, desconto: null, descontoAnula: false, peso: null, minimo: null, observacao: [], total: null };
}

function novaDiscursiva(): DiscursivaImportada {
  return {
    modalidade: null, tipo_texto: null, quantidade_textos: null, nota_maxima: null, nota_minima: null, nota_minima_tipo: null,
    linhas_min: null, linhas_max: null, efeito_linhas_fora: null, linhas_fora_texto: null, duracao_minutos: null, barreira_texto: null,
    formula_nota: null, formula_texto: null, desconto_por_erro: null, peso_nota_final_texto: null, observacao: null, criterios: [], zeradores: [],
    eixos: [], estrutura: [], disciplinas_cobradas: [], orientacao_item: null, titulo_item: null, guia: [],
    instrumento: null, manuscrita: null, rascunho_conta: null, tempo_compartilhado: null,
  };
}

function ehTituloDiscursiva(n: string): boolean {
  return /^(prova )?(discursiva|redacao|dissertativa|estudo de caso|peca|questoes discursivas|prova escrita discursiva)/.test(n);
}

function ehTituloProva(n: string): boolean {
  return /^(prova|prova objetiva|objetiva|regras|regras da prova|configuracao|configuracao da prova|dados da prova|estrutura da prova|prova objetiva e discursiva|regras de aprovacao)$/.test(n)
    || /^prova objetiva\b/.test(n);
}

function separarLista(v: string): string[] {
  return v.split(/[;,|]|\s+\/\s+/).map((x) => limparMarkdown(x).replace(/\.$/, '').trim()).filter(Boolean);
}

function limparItem(s: string): string {
  return limparMarkdown(s).replace(/[;,.]\s*(e|ou)?$/i, '').trim();
}

/** Eixos na mesma linha: só ";" separa (eixo costuma ter vírgula —
 *  "Ética, cidadania e direitos humanos"). */
function separarPontoVirgula(v: string): string[] {
  return v.split(/;/).map(limparItem).filter(Boolean);
}

/** "introdução, desenvolvimento e conclusão" → 3 partes. */
function separarEstrutura(v: string): string[] {
  const partes = v.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
  if (partes.length > 1) {
    const ult = partes.pop()!;
    partes.push(...ult.split(/\s+e\s+/));
  }
  return partes.map(limparItem).filter(Boolean);
}

/** "Título: conteúdo" ou só texto → item do guia. */
function parseGuia(tipo: TipoGuiaDiscursiva, texto: string): GuiaImportado | null {
  const t = limparItem(texto);
  if (!t) return null;
  const m = t.match(/^([^:]{2,80}):\s+(.+)$/);
  if (m) return { tipo, titulo: m[1].trim(), conteudo: m[2].trim() };
  if (t.length <= 100) return { tipo, titulo: t, conteudo: null };
  const corte = t.slice(0, 80).replace(/\s+\S*$/, '');
  return { tipo, titulo: `${corte}…`, conteudo: t };
}

function unicos(lista: string[]): string[] {
  const vistos = new Set<string>();
  return lista.filter((x) => {
    const n = normalizarTexto(x);
    if (!n || vistos.has(n)) return false;
    vistos.add(n);
    return true;
  });
}

export function parseMarkdownRegrasProva(markdown: string): RegrasProvaImportadas {
  const avisos: string[] = [];
  const prova: ProvaImportada = {
    formato_questoes: null, formula_nota_final: null, formula_texto: null, peso_nota_objetiva: null, peso_nota_discursiva: null,
    minimo_objetiva_valor: null, minimo_objetiva_tipo: null, nota_minima_geral: null, anulada_conta_acerto: null, composicao_nota_objetiva: null, criterios_desempate: [],
  };
  const regras: RegraBruta[] = [];
  let discursiva: DiscursivaImportada | null = null;

  const padrao = { pontos: null as number | null, desconto: null as number | null, descontoAnula: false, totalQuestoes: null as number | null, pontuacaoTotal: null as number | null };

  let secao: Secao = 'prova';
  let regraAtual: RegraBruta | null = null;
  /** Lista em andamento (valor vazio após "Chave:"). */
  let listaAtual: { alvo: 'desempate' | 'disciplinas' | 'criterios' | 'zeradores' | 'observacao' | 'barreira'
    | 'eixos' | 'estrutura' | 'disciplinas_cobradas' | 'orientacao_item' | 'guia'; guia?: TipoGuiaDiscursiva } | null = null;
  /** Tabela Markdown em andamento. */
  let tabela: { colunas: (string | null)[] } | null = null;

  const linhas = markdown.replace(/\r\n?/g, '\n').split('\n');

  const fecharRegra = () => {
    if (regraAtual) regras.push(regraAtual);
    regraAtual = null;
  };

  const tratarItemLista = (texto: string) => {
    const item = limparMarkdown(texto);
    if (!item || !listaAtual) return;
    switch (listaAtual.alvo) {
      case 'desempate': prova.criterios_desempate.push(item.replace(/[;,.]\s*(e|ou)?$/i, '').trim()); break;
      case 'disciplinas': if (regraAtual) regraAtual.disciplinas.push(...separarLista(item)); break;
      case 'criterios': if (discursiva) discursiva.criterios.push(parseCriterio(item)); break;
      case 'zeradores': if (discursiva) discursiva.zeradores.push({ descricao: item.replace(/[;,.]\s*(e|ou)?$/i, '').trim(), efeito: parseEfeitoZerador(item) }); break;
      case 'observacao':
        if (secao === 'regra' && regraAtual) regraAtual.observacao.push(item);
        else if (discursiva) discursiva.observacao = discursiva.observacao ? `${discursiva.observacao}\n${item}` : item;
        break;
      case 'barreira': if (discursiva) discursiva.barreira_texto = discursiva.barreira_texto ? `${discursiva.barreira_texto}\n${item}` : item; break;
      case 'eixos': if (discursiva) { const x = limparItem(item); if (x) discursiva.eixos.push(x); } break;
      case 'estrutura': if (discursiva) discursiva.estrutura.push(...separarEstrutura(item)); break;
      // Cada linha "- " é UMA disciplina (nomes costumam ter vírgula: "DevOps, DevSecOps e ...").
      case 'disciplinas_cobradas': if (discursiva) { const x = limparItem(item); if (x) discursiva.disciplinas_cobradas.push(x); } break;
      case 'orientacao_item': if (discursiva) discursiva.orientacao_item = discursiva.orientacao_item ? `${discursiva.orientacao_item}\n${item}` : item; break;
      case 'guia': if (discursiva && listaAtual.guia) { const g = parseGuia(listaAtual.guia, item); if (g) discursiva.guia.push(g); } break;
    }
  };

  const aplicarProva = (k: ChaveProva, v: string): boolean => {
    switch (k) {
      case 'formato': {
        const f = parseFormato(v);
        if (f) prova.formato_questoes = f;
        else avisos.push(`Formato "${v}" não reconhecido — use Certo/Errado, A a E, A a D ou Discursiva.`);
        return true;
      }
      case 'formula': {
        const f = parseFormula(v);
        prova.formula_texto = v;
        if (f.formula) {
          prova.formula_nota_final = f.formula;
          if (f.pesoPO != null) prova.peso_nota_objetiva = f.pesoPO;
          if (f.pesoPD != null) prova.peso_nota_discursiva = f.pesoPD;
        } else avisos.push(`Fórmula da nota final "${v}" não reconhecida — mantive como texto; escolha manualmente na tela da prova.`);
        return true;
      }
      case 'minimo_objetiva': {
        const m = parseMinimo(v, avisos, 'Mínimo da objetiva');
        if (m) {
          if (m.tipo === 'acertos') avisos.push('Mínimo da objetiva em ACERTOS não é suportado no global — informe em % ou pontos (ou coloque o mínimo nas regras).');
          else { prova.minimo_objetiva_valor = m.valor; prova.minimo_objetiva_tipo = m.tipo; }
        }
        return true;
      }
      case 'nota_minima_geral': {
        if (!ehNegativo(v)) {
          const n = parseNumeroBR(v);
          if (n != null) {
            prova.nota_minima_geral = n;
            if (v.includes('%')) avisos.push(`Nota mínima geral "${v}" veio em %; o sistema guarda em pontos — gravei ${n}. Confira.`);
          }
        }
        return true;
      }
      case 'anulada': prova.anulada_conta_acerto = parseSimNao(v); return true;
      case 'composicao': {
        const t = normalizarTexto(v);
        if (/media/.test(t)) prova.composicao_nota_objetiva = 'media_ponderada';
        else if (/soma/.test(t)) prova.composicao_nota_objetiva = 'soma';
        else avisos.push(`Composição da objetiva "${v}" não reconhecida — use "soma dos pontos" ou "média ponderada das regras".`);
        return true;
      }
      case 'peso_po': prova.peso_nota_objetiva = parseNumeroBR(v); return true;
      case 'peso_pd': prova.peso_nota_discursiva = parseNumeroBR(v); return true;
      case 'pontos_padrao': padrao.pontos = parseNumeroBR(v); return true;
      case 'desconto_padrao':
        if (/anula/.test(normalizarTexto(v))) padrao.descontoAnula = true;
        else padrao.desconto = ehNegativo(v) ? 0 : parseNumeroBR(v);
        return true;
      case 'total_questoes': padrao.totalQuestoes = parseNumeroBR(v); return true;
      case 'pontuacao_total': padrao.pontuacaoTotal = parseNumeroBR(v); return true;
      case 'banca':
      case 'duracao_objetiva':
        return true;
      case 'desempate':
        separarLista(v).forEach((x) => prova.criterios_desempate.push(x));
        return true;
    }
  };

  const aplicarRegra = (r: RegraBruta, k: ChaveRegra, v: string) => {
    switch (k) {
      case 'disciplinas': r.disciplinas.push(...separarLista(v)); break;
      case 'bloco': r.disciplinas.push(...separarLista(v)); break;
      case 'questoes': r.questoes = parseNumeroBR(v); break;
      case 'pontos': r.pontos = parseNumeroBR(v); break;
      case 'desconto':
        if (/anula/.test(normalizarTexto(v))) r.descontoAnula = true;
        else r.desconto = ehNegativo(v) ? 0 : parseNumeroBR(v);
        break;
      case 'peso': r.peso = parseNumeroBR(v); break;
      case 'minimo': r.minimo = parseMinimo(v, avisos, `Regra "${r.nome}"`); break;
      case 'observacao': if (v.trim()) r.observacao.push(v.trim()); break;
      case 'total': r.total = parseNumeroBR(v); break;
    }
  };

  const aplicarDisc = (d: DiscursivaImportada, k: ChaveDisc, v: string) => {
    switch (k) {
      case 'modalidade': {
        const m = parseModalidade(v);
        if (m) d.modalidade = m;
        else avisos.push(`Modalidade da discursiva "${v}" não reconhecida — use redação, questão discursiva, caso concreto, peça ou estudo de caso.`);
        if (!d.tipo_texto && /dissertativ|narrativ|argumentativ|descritiv/.test(normalizarTexto(v))) d.tipo_texto = v;
        break;
      }
      case 'tipo_texto': d.tipo_texto = v; break;
      case 'quantidade': d.quantidade_textos = parseNumeroBR(v); break;
      case 'nota_maxima': {
        const nums = todosNumeros(v);
        // "0 a 30" → 30
        d.nota_maxima = nums.length ? Math.max(...nums) : null;
        break;
      }
      case 'nota_minima': {
        const m = parseMinimo(v, avisos, 'Nota mínima da discursiva');
        if (m) { d.nota_minima = m.valor; d.nota_minima_tipo = m.tipo === 'percentual' ? 'percentual' : 'pontos'; }
        break;
      }
      case 'linhas': { const l = parseLinhas(v); d.linhas_min = l.min ?? d.linhas_min; d.linhas_max = l.max ?? d.linhas_max; break; }
      case 'linhas_min': d.linhas_min = parseNumeroBR(v); break;
      case 'linhas_max': d.linhas_max = parseNumeroBR(v); break;
      case 'linhas_fora': {
        d.linhas_fora_texto = v;
        const e = parseEfeitoLinhas(v);
        if (e) d.efeito_linhas_fora = e;
        else { d.efeito_linhas_fora = 'nao_informado'; avisos.push(`Efeito de "linhas fora do limite" ("${v}") não reconhecido — guardei como texto.`); }
        break;
      }
      case 'barreira': d.barreira_texto = v; break;
      case 'duracao': d.duracao_minutos = parseDuracao(v); break;
      case 'formula': {
        d.formula_texto = v;
        const t = normalizarTexto(v);
        if (/\bnc\b|\bne\b|\btl\b|cebraspe/.test(t)) d.formula_nota = 'cebraspe_nc_ne';
        else if (/media/.test(t)) d.formula_nota = 'media_itens';
        else if (/soma/.test(t)) d.formula_nota = 'soma_criterios';
        else d.formula_nota = 'personalizada';
        break;
      }
      case 'desconto': d.desconto_por_erro = ehNegativo(v) ? 0 : parseNumeroBR(v); break;
      case 'peso': {
        d.peso_nota_final_texto = v;
        // Só vira peso numérico da PD quando parece peso ("2", "peso 2", "2x");
        // "40% da nota final" fica só como texto.
        const t = normalizarTexto(v);
        const parecePeso = !v.includes('%') && (/^\d+(?:[.,]\d+)?$/.test(v.trim()) || /peso \d|\d+(?: \d+)? ?x\b|\d+(?: \d+)? vezes/.test(t));
        const n = parecePeso ? parseNumeroBR(v) : null;
        if (n != null && prova.peso_nota_discursiva == null) prova.peso_nota_discursiva = n;
        break;
      }
      case 'observacao': d.observacao = d.observacao ? `${d.observacao}\n${v}` : v; break;
      case 'criterios': separarLista(v).forEach((x) => d.criterios.push(parseCriterio(x))); break;
      case 'zeradores': separarLista(v).forEach((x) => d.zeradores.push({ descricao: x, efeito: parseEfeitoZerador(x) })); break;
      case 'eixos': d.eixos.push(...separarPontoVirgula(v)); break;
      case 'estrutura': d.estrutura.push(...separarEstrutura(v)); break;
      // Na mesma linha: se houver ";", só ele separa; senão vírgula (lista simples).
      case 'disciplinas_cobradas': d.disciplinas_cobradas.push(...(v.includes(';') ? separarPontoVirgula(v) : separarLista(v))); break;
      case 'orientacao_item': d.orientacao_item = d.orientacao_item ? `${d.orientacao_item}\n${v}` : v; break;
      case 'titulo_item': d.titulo_item = limparItem(v) || null; break;
      case 'guia_orientacao_banca':
      case 'guia_regra_adicional':
      case 'guia_estrutura':
      case 'guia_repertorio': {
        const g = parseGuia(GUIA_POR_CHAVE[k]!, v);
        if (g) d.guia.push(g);
        break;
      }
      case 'instrumento': d.instrumento = limparItem(v) || null; break;
      case 'manuscrita':
      case 'rascunho_conta':
      case 'tempo_compartilhado': {
        const b = parseSimNao(v);
        if (b == null) avisos.push(`Discursiva: "${v}" não reconhecido como sim/não (${k === 'manuscrita' ? 'Manuscrita' : k === 'rascunho_conta' ? 'Rascunho conta' : 'Tempo compartilhado'}) — ignorei.`);
        else d[k] = b;
        break;
      }
    }
  };

  /** Lista aberta por uma chave da discursiva (valor vazio ou "## Título"). */
  const listaDisc = (c: ChaveDisc | null): typeof listaAtual => {
    if (!c || !CHAVES_DISC_LISTA.includes(c)) return null;
    const guia = GUIA_POR_CHAVE[c];
    if (guia) return { alvo: 'guia', guia };
    return { alvo: c as Exclude<NonNullable<typeof listaAtual>['alvo'], 'guia' | 'desempate' | 'disciplinas'> };
  };

  /** Chaves cujo valor vazio abre uma lista. */
  const alvoLista = (k: string): typeof listaAtual => {
    if (secao === 'discursiva') {
      const l = listaDisc(chaveDisc(k));
      if (l) return l;
      if (/desempate/.test(k)) return { alvo: 'desempate' };
      return null;
    }
    if (secao === 'regra') {
      const c = chaveRegra(k);
      if (c === 'disciplinas' || c === 'bloco') return { alvo: 'disciplinas' };
      if (c === 'observacao') return { alvo: 'observacao' };
      if (/desempate/.test(k)) return { alvo: 'desempate' };
      return null;
    }
    if (chaveProva(k) === 'desempate') return { alvo: 'desempate' };
    return null;
  };

  /** Tenta aplicar "chave: valor" na seção atual. true = reconheceu. */
  const aplicarChaveValor = (kBruta: string, v: string): boolean => {
    const k = normalizarTexto(limparMarkdown(kBruta));
    if (!k) return false;
    if (v === '') {
      const l = alvoLista(k);
      if (l) { listaAtual = l; return true; }
    }
    if (secao === 'discursiva' && discursiva) {
      const c = chaveDisc(k);
      if (c) { if (v !== '') aplicarDisc(discursiva, c, v); return true; }
      // Chave de prova dentro da discursiva (ex.: "Fórmula da nota final", "Desempate")
      const cp = chaveProva(k);
      if (cp && cp !== 'formato') { if (v !== '') aplicarProva(cp, v); return true; }
      return false;
    }
    if (secao === 'regra' && regraAtual) {
      // Chaves globais escritas dentro de uma regra ("Fórmula da nota final", "Mínimo da objetiva").
      const cp = chaveProva(k);
      if (cp && ['formula', 'composicao', 'minimo_objetiva', 'nota_minima_geral', 'anulada', 'formato', 'desempate', 'peso_po', 'peso_pd'].includes(cp)) {
        if (v !== '') aplicarProva(cp, v);
        return true;
      }
      const c = chaveRegra(k);
      if (c) { if (v !== '') aplicarRegra(regraAtual, c, v); return true; }
      return false;
    }
    const cp = chaveProva(k);
    if (cp) { if (v !== '') aplicarProva(cp, v); return true; }
    return false;
  };

  const processarTabela = (celulas: string[]) => {
    if (!tabela) {
      // Cabeçalho
      const colunas = celulas.map((c) => {
        const n = normalizarTexto(limparMarkdown(c));
        if (/^(disciplina|materia|conteudo|area|prova|bloco)/.test(n)) return 'nome';
        if (/questo|questao|^n |^qtd|^quantidade|^itens/.test(n) && !/valor|peso|ponto/.test(n)) return 'questoes';
        if (/total|pontuacao maxima|maximo/.test(n)) return 'total';
        if (/minim|corte/.test(n)) return 'minimo';
        if (/descont|penal/.test(n)) return 'desconto';
        if (/peso da disciplina|peso na media|^peso$/.test(n) && !/questao/.test(n)) return 'peso_ou_pontos';
        if (/valor|ponto|peso/.test(n)) return 'pontos';
        if (/carater|observ|obs/.test(n)) return 'observacao';
        return null;
      });
      tabela = { colunas };
      return;
    }
    if (celulas.every((c) => /^:?-{2,}:?$/.test(c.trim()) || c.trim() === '')) return; // separador
    const get = (col: string) => {
      const i = tabela!.colunas.indexOf(col);
      return i >= 0 ? limparMarkdown(celulas[i] || '') : '';
    };
    const nome = get('nome');
    const nn = normalizarTexto(nome);
    if (!nome || /^(total|soma|total geral)$/.test(nn)) {
      if (nome && /^total/.test(nn)) {
        const t = parseNumeroBR(get('total'));
        if (t != null) padrao.pontuacaoTotal = t;
      }
      return;
    }
    const r = novaRegra(nome);
    r.questoes = parseNumeroBR(get('questoes'));
    const pontos = get('pontos') || get('peso_ou_pontos');
    r.pontos = parseNumeroBR(pontos);
    r.total = parseNumeroBR(get('total'));
    const desc = get('desconto');
    if (desc) aplicarRegra(r, 'desconto', desc);
    const min = get('minimo');
    if (min && !ehVazioOuNaoInformado(min)) r.minimo = parseMinimo(min, avisos, `Regra "${nome}"`);
    const obs = get('observacao');
    if (obs) r.observacao.push(obs);
    regras.push(r);
  };

  for (const linhaCrua of linhas) {
    const linha = linhaCrua.replace(/\t/g, '    ');
    const trim = linha.trim();
    if (!trim || /^```/.test(trim) || /^(-{3,}|\*{3,}|_{3,})$/.test(trim)) {
      // Linha em branco fecha a tabela, mas NÃO fecha lista (Gemini costuma separar itens).
      if (!trim) tabela = null;
      continue;
    }

    // Tabela Markdown
    if (trim.startsWith('|')) {
      if (secao !== 'prova' && secao !== 'regra') continue;
      const celulas = trim.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      fecharRegra();
      secao = 'prova';
      listaAtual = null;
      processarTabela(celulas);
      continue;
    }
    tabela = null;

    // Títulos
    const h = trim.match(/^(#{1,6})\s*(.+?)\s*#*$/);
    if (h) {
      const nivel = h[1].length;
      const titulo = limparMarkdown(h[2]).replace(/:$/, '').trim();
      const n = normalizarTexto(titulo);
      listaAtual = null;
      if (ehTituloDiscursiva(n)) {
        fecharRegra();
        secao = 'discursiva';
        if (!discursiva) discursiva = novaDiscursiva();
        const m = parseModalidade(titulo);
        if (m && !discursiva.modalidade && !/^(prova )?discursiva$/.test(n)) discursiva.modalidade = m;
        continue;
      }
      if (nivel === 1 || ehTituloProva(n)) {
        fecharRegra();
        secao = ehTituloProva(n) || nivel === 1 ? 'prova' : secao;
        continue;
      }
      // Subtítulos que na verdade abrem uma lista ("## Critérios de desempate", "## Critérios", "## Nota zero se")
      const lista = (() => {
        if (/desempate/.test(n)) return { alvo: 'desempate' as const };
        if (secao === 'discursiva') return listaDisc(chaveDisc(n));
        return null;
      })();
      if (lista) {
        if (lista.alvo === 'desempate') { fecharRegra(); if (secao === 'regra') secao = 'prova'; }
        listaAtual = lista;
        continue;
      }
      if (secao === 'discursiva') {
        // Um "##" dentro da discursiva que não é lista conhecida — ignora o título, mantém a seção.
        continue;
      }
      // ## Nome da disciplina/bloco → nova regra
      fecharRegra();
      secao = 'regra';
      regraAtual = novaRegra(titulo);
      continue;
    }

    // Itens de lista
    const bullet = trim.match(/^(?:[-*•+]|\d+[.)]|[a-z][.)])\s+(.*)$/i);
    if (bullet) {
      const conteudo = bullet[1].trim();
      const kv = conteudo.match(/^([^:]{1,60}):\s*(.*)$/);
      // Em listas de texto livre (guia, orientação do item), "- Título: conteúdo" é ITEM,
      // a não ser que a chave abra outra lista ("- Repertório:" vazio).
      const listaLivre = !!listaAtual && (listaAtual.alvo === 'guia' || listaAtual.alvo === 'orientacao_item');
      const abreOutraLista = !!kv && kv[2].trim() === '' && secao === 'discursiva' && !!listaDisc(chaveDisc(normalizarTexto(limparMarkdown(kv[1]))));
      if (kv && (!listaLivre || abreOutraLista) && (!listaAtual || (secao === 'regra' ? chaveRegra(normalizarTexto(limparMarkdown(kv[1]))) : secao === 'discursiva' ? chaveDisc(normalizarTexto(limparMarkdown(kv[1]))) : chaveProva(normalizarTexto(limparMarkdown(kv[1])))))) {
        if (aplicarChaveValor(kv[1], limparMarkdown(kv[2]))) {
          if (kv[2].trim() !== '') listaAtual = null;
          continue;
        }
      }
      if (listaAtual) { tratarItemLista(conteudo); continue; }
      avisos.push(`Linha ignorada (item de lista fora de uma lista conhecida): "${conteudo.slice(0, 80)}"`);
      continue;
    }

    // Chave: valor
    const kv = trim.match(/^([^:]{1,60}):\s*(.*)$/);
    if (kv) {
      const valor = limparMarkdown(kv[2]);
      if (aplicarChaveValor(kv[1], valor)) {
        if (valor !== '') listaAtual = null;
        continue;
      }
      if (listaAtual) { tratarItemLista(trim); continue; }
      avisos.push(`Chave não reconhecida: "${limparMarkdown(kv[1])}" — linha ignorada.`);
      continue;
    }

    // Texto solto: continuação de lista ou observação
    if (listaAtual) { tratarItemLista(trim); continue; }
    if (secao === 'regra' && regraAtual) { regraAtual.observacao.push(limparMarkdown(trim)); continue; }
    if (secao === 'discursiva' && discursiva) { discursiva.observacao = discursiva.observacao ? `${discursiva.observacao}\n${limparMarkdown(trim)}` : limparMarkdown(trim); continue; }
    avisos.push(`Texto ignorado: "${trim.slice(0, 80)}"`);
  }
  fecharRegra();

  // ---------- Pós-processamento das regras ----------
  const regrasFinal: RegraImportada[] = regras.map((r) => {
    let pontos = r.pontos ?? padrao.pontos;
    if (pontos == null && r.total != null && r.questoes) pontos = arred(r.total / r.questoes);
    let questoes = r.questoes;
    if (questoes == null && r.total != null && pontos) questoes = Math.round(r.total / pontos);
    let desconto = r.desconto ?? padrao.desconto;
    if ((r.descontoAnula || (r.desconto == null && padrao.descontoAnula)) && pontos != null) desconto = pontos;
    const total = questoes != null && pontos != null ? arred(questoes * pontos) : null;
    if (r.total != null && total != null && Math.abs(r.total - total) > 0.01) {
      avisos.push(`Regra "${r.nome}": total informado (${r.total}) não bate com ${questoes} questões × ${pontos} = ${total}. Usei questões × pontos.`);
    }
    if (questoes == null) avisos.push(`Regra "${r.nome}": número de questões não informado.`);
    if (pontos == null) avisos.push(`Regra "${r.nome}": pontos por acerto não informado — vai entrar como 1.`);
    let minimo_acertos: number | null = null, minimo_percentual: number | null = null, minimo_pontos: number | null = null;
    if (r.minimo) {
      if (r.minimo.tipo === 'acertos') minimo_acertos = r.minimo.valor;
      else if (r.minimo.tipo === 'percentual') minimo_percentual = r.minimo.valor;
      else minimo_pontos = r.minimo.valor;
    }
    const disciplinas = Array.from(new Set(r.disciplinas.map((d) => d.trim()).filter(Boolean)));
    return {
      nome: r.nome, disciplinas, questoes, pontos_por_acerto: pontos, desconto_por_erro: desconto, peso: r.peso,
      minimo_acertos, minimo_percentual, minimo_pontos, observacao: r.observacao.length ? r.observacao.join('\n') : null, total_pontos: total,
    };
  });

  if (regrasFinal.length > 0) {
    const somaQ = regrasFinal.reduce((s, r) => s + (r.questoes || 0), 0);
    const somaP = arred(regrasFinal.reduce((s, r) => s + (r.total_pontos || 0), 0));
    if (padrao.totalQuestoes != null && somaQ !== padrao.totalQuestoes) avisos.push(`Total de questões informado (${padrao.totalQuestoes}) ≠ soma das regras (${somaQ}).`);
    if (padrao.pontuacaoTotal != null && Math.abs(somaP - padrao.pontuacaoTotal) > 0.01) avisos.push(`Pontuação total informada (${padrao.pontuacaoTotal}) ≠ soma das regras (${somaP}).`);
  } else {
    avisos.push('Nenhuma regra (disciplina/bloco) reconhecida — use uma seção "## Nome da disciplina" pra cada uma.');
  }

  // ---------- Pós-processamento da discursiva ----------
  if (discursiva) {
    const d = discursiva as DiscursivaImportada;
    if (d.nota_maxima != null) {
      d.criterios.forEach((c) => {
        if (c.pontos == null && c.percentual != null) c.pontos = arred((c.percentual * d.nota_maxima!) / 100);
      });
    }
    const somaCrit = arred(d.criterios.reduce((s, c) => s + (c.pontos || 0), 0));
    if (d.criterios.length > 0 && d.nota_maxima != null && d.criterios.every((c) => c.pontos != null) && Math.abs(somaCrit - d.nota_maxima) > 0.01) {
      avisos.push(`Discursiva: soma dos critérios (${somaCrit}) ≠ nota máxima (${d.nota_maxima}).`);
    }
    if (d.nota_maxima == null && d.criterios.length > 0 && d.criterios.every((c) => c.pontos != null)) d.nota_maxima = somaCrit;
    if (d.formula_nota == null && d.criterios.some((c) => c.pontos != null)) d.formula_nota = 'soma_criterios';
    if (d.linhas_min != null && d.linhas_max != null && d.linhas_min > d.linhas_max) {
      [d.linhas_min, d.linhas_max] = [d.linhas_max, d.linhas_min];
    }
    d.eixos = unicos(d.eixos);
    d.estrutura = unicos(d.estrutura);
    d.disciplinas_cobradas = unicos(d.disciplinas_cobradas);
    const vistosGuia = new Set<string>();
    d.guia = d.guia.filter((g) => {
      const n = `${g.tipo}|${normalizarTexto(g.titulo)}`;
      if (vistosGuia.has(n)) return false;
      vistosGuia.add(n);
      return true;
    });
    if (!d.modalidade) avisos.push('Discursiva sem modalidade reconhecida — vai entrar como "redação" se a fase ainda não tiver configuração.');
  }

  if (prova.formula_nota_final && ['soma_objetiva_discursiva', 'media_objetiva_discursiva'].includes(prova.formula_nota_final) && !discursiva) {
    avisos.push('A fórmula usa PD (discursiva), mas não há seção "# Discursiva" — a nota da discursiva virá da fase de discursiva do cargo, se existir.');
  }

  return { prova, regras: regrasFinal, discursiva, avisos };
}

// ============================================================
// Casamento das regras com as disciplinas do cargo (puro — usado
// na prévia e na gravação)
// ============================================================

export type DisciplinaParaCasar = { id: string; texto: string; grupo?: string | null };

export type CasamentoAlvo = {
  alvo: string;
  via: 'nome' | 'bloco' | 'parcial' | null;
  disciplinas: DisciplinaParaCasar[];
};

export type CasamentoRegra = {
  alvos: CasamentoAlvo[];
  materiaIds: string[];
  faltantes: string[];
  /** A regra é de BLOCO (listou disciplinas explicitamente, ou o nome
   *  casou com o grupo das disciplinas). */
  ehBloco: boolean;
};

export function casarDisciplinasDaRegra(regra: Pick<RegraImportada, 'nome' | 'disciplinas'>, disciplinas: DisciplinaParaCasar[]): CasamentoRegra {
  const alvosTxt = regra.disciplinas.length > 0 ? regra.disciplinas : [regra.nome];
  const norm = disciplinas.map((d) => ({ d, n: normalizarTexto(d.texto), g: d.grupo ? normalizarTexto(d.grupo) : '' }));
  const alvos: CasamentoAlvo[] = alvosTxt.map((alvo) => {
    const a = normalizarTexto(alvo);
    if (!a) return { alvo, via: null, disciplinas: [] };
    const exato = norm.filter((x) => x.n === a);
    if (exato.length) return { alvo, via: 'nome', disciplinas: exato.map((x) => x.d) };
    const bloco = norm.filter((x) => x.g && x.g === a);
    if (bloco.length) return { alvo, via: 'bloco', disciplinas: bloco.map((x) => x.d) };
    if (a.length >= 4) {
      const comeca = norm.filter((x) => x.n.startsWith(a) || (x.n.length >= 4 && a.startsWith(x.n)));
      if (comeca.length) return { alvo, via: 'parcial', disciplinas: comeca.map((x) => x.d) };
    }
    if (a.length >= 5) {
      const contem = norm.filter((x) => x.n.includes(a) || (x.n.length >= 5 && a.includes(x.n)));
      if (contem.length) return { alvo, via: 'parcial', disciplinas: contem.map((x) => x.d) };
      // Bloco parcial ("Conhecimentos Basicos" x "Conhecimentos Básicos Gerais")
      const blocoParcial = norm.filter((x) => x.g && (x.g.startsWith(a) || a.startsWith(x.g)));
      if (blocoParcial.length) return { alvo, via: 'bloco', disciplinas: blocoParcial.map((x) => x.d) };
    }
    return { alvo, via: null, disciplinas: [] };
  });
  const materiaIds = Array.from(new Set(alvos.flatMap((x) => x.disciplinas.map((d) => d.id))));
  const faltantes = alvos.filter((x) => x.disciplinas.length === 0).map((x) => x.alvo);
  const ehBloco = regra.disciplinas.length > 0 && !(regra.disciplinas.length === 1 && normalizarTexto(regra.disciplinas[0]) === normalizarTexto(regra.nome))
    || alvos.some((x) => x.via === 'bloco');
  return { alvos, materiaIds, faltantes, ehBloco };
}
