import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  DiscursivaConfig, ZeradorDiscursiva, GuiaDiscursiva, CriterioAvaliacao, ItemDiscursiva,
  ModalidadeDiscursiva, EfeitoLinhasFora, NotaCriterioCorrecao, ZeradorDetectado, EfeitoZerador, FormulaNota,
} from '@/types/estudo';

/** Regras da Prova Discursiva vindas do edital — pedido em
 *  23/set/2026. Usado no servidor (rotas de IA) pra que a correção e o
 *  texto modelo sigam o edital DESTE concurso/cargo/item, em vez de um
 *  padrão genérico. Cenários cobertos: prova de texto único (redação),
 *  prova com vários itens (questões, peça, caso concreto), cada um com
 *  linhas/nota/critérios próprios, e fórmulas de nota por banca.
 *  Quando a fase não tem regras, `config` vem null e as rotas mantêm o
 *  comportamento antigo. */
export type RegrasDiscursiva = {
  config: DiscursivaConfig | null;
  item: ItemDiscursiva | null;
  itens: ItemDiscursiva[];
  efetiva: RegraEfetiva | null;
  criterios: CriterioAvaliacao[];
  zeradores: ZeradorDiscursiva[];
  guia: GuiaDiscursiva[];
  temasEdital: string[];
  banca: string | null;
  concursoNome: string | null;
  cargoNome: string | null;
};

/** Regra final aplicada ao texto: o item sobrescreve a prova quando
 *  tem o campo preenchido. */
export type RegraEfetiva = {
  modalidade: ModalidadeDiscursiva;
  tipo_texto: string | null;
  estrutura_exigida: string[] | null;
  linhas_min: number | null;
  linhas_max: number | null;
  efeito_linhas_fora: EfeitoLinhasFora;
  linhas_definidas_no_caderno: boolean;
  penalidade_linhas_texto: string | null;
  nota_maxima: number | null;
  nota_minima: number | null;
  nota_minima_tipo: 'pontos' | 'percentual';
  formula_nota: FormulaNota;
  formula_texto: string | null;
  desconto_por_erro: number | null;
};

export const MODALIDADE_LABEL: Record<ModalidadeDiscursiva, string> = {
  redacao: 'Redação',
  questao_discursiva: 'Questão discursiva',
  caso_concreto: 'Análise de caso concreto',
  peca: 'Peça profissional',
  estudo_caso: 'Estudo de caso',
};

export const FORMULA_LABEL: Record<FormulaNota, string> = {
  soma_criterios: 'Soma dos pontos por critério',
  cebraspe_nc_ne: 'NC − 2 × NE / TL (conteúdo menos erros por linha)',
  media_itens: 'Média das notas dos itens',
  personalizada: 'Regra própria descrita no edital',
};

function resolverEfetiva(config: DiscursivaConfig, item: ItemDiscursiva | null): RegraEfetiva {
  const temItemComNota = item?.nota_maxima != null;
  return {
    modalidade: item?.modalidade || config.modalidade,
    tipo_texto: item?.tipo_texto || config.tipo_texto,
    estrutura_exigida: item?.estrutura_exigida && item.estrutura_exigida.length > 0 ? item.estrutura_exigida : config.estrutura_exigida,
    linhas_min: item?.linhas_min ?? config.linhas_min,
    linhas_max: item?.linhas_max ?? config.linhas_max,
    efeito_linhas_fora: item?.efeito_linhas_fora || config.efeito_linhas_fora,
    linhas_definidas_no_caderno: config.linhas_definidas_no_caderno,
    penalidade_linhas_texto: config.penalidade_linhas_texto,
    nota_maxima: item?.nota_maxima ?? config.nota_maxima,
    // Nota mínima do item só vale se o item tiver a própria; senão a
    // mínima da prova só se aplica quando não há itens com nota própria.
    nota_minima: item?.nota_minima ?? (temItemComNota ? null : config.nota_minima),
    nota_minima_tipo: item?.nota_minima != null ? 'pontos' : config.nota_minima_tipo,
    formula_nota: config.formula_nota || 'soma_criterios',
    formula_texto: config.formula_texto,
    desconto_por_erro: config.desconto_por_erro,
  };
}

