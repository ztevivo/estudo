// CÓPIA de src/lib/notificacoes/modelo-email.ts — mantenha as duas iguais.
// Modelo único dos e-mails de notificação do Estudo.
// Usado em DOIS lugares, com o mesmo código:
//   - src/... (pré-visualização na tela Configurações → Notificações)
//   - supabase/functions/notification-queue-processor/modelo-email.ts (CÓPIA idêntica — ao mudar aqui,
//     copie para lá e publique a Edge Function). Sem dependências: roda no Next e no Deno.

export type ModuloEmail = 'estudo' | 'geral';

// Cada módulo tem cor, faixa de cabeçalho, símbolo (caractere Unicode: e-mail não carrega fonte de ícones
// nem SVG) e um tom claro para os blocos.
export const VISUAL_MODULO: Record<ModuloEmail, { nome: string; cor: string; fundo: string; tinta: string; simbolo: string }> = {
  estudo: { nome: 'Estudo', cor: '#7a5365', fundo: '#f4e6ec', tinta: '#f9f4f6', simbolo: '❏' },
  geral: { nome: 'Estudo', cor: '#5a3a4a', fundo: '#f4e6ec', tinta: '#f9f4f6', simbolo: '●' },
};
/** Faixa do resumo diário. */
const VISUAL_RESUMO = { nome: 'Resumo diário', cor: '#5a3a4a', simbolo: '▦' };
const NOME_SISTEMA = 'Estudo';


export interface TipoAviso {
  chave: string;
  modulo: ModuloEmail;
  assunto_padrao: string;
  titulo_padrao: string;
  mensagem_padrao: string;
  botao_padrao: string | null;
  fixo: boolean;
}

export interface TextosPessoa { assunto?: string | null; titulo?: string | null; mensagem?: string | null; botao?: string | null }

export function esc(v: unknown): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Troca {campo} pelo valor; campo desconhecido some (não aparece "{x}" no e-mail). */
export function preencher(modelo: string, vars: Record<string, string>): string {
  return modelo.replace(/\{([a-z_]+)\}/gi, (_, k: string) => vars[k.toLowerCase()] ?? '').replace(/[ \t]{2,}/g, ' ').trim();
}

/** Resolve o aviso do catálogo (notif_tipos) a partir do tipo da fila e do conteúdo. */
export function chaveDoAviso(type: string, payload: Record<string, unknown>): string {
  const sub = typeof payload.subtipo === 'string' ? payload.subtipo : '';
  if (sub) return sub;
  switch (type) {
    case 'estudo_lembrete': return 'estudo.lembrete';
    default: return 'geral.aviso';
  }
}

/** Campos disponíveis no texto ({nome}, {titulo}, {mensagem}…) a partir do conteúdo do aviso. */
export function camposDoAviso(type: string, payload: Record<string, unknown>, nome: string, dataBR: string): { vars: Record<string, string>; link: string; externo: boolean } {
  const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  const vars: Record<string, string> = { nome: (nome || '').split(' ')[0] || 'olá', nome_completo: nome || '', data: dataBR };
  Object.entries(payload).forEach(([k, v]) => { if (typeof v === 'string' || typeof v === 'number') vars[k.toLowerCase()] = s(v); });
  let link = s(payload.link);
  switch (type) {
    default:
      vars.titulo = vars.titulo || 'Aviso';
      vars.mensagem = vars.mensagem || s(payload.message);
  }
  return { vars, link, externo: !!payload.externo };
}

export interface EmailMontado { assunto: string; html: string; titulo: string; mensagem: string; botao: string | null; link: string | null }

