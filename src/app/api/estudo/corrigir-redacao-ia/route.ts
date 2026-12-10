import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini } from '@/lib/ia/gemini';
import { carregarRegrasDiscursiva, regrasParaPrompt, analisarLinhas, calcularResultado, MODALIDADE_LABEL } from '@/lib/estudo/contextoDiscursiva';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);


const FONTE_NOME = 'gemini';
const VERSAO = '2026-09-23.regras-edital';
const FONTE_TIPO_DADO = 'correcao_redacao_ia';

async function fonteEstaAtiva(): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('investimento_fontes_captura').select('ativa').eq('nome', FONTE_NOME).eq('tipo_dado', FONTE_TIPO_DADO).maybeSingle();
  if (error || !data) return true;
  return data.ativa;
}

async function registrarResultado(sucesso: boolean) {
  await supabaseAdmin.rpc('increment_fonte_captura', { p_nome: FONTE_NOME, p_tipo_dado: FONTE_TIPO_DADO, p_campo: sucesso ? 'sucessos_hoje' : 'erros_hoje' });
}

/** Correção de Redação por IA — Nível 1 — pedido em
 *  23/set/2026 (Grupo B). Lê o texto que o próprio aluno escreveu,
 *  aponta erros/inconsistências de português (concordância, coesão,
 *  ortografia, argumentação), dá uma opinião geral, sugere assuntos
 *  pra revisar e — quando fizer sentido — indica links de apoio (sem
 *  inventar URL: só sugere buscar por um termo, nunca afirma que um
 *  link específico existe, já que aqui não há busca na internet
 *  como no Grupo A).
 *
 *  23/set/2026 — Correção com as regras do edital: quando a fase tem
 *  regras cadastradas (estudo_fase_discursiva_config), o prompt inclui
 *  modalidade, critérios, zeradores, linhas, eixos, guia, contexto e
 *  espelho do tema; a IA devolve o % por critério e os zeradores, e a
 *  NOTA e o VEREDITO são calculados aqui no servidor. Sem regras
 *  cadastradas, o prompt é exatamente o de antes. */