export async function carregarRegrasDiscursiva(admin: SupabaseClient, faseId: string, itemId?: string | null): Promise<RegrasDiscursiva> {
  const [{ data: config }, { data: itens }, { data: criterios }, { data: zeradores }, { data: guia }, { data: crono }, { data: fase }] = await Promise.all([
    admin.from('estudo_fase_discursiva_config').select('*').eq('fase_id', faseId).maybeSingle(),
    admin.from('estudo_fase_discursiva_item').select('*').eq('fase_id', faseId).order('ordem', { ascending: true }),
    admin.from('estudo_fase_criterio').select('*').eq('fase_id', faseId).order('ordem', { ascending: true }),
    admin.from('estudo_fase_discursiva_zerador').select('*').eq('fase_id', faseId).order('ordem', { ascending: true }),
    admin.from('estudo_fase_discursiva_guia').select('*').eq('fase_id', faseId).order('ordem', { ascending: true }),
    admin.from('estudo_fase_cronograma_temas').select('temas_edital').eq('fase_id', faseId).maybeSingle(),
    admin.from('estudo_fase').select('cargo_id').eq('id', faseId).maybeSingle(),
  ]);
  const { data: cargo } = fase?.cargo_id ? await admin.from('estudo_cargo').select('nome_cargo, concurso_id').eq('id', fase.cargo_id).maybeSingle() : { data: null };
  const { data: concurso } = cargo?.concurso_id ? await admin.from('estudo_concurso').select('nome, banca').eq('id', cargo.concurso_id).maybeSingle() : { data: null };

  const listaItens = (itens as ItemDiscursiva[] | null) || [];
  const item = itemId ? listaItens.find((i) => i.id === itemId) || null : null;
  // Vale para o texto: o que é da prova inteira (item_id null) + o que é do item dele.
  const doEscopo = <T extends { item_id?: string | null }>(lista: T[] | null): T[] => (lista || []).filter((x) => !x.item_id || (item && x.item_id === item.id));
  const cfg = (config as DiscursivaConfig | null) || null;

  return {
    config: cfg,
    item,
    itens: listaItens,
    efetiva: cfg ? resolverEfetiva(cfg, item) : null,
    criterios: doEscopo(criterios as CriterioAvaliacao[] | null),
    zeradores: doEscopo(zeradores as ZeradorDiscursiva[] | null),
    guia: doEscopo(guia as GuiaDiscursiva[] | null),
    temasEdital: (crono?.temas_edital as string[] | null) || [],
    banca: concurso?.banca || null,
    concursoNome: concurso?.nome || null,
    cargoNome: cargo?.nome_cargo || null,
  };
}

/** Nota mínima convertida pra pontos (o edital pode dar em pontos ou %). */
export function notaMinimaEmPontos(ef: RegraEfetiva | null): number | null {
  if (!ef || ef.nota_minima == null) return null;
  if (ef.nota_minima_tipo === 'percentual') {
    if (ef.nota_maxima == null) return null;
    return (ef.nota_minima / 100) * ef.nota_maxima;
  }
  return ef.nota_minima;
}

/** Pesos efetivos dos critérios. Se algum peso não veio do edital,
 *  divide o que falta em partes iguais e marca como suposição. */
export function pesosEfetivos(regras: RegrasDiscursiva): { pesos: Map<string, number>; supostos: boolean } {
  const pesos = new Map<string, number>();
  const notaMax = regras.efetiva?.nota_maxima ?? 100;
  // Na fórmula NC−NE, a nota é só de conteúdo; critérios de expressão
  // entram como erros contados, não como pontos.
  const criterios = regras.efetiva?.formula_nota === 'cebraspe_nc_ne' ? regras.criterios.filter((c) => c.grupo !== 'expressao') : regras.criterios;
  if (criterios.length === 0) return { pesos, supostos: false };

  const somaDefinidos = criterios.filter((c) => c.peso_pontos != null).reduce((acc, c) => acc + (c.peso_pontos || 0), 0);
  const semPeso = criterios.filter((c) => c.peso_pontos == null);
  const pesoIgual = semPeso.length > 0 ? Math.max(notaMax - somaDefinidos, 0) / semPeso.length : 0;
  for (const c of criterios) pesos.set(c.id, c.peso_pontos != null ? c.peso_pontos : pesoIgual);
  const supostos = semPeso.length > 0 || criterios.some((c) => c.peso_origem === 'suposicao');
  return { pesos, supostos };
}

