'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getChecklistItems, createChecklistItem, updateChecklistItem, deleteChecklistItem,
  getComunicadoFase, salvarComunicadoFase, salvarEtapaConfig, updateFase,
} from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { useEtapaBase, texto, numero, CARD_ETAPA } from '@/components/estudo/etapa/useEtapaBase';
import { TrilhaEtapa } from '@/components/estudo/etapa/TrilhaEtapa';
import { ModalCampos } from '@/components/estudo/etapa/ModalCampos';
import { ArquivosEtapa } from '@/components/estudo/etapa/ArquivosEtapa';
import { formatDate, formatDateExtenso, diasEntreHojeE, somarDiasISO, hojeISOLocal } from '@/lib/utils/format';
import type { ChecklistItem, ComunicadoFase, StatusChecklistItem } from '@/types/estudo';

/** Nomeação e Posse — redesenho do Stitch em 28/set/2026.
 *  Decreto, prazos de posse e exercício, termo e traje ficam em
 *  estudo_fase_etapa_config.textos; data/local da solenidade e vagas em
 *  estudo_fase_comunicado; classificação na própria fase; o dossiê
 *  documental é o checklist da fase (estudo_fase_checklist_item). Prazo
 *  de posse calculado a partir da publicação. */

const DOCS_SUGERIDOS = [
  { nome: 'Documentos pessoais de identificação', descricao: 'RG, CPF, título de eleitor com quitação eleitoral e certificado de reservista (se aplicável).' },
  { nome: 'Comprovação de escolaridade', descricao: 'Diploma exigido no edital, com histórico escolar.' },
  { nome: 'Declaração de bens e renda', descricao: 'Declaração atualizada, conforme exigência do órgão.' },
  { nome: 'Declaração de não acumulação ilícita de cargos', descricao: 'Conforme o art. 37, XVI e XVII, da Constituição Federal.' },
  { nome: 'Laudo médico da junta oficial', descricao: 'Inspeção de saúde para a investidura.' },
  { nome: 'Dados bancários para pagamento', descricao: 'Conta no banco indicado pelo órgão.' },
];

