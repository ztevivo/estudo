import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini, fonteIAAtiva, registrarResultadoIA, parseJsonIA } from '@/lib/ia/gemini';
import { carregarRegrasDiscursiva } from '@/lib/estudo/contextoDiscursiva';
import { similaridadeTexto } from '@/lib/estudo/similaridadeTexto';
import type { PropostaImportacao, RegrasExtraidasEdital } from '@/types/estudo';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const VERSAO = '2026-09-24.importar-edital';
const TIPO_DADO = 'importar_regras_edital_ia';
const LIMITE_CARACTERES = 400_000;
export const maxDuration = 60;

const CAMPOS_CONFIG = [
  'modalidade', 'tipo_texto', 'estrutura_exigida', 'linhas_min', 'linhas_max', 'efeito_linhas_fora', 'penalidade_linhas_texto',
  'linhas_definidas_no_caderno', 'nota_maxima', 'nota_minima', 'nota_minima_tipo', 'barreira_posicao_max', 'barreira_texto',
  'duracao_minutos', 'tempo_compartilhado', 'manuscrita', 'instrumento', 'rascunho_conta', 'peso_nota_final_texto', 'recurso_texto',
  'formula_nota', 'formula_texto', 'desconto_por_erro',
] as const;

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const parecido = (a: string, b: string) => norm(a) === norm(b) || similaridadeTexto(norm(a), norm(b)) >= 50;
const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Importar regras do edital — pedido em 24/set/2026.
 *  Recebe o edital em Markdown (ou texto), a IA extrai TUDO sobre a
 *  prova discursiva do cargo desta fase — inclusive regras que não se
 *  encaixam em nenhum campo pré-definido (viram "regra adicional") — e
 *  o servidor compara com o que já está cadastrado. Nada é gravado
 *  aqui: a tela mostra o que é novo, o que diverge e o que só existe no
 *  sistema, e o usuário escolhe o que aplicar. */