function linha(rotulo: string, valor: string | number | null | undefined, item?: string | null): string {
  if (valor == null || valor === '') return '';
  return `- ${rotulo}: ${valor}${item ? ` (item ${item} do edital)` : ''}\n`;
}

/** Bloco de texto com TODAS as regras que valem para este texto, pra
 *  entrar no prompt. Cada regra leva o item do edital de onde veio, e o
 *  que o edital não informa é dito explicitamente. */
export function regrasParaPrompt(regras: RegrasDiscursiva): string {
  const c = regras.config;
  const ef = regras.efetiva;
  const ref = c?.referencias_edital || {};
  let t = '';
  t += `Concurso: ${regras.concursoNome || 'não informado'}${regras.banca ? ` — banca ${regras.banca}` : ''}\n`;
  t += `Cargo: ${regras.cargoNome || 'não informado'}\n`;
  if (!c || !ef) return t;

  if (regras.itens.length > 1) t += `A prova tem ${regras.itens.length} itens: ${regras.itens.map((i) => i.titulo).join('; ')}.\n`;
  if (regras.item) {
    t += `\nESTE TEXTO RESPONDE AO ITEM: ${regras.item.titulo}${regras.item.item_edital ? ` (item ${regras.item.item_edital} do edital)` : ''}\n`;
    if (regras.item.disciplinas && regras.item.disciplinas.length > 0) t += `- Disciplinas/assuntos cobrados neste item: ${regras.item.disciplinas.join(', ')}\n`;
    if (regras.item.orientacao) t += `- Orientação do edital para este item: ${regras.item.orientacao}\n`;
  }

  t += `\nREGRAS SEGUNDO O EDITAL (use somente estas; o que não estiver aqui NÃO foi definido pelo edital):\n`;
  t += linha('Modalidade', MODALIDADE_LABEL[ef.modalidade], ref.modalidade);
  t += linha('Tipo de texto exigido', ef.tipo_texto, ref.tipo_texto);
  if (ef.estrutura_exigida && ef.estrutura_exigida.length > 0) t += linha('Estrutura exigida', ef.estrutura_exigida.join(', '), ref.estrutura);
  if (ef.linhas_min != null || ef.linhas_max != null) {
    const efeito = ef.efeito_linhas_fora === 'zera' ? 'fora do limite ZERA' : ef.efeito_linhas_fora === 'desconta' ? `fora do limite perde pontos${ef.penalidade_linhas_texto ? ` (${ef.penalidade_linhas_texto})` : ' (quanto, o edital não diz)'}` : ef.efeito_linhas_fora === 'sem_efeito' ? 'sem penalidade prevista' : 'efeito não informado no edital';
    t += linha('Limite de linhas', `mínimo ${ef.linhas_min ?? 'não informado'}, máximo ${ef.linhas_max ?? 'não informado'} — ${efeito}`, ref.linhas);
  } else if (ef.linhas_definidas_no_caderno) {
    t += `- Limite de linhas: definido só no caderno de prova (o edital não dá o número)\n`;
  }
  t += linha('Nota máxima', ef.nota_maxima, ref.nota_maxima);
  if (ef.nota_minima != null) t += linha('Nota mínima para não ser eliminado', ef.nota_minima_tipo === 'percentual' ? `${ef.nota_minima}% da nota máxima` : `${ef.nota_minima} pontos`, ref.nota_minima);
  t += linha('Cálculo da nota', ef.formula_nota === 'personalizada' && ef.formula_texto ? ef.formula_texto : FORMULA_LABEL[ef.formula_nota], ref.formula);
  if (ef.desconto_por_erro != null) t += linha('Desconto por erro de língua', `${ef.desconto_por_erro} ponto(s) por erro`, ref.formula);
  t += linha('Rascunho é considerado na correção', c.rascunho_conta ? 'sim' : 'não');
  if (c.manuscrita) t += `- A prova é manuscrita${c.instrumento ? ` (${c.instrumento})` : ''}; letra legível importa\n`;

  if (regras.criterios.length > 0) {
    const { pesos, supostos } = pesosEfetivos(regras);
    t += `\nCRITÉRIOS DE AVALIAÇÃO${supostos ? ' (os pesos NÃO foram todos definidos pelo edital — use só para orientar; não afirme que são oficiais)' : ''}:\n`;
    for (const cr of regras.criterios) {
      const peso = pesos.get(cr.id);
      t += `- ${cr.nome}${cr.descricao ? `: ${cr.descricao}` : ''}${cr.item_edital ? ` (item ${cr.item_edital})` : ''}${cr.grupo ? ` [${cr.grupo === 'conteudo' ? 'conteúdo' : 'expressão/língua'}]` : ''}${peso != null ? ` — peso ${Math.round(peso * 100) / 100}` : ' — avaliado por contagem de erros'}\n`;
    }
  }

  if (regras.zeradores.length > 0) {
    t += `\nSITUAÇÕES QUE ZERAM, DESCONTAM OU ELIMINAM (só avalie as verificáveis pelo texto):\n`;
    for (const z of regras.zeradores) {
      t += `- [${z.efeito}] ${z.descricao}${z.item_edital ? ` (item ${z.item_edital})` : ''}${z.verificavel_por_ia ? '' : ' — NÃO verificável pelo texto digitado, ignore'}\n`;
    }
  }

  if (regras.temasEdital.length > 0) t += `\nEixos temáticos/assuntos previstos no edital: ${regras.temasEdital.join('; ')}\n`;

  const regrasExtras = regras.guia.filter((g) => g.tipo === 'regra_adicional');
  if (regrasExtras.length > 0) {
    t += `\nREGRAS ADICIONAIS DO EDITAL (obrigatórias, aplique na avaliação):\n`;
    for (const g of regrasExtras) t += `- ${g.titulo}${g.conteudo ? `: ${g.conteudo}` : ''}\n`;
  }

  const blocosGuia: [GuiaDiscursiva['tipo'], string][] = [
    ['estrutura', 'ORIENTAÇÃO DE ESTRUTURA'],
    ['orientacao_banca', 'ORIENTAÇÕES SOBRE A BANCA'],
    ['conteudo', 'CONTEÚDO ESPERADO'],
    ['repertorio', 'REPERTÓRIO DE APOIO'],
    ['modelo_referencia', 'TEXTOS DE REFERÊNCIA'],
  ];
  for (const [tipo, titulo] of blocosGuia) {
    const itens = regras.guia.filter((g) => g.tipo === tipo);
    if (itens.length === 0) continue;
    t += `\n${titulo} (cadastrado pelo aluno):\n`;
    for (const g of itens) t += `- ${g.titulo}${g.conteudo ? `: ${g.conteudo}` : ''}\n`;
  }
  return t;
}

