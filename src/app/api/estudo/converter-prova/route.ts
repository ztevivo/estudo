import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGeminiStream, type ParteGemini } from '@/lib/ia/gemini';
import { modeloPorFormato, REGRAS_MODELO, REGRA_GABARITO } from '@/lib/estudo/modeloMarkdownProva';

// Service role só aqui no servidor — precisa ler a árvore de conteúdo
// programático do cargo (pra sugerir o [TOPICO:] certo) sem depender da
// sessão do usuário chegar até essa rota.
// 05/dez/2026: 60 s cortava a conversão de uma prova inteira (Vercel: "Task timed out after 60 seconds").
export const maxDuration = 300;
// Para de ler a IA um pouco antes do limite e devolve o texto parcial, para não perder tudo.
const PRAZO_MS = 280_000;
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// Configurável por variável de ambiente pra não precisar mexer em código
// se o nome do modelo mudar (já aconteceu antes com a família Gemini).
// Corrigido em 16/set/2026: aplicando o mesmo respaldo de modelos já
// usado na rota de gabarito comentado, pra proteger essa conversão do
// mesmo bug conhecido do Google (gemini-2.5-flash às vezes devolve 404
// mesmo disponível).
// Atualizado em 17/set/2026 — ver nota em gerar-gabarito-comentado/route.ts:
// os modelos antigos foram desligados/descontinuados pelo Google.

// Reaproveita o MESMO controle de API já usado pelas fontes de captura de
// Investimentos (aba "Controle de API" do painel admin) — mesma tabela,
// mesmo cron de reset diário, mesma tela, sem UI nova. Pedido por
// o dono em 14/set/2026, pra não precisar entrar no Google AI Studio
// só pra acompanhar o consumo da cota gratuita.
const FONTE_NOME = 'gemini';
const FONTE_TIPO_DADO = 'conversao_prova_estudo';

async function fonteEstaAtiva(): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('investimento_fontes_captura')
    .select('ativa')
    .eq('nome', FONTE_NOME)
    .eq('tipo_dado', FONTE_TIPO_DADO)
    .maybeSingle();
  if (error || !data) return true; // sem registro cadastrado, não bloqueia
  return data.ativa;
}

async function registrarResultado(sucesso: boolean) {
  await supabaseAdmin.rpc('increment_fonte_captura', {
    p_nome: FONTE_NOME,
    p_tipo_dado: FONTE_TIPO_DADO,
    p_campo: sucesso ? 'sucessos_hoje' : 'erros_hoje',
  });
}

async function buscarCaminhosDeTopico(cargoId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from('estudo_conteudo_programatico')
    .select('id, parent_id, texto')
    .eq('cargo_id', cargoId)
    .order('ordem', { ascending: true });

  if (error || !data) {
    console.error('Error buscando árvore de conteúdo pra prompt do Gemini:', error);
    return [];
  }

  const porId = new Map(data.map((item) => [item.id as string, item]));
  function caminho(id: string): string {
    const item = porId.get(id);
    if (!item) return '';
    const pai = item.parent_id ? caminho(item.parent_id as string) : '';
    return pai ? `${pai} > ${item.texto}` : (item.texto as string);
  }
  return data.map((item) => caminho(item.id as string));
}

async function arquivoParaBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  return Buffer.from(buffer).toString('base64');
}