export async function POST(req: NextRequest) {
  if (!(await fonteIAAtiva(supabaseAdmin, TIPO_DADO))) {
    return NextResponse.json({ ok: false, motivo: 'A leitura de edital por IA está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }
  const { faseId, texto } = await req.json();
  if (!faseId || !texto || String(texto).trim().length < 200) {
    return NextResponse.json({ ok: false, motivo: 'Cole o edital (ou pelo menos a parte da prova discursiva) para analisar.' }, { status: 400 });
  }
  const conteudo = String(texto).slice(0, LIMITE_CARACTERES);

  const atual = await carregarRegrasDiscursiva(supabaseAdmin, faseId);
  // Pega também critérios/zeradores/guia ligados a itens (carregarRegras
  // só devolve os da prova inteira quando não recebe item).
  const [{ data: criteriosTodos }, { data: zeradoresTodos }, { data: guiaTodo }] = await Promise.all([
    supabaseAdmin.from('estudo_fase_criterio').select('*').eq('fase_id', faseId),
    supabaseAdmin.from('estudo_fase_discursiva_zerador').select('*').eq('fase_id', faseId),
    supabaseAdmin.from('estudo_fase_discursiva_guia').select('*').eq('fase_id', faseId),
  ]);

  let prompt = `Você é especialista em editais de concursos públicos brasileiros. Leia o edital abaixo e extraia TUDO o que ele define sobre a PROVA DISCURSIVA (redação, questões discursivas, peça, estudo de caso) do cargo "${atual.cargoNome || 'não informado'}"${atual.banca ? ` (banca ${atual.banca})` : ''}.\n`;
  prompt += `Se o edital tiver vários cargos com provas discursivas diferentes, extraia SOMENTE as regras do cargo "${atual.cargoNome}". Regras gerais que valem para todos os cargos também entram.\n`;
  prompt += `Regras de extração:\n`;
  prompt += `- Use null para tudo que o edital NÃO informa. Nunca deduza nem complete com o padrão de outra banca.\n`;
  prompt += `- Para cada informação, indique o item/subitem do edital de onde veio.\n`;
  prompt += `- Se a prova tiver mais de um texto (ex.: 2 questões + 1 redação/peça), liste cada um em "itens" com as regras próprias.\n`;
  prompt += `- Qualquer regra relevante para a prova discursiva que não caiba nos campos (ex.: uso de dicionário, título obrigatório, número mínimo de parágrafos, penalidade por rasura, critério de desempate da discursiva) vai em "regras_adicionais".\n`;
  prompt += `- "formula_nota": "soma_criterios" (pontos por critério somados), "cebraspe_nc_ne" (NC − 2 × NE / TL), "media_itens", ou "personalizada" (descreva em "formula_texto").\n`;
  prompt += `- "efeito_linhas_fora": "zera", "desconta", "sem_efeito" ou "nao_informado". "efeito" dos zeradores: "zera", "desconta" ou "elimina". "verificavel_por_ia" é true só quando dá para perceber lendo o texto digitado (fuga ao tema sim; escrever a lápis ou letra ilegível não).\n`;
  prompt += `- "modalidade": "redacao", "questao_discursiva", "caso_concreto", "peca" ou "estudo_caso". "grupo" dos critérios: "conteudo", "expressao" ou null.\n\n`;
  prompt += `Responda SOMENTE em JSON válido neste formato:\n`;
  prompt += `{"encontrou": true, "observacao": "resumo curto do que achou ou do que ficou ambíguo", "config": {${CAMPOS_CONFIG.map((c) => `"${c}": null`).join(', ')}}, "referencias": {"campo": "item do edital"}, `;
  prompt += `"itens": [{"titulo": "", "modalidade": null, "linhas_min": null, "linhas_max": null, "nota_maxima": null, "nota_minima": null, "disciplinas": [], "orientacao": null, "item_edital": null}], `;
  prompt += `"criterios": [{"nome": "", "descricao": null, "peso": null, "grupo": null, "item_edital": null, "item_titulo": null}], `;
  prompt += `"zeradores": [{"descricao": "", "efeito": "zera", "verificavel_por_ia": true, "item_edital": null}], `;
  prompt += `"eixos": ["temas/eixos listados para a discursiva"], "regras_adicionais": [{"titulo": "", "conteudo": "", "item_edital": null}], "regras_dia_prova": "regras do DIA da prova, se o edital trouxer: antecedência e horário dos portões, documentos aceitos, caneta permitida, objetos proibidos, tempo mínimo de permanência, levar o caderno de questões — em tópicos curtos, com o item do edital; null se não houver", "trecho": "a seção do edital sobre a discursiva, copiada"}\n\n`;
  prompt += `EDITAL:\n"""\n${conteudo}\n"""`;

  const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.importar-regras-edital', rota: 'importar-regras-edital', tipoDado: TIPO_DADO, parts: [{ text: prompt }], json: true });
  if (!r.ok) {
    await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
    return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 502 });
  }
  const ext = parseJsonIA<RegrasExtraidasEdital>(r.texto);
  if (!ext) {
    await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
    return NextResponse.json({ ok: false, motivo: 'A IA respondeu num formato inesperado. Tenta de novo.' }, { status: 502 });
  }
  await registrarResultadoIA(supabaseAdmin, TIPO_DADO, true);

  if (!ext.encontrou) {
    return NextResponse.json({ ok: true, versao: VERSAO, encontrou: false, observacao: ext.observacao || 'Não achei regras de prova discursiva para este cargo nesse texto.', propostas: [] });
  }

  // ---------- Comparação com o cadastrado ----------
  const propostas: PropostaImportacao[] = [];
  const ref = ext.referencias || {};
  const cfgAtual = (atual.config || {}) as Record<string, unknown>;
  for (const campo of CAMPOS_CONFIG) {
    const novo = (ext.config as Record<string, unknown> | undefined)?.[campo];
    if (novo == null || (Array.isArray(novo) && novo.length === 0)) continue;
    const velho = cfgAtual[campo];
    if (igual(velho, novo)) continue;
    propostas.push({ id: `config:${campo}`, tipo: 'config', situacao: velho == null ? 'novo' : 'divergente', campo, atual: velho ?? null, novo, item_edital: ref[campo] || null });
  }

  for (const it of ext.itens || []) {
    if (!it?.titulo) continue;
    const existe = atual.itens.find((x) => parecido(x.titulo, it.titulo));
    if (!existe) propostas.push({ id: `item:${it.titulo}`, tipo: 'item', situacao: 'novo', novo: it, item_edital: it.item_edital || null });
  }

  const criteriosAtuais = criteriosTodos || [];
  for (const c of ext.criterios || []) {
    if (!c?.nome) continue;
    const existe = criteriosAtuais.find((x) => parecido(x.nome, c.nome));
    if (!existe) propostas.push({ id: `criterio:${c.nome}`, tipo: 'criterio', situacao: 'novo', novo: c, item_edital: c.item_edital || null });
    else if (c.peso != null && existe.peso_pontos !== c.peso) propostas.push({ id: `criterio:${c.nome}`, tipo: 'criterio', situacao: 'divergente', campo: 'peso', atual: existe.peso_pontos, novo: c, alvo_id: existe.id, item_edital: c.item_edital || null });
  }
  for (const x of criteriosAtuais) {
    if (!(ext.criterios || []).some((c) => c?.nome && parecido(x.nome, c.nome))) propostas.push({ id: `criterio-sobra:${x.id}`, tipo: 'criterio', situacao: 'so_no_sistema', atual: x.nome, alvo_id: x.id, item_edital: x.item_edital || null });
  }

  const zeradoresAtuais = zeradoresTodos || [];
  for (const z of ext.zeradores || []) {
    if (!z?.descricao) continue;
    if (!zeradoresAtuais.some((x) => parecido(x.descricao, z.descricao))) propostas.push({ id: `zerador:${z.descricao}`, tipo: 'zerador', situacao: 'novo', novo: z, item_edital: z.item_edital || null });
  }
  for (const x of zeradoresAtuais) {
    if (!(ext.zeradores || []).some((z) => z?.descricao && parecido(x.descricao, z.descricao))) propostas.push({ id: `zerador-sobra:${x.id}`, tipo: 'zerador', situacao: 'so_no_sistema', atual: x.descricao, alvo_id: x.id, item_edital: x.item_edital || null });
  }

  const eixosNovos = (ext.eixos || []).filter((e) => e && !atual.temasEdital.some((x) => parecido(x, e)));
  if (eixosNovos.length > 0) propostas.push({ id: 'eixos', tipo: 'eixos', situacao: 'novo', novo: eixosNovos, item_edital: ref.eixos || null });

  const regrasAtuais = (guiaTodo || []).filter((g) => g.tipo === 'regra_adicional');
  for (const ra of ext.regras_adicionais || []) {
    if (!ra?.titulo) continue;
    if (!regrasAtuais.some((x) => parecido(x.titulo, ra.titulo))) propostas.push({ id: `regra:${ra.titulo}`, tipo: 'regra_adicional', situacao: 'novo', novo: ra, item_edital: ra.item_edital || null });
  }

  if (ext.regras_dia_prova && String(ext.regras_dia_prova).trim().length > 20) {
    const { data: local } = await supabaseAdmin.from('estudo_local_prova').select('regras_dia').eq('fase_id', faseId).maybeSingle();
    const novo = String(ext.regras_dia_prova).trim();
    if (!local?.regras_dia || norm(local.regras_dia) !== norm(novo)) {
      propostas.push({ id: 'regras_dia', tipo: 'regras_dia', situacao: local?.regras_dia ? 'divergente' : 'novo', atual: local?.regras_dia || null, novo, item_edital: null });
    }
  }

  return NextResponse.json({
    ok: true,
    versao: VERSAO,
    encontrou: true,
    observacao: ext.observacao || null,
    trecho: ext.trecho ? String(ext.trecho).slice(0, 20000) : null,
    referencias: ref,
    formulaNaoSuportada: ext.config?.formula_nota === 'personalizada',
    propostas,
  });
}
