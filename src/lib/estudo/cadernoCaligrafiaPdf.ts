import type { SupabaseClient } from '@supabase/supabase-js';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { FONTEPLAYWRITEBR_BASE64 } from './fontes/fontePlaywriteBR';
import { FONTEANDIKA_BASE64 } from './fontes/fonteAndika';
import { hifenizar } from './silabacao';

/** Cadernos de Caligrafia — versão de 24/set/2026 (pedido de o dono):
 *  - UM PDF POR TREINO (aquecimento, cobrir na folha, copiar na folha,
 *    simulado, cobrir/copiar texto curto), cada um com a própria foto e
 *    análise.
 *  - Estilo de letra escolhido: CURSIVA (Playwrite Brasil, desenhada a
 *    partir da letra escolar brasileira) ou DE FORMA (Andika, criada
 *    para alfabetização, com "a" e "g" de um andar). Letra bastão (só
 *    maiúsculas) não é oferecida: esconde a diferença entre maiúscula
 *    e minúscula, que a norma-padrão exige e as bancas cobram.
 *  - Folha de prova: linhas numeradas no limite do edital, com o texto
 *    distribuído nelas (recuo de parágrafo, sem pular linha).
 *  - Correção do bug dos acentos: texto que chegava com acentos
 *    "decompostos" perdia o acento no PDF ("transformacao"). Agora tudo
 *    é normalizado (NFC) antes de desenhar. */

const ESTUDO_BUCKET = 'estudo-arquivos';
const LARGURA = 595.28; // A4
const ALTURA = 841.89;
const MARGEM = 50;
const COR_TITULO = rgb(0.48, 0.33, 0.4);
const COR_TEXTO = rgb(0.2, 0.2, 0.2);
const COR_SUAVE = rgb(0.45, 0.45, 0.45);
const COR_COBRIR = rgb(0.7, 0.7, 0.7);
const COR_MODELO = rgb(0.18, 0.18, 0.22);

export type EstiloLetra = 'forma' | 'cursiva';
export type TipoTreino = 'aquecimento' | 'cobrir_folha' | 'copiar_folha' | 'simulado' | 'cobrir' | 'copiar';

export const TIPO_TREINO_LABEL: Record<TipoTreino, string> = {
  aquecimento: 'Aquecimento de letras',
  cobrir_folha: 'Cobrir na folha de prova',
  copiar_folha: 'Copiar na folha de prova',
  simulado: 'Simulado em folha em branco',
  cobrir: 'Cobrir o texto',
  copiar: 'Copiar o texto',
};

const ESTILO_LABEL: Record<EstiloLetra, string> = { forma: 'letra de forma', cursiva: 'letra cursiva' };

// Altura da minúscula (x-height) de cada fonte, em fração do corpo.
const XHEIGHT: Record<EstiloLetra, number> = { forma: 0.5, cursiva: 0.44 };

function bytesDe(base64: string): Uint8Array {
  return Uint8Array.from(Buffer.from(base64, 'base64'));
}

type Fontes = { letra: PDFFont; regular: PDFFont; negrito: PDFFont; italica: PDFFont; estilo: EstiloLetra };

async function prepararDoc(estilo: EstiloLetra): Promise<{ doc: PDFDocument; fontes: Fontes }> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const letra = await doc.embedFont(bytesDe(estilo === 'cursiva' ? FONTEPLAYWRITEBR_BASE64 : FONTEANDIKA_BASE64), { subset: true });
  return {
    doc,
    fontes: {
      letra,
      regular: await doc.embedFont(StandardFonts.Helvetica),
      negrito: await doc.embedFont(StandardFonts.HelveticaBold),
      italica: await doc.embedFont(StandardFonts.HelveticaOblique),
      estilo,
    },
  };
}

/** Normaliza (NFC) e remove só o que a fonte realmente não desenha. */
export function limpar(texto: string, fonte: PDFFont): string {
  const trocas: Record<string, string> = { '→': '-', '←': '-', '✓': 'v', '\u00a0': ' ', '\u2009': ' ', '\u200b': '' };
  const conjunto = new Set(fonte.getCharacterSet());
  let saida = '';
  for (const ch of texto.normalize('NFC')) {
    const c = trocas[ch] ?? ch;
    if (!c) continue;
    const cp = c.codePointAt(0)!;
    if (c === '\n' || conjunto.has(cp)) saida += c;
  }
  return saida;
}