export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json(
      { ok: false, motivo: 'A chave da API do Gemini ainda não foi configurada no servidor (variável GEMINI_API_KEY). Avisa quem administra o sistema.' },
      { status: 500 }
    );
  }

  if (!(await fonteEstaAtiva())) {
    return NextResponse.json(
      { ok: false, motivo: 'A conversão por IA está temporariamente desligada no painel admin (Controle de API). Cola o texto manualmente por enquanto.' },
      { status: 503 }
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, motivo: 'Não consegui ler os arquivos enviados.' }, { status: 400 });
  }

  const provaFile = form.get('prova') as File | null;
  const gabaritoFile = form.get('gabarito') as File | null;
  const cargoId = form.get('cargoId') as string | null;
  const faseId = form.get('faseId') as string | null;

  if (!provaFile || provaFile.size === 0) {
    return NextResponse.json({ ok: false, motivo: 'Envie o arquivo da prova.' }, { status: 400 });
  }

  const topicos = cargoId ? await buscarCaminhosDeTopico(cargoId) : [];
  let formatoFase: string | null = null;
  if (faseId) {
    const { data } = await supabaseAdmin.from('estudo_fase').select('formato_questoes').eq('id', faseId).maybeSingle();
    formatoFase = (data?.formato_questoes as string | null) ?? null;
  }
  const soQuatro = formatoFase === 'multipla_a_d';
  const formato = modeloPorFormato(soQuatro);

  let instrucao = `Você vai converter uma prova de concurso público em Markdown, seguindo EXATAMENTE este modelo (mantenha os marcadores ##, ### Questão N, [TEXTO DE APOIO]/[/TEXTO DE APOIO] e as letras "A)" igual ao modelo):

${formato}

Regras importantes:
- A PRIMEIRA linha da resposta deve ser exatamente "TOTAL_QUESTOES: N", com N = número de questões da prova; depois dela, o markdown.
${REGRAS_MODELO.map((r) => `- ${r}`).join('\n')}
- ${REGRA_GABARITO}`;
  if (soQuatro) instrucao += `\n- Esta prova tem SOMENTE 4 alternativas por questão: A), B), C) e D). Nunca crie E).`;

  if (gabaritoFile) {
    instrucao += `\n- Você também vai receber o GABARITO em outro arquivo: use-o para marcar com * a alternativa correta de cada questão (ex.: "*C) texto").`;
  }

  if (topicos.length > 0) {
    instrucao += `\n- Se o enunciado bater claramente com algum destes tópicos do conteúdo programático desse cargo, adicione a tag [TOPICO: caminho completo] depois das alternativas, copiando exatamente um dos caminhos abaixo. Se não tiver certeza, não invente — deixe a questão sem essa tag.\n\nTópicos disponíveis:\n${topicos.map((t) => `- ${t}`).join('\n')}`;
  }

  instrucao += `\n\nDevolva SOMENTE o markdown final, sem nenhum comentário antes ou depois, sem marcar como bloco de código.`;

  const parts: ParteGemini[] = [{ text: instrucao }];

  try {
    parts.push({ inline_data: { mime_type: provaFile.type || 'application/pdf', data: await arquivoParaBase64(provaFile) } });
    parts.push({ text: 'Esse foi o arquivo da PROVA (as questões).' });

    if (gabaritoFile && gabaritoFile.size > 0) {
      parts.push({ inline_data: { mime_type: gabaritoFile.type || 'application/pdf', data: await arquivoParaBase64(gabaritoFile) } });
      parts.push({ text: 'Esse foi o arquivo do GABARITO (as respostas certas) — use ele pra marcar as alternativas corretas com *.' });
    }
  } catch (error) {
    console.error('Error lendo os arquivos enviados:', error);
    return NextResponse.json({ ok: false, motivo: 'Não consegui ler algum dos arquivos enviados. Tenta subir de novo.' }, { status: 400 });
  }

  // Resposta em linhas JSON (uma por evento) para a tela mostrar o avanço:
  // modelo em uso, total de questões, quantas já chegaram e o texto parcial.
  const enc = new TextEncoder();
  const inicio = Date.now();
  const stream = new ReadableStream({
    async start(controller) {
      const enviar = (obj: Record<string, unknown>) => controller.enqueue(enc.encode(JSON.stringify(obj) + '\n'));
      let total: number | null = null;
      let ultimoEnvio = 0;
      try {
        enviar({ t: 'etapa', etapa: 'enviando', msg: 'Arquivos recebidos. Enviando para a IA...' });
        const r = await chamarGeminiStream(
          { admin: supabaseAdmin, funcao: 'estudo.converter-prova', rota: 'converter-prova', tipoDado: FONTE_TIPO_DADO, parts },
          (e) => {
            if (e.tipo === 'modelo') enviar({ t: 'modelo', modelo: e.modelo, tentativa: e.tentativa });
            else if (e.tipo === 'indisponivel') enviar({ t: 'aviso', msg: `O modelo ${e.modelo} está indisponível agora (${e.status || 'sem resposta'}). Tentando o próximo...` });
            else {
              if (total == null) {
                const m = e.acumulado.match(/TOTAL_QUESTOES:\s*(\d+)/i);
                if (m) { total = parseInt(m[1], 10); enviar({ t: 'total', total }); }
              }
              const agora = Date.now();
              if (agora - ultimoEnvio > 400) {
                ultimoEnvio = agora;
                enviar({ t: 'progresso', questoes: contarQuestoes(e.acumulado), caracteres: e.acumulado.length, previa: e.acumulado.slice(-300) });
              }
            }
          },
          inicio + PRAZO_MS
        );
        if (!r.ok) {
          await registrarResultado(false);
          enviar({ t: 'erro', motivo: r.motivo });
        } else {
          const markdown = limparMarkdown(r.texto);
          if (!markdown) {
            await registrarResultado(false);
            enviar({ t: 'erro', motivo: 'A IA não conseguiu extrair nada desses arquivos. Confere se os PDFs não estão corrompidos, protegidos por senha, ou são só imagem escaneada sem texto.' });
          } else {
            await registrarResultado(true);
            enviar({ t: 'fim', markdown, questoes: contarQuestoes(markdown), total, incompleto: !!r.incompleto, modelo: r.modelo });
          }
        }
      } catch (error) {
        console.error('Error chamando a API do Gemini:', error);
        await registrarResultado(false).catch(() => {});
        enviar({ t: 'erro', motivo: 'Não deu pra conectar com a IA agora. Tenta de novo em instantes.' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
}

/** Questões já convertidas: conta os marcadores "### Questão N" (modelo
 *  novo); senão as linhas "(A)" (uma por questão de múltipla escolha); sem
 *  alternativas (C/E, discursiva), conta as linhas "N. ". */
function contarQuestoes(texto: string): number {
  const marcadores = (texto.match(/^\s*(?:#{1,4}\s*)?\**\s*Quest[aã]o\s+\d+\s*\**\s*:?\s*$/gim) || []).length;
  if (marcadores > 0) return marcadores;
  const comA = (texto.match(/^\s*\*?\(A\)\s/gim) || []).length;
  return comA > 0 ? comA : (texto.match(/^\s*\d+\.\s/gm) || []).length;
}

function limparMarkdown(texto: string): string {
  return texto
    .replace(/^\s*TOTAL_QUESTOES:\s*\d+\s*\n?/i, '')
    .replace(/^```(?:markdown|md)?\s*\n/i, '')
    .replace(/\n```\s*$/, '')
    .trim();
}
