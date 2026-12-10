/** Modelos de avaliação por BANCA (02/out/2026, pedido do dono).
 *  Cada banca aplica regras diferentes conforme certame, localidade, mês
 *  e ano — o sistema REGISTRA cada forma de calcular e, ao escolher a
 *  banca, oferece os modelos dela pra preencher o cargo sozinho.
 *  O Markdown (formato da tela "Importar regras da prova") é a fonte da
 *  verdade: aplicar = parse + aplicarImportacaoProva + marca na fase. */

import { supabase } from './client';
import { requireUserId } from './auth-helpers';
import { updateFase } from './estudo';
import { aplicarImportacaoProva, type OpcoesImportacaoProva, type ResultadoImportacaoProva } from './estudo-importar-prova';
import { parseMarkdownRegrasProva, normalizarTexto, type RegrasProvaImportadas } from '@/lib/estudo/parseMarkdownRegrasProva';
import { FORMATO_QUESTOES_LABEL, FORMULA_NOTA_FINAL_LABEL } from '@/types/estudo';
import type { ModeloAvaliacao, SalvarModeloAvaliacaoInput } from '@/types/estudo';

const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** Resumo de uma linha pra listas ("A–D · 50 questões · 100 pts · PF = PO + PD"). */
export function resumirRegrasProva(parsed: RegrasProvaImportadas): string {
  const partes: string[] = [];
  if (parsed.prova.formato_questoes) partes.push(FORMATO_QUESTOES_LABEL[parsed.prova.formato_questoes]);
  const questoes = parsed.regras.reduce((s, r) => s + (r.questoes || 0), 0);
  const pontos = parsed.regras.reduce((s, r) => s + (r.total_pontos || 0), 0);
  if (questoes) partes.push(`${questoes} questões`);
  if (parsed.prova.composicao_nota_objetiva === 'media_ponderada') {
    const pesos = parsed.regras.map((r) => fmt(r.peso ?? 1)).join(':');
    partes.push(`PO = média ponderada das regras (${pesos})`);
  } else if (pontos) partes.push(`${fmt(pontos)} pts na objetiva`);
  if (parsed.prova.minimo_objetiva_valor != null) {
    partes.push(`mín. objetiva ${fmt(parsed.prova.minimo_objetiva_valor)}${parsed.prova.minimo_objetiva_tipo === 'percentual' ? '%' : ' pts'}`);
  }
  if (parsed.regras.some((r) => (r.desconto_por_erro || 0) > 0)) partes.push('com desconto por erro');
  if (parsed.discursiva?.nota_maxima != null) partes.push(`discursiva 0–${fmt(parsed.discursiva.nota_maxima)}`);
  if (parsed.prova.formula_nota_final) partes.push(FORMULA_NOTA_FINAL_LABEL[parsed.prova.formula_nota_final]);
  return partes.join(' · ');
}

export async function listarModelosAvaliacao(banca?: string | null): Promise<ModeloAvaliacao[]> {
  const { data, error } = await supabase
    .from('estudo_modelo_avaliacao')
    .select('*')
    .order('ano', { ascending: false, nullsFirst: false })
    .order('mes', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (error) {
    console.error('Error listando modelos de avaliação:', error);
    return [];
  }
  const todos = (data || []) as ModeloAvaliacao[];
  if (!banca) return todos;
  const alvo = normalizarTexto(banca);
  return todos.filter((m) => normalizarTexto(m.banca) === alvo);
}

export async function getModeloAvaliacao(id: string): Promise<ModeloAvaliacao | null> {
  const { data, error } = await supabase.from('estudo_modelo_avaliacao').select('*').eq('id', id).maybeSingle();
  if (error) {
    console.error('Error buscando modelo de avaliação:', error);
    return null;
  }
  return data as ModeloAvaliacao | null;
}

/** Cria ou atualiza (se `id`). Preenche formato/fórmula/resumo a partir do MD. */
export async function salvarModeloAvaliacao(input: SalvarModeloAvaliacaoInput, id?: string): Promise<ModeloAvaliacao | null> {
  const parsed = parseMarkdownRegrasProva(input.markdown);
  const registro = {
    ...input,
    banca: input.banca.trim(),
    nome: input.nome.trim(),
    formato_questoes: input.formato_questoes ?? parsed.prova.formato_questoes,
    formula_nota_final: input.formula_nota_final ?? parsed.prova.formula_nota_final,
    resumo: input.resumo ?? resumirRegrasProva(parsed),
    updated_at: new Date().toISOString(),
  };
  // BUG_RLS_RETURNING: grava sem .select(), relê separado.
  if (id) {
    const { error } = await supabase.from('estudo_modelo_avaliacao').update(registro).eq('id', id);
    if (error) throw error;
    return getModeloAvaliacao(id);
  }
  const novoId = crypto.randomUUID();
  const ownerId = await requireUserId();
  const { error } = await supabase.from('estudo_modelo_avaliacao').insert([{ ...registro, id: novoId, owner_id: ownerId }]);
  if (error) throw error;
  return getModeloAvaliacao(novoId);
}

export async function apagarModeloAvaliacao(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_modelo_avaliacao').delete().eq('id', id);
  if (error) {
    console.error('Error apagando modelo de avaliação:', error);
    return false;
  }
  return true;
}

/** Aplica o modelo na fase: grava formato, fórmula, mínimos, regras,
 *  discursiva — e registra na fase qual modelo foi usado. */
export async function aplicarModeloAvaliacao(
  modeloId: string,
  faseId: string,
  cargoId: string,
  opcoes: OpcoesImportacaoProva = { modoRegras: 'substituir', criarDisciplinasFaltantes: true },
): Promise<ResultadoImportacaoProva> {
  const modelo = await getModeloAvaliacao(modeloId);
  if (!modelo) throw new Error('Modelo de avaliação não encontrado.');
  const parsed = parseMarkdownRegrasProva(modelo.markdown);
  const resultado = await aplicarImportacaoProva(faseId, cargoId, parsed, opcoes);
  await updateFase(faseId, { modelo_avaliacao_id: modeloId, modelo_avaliacao_aplicado_em: new Date().toISOString() });
  return resultado;
}
