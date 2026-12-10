import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini, fonteIAAtiva, registrarResultadoIA, parseJsonIA, type ParteGemini } from '@/lib/ia/gemini';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const VERSAO = '2026-09-24.transcricao-foto';
const TIPO_DADO = 'transcricao_redacao_ia';
export const maxDuration = 60;

/** Transcrição da redação manuscrita — pedido por o dono (pendência da
 *  discursiva, 24/set/2026). Recebe as fotos da folha (já enviadas ao
 *  storage), e a IA devolve o texto EXATAMENTE como escrito — com os
 *  erros, sem corrigir — para a correção avaliar o que o aluno fez de
 *  verdade. Também conta as linhas usadas e mede a legibilidade (letra
 *  ilegível zera em vários editais). Nada é salvo aqui: a tela mostra a
 *  transcrição para o aluno conferir antes de registrar a prática. */
export async function POST(req: NextRequest) {
  if (!(await fonteIAAtiva(supabaseAdmin, TIPO_DADO))) {
    return NextResponse.json({ ok: false, motivo: 'A transcrição por IA está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }
  const { fotos } = await req.json();
  const urls: string[] = (Array.isArray(fotos) ? fotos : []).filter((u: unknown): u is string => typeof u === 'string' && u.startsWith('http')).slice(0, 3);
  if (urls.length === 0) return NextResponse.json({ ok: false, motivo: 'Envie pelo menos uma foto da folha.' }, { status: 400 });

  const parts: ParteGemini[] = [{
    text: `Você vai transcrever uma redação manuscrita de prova de concurso, a partir da(s) foto(s) da folha (em ordem).
Regras:
- Transcreva EXATAMENTE o que está escrito, palavra por palavra, mantendo erros de ortografia, acentuação, pontuação e concordância. NÃO corrija nada — a transcrição será corrigida depois.
- Mantenha a divisão em parágrafos (uma linha em branco entre parágrafos no JSON: use \\n\\n).
- Palavra que não dá para ler: escreva [ilegível]. Palavra riscada/rasurada: ignore.
- Não inclua o título impresso da folha, números de linha nem instruções impressas.
- Conte quantas linhas da folha o texto ocupou (linhas com escrita).
- Avalie a legibilidade para um corretor de banca: "boa", "regular" ou "ruim".
Responda SOMENTE em JSON válido: {"texto": "...", "linhas_escritas": 0, "palavras_ilegiveis": 0, "legibilidade": "boa|regular|ruim", "observacoes": "problemas da foto ou da letra, se houver"}`,
  }];
  try {
    for (const url of urls) {
      const resp = await fetch(url);
      if (!resp.ok) return NextResponse.json({ ok: false, motivo: 'Não consegui abrir uma das fotos enviadas.' }, { status: 400 });
      const mime = resp.headers.get('content-type') || 'image/jpeg';
      parts.push({ inline_data: { mime_type: mime, data: Buffer.from(await resp.arrayBuffer()).toString('base64') } });
    }
  } catch (err) {
    console.error('Erro baixando fotos da redação:', err);
    return NextResponse.json({ ok: false, motivo: 'Não consegui abrir as fotos agora.' }, { status: 500 });
  }

  const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.transcrever-redacao-foto', rota: 'transcrever-redacao-foto', tipoDado: TIPO_DADO, parts, json: true });
  if (!r.ok) {
    await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
    return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 502 });
  }
  const t = parseJsonIA<{ texto?: string; linhas_escritas?: number; palavras_ilegiveis?: number; legibilidade?: string; observacoes?: string }>(r.texto);
  if (!t?.texto || t.texto.trim().length < 20) {
    await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
    return NextResponse.json({ ok: false, motivo: 'Não consegui ler a redação nessa foto. Tente com mais luz, de cima e com a folha inteira aparecendo.' }, { status: 422 });
  }
  await registrarResultadoIA(supabaseAdmin, TIPO_DADO, true);
  const ilegiveis = typeof t.palavras_ilegiveis === 'number' ? t.palavras_ilegiveis : (t.texto.match(/\[ilegível\]/gi) || []).length;
  return NextResponse.json({
    ok: true,
    versao: VERSAO,
    texto: t.texto.normalize('NFC').trim(),
    linhas: typeof t.linhas_escritas === 'number' && t.linhas_escritas > 0 ? Math.round(t.linhas_escritas) : null,
    palavrasIlegiveis: ilegiveis,
    legibilidade: ['boa', 'regular', 'ruim'].includes(String(t.legibilidade)) ? t.legibilidade : null,
    observacoes: t.observacoes || null,
  });
}
