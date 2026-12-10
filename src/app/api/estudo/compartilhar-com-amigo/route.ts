import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function getUserIdFromRequest(req: NextRequest): Promise<string | null> {
  const auth = req.headers.get('authorization');
  const token = auth?.replace('Bearer ', '');
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}

/** Compartilhar questão(ões) com um amigo ESPECÍFICO (por e-mail) —
 *  pedido em 16/set/2026, diferente do "Compartilhar"
 *  público (visível pra qualquer usuário). Resolve o e-mail pro
 *  user_id via admin e registra o compartilhamento direcionado. */
export async function POST(req: NextRequest) {
  const remetenteId = await getUserIdFromRequest(req);
  if (!remetenteId) {
    return NextResponse.json({ ok: false, motivo: 'Sessão inválida.' }, { status: 401 });
  }

  const { questaoIds, emailAmigo } = await req.json();
  if (!questaoIds || !Array.isArray(questaoIds) || questaoIds.length === 0 || !emailAmigo) {
    return NextResponse.json({ ok: false, motivo: 'Questão(ões) e e-mail do amigo são obrigatórios.' }, { status: 400 });
  }

  let destinatarioId: string | null = null;
  let pagina = 1;
  while (!destinatarioId) {
    const { data: pageData, error } = await supabaseAdmin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) {
      console.error('Error buscando usuário por e-mail:', error);
      return NextResponse.json({ ok: false, motivo: 'Não deu pra procurar esse usuário agora.' }, { status: 500 });
    }
    const encontrado = pageData.users.find((u) => u.email?.toLowerCase() === emailAmigo.trim().toLowerCase());
    if (encontrado) {
      destinatarioId = encontrado.id;
      break;
    }
    if (pageData.users.length < 200) break;
    pagina++;
  }

  if (!destinatarioId) {
    return NextResponse.json({ ok: false, motivo: 'Não encontrei nenhum usuário cadastrado com esse e-mail.' }, { status: 404 });
  }
  if (destinatarioId === remetenteId) {
    return NextResponse.json({ ok: false, motivo: 'Esse e-mail é o seu próprio — escolhe outro usuário.' }, { status: 400 });
  }

  const { data: minhasQuestoes } = await supabaseAdmin.from('estudo_questao').select('id').in('id', questaoIds).eq('owner_id', remetenteId);
  const idsValidos = (minhasQuestoes || []).map((q) => q.id);
  if (idsValidos.length === 0) {
    return NextResponse.json({ ok: false, motivo: 'Nenhuma dessas questões é sua.' }, { status: 403 });
  }

  const { error: errInsert } = await supabaseAdmin
    .from('estudo_questao_compartilhamento_direcionado')
    .upsert(idsValidos.map((id) => ({ questao_id: id, remetente_id: remetenteId, destinatario_id: destinatarioId })), { onConflict: 'questao_id,destinatario_id' });

  if (errInsert) {
    console.error('Error registrando compartilhamento direcionado:', errInsert);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra compartilhar agora. Tenta de novo em instantes.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, quantidade: idsValidos.length });
}
