import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini } from '@/lib/ia/gemini';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);


const FONTE_NOME = 'gemini';
const FONTE_TIPO_DADO = 'banco_textos_caligrafia_ia';

async function fonteEstaAtiva(): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('investimento_fontes_captura').select('ativa').eq('nome', FONTE_NOME).eq('tipo_dado', FONTE_TIPO_DADO).maybeSingle();
  if (error || !data) return true;
  return data.ativa;
}

async function registrarResultado(sucesso: boolean) {
  await supabaseAdmin.rpc('increment_fonte_captura', { p_nome: FONTE_NOME, p_tipo_dado: FONTE_TIPO_DADO, p_campo: sucesso ? 'sucessos_hoje' : 'erros_hoje' });
}

/** Gera um lote semanal de textos pro Banco de Textos Avulso de
 *  Caligrafia — pedido em 23/set/2026. Mistura tipos de
 *  exercício (pensados pra técnica: variedade de letras, ligaduras,
 *  maiúsculas/minúsculas em progressão de dificuldade) com textos
 *  famosos/citações — SEMPRE de domínio público ou compostos pela
 *  própria IA, nunca reproduzindo letra de música, poema com dono, ou
 *  qualquer trecho protegido por direito autoral — pro usuário poder
 *  aproveitar a leitura enquanto treina a letra, sem risco de
 *  violação de direitos autorais. */