/** Quebra por largura real da fonte, com recuo opcional na 1ª linha. */
function quebrarPorLargura(texto: string, fonte: PDFFont, tamanho: number, largura: number, recuoPrimeira = 0): string[] {
  const palavras = texto.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const linhas: string[] = [];
  let atual = '';
  for (const p of palavras) {
    const tentativa = atual ? `${atual} ${p}` : p;
    const limite = linhas.length === 0 ? largura - recuoPrimeira : largura;
    if (fonte.widthOfTextAtSize(tentativa, tamanho) > limite && atual) {
      linhas.push(atual);
      atual = p;
    } else {
      atual = tentativa;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

export function paragrafosDe(texto: string): string[] {
  return texto.normalize('NFC').split(/\n+/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// ---------- Folha de prova ----------

const LARGURA_FOLHA = LARGURA - 2 * MARGEM - 6;
const RECUO_PARAGRAFO = 26;

/** `ultima`: última linha do parágrafo (não é esticada até a margem). */
export type LinhaFolha = { texto: string; recuo: boolean; ultima: boolean };

/** Quebra com separação silábica (24/set/2026): quando a próxima
 *  palavra não cabe e sobraria espaço no fim da linha, separa a palavra
 *  em sílabas com hífen, como se faz à mão na folha de prova. */
function quebrarComHifen(texto: string, fonte: PDFFont, tamanho: number, largura: number, recuoPrimeira = 0): string[] {
  const palavras = texto.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const linhas: string[] = [];
  let atual = '';
  const limite = () => (linhas.length === 0 ? largura - recuoPrimeira : largura);
  const cabe = (t: string) => fonte.widthOfTextAtSize(t, tamanho) <= limite();
  for (let idx = 0; idx < palavras.length; idx++) {
    let p = palavras[idx];
    const tentativa = atual ? `${atual} ${p}` : p;
    if (cabe(tentativa) || !atual) {
      atual = tentativa;
      continue;
    }
    // Não cabe: se sobra espaço útil (mais de ~3 letras), tenta separar a palavra.
    const sobra = limite() - fonte.widthOfTextAtSize(`${atual} `, tamanho);
    const partes = sobra > fonte.widthOfTextAtSize('mmm', tamanho) ? hifenizar(p, (trecho) => cabe(`${atual} ${trecho}`)) : null;
    if (partes) {
      linhas.push(`${atual} ${partes.antes}`);
      p = partes.depois;
    } else {
      linhas.push(atual);
    }
    atual = p;
  }
  if (atual) linhas.push(atual);
  return linhas;
}

/** Distribui o texto nas linhas da folha: parágrafos com recuo, sem
 *  linha em branco entre eles (como se escreve na prova). */
export function distribuirNaFolha(paragrafos: string[], fonte: PDFFont, tamanho: number): LinhaFolha[] {
  const linhas: LinhaFolha[] = [];
  for (const par of paragrafos) {
    const ls = quebrarComHifen(limpar(par, fonte), fonte, tamanho, LARGURA_FOLHA, RECUO_PARAGRAFO);
    ls.forEach((t, i) => linhas.push({ texto: t, recuo: i === 0, ultima: i === ls.length - 1 }));
  }
  return linhas;
}

export type AjusteFolha = { ok: true; tamanho: number; linhas: LinhaFolha[] } | { ok: false; motivo: 'longo' | 'curto'; linhasNoPadrao: number };

// Faixa de tamanhos por estilo, pensada para imitar a densidade de uma
// letra de mão na folha (~10 a 13 palavras por linha).
const TAMANHOS: Record<EstiloLetra, number[]> = {
  forma: [17, 16.5, 16, 15.5, 15, 14.5, 14, 13.5, 13],
  cursiva: [15, 14.5, 14, 13.5, 13, 12.5, 12, 11.5],
};

/** Escolhe o maior tamanho de letra que faz o texto caber entre o
 *  mínimo e o máximo de linhas do edital. Se não couber em nenhum
 *  tamanho razoável, diz se o texto está longo ou curto demais. */
export async function ajustarNaFolha(paragrafos: string[], estilo: EstiloLetra, linhasMin: number, linhasMax: number): Promise<AjusteFolha> {
  const { fontes } = await prepararDoc(estilo);
  for (const t of TAMANHOS[estilo]) {
    const linhas = distribuirNaFolha(paragrafos, fontes.letra, t);
    if (linhas.length <= linhasMax) {
      if (linhas.length >= linhasMin) return { ok: true, tamanho: t, linhas };
      return { ok: false, motivo: 'curto', linhasNoPadrao: distribuirNaFolha(paragrafos, fontes.letra, TAMANHOS[estilo][0]).length };
    }
  }
  return { ok: false, motivo: 'longo', linhasNoPadrao: distribuirNaFolha(paragrafos, fontes.letra, TAMANHOS[estilo][TAMANHOS[estilo].length - 1]).length };
}

type Pagina = { pagina: PDFPage; y: number };

function cabecalho(doc: PDFDocument, f: Fontes, titulo: string, subtitulo: string, instrucoes: string[]): Pagina {
  const pagina = doc.addPage([LARGURA, ALTURA]);
  let y = ALTURA - MARGEM;
  pagina.drawText(limpar(titulo, f.negrito).slice(0, 80), { x: MARGEM, y, size: 14, font: f.negrito, color: COR_TITULO });
  y -= 16;
  pagina.drawText(limpar(subtitulo, f.regular).slice(0, 110), { x: MARGEM, y, size: 9, font: f.regular, color: COR_SUAVE });
  y -= 14;
  for (const ins of instrucoes) {
    for (const l of quebrarPorLargura(limpar(ins, f.italica), f.italica, 8.5, LARGURA - 2 * MARGEM)) {
      pagina.drawText(l, { x: MARGEM, y, size: 8.5, font: f.italica, color: COR_SUAVE });
      y -= 11;
    }
  }
  return { pagina, y: y - 6 };
}

/** Desenha a linha da folha. As linhas do meio do parágrafo são
 *  esticadas até a margem (espaço entre palavras distribuído), como a
 *  escrita à mão ocupa a linha inteira; a última linha do parágrafo
 *  fica alinhada à esquerda. */
function desenharLinhaFolha(pagina: PDFPage, fonte: PDFFont, l: LinhaFolha, tamanho: number, y: number, cor: ReturnType<typeof rgb>) {
  const x0 = MARGEM + 3 + (l.recuo ? RECUO_PARAGRAFO : 0);
  const largura = LARGURA_FOLHA - (l.recuo ? RECUO_PARAGRAFO : 0);
  const palavras = l.texto.split(' ').filter(Boolean);
  const espacoNormal = fonte.widthOfTextAtSize(' ', tamanho);
  const somaPalavras = palavras.reduce((a, p) => a + fonte.widthOfTextAtSize(p, tamanho), 0);
  const gap = palavras.length > 1 ? (largura - somaPalavras) / (palavras.length - 1) : espacoNormal;
  // Não estica a última linha nem linhas curtas demais (ficaria feio)
  if (l.ultima || palavras.length < 2 || gap > espacoNormal * 4) {
    pagina.drawText(l.texto, { x: x0, y, size: tamanho, font: fonte, color: cor });
    return;
  }
  let x = x0;
  for (const p of palavras) {
    pagina.drawText(p, { x, y, size: tamanho, font: fonte, color: cor });
    x += fonte.widthOfTextAtSize(p, tamanho) + gap;
  }
}

function folhaDeProva(doc: PDFDocument, f: Fontes, op: { titulo: string; subtitulo: string; instrucoes: string[]; proposta?: string | null; numLinhas: number; linhas?: LinhaFolha[]; tamanho?: number; cor?: ReturnType<typeof rgb> }) {
  const { pagina, y: yIni } = cabecalho(doc, f, op.titulo, op.subtitulo, op.instrucoes);
  let y = yIni;
  if (op.proposta) {
    const ls = quebrarPorLargura(limpar(`Proposta: ${op.proposta}`, f.regular), f.regular, 8.5, LARGURA - 2 * MARGEM).slice(0, 5);
    for (const l of ls) { pagina.drawText(l, { x: MARGEM, y, size: 8.5, font: f.regular, color: COR_TEXTO }); y -= 11; }
    y -= 4;
  }
  const alturaDisponivel = y - MARGEM + 6;
  const alturaLinha = Math.min(24, alturaDisponivel / op.numLinhas);
  pagina.drawRectangle({ x: MARGEM - 26, y: y - alturaLinha * op.numLinhas - 4, width: LARGURA - 2 * MARGEM + 30, height: alturaLinha * op.numLinhas + 8, borderColor: rgb(0.8, 0.78, 0.8), borderWidth: 0.6 });
  for (let i = 0; i < op.numLinhas; i++) {
    const base = y - alturaLinha * (i + 1) + 4;
    pagina.drawText(String(i + 1).padStart(2, '0'), { x: MARGEM - 20, y: base + 2, size: 7.5, font: f.regular, color: COR_SUAVE });
    pagina.drawLine({ start: { x: MARGEM, y: base }, end: { x: LARGURA - MARGEM, y: base }, thickness: 0.5, color: rgb(0.55, 0.55, 0.58) });
    const l = op.linhas?.[i];
    if (l && op.tamanho) desenharLinhaFolha(pagina, f.letra, l, op.tamanho, base + 2.5, op.cor || COR_MODELO);
  }
}

// ---------- Pautas altas (aquecimento e textos curtos) ----------

function pauta(p: Pagina, f: Fontes, texto: string | null, cor = COR_COBRIR) {
  const ALTURA_PAUTA = 34;
  const tamanho = 12 / XHEIGHT[f.estilo]; // minúscula batendo na tracejada (12pt acima da base)
  const base = p.y - ALTURA_PAUTA + 6;
  p.pagina.drawLine({ start: { x: MARGEM, y: base + 12 }, end: { x: LARGURA - MARGEM, y: base + 12 }, thickness: 0.4, color: rgb(0.75, 0.7, 0.73), dashArray: [2, 2] });
  p.pagina.drawLine({ start: { x: MARGEM, y: base }, end: { x: LARGURA - MARGEM, y: base }, thickness: 0.8, color: rgb(0.35, 0.35, 0.35) });
  if (texto) p.pagina.drawText(texto, { x: MARGEM + 2, y: base + 0.5, size: tamanho, font: f.letra, color: cor });
  p.y -= ALTURA_PAUTA;
}

function garantir(doc: PDFDocument, p: Pagina, espaco: number): Pagina {
  if (p.y - espaco >= MARGEM) return p;
  return { pagina: doc.addPage([LARGURA, ALTURA]), y: ALTURA - MARGEM };
}

const AQUECIMENTO_PADRAO = ['a o e c', 'i u m n', 'r s v x z', 'l t b d h k', 'f g j p q y', 'á à â ã é ê í ó ô õ ú ç', 'ção ões nh lh rr ss qu gu', 'A B C D E F G H', 'I J L M N O P Q', 'R S T U V X Z'];

// ---------- Geração ----------

export type OpcoesCaderno = {
  faseId: string;
  tipo: TipoTreino;
  estilo: EstiloLetra;
  textoBase?: string | null;
  titulo: string;
  proposta?: string | null;
  praticaId?: string | null;
  temaId?: string | null;
  grupoId?: string | null;
  origem?: 'redacao_corrigida' | 'manual' | 'banco_geral' | 'redacao_treino';
  pontosChave?: string[];
  linhasFolha?: number;
  /** Tamanho já ajustado por ajustarNaFolha (folha de prova). */
  tamanhoFolha?: number;
};

export async function gerarCadernoCaligrafia(admin: SupabaseClient, op: OpcoesCaderno): Promise<{ ok: true; caderno: Record<string, unknown> } | { ok: false; motivo: string }> {
  const { doc, fontes: f } = await prepararDoc(op.estilo);
  const subtitulo = `${TIPO_TREINO_LABEL[op.tipo]} · ${ESTILO_LABEL[op.estilo]} · use a caneta da prova`;
  let focoLetras: string[] = [];

  if (op.tipo === 'aquecimento') {
    const { data: cadernosFase } = await admin.from('estudo_caderno_caligrafia').select('id').eq('fase_id', op.faseId);
    const ids = (cadernosFase || []).map((c) => c.id);
    const { data: analises } = ids.length > 0
      ? await admin.from('estudo_caderno_caligrafia_pratica').select('letras_atencao').in('caderno_id', ids).not('feedback_geral', 'is', null).order('created_at', { ascending: false }).limit(3)
      : { data: [] as { letras_atencao: string[] | null }[] };
    focoLetras = Array.from(new Set((analises || []).flatMap((a) => a.letras_atencao || []).map((l) => String(l).trim()).filter(Boolean))).slice(0, 6);
    const grupos = focoLetras.length > 0 ? [...focoLetras.map((l) => Array(6).fill(l).join('  ')), ...AQUECIMENTO_PADRAO.slice(0, 4)] : AQUECIMENTO_PADRAO;
    let p = cabecalho(doc, f, op.titulo, subtitulo, [
      'Cubra as letras cinza devagar, sem apertar a caneta, e repita cada linha na pauta vazia logo abaixo.',
      'Linha cheia = base, onde as letras apoiam. Tracejada = altura das minúsculas. Hastes (b, d, l, t) sobem acima dela; pernas (g, j, p, q) descem abaixo da base.',
      focoLetras.length > 0 ? `Foco desta sessão, tirado das suas análises: ${focoLetras.join(', ')}.` : 'Depois de enviar a foto e pedir a análise, o próximo aquecimento vem focado nas letras que você mais precisa treinar.',
    ]);
    // Divide o grupo em linhas que caibam na largura (a cursiva é larga).
    const tamanhoPauta = 12 / XHEIGHT[f.estilo];
    const larguraUtil = LARGURA - 2 * MARGEM - 8;
    const linhasAquecimento: string[] = [];
    for (const g of grupos) {
      let atual: string[] = [];
      for (const token of g.split(' ').filter(Boolean)) {
        const tentativa = [...atual, token].join('    ');
        if (atual.length > 0 && f.letra.widthOfTextAtSize(limpar(tentativa, f.letra), tamanhoPauta) > larguraUtil) {
          linhasAquecimento.push(atual.join('    '));
          atual = [token];
        } else {
          atual.push(token);
        }
      }
      if (atual.length > 0) linhasAquecimento.push(atual.join('    '));
    }
    for (const linha of linhasAquecimento) {
      p = garantir(doc, p, 34 * 2 + 6);
      pauta(p, f, limpar(linha, f.letra));
      pauta(p, f, null);
      p.y -= 6;
    }
  } else if (op.tipo === 'cobrir' || op.tipo === 'copiar') {
    const texto = String(op.textoBase || '');
    let p = cabecalho(doc, f, op.titulo, subtitulo, op.tipo === 'cobrir'
      ? ['Passe a caneta por cima da linha cinza e repita a mesma linha na pauta vazia de baixo.']
      : ['Leia a linha-modelo e copie nas duas pautas abaixo: a 1ª devagar, a 2ª no ritmo natural.']);
    const tamanho = 12 / XHEIGHT[f.estilo];
    for (const par of paragrafosDe(texto)) {
      for (const linha of quebrarPorLargura(limpar(par, f.letra), f.letra, tamanho, LARGURA - 2 * MARGEM - 6)) {
        p = garantir(doc, p, 34 * 3 + 6);
        if (op.tipo === 'cobrir') {
          pauta(p, f, linha);
          pauta(p, f, null);
        } else {
          pauta(p, f, linha, COR_MODELO);
          pauta(p, f, null);
          pauta(p, f, null);
        }
        p.y -= 6;
      }
    }
  } else {
    // Folha de prova: cobrir, copiar ou simulado em branco
    const numLinhas = Math.min(Math.max(op.linhasFolha || 30, 10), 40);
    const paragrafos = paragrafosDe(String(op.textoBase || ''));
    const tamanho = op.tamanhoFolha || 13;
    const linhas = op.tipo === 'simulado' ? undefined : distribuirNaFolha(paragrafos, f.letra, tamanho).slice(0, numLinhas);
    if (op.tipo === 'cobrir_folha') {
      folhaDeProva(doc, f, { titulo: op.titulo, subtitulo, proposta: op.proposta, numLinhas, linhas, tamanho, cor: COR_COBRIR, instrucoes: ['Folha 1: cubra o texto cinza, linha por linha, no ritmo da prova. Folha 2: escreva o mesmo texto sozinho, sem pular linhas e sem passar da margem.'] });
      folhaDeProva(doc, f, { titulo: `${op.titulo} — folha 2`, subtitulo, proposta: op.proposta, numLinhas, instrucoes: ['Agora sem o modelo: reescreva o texto da folha 1 com a sua letra.'] });
    } else if (op.tipo === 'copiar_folha') {
      folhaDeProva(doc, f, { titulo: `${op.titulo} — modelo`, subtitulo, proposta: op.proposta, numLinhas, linhas, tamanho, cor: COR_MODELO, instrucoes: ['Este é o modelo, já distribuído nas linhas como deve ficar na prova. Copie na folha 2 respeitando a mesma divisão de linhas e parágrafos.'] });
      folhaDeProva(doc, f, { titulo: `${op.titulo} — folha 2`, subtitulo, proposta: op.proposta, numLinhas, instrucoes: ['Copie o modelo da folha 1 aqui.'] });
    } else {
      folhaDeProva(doc, f, { titulo: op.titulo, subtitulo, proposta: op.proposta, numLinhas, instrucoes: [`Escreva o texto completo como na prova, entre as linhas do edital, sem modelo. Cronometre o tempo.${op.pontosChave && op.pontosChave.length > 0 ? ` Ideias centrais para usar: ${op.pontosChave.join('; ')}.` : ''}`] });
    }
  }

  const pdfBytes = await doc.save();
  const path = `caligrafia/${crypto.randomUUID()}.pdf`;
  const { error: uploadError } = await admin.storage.from(ESTUDO_BUCKET).upload(path, Buffer.from(pdfBytes), { contentType: 'application/pdf', upsert: false });
  if (uploadError) {
    console.error('Erro subindo PDF do caderno de caligrafia:', uploadError);
    return { ok: false, motivo: 'PDF gerado, mas não deu pra salvar agora.' };
  }
  const { data: publicUrlData } = admin.storage.from(ESTUDO_BUCKET).getPublicUrl(path);

  // BUG_RLS_RETURNING: id gerado aqui, insert sem .select().
  const agora = new Date().toISOString();
  const caderno = {
    id: crypto.randomUUID(),
    fase_id: op.faseId,
    pratica_id: op.praticaId || null,
    tema_id: op.temaId || null,
    grupo_id: op.grupoId || null,
    origem: op.origem || 'manual',
    tipo_treino: op.tipo,
    estilo_letra: op.estilo,
    modo: op.tipo.startsWith('cobrir') ? 'cobrir' : 'copiar',
    titulo: op.titulo,
    texto_base: op.textoBase && String(op.textoBase).trim() ? String(op.textoBase).normalize('NFC') : '(aquecimento de letras)',
    proposta: op.proposta || null,
    pdf_url: publicUrlData.publicUrl,
    foco_letras: focoLetras.length > 0 ? focoLetras : null,
    pontos_chave: op.pontosChave && op.pontosChave.length > 0 ? op.pontosChave : null,
    gerado_em: agora,
    created_at: agora,
  };
  const { error: errInsert } = await admin.from('estudo_caderno_caligrafia').insert([caderno]);
  if (errInsert) {
    console.error('Erro salvando registro do caderno de caligrafia:', errInsert);
    return { ok: false, motivo: 'PDF gerado, mas não deu pra registrar agora.' };
  }
  return { ok: true, caderno };
}
