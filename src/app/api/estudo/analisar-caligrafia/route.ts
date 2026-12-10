import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini } from '@/lib/ia/gemini';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);


const FONTE_NOME = 'gemini';
const FONTE_TIPO_DADO = 'analise_caligrafia_ia';

async function fonteEstaAtiva(): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('investimento_fontes_captura').select('ativa').eq('nome', FONTE_NOME).eq('tipo_dado', FONTE_TIPO_DADO).maybeSingle();
  if (error || !data) return true;
  return data.ativa;
}

async function registrarResultado(sucesso: boolean) {
  await supabaseAdmin.rpc('increment_fonte_captura', { p_nome: FONTE_NOME, p_tipo_dado: FONTE_TIPO_DADO, p_campo: sucesso ? 'sucessos_hoje' : 'erros_hoje' });
}

/** Análise de Caligrafia por IA — pedido em 23/set/2026
 *  (Grupo C). Lê (por visão) a foto do caderno já praticado à mão e
 *  dá feedback sobre legibilidade e uniformidade — útil pra
 *  acompanhar evolução (ou regressão) ao longo do tempo. Compara
 *  implicitamente com práticas anteriores do MESMO caderno, se
 *  houver, pra falar em progresso real. */
export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ ok: false, motivo: 'A chave da API do Gemini ainda não foi configurada no servidor.' }, { status: 500 });
  }
  if (!(await fonteEstaAtiva())) {
    return NextResponse.json({ ok: false, motivo: 'A análise de caligrafia por IA está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }

  const { praticaCaligrafiaId } = await req.json();
  if (!praticaCaligrafiaId) {
    return NextResponse.json({ ok: false, motivo: 'Prática de caligrafia não informada.' }, { status: 400 });
  }

  const { data: praticaAtual, error: errPratica } = await supabaseAdmin.from('estudo_caderno_caligrafia_pratica').select('*').eq('id', praticaCaligrafiaId).maybeSingle();
  if (errPratica || !praticaAtual) {
    return NextResponse.json({ ok: false, motivo: 'Prática de caligrafia não encontrada.' }, { status: 404 });
  }

  // 24/set/2026: histórico de TODOS os cadernos da mesma fase (não só
  // deste), pra IA acompanhar a evolução real da letra ao longo do
  // tempo e cobrar as mesmas letras que já apareceram como problema.
  const { data: caderno } = await supabaseAdmin.from('estudo_caderno_caligrafia').select('id, fase_id, texto_base, foco_letras, tipo_treino, estilo_letra').eq('id', praticaAtual.caderno_id).maybeSingle();
  const { data: cadernosDaFase } = caderno ? await supabaseAdmin.from('estudo_caderno_caligrafia').select('id').eq('fase_id', caderno.fase_id) : { data: [] as { id: string }[] };
  const { data: anteriores } = await supabaseAdmin
    .from('estudo_caderno_caligrafia_pratica')
    .select('data_pratica, legibilidade, uniformidade, nota_atribuida, letras_atencao')
    .in('caderno_id', (cadernosDaFase || []).map((c) => c.id))
    .neq('id', praticaCaligrafiaId)
    .not('feedback_geral', 'is', null)
    .order('data_pratica', { ascending: false })
    .limit(5);

  let anexoBase64: string;
  let mimeType = 'image/jpeg';
  try {
    const respFoto = await fetch(praticaAtual.foto_url);
    if (!respFoto.ok) throw new Error('Falha ao baixar a foto');
    const buffer = await respFoto.arrayBuffer();
    anexoBase64 = Buffer.from(buffer).toString('base64');
    mimeType = respFoto.headers.get('content-type') || 'image/jpeg';
  } catch (fetchErr) {
    console.error('Erro baixando foto da prática de caligrafia:', fetchErr);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra acessar a foto enviada.' }, { status: 500 });
  }

  let prompt = `Você é um professor de caligrafia experiente, ajudando um concurseiro (que pode ser iniciante) a treinar a letra para a prova discursiva, onde o corretor precisa ler tudo com facilidade e letra ilegível pode zerar a prova.\n\n`;
  prompt += `Analise a foto anexada do treino feito à mão.`;
  if (caderno?.estilo_letra) prompt += ` O aluno escolheu treinar ${caderno.estilo_letra === 'cursiva' ? 'LETRA CURSIVA — avalie as ligações entre as letras e a forma cursiva' : 'LETRA DE FORMA — avalie se as letras estão separadas e bem formadas'}, sempre com maiúsculas e minúsculas bem distintas.`;
  if (caderno?.tipo_treino && caderno.tipo_treino !== 'completo') prompt += ` Tipo de treino: ${caderno.tipo_treino === 'aquecimento' ? 'aquecimento de letras isoladas' : caderno.tipo_treino.includes('folha') || caderno.tipo_treino === 'simulado' ? 'folha de prova com linhas numeradas — avalie também se respeitou as linhas, a margem e o recuo de parágrafo' : 'cópia/cobertura de texto em pautas'}.`;
  if (caderno?.texto_base) prompt += ` O texto que ele devia copiar era:\n"""\n${caderno.texto_base.slice(0, 1500)}\n"""\nCompare a escrita com esse modelo.`;
  if (caderno?.foco_letras && caderno.foco_letras.length > 0) prompt += `\nEste caderno tinha aquecimento focado nas letras: ${caderno.foco_letras.join(', ')} — diga se melhoraram.`;
  prompt += `\nAvalie: legibilidade (dá pra ler cada palavra?), uniformidade (tamanho, inclinação e alinhamento constantes?), espaçamento entre letras e palavras, respeito à linha de base, letras que se confundem (ex.: a/o, n/u, r/v, e/l, m/n), ligações entre letras e acentuação.\n`;
  if (anteriores && anteriores.length > 0) {
    prompt += `\nHistórico das análises anteriores (mais recente primeiro) — fale de evolução ou regressão REAL:\n`;
    anteriores.forEach((a) => { prompt += `- ${a.data_pratica}: legibilidade "${a.legibilidade}", uniformidade "${a.uniformidade}", nota ${a.nota_atribuida ?? '—'}${a.letras_atencao && a.letras_atencao.length > 0 ? `, letras a trabalhar: ${a.letras_atencao.join(', ')}` : ''}\n`; });
  }
  prompt += `\nSe a foto estiver escura, torta ou ilegível para análise, diga isso no feedback e dê nota null.`;
  prompt += `\nResponda SOMENTE em JSON válido, sem markdown, nesse formato exato:\n`;
  prompt += `{"legibilidade": "boa|regular|precisa melhorar", "uniformidade": "boa|regular|precisa melhorar", "nota_atribuida": 0, "letras_atencao": ["letras ou combinações que mais precisam de treino, no máximo 6, ex: a, rr, ção"], "pontos_fortes": ["o que já está bom"], "orientacoes": ["passos práticos e simples para o próximo treino, linguagem de iniciante"], "exercicios_sugeridos": ["linhas curtas para copiar que treinam exatamente esses pontos"], "feedback_geral": "parágrafo curto e encorajador, citando evolução se houver histórico"}`;
  prompt += `\n"nota_atribuida" vai de 0 a 10.`;

  try {
    {
      const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.analisar-caligrafia', rota: 'analisar-caligrafia', tipoDado: FONTE_TIPO_DADO, parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: anexoBase64 } }] });
      if (!r.ok) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 502 });
      }
      const textoGerado: string = r.texto;

      if (!textoGerado.trim()) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA não conseguiu analisar essa foto agora.' }, { status: 502 });
      }

      let parsed: { legibilidade?: string; uniformidade?: string; feedback_geral?: string; nota_atribuida?: number | null; letras_atencao?: string[]; pontos_fortes?: string[]; orientacoes?: string[]; exercicios_sugeridos?: string[] };
      try {
        const jsonLimpo = textoGerado.trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '');
        parsed = JSON.parse(jsonLimpo);
      } catch (parseErr) {
        console.error('Erro parseando JSON da IA (análise caligrafia):', parseErr, textoGerado);
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA respondeu num formato inesperado. Tenta de novo.' }, { status: 502 });
      }

      // BUG_RLS_RETURNING: update sem .select(); releitura separada.
      const { error: errUpdate } = await supabaseAdmin.from('estudo_caderno_caligrafia_pratica').update({
        legibilidade: parsed.legibilidade || null,
        uniformidade: parsed.uniformidade || null,
        feedback_geral: parsed.feedback_geral || null,
        nota_atribuida: parsed.nota_atribuida ?? null,
        letras_atencao: (parsed.letras_atencao || []).slice(0, 6),
        pontos_fortes: parsed.pontos_fortes || [],
        orientacoes: parsed.orientacoes || [],
        exercicios_sugeridos: parsed.exercicios_sugeridos || [],
      }).eq('id', praticaCaligrafiaId);
      const { data: atualizada } = await supabaseAdmin.from('estudo_caderno_caligrafia_pratica').select('*').eq('id', praticaCaligrafiaId).maybeSingle();

      if (errUpdate) {
        console.error('Erro salvando análise de caligrafia:', errUpdate);
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA analisou, mas não deu pra salvar agora.' }, { status: 500 });
      }

      await registrarResultado(true);
      return NextResponse.json({ ok: true, pratica: atualizada });
    }

  } catch (error) {
    console.error('Error chamando a API do Gemini (análise caligrafia):', error);
    await registrarResultado(false);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra conectar com a IA agora. Tenta de novo em instantes.' }, { status: 500 });
  }
}