/** Verificação de linhas feita no SERVIDOR com o número informado pelo
 *  aluno — texto digitado não diz quantas linhas dá à mão. */
export function analisarLinhas(ef: RegraEfetiva | null, linhasFolha: number | null | undefined): { texto: string | null; zera: boolean } {
  if (!ef || (ef.linhas_min == null && ef.linhas_max == null)) {
    if (ef?.linhas_definidas_no_caderno) return { texto: 'O limite de linhas desta prova só aparece no caderno de prova — confira numa prova anterior da banca.', zera: false };
    return { texto: null, zera: false };
  }
  const faixa = `${ef.linhas_min ?? '—'} a ${ef.linhas_max ?? '—'} linhas`;
  if (linhasFolha == null) return { texto: `Linhas na folha não informadas — a regra de ${faixa} não foi verificada. Informe quantas linhas o texto ocupou à mão.`, zera: false };

  const abaixo = ef.linhas_min != null && linhasFolha < ef.linhas_min;
  const acima = ef.linhas_max != null && linhasFolha > ef.linhas_max;
  if (!abaixo && !acima) return { texto: `${linhasFolha} linhas — dentro do limite de ${faixa}.`, zera: false };

  const lado = abaixo ? 'abaixo do mínimo' : 'acima do máximo';
  if (ef.efeito_linhas_fora === 'zera') return { texto: `${linhasFolha} linhas — ${lado} (${faixa}). Pelo edital, isso ZERA o texto.`, zera: true };
  if (ef.efeito_linhas_fora === 'desconta') return { texto: `${linhasFolha} linhas — ${lado} (${faixa}). Pelo edital, isso tira pontos${ef.penalidade_linhas_texto ? ` (${ef.penalidade_linhas_texto})` : ', mas o edital não diz quanto — a nota estimada NÃO aplicou desconto'}.`, zera: false };
  return { texto: `${linhasFolha} linhas — ${lado} (${faixa}).`, zera: false };
}

