import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { gerarCadernoCaligrafia, type EstiloLetra, type TipoTreino } from '@/lib/estudo/cadernoCaligrafiaPdf';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const VERSAO = '2026-09-24.treinos-separados';

/** Gera UM caderno (um treino) de caligrafia a partir de um texto já
 *  pronto — banco de textos curtos ou redação corrigida. Desde
 *  24/set/2026 cada treino é um PDF separado: tipo "cobrir", "copiar"
 *  ou "aquecimento", no estilo "forma" ou "cursiva". Mantém `modo`
 *  (formato antigo) por compatibilidade. */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { faseId, textoBase, titulo, praticaId, origem } = body;
  const tipo: TipoTreino = ['cobrir', 'copiar', 'aquecimento'].includes(body.tipo) ? body.tipo : body.modo === 'cobrir' ? 'cobrir' : 'copiar';
  const estilo: EstiloLetra = body.estilo === 'cursiva' ? 'cursiva' : 'forma';
  if (!faseId || (tipo !== 'aquecimento' && (!textoBase || !String(textoBase).trim()))) {
    return NextResponse.json({ ok: false, motivo: 'Fase ou texto base não informado.' }, { status: 400 });
  }
  try {
    const r = await gerarCadernoCaligrafia(supabaseAdmin, { faseId, tipo, estilo, textoBase, titulo: titulo || 'Caderno de Caligrafia', praticaId, origem });
    if (!r.ok) return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 500 });
    return NextResponse.json({ ok: true, versao: VERSAO, caderno: r.caderno });
  } catch (error) {
    console.error('Erro gerando caderno de caligrafia:', error);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra gerar o caderno agora. Tenta de novo em instantes.' }, { status: 500 });
  }
}
