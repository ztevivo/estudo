import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini, fonteIAAtiva, registrarResultadoIA, parseJsonIA } from '@/lib/ia/gemini';
import { carregarRegrasDiscursiva, regrasParaPrompt, MODALIDADE_LABEL } from '@/lib/estudo/contextoDiscursiva';
import { gerarCadernoCaligrafia, ajustarNaFolha, paragrafosDe, TIPO_TREINO_LABEL, type EstiloLetra, type TipoTreino } from '@/lib/estudo/cadernoCaligrafiaPdf';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const VERSAO = '2026-09-24.folha-norma-padrao';
const TIPO_DADO = 'redacao_treino_caligrafia_ia';
const TREINOS_VALIDOS: TipoTreino[] = ['aquecimento', 'cobrir_folha', 'copiar_folha', 'simulado'];
// Densidade média de letra de mão na folha, por estilo.
const PALAVRAS_POR_LINHA: Record<EstiloLetra, number> = { forma: 11, cursiva: 10 };
export const maxDuration = 60;

const contarPalavras = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/** Treinos de caligrafia sobre uma redação do concurso — pedido de
 *  o dono em 24/set/2026, refeito no mesmo dia:
 *  1. A IA escreve o texto no formato da prova (regras do edital).
 *  2. Uma SEGUNDA chamada revisa o texto só pela norma-padrão cobrada
 *     em prova (ortografia do Acordo vigente, acentuação, crase,
 *     concordância, regência, colocação, pontuação).
 *  3. O servidor distribui o texto nas linhas da folha no estilo de
 *     letra escolhido; se não couber entre o mínimo e o máximo do
 *     edital, pede UM ajuste de tamanho à IA (mantendo a revisão).
 *  4. Gera um caderno SEPARADO para cada treino escolhido, todos com o
 *     mesmo grupo — cada um com foto e análise próprias. */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { faseId, eixo, praticaId } = body;
  let temaId: string | null = body.temaId || null;
  const estilo: EstiloLetra = body.estilo === 'cursiva' ? 'cursiva' : 'forma';
  const treinos: TipoTreino[] = (Array.isArray(body.treinos) ? body.treinos : ['cobrir_folha', 'simulado']).filter((t: TipoTreino) => TREINOS_VALIDOS.includes(t));
  if (!faseId || treinos.length === 0) return NextResponse.json({ ok: false, motivo: 'Escolha pelo menos um treino.' }, { status: 400 });

  const grupoId = crypto.randomUUID();
  const precisaTexto = treinos.some((t) => t !== 'aquecimento');

  // Só aquecimento: não precisa de IA.
  if (!precisaTexto) {
    const r = await gerarCadernoCaligrafia(supabaseAdmin, { faseId, tipo: 'aquecimento', estilo, titulo: 'Aquecimento de letras', grupoId, origem: 'manual' });
    if (!r.ok) return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 500 });
    return NextResponse.json({ ok: true, versao: VERSAO, cadernos: [r.caderno] });
  }

  if (!(await fonteIAAtiva(supabaseAdmin, TIPO_DADO))) {
    return NextResponse.json({ ok: false, motivo: 'A redação de treino por IA está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }

  // 25/set/2026: treinar a letra com a PRÓPRIA redação do aluno. A IA
  // só revisa a norma-padrão (mantém ideias e estrutura) — copiar os
  // próprios erros reforçaria o erro.
  let textoDoAluno: string | null = null;
  if (praticaId) {
    const { data: pratica } = await supabaseAdmin.from('estudo_fase_tema_pratica').select('texto_redacao, tema_id').eq('id', praticaId).maybeSingle();
    if (!pratica?.texto_redacao) return NextResponse.json({ ok: false, motivo: 'Esta prática não tem o texto da redação.' }, { status: 400 });
    textoDoAluno = pratica.texto_redacao.normalize('NFC').trim();
    temaId = pratica.tema_id;
  }

  const { data: tema } = temaId
    ? await supabaseAdmin.from('estudo_fase_tema').select('id, titulo, area, enunciado, contexto_ia, espelho_texto, item_id').eq('id', temaId).maybeSingle()
    : { data: null };
  const regras = await carregarRegrasDiscursiva(supabaseAdmin, faseId, tema?.item_id || null);
  const ef = regras.efetiva;
  const linhasMax = ef?.linhas_max ?? 30;
  const linhasMin = ef?.linhas_min ?? Math.max(linhasMax - 5, 10);
  const alvoLinhas = Math.round((linhasMin + linhasMax) / 2 + 1);
  const palavrasAlvo = alvoLinhas * PALAVRAS_POR_LINHA[estilo];

  const assunto = tema?.titulo || (eixo ? String(eixo) : null)
    || (regras.temasEdital.length > 0 ? regras.temasEdital[Math.floor(Math.random() * regras.temasEdital.length)] : null);
  if (!assunto) return NextResponse.json({ ok: false, motivo: 'Escolha um tema ou cadastre os eixos do edital para a IA saber sobre o que escrever.' }, { status: 400 });
  const proposta = tema?.enunciado ? tema.enunciado.slice(0, 400) : assunto;

  let gerado: { titulo?: string; texto?: string; pontos_chave?: string[] } | null = null;
  if (textoDoAluno) {
    gerado = { titulo: `Minha redação — ${assunto}`, texto: textoDoAluno, pontos_chave: [] };
  } else {
    // ---------- 1. Escrita ----------
    let prompt = `Você é um professor que escreve textos-modelo de provas discursivas${regras.banca ? ` no padrão da banca ${regras.banca}` : ''}.\n\n`;
    prompt += regrasParaPrompt(regras);
    prompt += `\nEscreva um texto COMPLETO, como um candidato nota máxima escreveria na prova, sobre: "${assunto}".\n`;
    if (tema?.enunciado) prompt += `Proposta/enunciado:\n"""\n${tema.enunciado}\n"""\n`;
    if (tema?.contexto_ia) prompt += `Contexto: ${tema.contexto_ia}\n`;
    if (tema?.espelho_texto) prompt += `Espelho da banca para este tema (siga o que ele valoriza):\n"""\n${tema.espelho_texto}\n"""\n`;
    prompt += `\nRegras do texto:\n`;
    prompt += `- Modalidade: ${MODALIDADE_LABEL[ef?.modalidade || 'redacao']}${ef?.tipo_texto ? `, ${ef.tipo_texto}` : ''}.\n`;
    prompt += `- Estrutura: ${ef?.estrutura_exigida && ef.estrutura_exigida.length > 0 ? ef.estrutura_exigida.join(', ') : 'introdução, desenvolvimento e conclusão'}, em 4 ou 5 parágrafos, sem acrescentar partes que o edital não pede.\n`;
    prompt += `- Tamanho: cerca de ${palavrasAlvo} palavras (o texto precisa ocupar entre ${linhasMin} e ${linhasMax} linhas manuscritas).\n`;
    prompt += `- Um parágrafo por linha no JSON (use \\n entre parágrafos). Sem título, sem marcadores, sem markdown.\n`;
    prompt += `- Norma-padrão impecável. Conteúdo correto: cite só leis, dados e conceitos reais que você tem certeza de que existem.\n`;
    prompt += `\nResponda SOMENTE em JSON válido: {"titulo": "título curto do assunto", "texto": "o texto completo", "pontos_chave": ["3 a 5 ideias centrais"]}`;

    const escrita = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.gerar-redacao-treino-caligrafia', rota: 'gerar-redacao-treino-caligrafia', tipoDado: TIPO_DADO, parts: [{ text: prompt }], json: true });
    if (!escrita.ok) {
      await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
      return NextResponse.json({ ok: false, motivo: escrita.motivo }, { status: 502 });
    }
    gerado = parseJsonIA<{ titulo?: string; texto?: string; pontos_chave?: string[] }>(escrita.texto);
    if (!gerado?.texto || contarPalavras(gerado.texto) < 80) {
      await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
      return NextResponse.json({ ok: false, motivo: 'A IA não devolveu um texto completo. Tenta de novo.' }, { status: 502 });
    }

  }
  if (!gerado?.texto) return NextResponse.json({ ok: false, motivo: 'Sem texto para gerar os treinos.' }, { status: 400 });
  let texto = gerado.texto.normalize('NFC').trim();
  const tituloGerado = gerado.titulo;
  const pontosGerados = (gerado.pontos_chave || []).filter(Boolean);

  // ---------- 2. Revisão pela norma-padrão (e 3. ajuste de tamanho, se preciso) ----------
  async function revisar(t: string, palavras?: number): Promise<string> {
    let p = `Você é revisor de provas discursivas de concursos públicos. Revise o texto abaixo pela norma-padrão da língua portuguesa cobrada em prova: ortografia do Acordo Ortográfico vigente, acentuação, uso da crase, concordância verbal e nominal, regência, colocação pronominal, pontuação e adequação vocabular (sem gírias, sem oralidade, sem primeira pessoa do singular).\n`;
    if (palavras) p += `Além disso, ajuste o tamanho para cerca de ${palavras} palavras (hoje tem ${contarPalavras(t)}), mantendo a mesma estrutura de parágrafos e as mesmas ideias.\n`;
    else p += `Não mude o conteúdo nem a estrutura; corrija só o que estiver fora da norma.\n`;
    p += `Mantenha um parágrafo por linha (\\n entre parágrafos).\n\nTEXTO:\n"""\n${t}\n"""\n\nResponda SOMENTE em JSON válido: {"texto": "texto revisado", "correcoes": ["o que foi corrigido, se algo"]}`;
    const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.revisar-redacao-treino-caligrafia', rota: 'revisar-redacao-treino-caligrafia', tipoDado: TIPO_DADO, parts: [{ text: p }], json: true });
    if (!r.ok) return t;
    const rev = parseJsonIA<{ texto?: string }>(r.texto);
    return rev?.texto && contarPalavras(rev.texto) >= 80 ? rev.texto.normalize('NFC').trim() : t;
  }

  texto = await revisar(texto);
  let ajuste = await ajustarNaFolha(paragrafosDe(texto), estilo, linhasMin, linhasMax);
  let aviso: string | null = null;
  // Na redação do próprio aluno não mexemos no tamanho: só avisamos.
  if (!ajuste.ok && !textoDoAluno) {
    const fator = alvoLinhas / Math.max(ajuste.linhasNoPadrao, 1);
    texto = await revisar(texto, Math.round(contarPalavras(texto) * fator));
    ajuste = await ajustarNaFolha(paragrafosDe(texto), estilo, linhasMin, linhasMax);
  }
  if (!ajuste.ok) {
    aviso = ajuste.motivo === 'longo'
      ? `O texto ficou um pouco maior que ${linhasMax} linhas na sua letra; o final foi cortado na folha.`
      : `O texto ficou com menos de ${linhasMin} linhas na sua letra; complete a folha com uma frase de conclusão sua.`;
  }
  await registrarResultadoIA(supabaseAdmin, TIPO_DADO, true);

  // ---------- 4. Um caderno por treino ----------
  const tituloBase = tituloGerado || assunto;
  const cadernos: Record<string, unknown>[] = [];
  for (const tipo of treinos) {
    const r = await gerarCadernoCaligrafia(supabaseAdmin, {
      faseId,
      tipo,
      estilo,
      textoBase: tipo === 'aquecimento' ? null : texto,
      titulo: tipo === 'aquecimento' ? 'Aquecimento de letras' : tituloBase,
      proposta: tipo === 'aquecimento' ? null : proposta,
      temaId: tema?.id || null,
      grupoId,
      praticaId: praticaId || null,
      origem: textoDoAluno ? 'redacao_corrigida' : 'redacao_treino',
      pontosChave: pontosGerados,
      linhasFolha: linhasMax,
      tamanhoFolha: ajuste.ok ? ajuste.tamanho : undefined,
    });
    if (!r.ok) return NextResponse.json({ ok: false, motivo: `${TIPO_TREINO_LABEL[tipo]}: ${r.motivo}`, cadernos }, { status: 500 });
    cadernos.push(r.caderno);
  }

  return NextResponse.json({ ok: true, versao: VERSAO, cadernos, aviso, linhas: ajuste.ok ? ajuste.linhas.length : null });
}