export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ ok: false, motivo: 'A chave da API do Gemini ainda não foi configurada no servidor.' }, { status: 500 });
  }
  if (!(await fonteEstaAtiva())) {
    return NextResponse.json({ ok: false, motivo: 'A geração do banco de textos está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }

  const body = await req.json().catch(() => ({}));
  const quantidade: number = body?.quantidade || 6;
  const faseId: string | null = body?.faseId || null;

  // 24/set/2026: textos que ensinam o que falta. Se a fase já tem
  // análises de caligrafia, pede exercícios focados nas letras que
  // mais aparecem como problema.
  let focoLetras: string[] = [];
  if (faseId) {
    const { data: cadernos } = await supabaseAdmin.from('estudo_caderno_caligrafia').select('id').eq('fase_id', faseId);
    const ids = (cadernos || []).map((c) => c.id);
    if (ids.length > 0) {
      const { data: analises } = await supabaseAdmin.from('estudo_caderno_caligrafia_pratica').select('letras_atencao').in('caderno_id', ids).not('feedback_geral', 'is', null).order('created_at', { ascending: false }).limit(3);
      focoLetras = Array.from(new Set((analises || []).flatMap((a) => a.letras_atencao || []))).slice(0, 6);
    }
  }

  const { data: existentes } = await supabaseAdmin.from('estudo_banco_textos_caligrafia').select('texto').order('created_at', { ascending: false }).limit(30);
  const textosExistentes = (existentes || []).map((t) => t.texto.slice(0, 60));

  let prompt = `Você é um especialista em caligrafia e também em literatura de domínio público brasileira e mundial.\n\n`;
  prompt += `Gere exatamente ${quantidade} textos curtos (2 a 5 linhas cada) pra treino de caligrafia manuscrita, distribuídos entre estas categorias, variando:\n`;
  prompt += `- "exercicio_letras": frases construídas especificamente pra treinar a escrita de todas as letras do alfabeto e suas ligaduras (tipo pangramas), com progressão de dificuldade (algumas mais simples, outras mais elaboradas).\n`;
  prompt += `- "pangrama": frases curtas que usam todas as letras do alfabeto pelo menos uma vez.\n`;
  prompt += `- "texto_famoso": trechos de discursos, textos históricos ou frases célebres de DOMÍNIO PÚBLICO (autores falecidos há mais de 70 anos, documentos históricos, provérbios populares) — NUNCA letra de música, poema ou texto de autor vivo ou com direitos ainda vigentes.\n`;
  prompt += `- "citacao": citações curtas e motivacionais, de domínio público ou compostas por você mesmo (nesse caso, sem atribuir autor).\n`;
  prompt += `- "trecho_literario": um parágrafo curto de literatura clássica brasileira de domínio público (ex: Machado de Assis, José de Alencar, Castro Alves — autores já em domínio público).\n\n`;
  prompt += `IMPORTANTE: nunca reproduza letra de música, poema com autor vivo, ou qualquer texto ainda protegido por direitos autorais. Em caso de dúvida sobre domínio público, prefira compor um texto original ao invés de citar.\n`;
  if (focoLetras.length > 0) prompt += `\nO aluno está com dificuldade nestas letras/combinações: ${focoLetras.join(', ')}. Faça pelo menos metade dos textos (em "exercicio_letras") usando essas letras com frequência, em palavras comuns de provas discursivas.\n`;
  if (textosExistentes.length > 0) prompt += `\nJá existem textos parecidos com estes (evite repetir o mesmo início): ${textosExistentes.join(' | ')}\n`;
  prompt += `\nResponda SOMENTE em JSON válido, sem markdown, nesse formato exato:\n`;
  prompt += `{"textos": [{"texto": "...", "categoria": "exercicio_letras|pangrama|texto_famoso|citacao|trecho_literario", "autor": "nome do autor original, ou null se for composição própria ou anônimo", "fonte": "de onde veio (livro, discurso, etc), ou null", "dificuldade": "iniciante|intermediario|avancado"}]}`;

  try {
    {
      const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.gerar-banco-textos-caligrafia', rota: 'gerar-banco-textos-caligrafia', tipoDado: FONTE_TIPO_DADO, parts: [{ text: prompt }] });
      if (!r.ok) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 502 });
      }
      const textoGerado: string = r.texto;

      if (!textoGerado.trim()) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA não conseguiu gerar textos agora.' }, { status: 502 });
      }

      let parsed: { textos?: { texto: string; categoria: string; autor?: string | null; fonte?: string | null; dificuldade?: string }[] };
      try {
        const jsonLimpo = textoGerado.trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '');
        parsed = JSON.parse(jsonLimpo);
      } catch (parseErr) {
        console.error('Erro parseando JSON da IA (banco textos caligrafia):', parseErr, textoGerado);
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA respondeu num formato inesperado. Tenta de novo.' }, { status: 502 });
      }

      if (!parsed.textos || parsed.textos.length === 0) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA não retornou nenhum texto dessa vez.' }, { status: 502 });
      }

      // Validação antes de inserir: o insert é atômico — se a IA
      // devolver uma categoria ou dificuldade fora do que o banco
      // aceita (constraint check), a linha inteira do lote falharia
      // por causa de UM item mal formatado. Filtra fora e normaliza
      // em vez de deixar isso derrubar o lote inteiro.
      const CATEGORIAS_VALIDAS = ['exercicio_letras', 'pangrama', 'texto_famoso', 'citacao', 'trecho_literario'];
      const DIFICULDADES_VALIDAS = ['iniciante', 'intermediario', 'avancado'];
      const novosTextos = parsed.textos
        .filter((t) => t.texto && CATEGORIAS_VALIDAS.includes(t.categoria))
        .map((t) => ({
          id: crypto.randomUUID(),
          texto: t.texto,
          categoria: t.categoria,
          autor: t.autor || null,
          fonte: t.fonte || null,
          dificuldade: DIFICULDADES_VALIDAS.includes(t.dificuldade || '') ? t.dificuldade : null,
          gerado_por: 'ia' as const,
        }));

      if (novosTextos.length === 0) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA retornou textos num formato inesperado. Tenta de novo.' }, { status: 502 });
      }

      // BUG_RLS_RETURNING: ids gerados aqui, insert sem .select().
      const { error: errInsert } = await supabaseAdmin.from('estudo_banco_textos_caligrafia').insert(novosTextos);
      if (errInsert) {
        console.error('Erro salvando banco de textos de caligrafia:', errInsert);
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA gerou os textos, mas não deu pra salvar agora.' }, { status: 500 });
      }

      await registrarResultado(true);
      return NextResponse.json({ ok: true, textos: novosTextos, focoLetras });
    }

  } catch (error) {
    console.error('Error chamando a API do Gemini (banco textos caligrafia):', error);
    await registrarResultado(false);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra conectar com a IA agora. Tenta de novo em instantes.' }, { status: 500 });
  }
}
