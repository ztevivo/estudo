'use client';

// Configurações → Notificações (out17): quais avisos chegam por e-mail, na hora ou no resumo diário,
// horário do resumo, textos próprios de cada aviso (com pré-visualização do e-mail) e os últimos e-mails.
// nov12: Telegram como segundo canal — ligar o chat por código, pausar, e escolher aviso a aviso.

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Header } from '@/components/layout';
import {
  carregarNotificacoes, enviarTeste, meusEmails, salvarHoraResumo, salvarPreferencia, salvarTextos,
  ativarTelegram, botTelegram, codigoTelegram, configurarBotTelegram, desvincularTelegram, meuTelegram,
  type EmailEnviado, type VinculoTelegram, type PrefNotif, type TextoNotif, type TipoNotif,
} from '@/lib/supabase/notificacoes-email';
import { VISUAL_MODULO, montarEmailAviso, type ModuloEmail } from '@/lib/notificacoes/modelo-email';

const NOME_MODULO: Record<string, string> = { estudo: 'Estudo', geral: 'Geral' };
const STATUS: Record<string, { rotulo: string; cls: string }> = {
  sent: { rotulo: 'Enviado', cls: 'bg-[#d9e8d1] text-[#3a5a2c]' },
  pending: { rotulo: 'Na fila', cls: 'bg-surface-container-high text-on-surface-variant' },
  aguardando_resumo: { rotulo: 'No próximo resumo', cls: 'bg-secondary-container text-secondary' },
  desligado: { rotulo: 'Não enviado (desligado)', cls: 'bg-surface-container-high text-outline' },
  failed: { rotulo: 'Falhou', cls: 'bg-error-container text-error' },
};

/** Valores de exemplo para a pré-visualização. */
const EXEMPLO: Record<string, string> = {
  nome: 'Ana', nome_completo: 'Ana Souza', data: new Date().toLocaleDateString('pt-BR'), titulo: 'Exemplo de título do aviso',
  mensagem: 'Aqui entra o texto que o sistema gera para este aviso (prazo, concurso, cargo…).',
  participante: 'Bruno', assunto: 'Dúvida sobre o acesso', resposta: 'Olá! Já ajustamos o seu acesso.',
};