type RespostaCriterioIA = { criterio?: string; percentual?: number; comentario?: string };
type RespostaZeradorIA = { descricao?: string; detectado?: boolean; justificativa?: string };

/** Avaliador SEGURO da fórmula própria do edital (24/set/2026): aceita
 *  só números, as variáveis NC (pontos dos critérios), NE (erros de
 *  língua), TL (linhas escritas), NMAX (nota máxima), + - * / e
 *  parênteses. Qualquer outra coisa invalida a fórmula — nada é
 *  executado como código. Ex.: "NC - 2*NE/TL", "NC * (1 - NE/TL)". */
export function avaliarFormula(expr: string, vars: Record<string, number>): number | null {
  const limpo = expr.replace(/[\u2212\u2013]/g, '-');
  const texto = limpo.includes('=') ? limpo.split('=').pop()!.trim() : limpo.trim();
  const tokens = texto.toUpperCase().replace(/,/g, '.').match(/\d+(?:\.\d+)?|[A-Z]+|[()+\-*/×÷]/g);
  if (!tokens || tokens.join('') !== texto.toUpperCase().replace(/,/g, '.').replace(/\s+/g, '')) return null;
  let i = 0;
  const olhar = () => tokens[i];
  const comer = () => tokens[i++];
  function fator(): number {
    const t = comer();
    if (t === undefined) throw new Error('fim');
    if (t === '-') return -fator();
    if (t === '(') { const v = soma(); if (comer() !== ')') throw new Error('parêntese'); return v; }
    if (/^\d/.test(t)) return parseFloat(t);
    if (t in vars) return vars[t];
    throw new Error(`variável ${t}`);
  }
  function produto(): number {
    let v = fator();
    while (olhar() === '*' || olhar() === '/' || olhar() === '×' || olhar() === '÷') {
      const op = comer();
      const d = fator();
      v = op === '*' || op === '×' ? v * d : d === 0 ? NaN : v / d;
    }
    return v;
  }
  function soma(): number {
    let v = produto();
    while (olhar() === '+' || olhar() === '-') { const op = comer(); const d = produto(); v = op === '+' ? v + d : v - d; }
    return v;
  }
  try {
    const v = soma();
    return i === tokens.length && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Transforma a resposta da IA em nota e veredito. A IA só dá o % por
 *  critério, os zeradores e a contagem de erros de língua; a CONTA é
 *  feita aqui, conforme a fórmula da banca. */
export function calcularResultado(
  regras: RegrasDiscursiva,
  criteriosIA: RespostaCriterioIA[],
  zeradoresIA: RespostaZeradorIA[],
  numeroErros: number | null,
  linhasFolha: number | null | undefined,
  linhasZera: boolean,
): { notasCriterios: NotaCriterioCorrecao[]; zeradores: ZeradorDetectado[]; notaEstimada: number | null; notaMaxima: number | null; aprovado: boolean | null; pesosSupostos: boolean; calculo: string | null } {
  const ef = regras.efetiva;
  const { pesos, supostos } = pesosEfetivos(regras);

  const notasCriterios: NotaCriterioCorrecao[] = regras.criterios.map((cr) => {
    const resp = criteriosIA.find((r) => r.criterio && normalizar(r.criterio) === normalizar(cr.nome))
      || criteriosIA.find((r) => r.criterio && (normalizar(r.criterio).includes(normalizar(cr.nome)) || normalizar(cr.nome).includes(normalizar(r.criterio))));
    const percentual = Math.min(Math.max(Number(resp?.percentual ?? 0) || 0, 0), 100);
    const peso = pesos.has(cr.id) ? pesos.get(cr.id)! : null;
    return {
      criterio: cr.nome,
      item_edital: cr.item_edital || null,
      percentual,
      peso,
      pontos: peso != null ? Math.round(((percentual / 100) * peso) * 100) / 100 : null,
      comentario: resp?.comentario || (resp ? '' : 'A IA não avaliou este critério.'),
    };
  });

  const zeradores: ZeradorDetectado[] = [];
  for (const z of regras.zeradores.filter((x) => x.verificavel_por_ia)) {
    const resp = zeradoresIA.find((r) => r.descricao && normalizar(r.descricao) === normalizar(z.descricao))
      || zeradoresIA.find((r) => r.descricao && normalizar(r.descricao).includes(normalizar(z.descricao).slice(0, 25)));
    if (resp?.detectado) zeradores.push({ descricao: z.descricao, efeito: z.efeito as EfeitoZerador, justificativa: resp.justificativa || '' });
  }

  const comPontos = notasCriterios.filter((n) => n.pontos != null);
  const soma = comPontos.length > 0 ? comPontos.reduce((acc, n) => acc + (n.pontos || 0), 0) : null;
  let nota: number | null = soma;
  let calculo: string | null = soma != null ? `Soma dos critérios: ${Math.round(soma * 100) / 100}` : null;

  if (ef?.formula_nota === 'cebraspe_nc_ne') {
    if (soma == null) {
      nota = null; calculo = 'Sem critérios de conteúdo para calcular NC.';
    } else if (numeroErros == null || !linhasFolha) {
      nota = null; calculo = `NC = ${Math.round(soma * 100) / 100}. Para aplicar NC − 2 × NE / TL faltam ${!linhasFolha ? 'as linhas na folha (TL)' : 'a contagem de erros (NE)'}.`;
    } else {
      nota = Math.max(soma - (2 * numeroErros) / linhasFolha, 0);
      calculo = `NC ${Math.round(soma * 100) / 100} − 2 × ${numeroErros} erros / ${linhasFolha} linhas = ${Math.round(nota * 100) / 100}`;
    }
  } else if (ef?.desconto_por_erro != null && nota != null && numeroErros != null) {
    const antes = nota;
    nota = Math.max(nota - numeroErros * ef.desconto_por_erro, 0);
    calculo = `Critérios ${Math.round(antes * 100) / 100} − ${numeroErros} erros × ${ef.desconto_por_erro} = ${Math.round(nota * 100) / 100}`;
  } else if (ef?.formula_nota === 'personalizada') {
    const vars: Record<string, number> = { NC: soma ?? 0, NMAX: ef.nota_maxima ?? 0 };
    if (numeroErros != null) vars.NE = numeroErros;
    if (linhasFolha) vars.TL = linhasFolha;
    const resultado = ef.formula_texto ? avaliarFormula(ef.formula_texto, vars) : null;
    if (resultado != null) {
      nota = Math.max(resultado, 0);
      calculo = `Fórmula do edital (${ef.formula_texto}) com NC ${Math.round((soma ?? 0) * 100) / 100}${vars.NE != null ? `, NE ${vars.NE}` : ''}${vars.TL != null ? `, TL ${vars.TL}` : ''} = ${Math.round(nota * 100) / 100}`;
    } else {
      calculo = `${calculo || ''}${calculo ? '. ' : ''}Não deu pra calcular a fórmula do edital (${ef.formula_texto || 'não descrita'}) — confira se ela usa só NC, NE, TL e NMAX${linhasFolha ? '' : ' e se as linhas na folha foram informadas'}. A nota mostrada é a soma dos critérios.`;
    }
  }

  if (zeradores.some((z) => z.efeito !== 'desconta') || linhasZera) {
    nota = 0;
    calculo = `${calculo ? `${calculo}. ` : ''}Nota zerada por regra do edital.`;
  }
  if (nota != null) nota = Math.round(nota * 100) / 100;

  const minimo = notaMinimaEmPontos(ef);
  const aprovado = nota != null && minimo != null ? nota >= minimo : null;
  return { notasCriterios, zeradores, notaEstimada: nota, notaMaxima: ef?.nota_maxima ?? null, aprovado, pesosSupostos: supostos, calculo };
}