export default function NomeacaoPossePage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const { fase, cargo, concurso, posicao, config, setConfig, loading, recarregarFase } = useEtapaBase(params);
  const [itens, setItens] = useState<ChecklistItem[]>([]);
  const [com, setCom] = useState<ComunicadoFase | null>(null);
  const [modal, setModal] = useState<'nomeacao' | 'solenidade' | 'item' | null>(null);
  const [itemEdit, setItemEdit] = useState<ChecklistItem | null>(null);

  const carregar = useCallback(async () => {
    const [i, c] = await Promise.all([getChecklistItems(params.faseId), getComunicadoFase(params.faseId)]);
    setItens(i);
    setCom(c);
  }, [params.faseId]);

  useEffect(() => { carregar(); }, [carregar]);

  if (loading || !fase) return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;

  const nomeFase = fase.tipo_fase.replace(/_/g, ' ');
  const decretoNum = texto(config, 'decreto_numero');
  const decretoData = texto(config, 'decreto_data');
  const prazoPosseDias = numero(config, 'prazo_posse_dias');
  const exercicioDias = numero(config, 'exercicio_dias');
  const termoAssinado = texto(config, 'termo_assinado') === 'sim';
  const termoData = texto(config, 'termo_data');
  const doeLink = texto(config, 'doe_link');
  const prazoPosse = decretoData && prazoPosseDias ? somarDiasISO(decretoData, prazoPosseDias) : fase.data_fase;
  const diasPosse = prazoPosse ? diasEntreHojeE(prazoPosse) : null;
  const nomeado = !!decretoNum || !!decretoData;
  const statusOficial = termoAssinado ? 'Posse realizada' : nomeado ? 'Nomeação publicada' : 'Aguardando nomeação';

  const considerados = itens.filter((i) => i.status !== 'nao_aplica');
  const validados = considerados.filter((i) => i.status === 'concluido').length;
  const pct = considerados.length ? Math.round((validados / considerados.length) * 100) : 0;

  async function salvarNomeacao(v: Record<string, string>) {
    const classif = parseInt(v.classificacao, 10);
    await updateFase(fase!.id, { classificacao: Number.isFinite(classif) ? classif : null });
    const vagas = parseInt(v.vagas, 10);
    setCom(await salvarComunicadoFase(params.faseId, { vagas: Number.isFinite(vagas) ? vagas : null }));
    setConfig(await salvarEtapaConfig(params.faseId, {
      textos: { ...(config?.textos || {}), decreto_numero: v.decreto_numero.trim() || null, decreto_data: v.decreto_data || null, prazo_posse_dias: v.prazo_posse_dias.trim() || null, exercicio_dias: v.exercicio_dias.trim() || null, doe_link: v.doe_link.trim() || null },
    }));
    await recarregarFase();
    setModal(null);
  }

  async function salvarSolenidade(v: Record<string, string>) {
    setCom(await salvarComunicadoFase(params.faseId, { prova_data: v.data || null, inicio_prova: v.hora || null, local_nome: v.local.trim() || null, local_endereco: v.endereco.trim() || null }));
    setConfig(await salvarEtapaConfig(params.faseId, { textos: { ...(config?.textos || {}), traje: v.traje.trim() || null } }));
    setModal(null);
  }

  async function alternarTermo() {
    setConfig(await salvarEtapaConfig(params.faseId, { textos: { ...(config?.textos || {}), termo_assinado: termoAssinado ? null : 'sim', termo_data: termoAssinado ? null : hojeISOLocal() } }));
  }

  async function salvarItem(v: Record<string, string>, arquivos: Record<string, File | null>) {
    if (!v.nome.trim()) return;
    const url = arquivos.arquivo ? await uploadEstudoArquivo(arquivos.arquivo, 'checklist') : itemEdit?.arquivo_url || null;
    let status = (v.status || 'pendente') as StatusChecklistItem;
    if (arquivos.arquivo && status === 'pendente') status = 'concluido';
    const dados = { nome: v.nome.trim(), descricao: v.descricao.trim() || null, observacao: v.observacao.trim() || null, status, arquivo_url: url, categoria: 'Dossiê de posse' };
    if (itemEdit) await updateChecklistItem(itemEdit.id, dados);
    else await createChecklistItem({ fase_id: params.faseId, ...dados });
    setModal(null);
    setItemEdit(null);
    await carregar();
  }

  async function excluirItem() {
    if (!itemEdit || !confirm(`Excluir "${itemEdit.nome}" do dossiê?`)) return;
    await deleteChecklistItem(itemEdit.id);
    setModal(null);
    setItemEdit(null);
    await carregar();
  }

  async function usarSugeridos() {
    for (const d of DOCS_SUGERIDOS) await createChecklistItem({ fase_id: params.faseId, nome: d.nome, descricao: d.descricao, categoria: 'Dossiê de posse' });
    await carregar();
  }

  function exportarKit() {
    const janela = window.open('', '_blank');
    if (!janela) { alert('O navegador bloqueou a nova janela. Libere pop-ups para exportar.'); return; }
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const linhas = itens.map((i) => `<tr><td>${i.status === 'concluido' ? '☑' : i.status === 'nao_aplica' ? '—' : '☐'}</td><td><strong>${esc(i.nome)}</strong>${i.descricao ? `<br><small>${esc(i.descricao)}</small>` : ''}</td><td>${esc(i.observacao || '')}</td></tr>`).join('');
    janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Kit de Posse</title><style>body{font-family:Arial,sans-serif;margin:32px;font-size:12px;color:#1b1c1b}h1{font-size:18px;margin:0}p{margin:4px 0;color:#4f4448}table{width:100%;border-collapse:collapse;margin-top:16px}td{border-bottom:1px solid #e4e2e0;padding:6px 4px;vertical-align:top}small{color:#817478}</style></head><body>
      <h1>Kit de Posse — ${esc(nomeFase)}</h1><p>${esc(concurso?.nome || '')} · ${esc(cargo?.nome_cargo || '')}</p>
      ${decretoNum ? `<p>Decreto nº ${esc(decretoNum)}${decretoData ? ` — publicado em ${formatDate(decretoData)}` : ''}</p>` : ''}
      ${prazoPosse ? `<p>Prazo de posse: ${formatDate(prazoPosse)}</p>` : ''}
      ${com?.prova_data ? `<p>Solenidade: ${formatDate(com.prova_data)}${com.inicio_prova ? ` às ${com.inicio_prova}` : ''}${com.local_nome ? ` — ${esc(com.local_nome)}` : ''}</p>` : ''}
      <p>Dossiê: ${validados} de ${considerados.length} documentos validados</p><table>${linhas}</table></body></html>`);
    janela.document.close();
    janela.focus();
    setTimeout(() => janela.print(), 300);
  }

  function baixarAgenda() {
    if (!com?.prova_data) return;
    const [h, m] = (com.inicio_prova || '09:00').split(':');
    const d = com.prova_data.replace(/-/g, '');
    const ini = `${d}T${h.padStart(2, '0')}${(m || '00').padStart(2, '0')}00`;
    const fimH = String(Math.min(23, parseInt(h, 10) + 2)).padStart(2, '0');
    const fim = `${d}T${fimH}${(m || '00').padStart(2, '0')}00`;
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Estudo//Agenda//PT-BR', 'BEGIN:VEVENT', `UID:${params.faseId}@estudo`, `DTSTART:${ini}`, `DTEND:${fim}`,
      `SUMMARY:Solenidade de posse — ${cargo?.nome_cargo || ''}`, `LOCATION:${[com.local_nome, com.local_endereco].filter(Boolean).join(', ')}`,
      'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Solenidade de posse amanhã', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'solenidade-posse.ics';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16 space-y-6">
      <TrilhaEtapa concursoId={params.id} cargoId={params.cargoId} concursoNome={concurso?.nome} cargoNome={cargo?.nome_cargo} rotuloFase={`${posicao ? `Fase ${posicao}: ` : 'Etapa Final: '}${nomeFase}`}>
        {doeLink && (
          <a href={doeLink} target="_blank" rel="noreferrer" className="tactile-bounce inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary-fixed text-on-secondary-fixed text-label-sm font-label-sm">
            <span className="material-symbols-outlined text-sm">newspaper</span> Ver Diário Oficial
          </a>
        )}
        <button type="button" onClick={exportarKit} disabled={itens.length === 0} className="tactile-bounce inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container-lowest border border-primary/30 text-primary text-label-sm font-label-sm font-bold disabled:opacity-50">
          <span className="material-symbols-outlined text-sm">download</span> Exportar Kit de Posse
        </button>
      </TrilhaEtapa>

      {/* Hero */}
      <section className={`${CARD_ETAPA} p-6 md:p-8 relative overflow-hidden`}>
        <div className="absolute -right-16 -bottom-16 w-80 h-80 rounded-full bg-primary-fixed/40 blur-3xl pointer-events-none" />
        <div className="absolute top-0 right-1/4 w-52 h-52 rounded-full bg-secondary-fixed/50 blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-surface-container-high">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-primary-fixed text-on-primary-fixed text-label-sm font-label-sm shadow-sm">
              <span className="material-symbols-outlined text-base">{nomeado ? 'celebration' : 'hourglass_top'}</span>
              {nomeado ? 'Nomeação publicada no Diário Oficial' : 'Aguardando publicação da nomeação'}
            </div>
            <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-on-surface font-extrabold tracking-tight">Ato de Nomeação e Investidura no Cargo</h1>
            <p className="text-on-surface-variant text-body-lg">
              {nomeado ? 'O ato de nomeação foi publicado. Acompanhe os prazos legais e conclua o dossiê documental para a posse.' : 'Quando a nomeação sair, informe o decreto e a data de publicação: o sistema calcula o prazo de posse.'}
            </p>
            <button type="button" onClick={() => setModal('nomeacao')} className="text-xs font-bold text-primary hover:underline flex items-center gap-1"><span className="material-symbols-outlined text-sm">edit</span> Informar dados da nomeação</button>
          </div>
          <div className="hidden sm:flex items-center gap-3 bg-tertiary-container/60 px-5 py-3.5 rounded-[1.5rem] border border-tertiary-fixed-dim shrink-0">
            <div className="w-12 h-12 rounded-full bg-surface-container-lowest flex items-center justify-center text-tertiary shadow-sm"><span className="material-symbols-outlined text-2xl">military_tech</span></div>
            <div>
              <div className="text-label-sm font-label-sm text-on-tertiary-container uppercase tracking-wider">Status Oficial</div>
              <div className="text-headline-md font-headline-md text-tertiary font-bold leading-none mt-0.5">{statusOficial}</div>
            </div>
          </div>
        </div>
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-6">
          <div className="bg-surface-container-low rounded-[1.5rem] p-5 border border-outline-variant/20">
            <div className="flex items-center justify-between text-secondary mb-2"><span className="text-label-sm font-label-sm font-bold text-on-surface-variant">Decreto de Nomeação</span><span className="material-symbols-outlined text-lg">gavel</span></div>
            <div className="text-headline-md font-headline-md font-bold text-on-surface">{decretoNum ? `Nº ${decretoNum}` : '—'}</div>
            <div className="text-xs text-on-surface-variant mt-1">{decretoData ? `Publicado em ${formatDate(decretoData)}` : 'Não informado'}</div>
          </div>
          <div className="bg-primary-fixed/20 rounded-[1.5rem] p-5 border border-primary-fixed">
            <div className="flex items-center justify-between text-primary mb-2"><span className="text-label-sm font-label-sm font-bold text-on-primary-fixed-variant">Prazo Fatal de Posse</span><span className="material-symbols-outlined text-lg">timer</span></div>
            {termoAssinado ? (
              <div className="text-headline-md font-headline-md font-bold text-secondary">Posse realizada</div>
            ) : diasPosse != null ? (
              <div className="flex items-baseline gap-2">
                <span className={`text-headline-lg font-headline-lg font-bold leading-none ${diasPosse < 0 ? 'text-error' : 'text-primary'}`}>{diasPosse < 0 ? 'Encerrado' : diasPosse}</span>
                {diasPosse >= 0 && <span className="text-body-md font-bold text-on-primary-container">{diasPosse === 1 ? 'dia restante' : 'dias restantes'}</span>}
              </div>
            ) : <div className="text-headline-md font-headline-md font-bold text-outline">—</div>}
            <div className="text-xs text-on-surface-variant mt-1">{prazoPosse ? `Até ${formatDate(prazoPosse)}${prazoPosseDias ? ` (${prazoPosseDias} dias da publicação)` : ''}` : 'Informe o prazo'}</div>
          </div>
          <div className="bg-surface-container-low rounded-[1.5rem] p-5 border border-outline-variant/20">
            <div className="flex items-center justify-between text-secondary mb-2"><span className="text-label-sm font-label-sm font-bold text-on-surface-variant">Entrada em Exercício</span><span className="material-symbols-outlined text-lg">event_available</span></div>
            <div className="text-headline-md font-headline-md font-bold text-on-surface">{exercicioDias != null ? `${exercicioDias} dias` : '—'}</div>
            <div className="text-xs text-on-surface-variant mt-1">{termoData && exercicioDias != null ? `Até ${formatDate(somarDiasISO(termoData, exercicioDias))}` : 'Contados após a assinatura do termo'}</div>
          </div>
          <div className="bg-surface-container-low rounded-[1.5rem] p-5 border border-outline-variant/20">
            <div className="flex items-center justify-between text-tertiary mb-2"><span className="text-label-sm font-label-sm font-bold text-on-surface-variant">Classificação Final</span><span className="material-symbols-outlined text-lg">workspace_premium</span></div>
            <div className="text-headline-md font-headline-md font-bold text-tertiary">{fase.classificacao != null ? `${fase.classificacao}º lugar` : '—'}</div>
            <div className="text-xs text-on-surface-variant mt-1">{fase.classificacao != null && com?.vagas ? (fase.classificacao <= com.vagas ? `Dentro das ${com.vagas} vagas` : `Fora das ${com.vagas} vagas`) : 'Informe classificação e vagas'}</div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 space-y-4">
          <div className={`${CARD_ETAPA} p-6`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-surface-container-high">
              <div>
                <div className="flex items-center gap-2"><span className="material-symbols-outlined text-primary text-xl">fact_check</span><h2 className="text-headline-md font-headline-md text-on-surface font-bold">Dossiê Documental de Posse</h2></div>
                <p className="text-on-surface-variant text-body-md mt-0.5">Checklist de investidura exigido pelo órgão</p>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto">
                {considerados.length > 0 && (
                  <div className="flex items-center gap-2 bg-surface-container-low px-3.5 py-1.5 rounded-full">
                    <div className={`w-2.5 h-2.5 rounded-full ${pct === 100 ? 'bg-secondary' : 'bg-primary'}`} />
                    <span className="text-label-sm font-label-sm text-on-surface font-bold">{validados} de {considerados.length} validados ({pct}%)</span>
                  </div>
                )}
                <button type="button" onClick={() => { setItemEdit(null); setModal('item'); }} className="px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold">+ Documento</button>
              </div>
            </div>
            {itens.length === 0 ? (
              <div className="p-5 mt-4 rounded-2xl border border-dashed border-outline-variant text-center space-y-3">
                <p className="text-sm text-on-surface-variant">Nenhum documento cadastrado.</p>
                <button type="button" onClick={usarSugeridos} className="px-4 py-2 rounded-full bg-primary-container text-on-primary-container text-xs font-bold inline-flex items-center gap-1"><span className="material-symbols-outlined text-sm">auto_awesome</span> Usar lista comum de posse (confira no edital)</button>
              </div>
            ) : (
              <div className="divide-y divide-surface-container mt-2">
                {itens.map((i) => {
                  const ok = i.status === 'concluido';
                  const na = i.status === 'nao_aplica';
                  return (
                    <div key={i.id} className={`py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${!ok && !na ? 'bg-primary-fixed/10 -mx-6 px-6 rounded-2xl my-1' : ''}`}>
                      <button type="button" onClick={() => { setItemEdit(i); setModal('item'); }} className="flex items-start gap-3.5 text-left min-w-0">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${ok ? 'bg-secondary-fixed text-on-secondary-fixed' : na ? 'bg-surface-container-high text-outline' : 'bg-primary-container text-on-primary-fixed-variant'}`}>
                          <span className="material-symbols-outlined text-[20px]">{ok ? 'check_circle' : na ? 'block' : 'pending_actions'}</span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className={`text-body-lg font-bold ${ok ? 'text-on-surface' : na ? 'text-outline line-through' : 'text-primary'}`}>{i.nome}</h3>
                            {!ok && !na && <span className="px-2 py-0.5 rounded-full bg-error-container text-on-error-container text-[11px] font-bold">Ação requerida</span>}
                          </div>
                          {i.descricao && <p className="text-sm text-on-surface-variant">{i.descricao}</p>}
                          {i.observacao && <span className={`inline-block mt-1 text-xs font-bold ${ok ? 'text-secondary' : 'text-primary'}`}>{i.observacao}</span>}
                        </div>
                      </button>
                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        {ok ? (
                          <>
                            <span className="px-3 py-1 rounded-full bg-secondary-fixed/70 text-on-secondary-fixed text-label-sm font-label-sm font-bold">{i.arquivo_url ? 'Anexado ✓' : 'Conferido ✓'}</span>
                            {i.arquivo_url && <a href={i.arquivo_url} target="_blank" rel="noreferrer" className="p-1.5 rounded-full hover:bg-surface-container-high text-on-surface-variant" title="Visualizar"><span className="material-symbols-outlined text-lg">visibility</span></a>}
                          </>
                        ) : !na && (
                          <button type="button" onClick={() => { setItemEdit(i); setModal('item'); }} className="px-3.5 py-1.5 rounded-full bg-primary text-on-primary text-label-sm font-label-sm font-bold flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">upload_file</span> Anexar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/20 flex items-center gap-3">
            <span className="material-symbols-outlined text-secondary text-2xl">tips_and_updates</span>
            <p className="text-xs text-on-surface-variant leading-relaxed"><strong>Dica:</strong> perder o prazo de posse torna a nomeação sem efeito. Reúna os documentos que dependem de terceiros (laudos, certidões, diploma) logo após a publicação{diasPosse != null && diasPosse >= 0 ? ` — faltam ${diasPosse} dias` : ''}.</p>
          </div>
        </section>

        <aside className="lg:col-span-4 space-y-5">
          <div className={`${CARD_ETAPA} p-6 space-y-4`}>
            <div className="flex items-center justify-between pb-2 border-b border-surface-container-high">
              <div className="flex items-center gap-2"><span className="material-symbols-outlined text-secondary text-xl">event</span><h3 className="text-lg text-on-surface font-bold">Solenidade de Posse</h3></div>
              <button type="button" onClick={() => setModal('solenidade')} className="text-xs font-bold text-primary hover:underline">Editar</button>
            </div>
            <div className="space-y-3 text-body-md">
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-secondary text-lg mt-0.5">calendar_month</span>
                <div><div className="text-label-sm font-label-sm text-on-surface-variant">Data e Horário</div><div className="font-bold text-on-surface">{com?.prova_data ? `${formatDateExtenso(com.prova_data)}${com.inicio_prova ? ` às ${com.inicio_prova.replace(':', 'h')}` : ''}` : 'A definir'}</div></div>
              </div>
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-secondary text-lg mt-0.5">location_on</span>
                <div><div className="text-label-sm font-label-sm text-on-surface-variant">Local do Evento</div><div className="font-bold text-on-surface">{com?.local_nome || 'A definir'}</div>{com?.local_endereco && <div className="text-xs text-on-surface-variant">{com.local_endereco}</div>}</div>
              </div>
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-secondary text-lg mt-0.5">checkroom</span>
                <div><div className="text-label-sm font-label-sm text-on-surface-variant">Traje Exigido</div><div className="font-bold text-on-surface">{texto(config, 'traje') || 'Não informado'}</div></div>
              </div>
            </div>
            <button type="button" onClick={baixarAgenda} disabled={!com?.prova_data} className="w-full py-2.5 rounded-full bg-secondary-fixed text-on-secondary-fixed text-label-sm font-label-sm font-bold hover:bg-secondary-fixed-dim flex items-center justify-center gap-1.5 disabled:opacity-50">
              <span className="material-symbols-outlined text-base">notifications_active</span> Adicionar à Minha Agenda (.ics)
            </button>
          </div>

          <div className={`${CARD_ETAPA} p-6 space-y-4`}>
            <div className="flex items-center gap-2 pb-2 border-b border-surface-container-high"><span className="material-symbols-outlined text-primary text-xl">assignment_turned_in</span><h3 className="text-lg text-on-surface font-bold">Termo de Posse</h3></div>
            <p className="text-xs text-on-surface-variant leading-relaxed">{termoAssinado ? `Termo assinado${termoData ? ` em ${formatDate(termoData)}` : ''}. Anexe a cópia abaixo para guardar.` : 'A investidura se formaliza com a assinatura do termo de posse. Marque quando assinar e anexe a cópia.'}</p>
            <button type="button" onClick={alternarTermo} className={`w-full py-3 rounded-full text-label-sm font-label-sm font-bold flex items-center justify-center gap-2 ${termoAssinado ? 'bg-secondary text-on-secondary' : 'bg-primary text-on-primary'}`}>
              <span className="material-symbols-outlined text-lg">{termoAssinado ? 'task_alt' : 'draw'}</span> {termoAssinado ? 'Termo assinado (desmarcar)' : 'Marcar termo como assinado'}
            </button>
          </div>

          <ArquivosEtapa faseId={params.faseId} titulo="Termo e documentos da posse" />

          {nomeado && (
            <div className="rounded-[2rem] p-6 border border-primary-container bg-gradient-to-br from-primary-fixed/40 via-surface-container-lowest to-tertiary-container/40 text-center space-y-3">
              <div className="mx-auto w-16 h-16 rounded-full bg-primary-fixed-dim/70 flex items-center justify-center text-primary"><span className="material-symbols-outlined text-3xl">workspace_premium</span></div>
              <h4 className="text-lg text-primary font-bold">{termoAssinado ? 'Posse concluída' : 'Nomeação conquistada'}</h4>
              <p className="text-sm text-on-surface-variant italic leading-relaxed">{termoAssinado ? 'Todas as etapas do concurso foram vencidas. Parabéns pela conquista do cargo!' : 'Você venceu as etapas do concurso. Falta pouco: conclua o dossiê dentro do prazo.'}</p>
            </div>
          )}
        </aside>
      </div>

      {modal === 'nomeacao' && (
        <ModalCampos titulo="Dados da nomeação" onFechar={() => setModal(null)} onSalvar={salvarNomeacao}
          inicial={{ decreto_numero: decretoNum, decreto_data: decretoData, prazo_posse_dias: texto(config, 'prazo_posse_dias'), exercicio_dias: texto(config, 'exercicio_dias'), doe_link: doeLink, classificacao: fase.classificacao != null ? String(fase.classificacao) : '', vagas: com?.vagas != null ? String(com.vagas) : '' }}
          campos={[
            { chave: 'decreto_numero', rotulo: 'Nº do decreto / ato', metade: true },
            { chave: 'decreto_data', rotulo: 'Data de publicação', tipo: 'date', metade: true },
            { chave: 'prazo_posse_dias', rotulo: 'Prazo para posse (dias)', tipo: 'number', metade: true, placeholder: 'Ex: 30' },
            { chave: 'exercicio_dias', rotulo: 'Prazo para exercício (dias)', tipo: 'number', metade: true, placeholder: 'Ex: 15' },
            { chave: 'classificacao', rotulo: 'Classificação final', tipo: 'number', metade: true },
            { chave: 'vagas', rotulo: 'Vagas', tipo: 'number', metade: true },
            { chave: 'doe_link', rotulo: 'Link do Diário Oficial', placeholder: 'https://...' },
          ]} />
      )}
      {modal === 'solenidade' && (
        <ModalCampos titulo="Solenidade de posse" onFechar={() => setModal(null)} onSalvar={salvarSolenidade}
          inicial={{ data: com?.prova_data || '', hora: com?.inicio_prova || '', local: com?.local_nome || '', endereco: com?.local_endereco || '', traje: texto(config, 'traje') }}
          campos={[
            { chave: 'data', rotulo: 'Data', tipo: 'date', metade: true },
            { chave: 'hora', rotulo: 'Horário', tipo: 'time', metade: true },
            { chave: 'local', rotulo: 'Local' },
            { chave: 'endereco', rotulo: 'Endereço / detalhe' },
            { chave: 'traje', rotulo: 'Traje exigido' },
          ]} />
      )}
      {modal === 'item' && (
        <ModalCampos titulo={itemEdit ? 'Documento do dossiê' : 'Novo documento'} onFechar={() => { setModal(null); setItemEdit(null); }} onSalvar={salvarItem} onExcluir={itemEdit ? excluirItem : undefined}
          inicial={{ nome: itemEdit?.nome || '', descricao: itemEdit?.descricao || '', observacao: itemEdit?.observacao || '', status: itemEdit?.status || 'pendente' }}
          campos={[
            { chave: 'nome', rotulo: 'Documento' },
            { chave: 'descricao', rotulo: 'O que o edital pede', tipo: 'textarea' },
            { chave: 'observacao', rotulo: 'Situação / observação', placeholder: 'Ex: aguardando assinatura gov.br' },
            { chave: 'status', rotulo: 'Status', tipo: 'select', opcoes: [{ valor: 'pendente', rotulo: 'Pendente (ação requerida)' }, { valor: 'concluido', rotulo: 'Conferido / entregue' }, { valor: 'nao_aplica', rotulo: 'Não se aplica' }] },
            { chave: 'arquivo', rotulo: 'Cópia digital (arquivo)', tipo: 'file' },
          ]} />
      )}
    </div>
  );
}