export default function NotificacoesPage() {
  const [tipos, setTipos] = useState<TipoNotif[] | null>(null);
  const [prefs, setPrefs] = useState<Record<string, PrefNotif>>({});
  const [textos, setTextos] = useState<Record<string, TextoNotif>>({});
  const [hora, setHora] = useState(8);
  const [email, setEmail] = useState('');
  const [historico, setHistorico] = useState<EmailEnviado[]>([]);
  const [editando, setEditando] = useState<TipoNotif | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tg, setTg] = useState<VinculoTelegram | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await carregarNotificacoes();
      setTipos(r.tipos); setPrefs(r.prefs); setTextos(r.textos); setHora(r.horaResumo); setEmail(r.email);
      meusEmails(20).then(setHistorico);
      meuTelegram().then(setTg).catch(() => setTg({ ligado: false, ativo: false, nome: null, desde: null }));
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível carregar.'); setTipos([]); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(null), 4000); return () => clearTimeout(t); }, [aviso]);

  const recarregarTg = useCallback(() => { meuTelegram().then(setTg).catch(() => undefined); }, []);

  const grupos = useMemo(() => {
    const m = new Map<string, TipoNotif[]>();
    (tipos || []).forEach((t) => { const l = m.get(t.modulo) || []; l.push(t); m.set(t.modulo, l); });
    return Array.from(m.entries());
  }, [tipos]);

  const prefDe = (t: TipoNotif): PrefNotif => ({ telegram: true, ...(prefs[t.chave] || { chave: t.chave, email: true, modo: 'imediato' }) });
  const qtdResumo = (tipos || []).filter((t) => !t.fixo && prefDe(t).email && prefDe(t).modo === 'resumo').length;

  async function mudar(t: TipoNotif, d: Partial<PrefNotif>) {
    const nova = { ...prefDe(t), ...d };
    setPrefs((p) => ({ ...p, [t.chave]: nova }));
    try { await salvarPreferencia(t.chave, { email: nova.email, modo: nova.modo, telegram: nova.telegram !== false }); }
    catch (e) { setAviso({ texto: e instanceof Error ? e.message : 'Não salvou.', erro: true }); carregar(); }
  }

  return (
    <>
      <Header title="Notificações" />
      <main className="flex-1 px-container-padding pb-24 max-w-5xl mx-auto w-full space-y-6">
        <nav className="text-xs text-outline flex items-center gap-1">
          <Link href="/settings" className="hover:text-primary">Configurações</Link>
          <span className="material-symbols-outlined text-[14px]">chevron_right</span>
          <span className="text-on-surface font-semibold">Notificações</span>
        </nav>

        <section className="bg-surface-container-lowest rounded-lg gummy-shadow p-6 md:p-8 flex flex-col gap-4">
          <h1 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
            <span className="material-symbols-outlined">mark_email_unread</span> E-mails de notificação
          </h1>
          <p className="text-sm text-on-surface-variant">
            Escolha quais avisos chegam no seu e-mail ({email || 'seu e-mail'}), se chegam <strong>na hora</strong> ou juntos num <strong>resumo diário</strong>,
            e personalize o texto de cada um. Os avisos dentro do sistema (sino) continuam aparecendo normalmente.
          </p>
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-container-low px-4 py-3">
            <span className="material-symbols-outlined text-primary">schedule</span>
            <span className="text-sm font-semibold">Resumo diário às</span>
            <select value={hora} onChange={async (e) => { const h = Number(e.target.value); setHora(h); try { await salvarHoraResumo(h); setAviso({ texto: `Resumo diário às ${h}h.` }); } catch { setAviso({ texto: 'Não salvou o horário.', erro: true }); } }}
              className="bg-surface-container-lowest border border-outline-variant/50 rounded-lg px-3 py-1.5 text-sm font-semibold">
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
            </select>
            <span className="text-xs text-on-surface-variant">
              {qtdResumo ? `${qtdResumo} ${qtdResumo === 1 ? 'aviso vai' : 'avisos vão'} no resumo. Chega uma vez por dia, a partir desse horário, só se houver aviso.` : 'Nenhum aviso no resumo ainda — escolha "No resumo diário" abaixo.'}
            </span>
          </div>
        </section>

        <SecaoTelegram vinculo={tg} onMudou={recarregarTg} avisar={setAviso} />

        {erro && <p className="text-sm text-error">{erro}</p>}
        {aviso && <p className={`text-sm font-semibold rounded-xl px-4 py-2 ${aviso.erro ? 'bg-error-container text-error' : 'bg-[#d9e8d1] text-[#3a5a2c]'}`}>{aviso.texto}</p>}

        {tipos === null ? <div className="animate-pulse h-64 bg-surface-container-high rounded-lg" /> : grupos.map(([modulo, lista]) => {
          const v = VISUAL_MODULO[modulo as ModuloEmail] || VISUAL_MODULO.geral;
          return (
            <section key={modulo} className="bg-surface-container-lowest rounded-lg gummy-shadow overflow-hidden">
              <h2 className="px-6 py-4 font-bold flex items-center gap-2" style={{ borderTop: `4px solid ${v.cor}` }}>
                <span className="text-xs font-bold uppercase tracking-wide px-2.5 py-1 rounded-full" style={{ background: v.fundo, color: v.cor }}>{NOME_MODULO[modulo] || modulo}</span>
              </h2>
              <ul className="divide-y divide-outline-variant/30">
                {lista.map((t) => {
                  const p = prefDe(t);
                  const personalizado = !!textos[t.chave] && Object.entries(textos[t.chave]).some(([k, x]) => k !== 'chave' && !!x);
                  return (
                    <li key={t.chave} className="px-6 py-4 flex flex-col md:flex-row md:items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-on-surface flex items-center gap-2 flex-wrap">
                          {t.nome}
                          {t.fixo && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant">sempre enviado</span>}
                          {personalizado && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container">texto personalizado</span>}
                        </p>
                        <p className="text-xs text-on-surface-variant">{t.descricao}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className={`flex items-center gap-2 text-xs font-semibold ${t.fixo ? 'opacity-60' : ''}`}>
                          <button type="button" disabled={t.fixo} onClick={() => mudar(t, { email: !p.email })} aria-pressed={p.email || t.fixo} aria-label={`Receber ${t.nome} por e-mail`}
                            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${p.email || t.fixo ? 'bg-primary' : 'bg-surface-variant'}`}>
                            <span className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform duration-200 ${p.email || t.fixo ? 'translate-x-5' : ''}`} />
                          </button>
                          E-mail
                        </label>
                        {tg?.ligado && (
                          <label className="flex items-center gap-2 text-xs font-semibold">
                            <button type="button" onClick={() => mudar(t, { telegram: p.telegram === false })} aria-pressed={p.telegram !== false} aria-label={`Receber ${t.nome} no Telegram`}
                              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${p.telegram !== false ? 'bg-[#229ED9]' : 'bg-surface-variant'}`}>
                              <span className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform duration-200 ${p.telegram !== false ? 'translate-x-5' : ''}`} />
                            </button>
                            Telegram
                          </label>
                        )}
                        <select disabled={t.fixo || !t.permite_resumo || !p.email} value={t.fixo || !t.permite_resumo ? 'imediato' : p.modo}
                          onChange={(e) => mudar(t, { modo: e.target.value as 'imediato' | 'resumo' })}
                          className="bg-surface-container-low border border-outline-variant/50 rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50">
                          <option value="imediato">Na hora</option>
                          <option value="resumo">No resumo diário</option>
                        </select>
                        <button type="button" onClick={() => setEditando(t)} className="kawaii-press px-3 py-1.5 rounded-full bg-secondary-container text-secondary text-xs font-bold flex items-center gap-1">
                          <span className="material-symbols-outlined text-[16px]">edit_note</span> Texto
                        </button>
                        <button type="button" title="Mandar um e-mail de teste deste aviso para você" onClick={async () => {
                          try { await enviarTeste(email, t.chave, t.nome); setAviso({ texto: `Teste de "${t.nome}" na fila — chega em até 5 minutos${!t.fixo && p.modo === 'resumo' && p.email ? ' (no seu resumo diário, pois este aviso está no resumo)' : !t.fixo && !p.email ? ' — mas este aviso está desligado, então não será enviado' : ''}.` }); meusEmails(20).then(setHistorico); }
                          catch (e) { setAviso({ texto: e instanceof Error ? e.message : 'Não foi possível.', erro: true }); }
                        }} className="kawaii-press px-3 py-1.5 rounded-full bg-surface-container-low text-primary text-xs font-bold flex items-center gap-1">
                          <span className="material-symbols-outlined text-[16px]">send</span> Teste
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        <section className="bg-surface-container-lowest rounded-lg gummy-shadow p-6">
          <h2 className="font-bold text-on-surface flex items-center gap-2 mb-3"><span className="material-symbols-outlined text-primary">history</span> Seus últimos e-mails</h2>
          {historico.length === 0 ? <p className="text-sm text-on-surface-variant">Nenhum e-mail ainda.</p> : (
            <ul className="flex flex-col gap-1.5">
              {historico.map((h) => {
                const st = STATUS[h.status] || { rotulo: h.status, cls: 'bg-surface-container-high' };
                const tipo = (tipos || []).find((t) => t.chave === h.chave);
                return (
                  <li key={h.id} className="flex items-center gap-3 text-sm bg-surface-container-low rounded-lg px-3 py-2">
                    <span className="flex-1 min-w-0 truncate"><span className="text-xs text-outline mr-2">{tipo?.nome || h.chave}</span>{h.assunto}</span>
                    <span className="text-xs text-outline whitespace-nowrap">{new Date(h.sent_at || h.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${st.cls}`}>{st.rotulo}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

      {editando && (
        <ModalTexto tipo={editando} atual={textos[editando.chave] || null} onFechar={() => setEditando(null)}
          onSalvo={(t) => { setTextos((x) => ({ ...x, [editando.chave]: t })); setEditando(null); setAviso({ texto: 'Texto salvo. Os próximos e-mails deste aviso já saem assim.' }); }} />
      )}
    </>
  );
}

function ModalTexto({ tipo, atual, onFechar, onSalvo }: { tipo: TipoNotif; atual: TextoNotif | null; onFechar: () => void; onSalvo: (t: TextoNotif) => void }) {
  const [d, setD] = useState({ assunto: atual?.assunto || '', titulo: atual?.titulo || '', mensagem: atual?.mensagem || '', botao: atual?.botao || '' });
  const [foco, setFoco] = useState<'assunto' | 'titulo' | 'mensagem' | 'botao'>('mensagem');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const previa = useMemo(() => montarEmailAviso({
    tipo: { chave: tipo.chave, modulo: tipo.modulo, assunto_padrao: tipo.assunto_padrao, titulo_padrao: tipo.titulo_padrao, mensagem_padrao: tipo.mensagem_padrao, botao_padrao: tipo.botao_padrao, fixo: tipo.fixo },
    vars: EXEMPLO, link: '/', externo: false, appUrl: typeof window !== 'undefined' ? window.location.origin : '', textos: d,
  }), [tipo, d]);

  const inserir = (campo: string) => setD((x) => ({ ...x, [foco]: `${x[foco]}${x[foco] && !x[foco].endsWith(' ') ? ' ' : ''}{${campo}}` }));
  const entrada = 'w-full bg-surface-container-low border border-outline-variant/50 rounded-xl px-3 py-2 text-sm';

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center p-0 md:p-4" onClick={onFechar}>
      <div className="bg-surface-container-lowest w-full md:max-w-5xl max-h-[94vh] overflow-y-auto rounded-t-2xl md:rounded-2xl p-5 md:p-6 grid grid-cols-1 lg:grid-cols-2 gap-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-lg flex-1">Texto do e-mail · {tipo.nome}</h3>
            <button type="button" onClick={onFechar} aria-label="Fechar" className="material-symbols-outlined text-outline">close</button>
          </div>
          <p className="text-xs text-on-surface-variant">Deixe em branco para usar o texto padrão. Clique num campo e depois num botão abaixo para inserir a informação automática.</p>
          <div className="flex flex-wrap gap-1.5">
            {Array.from(new Set(['nome', ...tipo.campos, 'nome_completo'])).map((c) => (
              <button key={c} type="button" onClick={() => inserir(c)} className="px-2.5 py-1 rounded-full bg-primary-container/60 text-on-primary-container text-xs font-bold">{`{${c}}`}</button>
            ))}
          </div>
          <label className="text-xs font-bold text-on-surface-variant flex flex-col gap-1">Assunto
            <input className={entrada} value={d.assunto} onFocus={() => setFoco('assunto')} onChange={(e) => setD({ ...d, assunto: e.target.value })} placeholder={tipo.assunto_padrao} maxLength={200} />
          </label>
          <label className="text-xs font-bold text-on-surface-variant flex flex-col gap-1">Título
            <input className={entrada} value={d.titulo} onFocus={() => setFoco('titulo')} onChange={(e) => setD({ ...d, titulo: e.target.value })} placeholder={tipo.titulo_padrao} maxLength={200} />
          </label>
          <label className="text-xs font-bold text-on-surface-variant flex flex-col gap-1">Mensagem
            <textarea className={`${entrada} min-h-[120px]`} value={d.mensagem} onFocus={() => setFoco('mensagem')} onChange={(e) => setD({ ...d, mensagem: e.target.value })} placeholder={`Ex.: Oi {nome}! ${tipo.mensagem_padrao}`} maxLength={2000} />
          </label>
          <label className="text-xs font-bold text-on-surface-variant flex flex-col gap-1">Texto do botão
            <input className={entrada} value={d.botao} onFocus={() => setFoco('botao')} onChange={(e) => setD({ ...d, botao: e.target.value })} placeholder={tipo.botao_padrao || 'Abrir'} maxLength={40} />
          </label>
          <p className="text-[11px] text-outline">{'{mensagem}'} é o texto que o sistema gera (prazo, concurso, cargo…). Tire-o só se não quiser esses detalhes no e-mail.</p>
          {erro && <p className="text-sm text-error">{erro}</p>}
          <div className="flex flex-wrap gap-2 justify-end pt-2">
            <button type="button" onClick={() => setD({ assunto: '', titulo: '', mensagem: '', botao: '' })} className="px-4 py-2 rounded-full text-xs font-bold text-outline">Restaurar padrão</button>
            <button type="button" disabled={salvando} onClick={async () => {
              setSalvando(true); setErro(null);
              try { await salvarTextos(tipo.chave, d); onSalvo({ chave: tipo.chave, ...d }); }
              catch (e) { setErro(e instanceof Error ? e.message : 'Não salvou.'); }
              finally { setSalvando(false); }
            }} className="kawaii-press px-5 py-2 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-50">{salvando ? 'Salvando…' : 'Salvar texto'}</button>
          </div>
        </div>
        <div className="flex flex-col gap-2 min-w-0">
          <p className="text-xs font-bold text-on-surface-variant">Pré-visualização (com dados de exemplo)</p>
          <p className="text-sm"><span className="text-outline">Assunto:</span> <strong>{previa.assunto}</strong></p>
          <iframe title="Pré-visualização do e-mail" srcDoc={previa.html} className="w-full h-[460px] rounded-xl border border-outline-variant/40 bg-white" sandbox="" />
        </div>
      </div>
    </div>
  );
}

/** Telegram (nov12): ligar a conta a um chat do bot com um código de 15 min, pausar ou desligar. */
function SecaoTelegram({ vinculo, onMudou, avisar }: { vinculo: VinculoTelegram | null; onMudou: () => void; avisar: (a: { texto: string; erro?: boolean }) => void }) {
  const [bot, setBot] = useState<{ configurado: boolean; usuario: string | null } | null>(null);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { botTelegram().then(setBot); }, []);
  // enquanto há um código aberto, confere a cada 4 s se o chat já foi ligado
  useEffect(() => {
    if (!codigo || vinculo?.ligado) return;
    const t = setInterval(onMudou, 4000);
    const fim = setTimeout(() => setCodigo(null), 15 * 60_000);
    return () => { clearInterval(t); clearTimeout(fim); };
  }, [codigo, vinculo?.ligado, onMudou]);
  useEffect(() => { if (vinculo?.ligado && codigo) { setCodigo(null); avisar({ texto: 'Telegram ligado! Os avisos já chegam lá.' }); } }, [vinculo?.ligado, codigo, avisar]);

  const acao = async (f: () => Promise<void>, ok: string) => {
    setOcupado(true);
    try { await f(); onMudou(); avisar({ texto: ok }); } catch (e) { avisar({ texto: e instanceof Error ? e.message : 'Não foi possível.', erro: true }); } finally { setOcupado(false); }
  };
  const linkBot = bot?.usuario && codigo ? `https://t.me/${bot.usuario}?start=${codigo}` : null;

  return (
    <section className="bg-surface-container-lowest rounded-lg gummy-shadow p-6 flex flex-col gap-3" style={{ borderTop: '4px solid #229ED9' }}>
      <h2 className="font-bold text-on-surface flex items-center gap-2"><span className="material-symbols-outlined text-[#229ED9]">send</span> Telegram</h2>
      <p className="text-sm text-on-surface-variant">
        Receba os avisos do <strong>Estudo</strong> também no Telegram, na hora.
        O e-mail continua como está; em cada aviso abaixo você escolhe se ele vai para o Telegram.
      </p>
      {bot === null || vinculo === null ? <div className="animate-pulse h-10 rounded-xl bg-surface-container-high" /> : !bot.configurado ? (
        <div className="rounded-xl bg-surface-container-low px-4 py-3 text-sm text-on-surface-variant">
          O bot ainda não está configurado no servidor. Falta criar o bot no <strong>@BotFather</strong> e colocar o token em <code>TELEGRAM_BOT_TOKEN</code>
          (e uma senha qualquer em <code>TELEGRAM_WEBHOOK_SECRET</code>) nas variáveis de ambiente do servidor.
        </div>
      ) : vinculo.ligado ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-container-low px-4 py-3">
          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${vinculo.ativo ? 'bg-[#d9e8d1] text-[#3a5a2c]' : 'bg-surface-container-high text-outline'}`}>{vinculo.ativo ? 'Ligado' : 'Pausado'}</span>
          <span className="text-sm flex-1 min-w-0">Chat {vinculo.nome || 'do Telegram'}{vinculo.desde ? ` · desde ${new Date(vinculo.desde).toLocaleDateString('pt-BR')}` : ''} · bot @{bot.usuario}</span>
          <button type="button" disabled={ocupado} onClick={() => acao(() => ativarTelegram(!vinculo.ativo), vinculo.ativo ? 'Telegram pausado.' : 'Telegram ligado de novo.')}
            className="kawaii-press px-3 py-1.5 rounded-full bg-surface-container-lowest text-primary text-xs font-bold disabled:opacity-50">{vinculo.ativo ? 'Pausar' : 'Retomar'}</button>
          <button type="button" disabled={ocupado} onClick={() => acao(desvincularTelegram, 'Chat desligado da conta.')}
            className="kawaii-press px-3 py-1.5 rounded-full text-error text-xs font-bold disabled:opacity-50">Desligar chat</button>
        </div>
      ) : codigo ? (
        <div className="flex flex-col gap-2 rounded-xl bg-surface-container-low px-4 py-3 text-sm">
          <p>1. Abra o bot e toque em <strong>Iniciar</strong> (ou mande <code>/start {codigo}</code> para @{bot.usuario}).</p>
          <div className="flex flex-wrap items-center gap-2">
            {linkBot && <a href={linkBot} target="_blank" rel="noopener noreferrer" className="kawaii-press px-4 py-2 rounded-full bg-[#229ED9] text-white text-xs font-bold flex items-center gap-1.5"><span className="material-symbols-outlined text-[16px]">open_in_new</span>Abrir @{bot.usuario}</a>}
            <code className="px-3 py-1.5 rounded-lg bg-surface-container-lowest font-bold tracking-widest">{codigo}</code>
          </div>
          <p className="text-xs text-on-surface-variant">2. Esta tela percebe sozinha quando o chat for ligado. O código vale 15 minutos.</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={ocupado} onClick={async () => { setOcupado(true); try { setCodigo(await codigoTelegram()); } catch (e) { avisar({ texto: e instanceof Error ? e.message : 'Não foi possível.', erro: true }); } finally { setOcupado(false); } }}
            className="kawaii-press px-4 py-2 rounded-full bg-[#229ED9] text-white text-xs font-bold disabled:opacity-50">Ligar Telegram</button>
          <button type="button" disabled={ocupado} title="Registra este site como destino das mensagens do bot (só precisa uma vez)" onClick={() => acao(configurarBotTelegram, 'Bot configurado neste site.')}
            className="kawaii-press px-3 py-1.5 rounded-full bg-surface-container-low text-primary text-xs font-bold disabled:opacity-50">Configurar bot neste site</button>
        </div>
      )}
    </section>
  );
}