export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ ok: false, motivo: 'A chave da API do Gemini ainda não foi configurada no servidor.' }, { status: 500 });
  }
  if (!(await fonteEstaAtiva())) {
    return NextResponse.json({ ok: false, motivo: 'A correção por IA está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }

  const { praticaId } = await req.json();
  if (!praticaId) {
    return NextResponse.json({ ok: false, motivo: 'Prática não informada.' }, { status: 400 });
  }

  const { data: pratica, error: errPratica } = await supabaseAdmin.from('estudo_fase_tema_pratica').select('*, estudo_fase_tema(titulo, area, observacao, contexto_ia, espelho_texto, fase_id, item_id, enunciado)').eq('id', praticaId).maybeSingle();
  if (errPratica || !pratica) {
    return NextResponse.json({ ok: false, motivo: 'Prática não encontrada.' }, { status: 404 });
  }
  if (!pratica.texto_redacao || !pratica.texto_redacao.trim()) {
    return NextResponse.json({ ok: false, motivo: 'Essa prática ainda não tem o texto da redação cadastrado.' }, { status: 400 });
  }

  const temaTitulo: string = pratica.estudo_fase_tema?.titulo || 'tema não informado';
  const faseId: string | null = pratica.estudo_fase_tema?.fase_id || null;
  const regras = faseId ? await carregarRegrasDiscursiva(supabaseAdmin, faseId, pratica.estudo_fase_tema?.item_id || null) : null;
  const comRegras = !!regras?.config;

  let prompt = '';
  if (!comRegras) {
    // Sem regras do edital cadastradas: prompt ORIGINAL, sem mudança.
    prompt = `Você é um professor especialista em correção de redações dissertativo-argumentativas de concursos públicos brasileiros.\n\n`;
    prompt += `Tema proposto: ${temaTitulo}\n\nTexto do aluno:\n"""\n${pratica.texto_redacao}\n"""\n\n`;
    prompt += `Analise esse texto e responda SOMENTE em JSON válido, sem markdown, nesse formato exato:\n`;
    prompt += `{"erros": [{"trecho": "trecho exato do texto com o problema", "tipo": "ortografia|concordância|coesão|argumentação|estrutura", "explicacao": "explicação curta e didática"}], "opiniao_geral": "parágrafo com sua avaliação geral do texto", "assuntos_revisao": ["assunto 1", "assunto 2"], "links_sugeridos": [{"titulo": "nome de um assunto ou busca útil pra estudar isso", "url": ""}]}\n`;
    prompt += `Importante: no campo "links_sugeridos", NUNCA invente uma URL real — deixe "url" sempre vazia (""), só preencha o "titulo" com o que a pessoa deveria buscar/estudar. Se o texto estiver bom e sem erros relevantes, devolva "erros" como lista vazia, mas ainda assim dê uma opinião geral construtiva.`;
  } else {
    const r = regras!;
    const ef = r.efetiva!;
    const tema = pratica.estudo_fase_tema || {};
    prompt = `Você é um corretor experiente de provas discursivas de concursos públicos brasileiros${r.banca ? `, que conhece o padrão de correção da banca ${r.banca}` : ''}. Corrija como a banca corrigiria, aplicando SOMENTE as regras abaixo.\n\n`;
    prompt += regrasParaPrompt(r);
    prompt += `\nPROPOSTA: ${temaTitulo}\n`;
    if (tema.enunciado) prompt += `Enunciado/caso/textos de apoio, como a banca apresentou:\n"""\n${tema.enunciado}\n"""\n`;
    if (tema.area) prompt += `Área/eixo: ${tema.area}\n`;
    if (tema.contexto_ia) prompt += `Contexto do tema: ${tema.contexto_ia}\n`;
    if (tema.observacao) prompt += `Observação do aluno sobre o tema: ${tema.observacao}\n`;
    if (tema.espelho_texto) prompt += `\nESPELHO REAL DA BANCA para este tema (referência oficial, use como principal parâmetro):\n"""\n${tema.espelho_texto}\n"""\n`;
    if (pratica.fotos_folha && pratica.fotos_folha.length > 0) prompt += `\nEste texto foi TRANSCRITO da foto da folha manuscrita, sem correções: legibilidade avaliada como "${pratica.legibilidade_folha || 'não informada'}"${pratica.palavras_ilegiveis ? `, com ${pratica.palavras_ilegiveis} palavra(s) ilegível(is) marcadas como [ilegível]` : ''}. Situações de letra ilegível passam a ser VERIFICÁVEIS: considere-as ao avaliar os zeradores e a norma-padrão (palavra ilegível conta como erro para o corretor).\n`;
    prompt += `\nTexto do aluno (${MODALIDADE_LABEL[ef.modalidade]}):\n"""\n${pratica.texto_redacao}\n"""\n\n`;
    prompt += `Responda SOMENTE em JSON válido, sem markdown, nesse formato exato:\n`;
    prompt += `{"criterios": [{"criterio": "nome exato do critério", "percentual": 0, "comentario": "o que atendeu e o que faltou, citando trechos"}], "zeradores": [{"descricao": "texto exato da situação", "detectado": false, "justificativa": "..."}], "analise_estrutura": "a estrutura exigida foi cumprida? diga parte por parte", "numero_erros_linguisticos": 0, "erros": [{"trecho": "trecho exato do texto com o problema", "tipo": "ortografia|concordância|regência|coesão|argumentação|estrutura|adequação ao tema", "explicacao": "explicação curta e didática"}], "opiniao_geral": "avaliação geral e o que fazer na próxima prática", "assuntos_revisao": ["assunto 1"], "links_sugeridos": [{"titulo": "o que buscar/estudar", "url": ""}]}\n`;
    prompt += `Regras da resposta: avalie TODOS os critérios listados, com o nome exatamente como está acima; "percentual" vai de 0 a 100 e é quanto o texto atingiu daquele critério (não calcule a nota final, o sistema calcula); em "zeradores", responda um item para cada situação verificável listada, com a descrição exatamente como está; NUNCA invente uma URL — deixe "url" vazia; não conte linhas (o sistema faz isso com o número informado pelo aluno); em "numero_erros_linguisticos" conte os desvios de norma-padrão (ortografia, acentuação, concordância, regência, colocação, pontuação que altera sentido, vocabulário inadequado), cada ocorrência uma vez; se houver enunciado com quesitos, verifique se cada quesito foi respondido; se houver textos de apoio, penalize cópia literal; não aplique regra que não esteja listada.`;
  }

  try {
    {
      const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.corrigir-redacao-ia', rota: 'corrigir-redacao-ia', tipoDado: FONTE_TIPO_DADO, parts: [{ text: prompt }] });
      if (!r.ok) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 502 });
      }
      const textoGerado: string = r.texto;

      if (!textoGerado.trim()) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA não conseguiu corrigir essa redação agora.' }, { status: 502 });
      }

      let parsed: { erros?: any[]; opiniao_geral?: string; assuntos_revisao?: string[]; links_sugeridos?: { titulo: string; url: string }[]; criterios?: any[]; zeradores?: any[]; analise_estrutura?: string; numero_erros_linguisticos?: number };
      try {
        const jsonLimpo = textoGerado.trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '');
        parsed = JSON.parse(jsonLimpo);
      } catch (parseErr) {
        console.error('Erro parseando JSON da IA (correção redação):', parseErr, textoGerado);
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA respondeu num formato inesperado. Tenta de novo.' }, { status: 502 });
      }

      // BUG_RLS_RETURNING: id gerado aqui e insert SEM .select() encadeado.
      const numeroErros = typeof parsed.numero_erros_linguisticos === 'number' ? Math.max(Math.round(parsed.numero_erros_linguisticos), 0) : null;
      const linhas = comRegras ? analisarLinhas(regras!.efetiva, pratica.linhas_folha) : { texto: null, zera: false };
      const resultado = comRegras ? calcularResultado(regras!, parsed.criterios || [], parsed.zeradores || [], numeroErros, pratica.linhas_folha, linhas.zera) : null;
      const agora = new Date().toISOString();
      const correcaoSalva = {
        id: crypto.randomUUID(),
        pratica_id: praticaId,
        erros_identificados: parsed.erros || [],
        opiniao_geral: parsed.opiniao_geral || null,
        assuntos_revisao: parsed.assuntos_revisao || [],
        links_sugeridos: (parsed.links_sugeridos || []).filter((l) => l.titulo),
        regras_aplicadas: comRegras,
        notas_criterios: resultado?.notasCriterios ?? null,
        zeradores_detectados: resultado?.zeradores ?? null,
        analise_linhas: linhas.texto,
        analise_estrutura: comRegras ? parsed.analise_estrutura || null : null,
        nota_estimada: resultado?.notaEstimada ?? null,
        nota_maxima: resultado?.notaMaxima ?? null,
        aprovado: resultado?.aprovado ?? null,
        pesos_supostos: resultado?.pesosSupostos ?? false,
        numero_erros_linguisticos: comRegras ? numeroErros : null,
        calculo_nota: resultado?.calculo ?? null,
        gerado_em: agora,
        created_at: agora,
      };
      const { error: errInsert } = await supabaseAdmin.from('estudo_pratica_correcao_ia').insert([correcaoSalva]);

      if (errInsert) {
        console.error('Erro salvando correção IA:', errInsert);
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA corrigiu, mas não deu pra salvar agora.' }, { status: 500 });
      }

      await registrarResultado(true);
      return NextResponse.json({ ok: true, versao: VERSAO, correcao: correcaoSalva });
    }

  } catch (error) {
    console.error('Error chamando a API do Gemini (correção redação):', error);
    await registrarResultado(false);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra conectar com a IA agora. Tenta de novo em instantes.' }, { status: 500 });
  }
}