/** Monta o e-mail final: textos da pessoa (se houver) → padrão do aviso → visual do módulo. */
export function montarEmailAviso(o: {
  tipo: TipoAviso; vars: Record<string, string>; link: string; externo: boolean; appUrl: string; textos?: TextosPessoa | null;
}): EmailMontado {
  const t = o.textos || {};
  const assunto = preencher(t.assunto || o.tipo.assunto_padrao, o.vars) || `Aviso do ${NOME_SISTEMA}`;
  const titulo = preencher(t.titulo || o.tipo.titulo_padrao, o.vars);
  const mensagem = preencher(t.mensagem || o.tipo.mensagem_padrao, o.vars);
  const botao = (t.botao || o.tipo.botao_padrao || '').trim() || null;
  const link = o.link ? (o.externo || /^https?:\/\//.test(o.link) ? o.link : o.appUrl ? `${o.appUrl}${o.link}` : '') : '';
  return {
    assunto, titulo, mensagem, botao, link: link || null,
    html: layoutEmail({ modulo: o.tipo.modulo, titulo, mensagem, botao: link ? botao : null, link: link || null, appUrl: o.appUrl, fixo: o.tipo.fixo }),
  };
}

const paragrafos = (texto: string) => esc(texto).split(/\n{2,}/).map((p) => p.replace(/\n/g, '<br>')).join('</p><p style="margin:0 0 12px">');

// Fontes do app (src/app/layout.tsx): títulos em Plus Jakarta Sans 700/800 e textos em Quicksand 500–700.
// No e-mail vêm do Google Fonts: Apple Mail, iPhone e Outlook do Mac mostram; o Gmail ignora fonte da web e usa
// a reserva (Arial), por isso toda pilha termina em Arial.
const F_TITULO = "'Plus Jakarta Sans',Arial,Helvetica,sans-serif";
const F_TEXTO = "Quicksand,Arial,Helvetica,sans-serif";
const F_MONO = "'JetBrains Mono','Courier New',monospace";
const FONTES = '<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@700;800&family=Quicksand:wght@500;600;700&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">';

const RODAPE = `Escolha quais avisos receber em <a href="{gerenciar}" style="color:#5b6876">Configurações → Notificações</a> · ${NOME_SISTEMA} · enviado automaticamente, não responda este e-mail.`;

/** Moldura visual (tabelas e estilos inline — funciona em Gmail, Outlook e celular):
 *  faixa colorida com o nome do sistema, nome do módulo e símbolo; corpo branco; botão centralizado; rodapé claro. */
export function layoutEmail(o: {
  modulo: ModuloEmail; titulo: string; mensagem: string; botao: string | null; link: string | null; appUrl: string; fixo?: boolean; corpoHtml?: string;
  faixa?: { nome: string; cor: string; simbolo: string }; corBotao?: string;
}): string {
  const v = VISUAL_MODULO[o.modulo] || VISUAL_MODULO.geral;
  const faixa = o.faixa || v;
  const gerenciar = o.appUrl ? `${o.appUrl}/settings/notificacoes` : '';
  const rodape = o.fixo ? `Este é um aviso importante e não pode ser desligado. · ${NOME_SISTEMA} · enviado automaticamente, não responda este e-mail.`
    : gerenciar ? RODAPE.replace('{gerenciar}', esc(gerenciar)) : `Escolha quais avisos receber em Configurações → Notificações · ${NOME_SISTEMA} · enviado automaticamente, não responda este e-mail.`;
  const corpo = o.corpoHtml ?? `<h1 style="font-family:${F_TITULO};font-weight:800;font-size:19px;line-height:1.3;margin:0 0 10px;color:#1d232b">${esc(o.titulo)}</h1>
       <div style="font-size:15px;line-height:1.55;color:#5b6876"><p style="margin:0 0 12px">${paragrafos(o.mensagem)}</p></div>`;
  const corBotao = o.corBotao || v.cor;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${FONTES}</head>
<body style="margin:0;padding:0;background:#f5f2ef">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f2ef;padding:24px 12px">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;font-family:${F_TEXTO};font-weight:500;color:#1d232b;background:#ffffff;border:1px solid #d9d3c7;border-radius:16px;overflow:hidden;border-collapse:separate">
    <tr><td style="background:${faixa.cor};padding:14px 20px;border-radius:15px 15px 0 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font-family:${F_MONO};font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.8)">${NOME_SISTEMA}</td>
      </tr><tr>
        <td style="font-family:${F_TITULO};font-size:18px;font-weight:800;color:#ffffff;letter-spacing:-.01em;padding-top:2px">${esc(faixa.nome)}</td>
        <td align="right" style="font-size:20px;color:#ffffff;padding-top:2px">${faixa.simbolo}</td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:22px 24px 8px">${corpo}</td></tr>
    ${o.botao && o.link ? `<tr><td align="center" style="padding:14px 24px 24px">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${corBotao};border-radius:999px">
        <a href="${esc(o.link)}" style="display:inline-block;padding:12px 26px;color:#ffffff;text-decoration:none;font-family:${F_TITULO};font-weight:700;font-size:14px">${esc(o.botao)}</a>
      </td></tr></table>
    </td></tr>` : '<tr><td style="padding:0 0 16px"></td></tr>'}
    <tr><td style="background:#fbf9f5;border-top:1px solid #ece7de;padding:14px 24px;font-size:11px;line-height:1.5;color:#5b6876;text-align:center;border-radius:0 0 15px 15px">${rodape}</td></tr>
  </table>
</td></tr></table></body></html>`;
}

/** Resumo diário: vários avisos num e-mail só, um bloco por aviso com a cor e o nome do módulo. */
export function montarResumo(o: { nome: string; dataBR: string; itens: { modulo: ModuloEmail; titulo: string; mensagem: string; link: string | null; botao: string | null }[]; appUrl: string }): { assunto: string; html: string } {
  const blocos = o.itens.map((i) => {
    const v = VISUAL_MODULO[i.modulo] || VISUAL_MODULO.geral;
    return `<div style="border-left:3px solid ${v.cor};background:${v.tinta};border-radius:0 6px 6px 0;padding:8px 12px;margin:0 0 10px">
  <div style="font-family:${F_MONO};font-size:10px;font-weight:bold;letter-spacing:.06em;text-transform:uppercase;color:${v.cor};margin-bottom:3px">&#9679; ${esc(v.nome)}</div>
  <div style="font-size:13px;line-height:1.5;color:#1d232b">${esc(i.mensagem).replace(/\n/g, '<br>')}</div>
  ${i.link ? `<a href="${esc(i.link)}" style="font-size:12px;font-weight:bold;color:${v.cor}">${esc(i.botao || 'Abrir')} →</a>` : ''}
</div>`;
  }).join('');
  const n = o.itens.length;
  const titulo = `${o.nome ? `${o.nome}, ` : ''}seus avisos de hoje`;
  return {
    assunto: `Resumo diário ${NOME_SISTEMA} · ${n} ${n === 1 ? 'aviso' : 'avisos'} (${o.dataBR})`,
    html: layoutEmail({
      modulo: 'geral', titulo, mensagem: '', botao: o.appUrl ? 'Ver todos os avisos no app' : null,
      link: o.appUrl || null, appUrl: o.appUrl, faixa: VISUAL_RESUMO, corBotao: VISUAL_MODULO.estudo.cor,
      corpoHtml: `<h1 style="font-family:${F_TITULO};font-weight:800;font-size:17px;line-height:1.3;margin:0 0 12px;color:#1d232b">${esc(titulo)}</h1>${blocos}`,
    }),
  };
}
