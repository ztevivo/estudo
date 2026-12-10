'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { TrilhaEstudo } from '@/components/estudo/TrilhaEstudo';
import { BarraProgressoLote } from '@/components/ui';
import { parseMarkdownProva, parseGabaritoTexto, QuestaoParseada } from '@/lib/estudo/parseMarkdownProva';
import { importarQuestoesDeMarkdown, ResumoImportacao, getFaseById, getCargoById, getConcursoById } from '@/lib/supabase/estudo';
import type { Cargo, Concurso, Fase } from '@/types/estudo';
import { modeloPorFormato, promptParaIAExterna } from '@/lib/estudo/modeloMarkdownProva';
import TextoQuestao from '@/components/estudo/TextoQuestao';
import TextareaComImagem, { enviarImagemQuestao, marcacaoImagem } from '@/components/estudo/TextareaComImagem';

/** Figuras pendentes ("[figura: ...]") de uma questão, na ordem em que aparecem. */
function figurasPendentes(q: QuestaoParseada): string[] {
  const texto = [q.textoApoio, q.enunciado, ...q.alternativas.map((a) => a.texto)].join('\n');
  return Array.from(new Set(texto.match(/\[figura:\s*[^\]]+\]/gi) || []));
}

/** Avisos da prévia (06/dez/2026): cada banca tem suas particularidades —
 *  aponta o que precisa de revisão antes de importar. */
function avisosDaQuestao(q: QuestaoParseada, formato: string | null): string[] {
  const av: string[] = [];
  const texto = [q.textoApoio, q.enunciado, ...q.alternativas.map((a) => a.texto)].join('\n');
  if (/\[figura:/i.test(texto)) av.push('Figura pendente: insira a imagem');
  if (formato === 'multipla_a_d' && q.alternativas.length !== 4) av.push(`${q.alternativas.length} alternativas (a fase usa A a D)`);
  if (formato === 'multipla_a_e' && q.alternativas.length !== 5) av.push(`${q.alternativas.length} alternativas (a fase usa A a E)`);
  if (formato !== 'discursiva' && q.alternativas.length > 0) {
    const corretas = q.alternativas.filter((a) => a.correta).length;
    if (corretas === 0) av.push('Sem gabarito marcado');
    if (corretas > 1) av.push('Mais de uma correta');
  }
  if (q.alternativas.some((a) => !a.texto.trim())) av.push('Alternativa vazia');
  return av;
}

type Etapa = 'entrada' | 'previa' | 'resultado';

/** Acompanhamento da conversão por IA (05/dez/2026): a rota manda uma linha
 *  JSON por evento — etapa, modelo em uso, total de questões e quantas já
 *  chegaram — para a tela mostrar o avanço em vez de só "Convertendo...". */
type ProgressoConversao = {
  inicio: number;
  etapa: string;
  modelo: string | null;
  tentativa: number;
  total: number | null;
  questoes: number;
  previa: string;
  avisos: string[];
};

function formatarTempo(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function ImportarQuestoesPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const [etapa, setEtapa] = useState<Etapa>('entrada');
  const [markdown, setMarkdown] = useState('');
  const [gabaritoTexto, setGabaritoTexto] = useState('');
  const [preview, setPreview] = useState<QuestaoParseada[]>([]);
  const [importando, setImportando] = useState(false);
  const [progresso, setProgresso] = useState<{ atual: number; total: number } | null>(null);
  const [resumo, setResumo] = useState<ResumoImportacao | null>(null);
  const [mostrarExemplo, setMostrarExemplo] = useState(false);
  const [promptCopiado, setPromptCopiado] = useState(false);
  const [arquivoProva, setArquivoProva] = useState<File | null>(null);
  const [arquivoGabarito, setArquivoGabarito] = useState<File | null>(null);
  const [convertendo, setConvertendo] = useState(false);
  const [erroConversao, setErroConversao] = useState<string | null>(null);
  const [conv, setConv] = useState<ProgressoConversao | null>(null);
  const [avisoConversao, setAvisoConversao] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const abortRef = useRef<AbortController | null>(null);
  const [enviandoFigura, setEnviandoFigura] = useState<string | null>(null);
  const [erroFigura, setErroFigura] = useState<string | null>(null);
  const [erroArquivoMd, setErroArquivoMd] = useState<string | null>(null);
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);

  useEffect(() => {
    async function load() {
      const [f, cg] = await Promise.all([getFaseById(params.faseId), getCargoById(params.cargoId)]);
      setFase(f);
      setCargo(cg);
      if (cg) setConcurso(await getConcursoById(cg.concurso_id));
    }
    load();
  }, [params.faseId, params.cargoId]);

  useEffect(() => {
    if (!convertendo) return;
    const id = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [convertendo]);

  const voltarUrl = `/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes`;

  async function handleConverterComIA() {
    if (!arquivoProva) return;
    setConvertendo(true);
    setErroConversao(null);
    setAvisoConversao(null);
    const inicio = Date.now();
    setAgora(inicio);
    setConv({ inicio, etapa: 'Enviando os arquivos...', modelo: null, tentativa: 0, total: null, questoes: 0, previa: '', avisos: [] });
    const controle = new AbortController();
    abortRef.current = controle;
    try {
      const form = new FormData();
      form.append('prova', arquivoProva);
      if (arquivoGabarito) form.append('gabarito', arquivoGabarito);
      form.append('cargoId', params.cargoId);
      form.append('faseId', params.faseId);
      const resp = await fetch('/api/estudo/converter-prova', { method: 'POST', body: form, signal: controle.signal });

      // Erros de antes da conversão (chave, IA desligada, arquivo) ainda voltam em JSON.
      if (!(resp.headers.get('content-type') || '').includes('ndjson') || !resp.body) {
        const resultado = await resp.json().catch(() => null);
        setErroConversao(resultado?.motivo || `A conversão falhou (código ${resp.status}). Tenta de novo em instantes.`);
        return;
      }

      const leitor = resp.body.getReader();
      const dec = new TextDecoder();
      let buffer = '';
      let terminou = false;
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        buffer += dec.decode(value, { stream: true });
        let fimLinha: number;
        while ((fimLinha = buffer.indexOf('\n')) >= 0) {
          const linha = buffer.slice(0, fimLinha).trim();
          buffer = buffer.slice(fimLinha + 1);
          if (!linha) continue;
          let ev: any;
          try { ev = JSON.parse(linha); } catch { continue; }
          if (ev.t === 'etapa') setConv((c) => c && { ...c, etapa: ev.msg });
          else if (ev.t === 'modelo') setConv((c) => c && { ...c, modelo: ev.modelo, tentativa: ev.tentativa, etapa: 'A IA está lendo o PDF (as primeiras questões costumam demorar)...' });
          else if (ev.t === 'aviso') setConv((c) => c && { ...c, avisos: [...c.avisos, ev.msg] });
          else if (ev.t === 'total') setConv((c) => c && { ...c, total: ev.total });
          else if (ev.t === 'progresso') setConv((c) => c && { ...c, questoes: ev.questoes, previa: ev.previa, etapa: 'Convertendo as questões...' });
          else if (ev.t === 'erro') { setErroConversao(ev.motivo); terminou = true; }
          else if (ev.t === 'fim') {
            terminou = true;
            setMarkdown(ev.markdown);
            const seg = Math.round((Date.now() - inicio) / 1000);
            if (ev.incompleto) {
              setAvisoConversao(`O tempo máximo acabou e a IA parou na questão ${ev.questoes}${ev.total ? ` de ${ev.total}` : ''}. O que chegou está no campo abaixo: confira e converta o restante separado (ou cole manualmente).`);
            } else if (ev.total && ev.questoes < ev.total) {
              setAvisoConversao(`Convertidas ${ev.questoes} de ${ev.total} questões em ${seg} s. Faltaram algumas: confira na prévia.`);
            } else {
              setAvisoConversao(`Pronto: ${ev.questoes} questões convertidas em ${seg} s. Confira o texto e clique em Ver Prévia.`);
            }
          }
        }
      }
      if (!terminou) setErroConversao('A conexão com o servidor caiu antes do fim da conversão. Tenta de novo.');
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') {
        setErroConversao('Conversão cancelada.');
      } else {
        console.error('Erro convertendo prova com IA:', error);
        setErroConversao('Não deu pra conectar com a IA agora. Tenta de novo em instantes.');
      }
    } finally {
      abortRef.current = null;
      setConvertendo(false);
    }
  }

  function handlePrever() {
    const questoes = parseMarkdownProva(markdown);
    setPreview(questoes);
    setEtapa('previa');
  }

  /** 08/dez/2026: abre um arquivo .md/.txt gerado por IA fora do sistema. */
  async function abrirArquivoMd(arquivo: File) {
    setErroArquivoMd(null);
    if (arquivo.size > 2 * 1024 * 1024) {
      setErroArquivoMd('Arquivo grande demais (máximo 2 MB de texto).');
      return;
    }
    const texto = await arquivo.text();
    if (markdown.trim() && !confirm('Substituir o texto que já está no campo pelo conteúdo do arquivo?')) return;
    setMarkdown(texto);
  }

  /** 08/dez/2026: troca uma "[figura: ...]" pela imagem enviada direto da
   *  prévia, sem precisar achar o ponto no meio do texto. Troca a primeira
   *  ocorrência daquele marcador no texto e refaz a prévia. */
  async function enviarFigura(numero: number, marcador: string, arquivo: File) {
    setErroFigura(null);
    setEnviandoFigura(`${numero}|${marcador}`);
    try {
      const descricao = marcador.replace(/^\[figura:\s*/i, '').replace(/\]$/, '').trim();
      // O marcador pode estar quebrado em mais de uma linha no texto (o
      // parser junta as linhas com espaço) — casa qualquer espaço/quebra.
      // Confere antes de enviar, pra não deixar imagem órfã no Storage.
      const re = new RegExp(marcador.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
      if (!re.test(markdown)) throw new Error('Não achei essa figura no texto. Volte e edite o texto manualmente.');
      const url = await enviarImagemQuestao(arquivo);
      const novo = markdown.replace(re, () => marcacaoImagem(url, descricao));
      setMarkdown(novo);
      setPreview(parseMarkdownProva(novo));
    } catch (e) {
      setErroFigura(e instanceof Error ? e.message : 'Não consegui enviar a imagem.');
    } finally {
      setEnviandoFigura(null);
    }
  }

  async function handleImportar() {
    if (preview.length === 0) return;
    setImportando(true);
    setProgresso({ atual: 0, total: preview.length });
    try {
      const gabaritoMap = parseGabaritoTexto(gabaritoTexto);
      const resultado = await importarQuestoesDeMarkdown(params.faseId, params.cargoId, preview, gabaritoMap, (atual, total) =>
        setProgresso({ atual, total })
      );
      setResumo(resultado);
      setEtapa('resultado');
    } catch (err) {
      console.error('Erro ao importar questões:', err);
      alert('Não deu pra importar agora. Tenta de novo em instantes.');
    } finally {
      setImportando(false);
    }
  }

  return (
    <div className="pt-6 pb-16 flex justify-center">
      <div className="w-full max-w-4xl flex flex-col gap-8">
        <div>
        <div className="space-y-2 mb-4">
          <TrilhaEstudo
            itens={[
              { label: concurso?.nome || 'Concurso', href: `/estudo/${params.id}` },
              { label: cargo?.nome_cargo || 'Cargo', href: `/estudo/${params.id}/cargos/${params.cargoId}` },
              { label: fase?.tipo_fase.replace(/_/g, ' ') || 'Fase', href: `/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}` },
              { label: 'Banco de Questões', href: voltarUrl },
              { label: 'Importar' },
            ]}
          />
          <Link href={voltarUrl} className="text-primary text-sm font-bold flex items-center gap-1">
            <span className="material-symbols-outlined text-base">arrow_back</span> Voltar pro banco de questões
          </Link>
        </div>
          <div className="flex items-center gap-6">
            <div className="w-24 h-24 rounded-2xl bg-surface-container-high flex items-center justify-center shadow-sm shrink-0">
              <span className="material-symbols-outlined text-primary text-5xl">upload_file</span>
            </div>
            <div>
              <h2 className="font-headline font-extrabold text-2xl md:text-3xl">Importar Questões</h2>
              <p className="text-on-surface-variant mt-1">Cole o texto das questões em Markdown (convertido por fora, a partir do PDF) e importe rapidamente.</p>
            </div>
          </div>
        </div>

        {/* Etapa 1 — entrada */}
        {etapa === 'entrada' && (
          <section className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_-4px_rgba(134,78,90,0.15)] border border-surface-variant p-6 md:p-8 flex flex-col gap-6">
            <div className="flex flex-col gap-3 pb-6 border-b border-surface-variant">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">auto_awesome</span>
                <label className="font-headline font-bold">Converter PDF com IA (opcional)</label>
              </div>
              <p className="text-on-surface-variant text-sm">
                Sobe o PDF da prova (e o do gabarito, se tiver separado) que a IA já preenche o texto abaixo nesse formato, marcando as respostas certas e sugerindo o tópico de cada questão.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <label className="flex-1 flex items-center gap-2 bg-surface-container-low border border-outline-variant rounded-lg px-4 py-3 cursor-pointer">
                  <span className="material-symbols-outlined text-primary">description</span>
                  <span className="text-sm truncate">{arquivoProva ? arquivoProva.name : 'Escolher PDF da prova...'}</span>
                  <input type="file" accept="application/pdf" className="hidden" onChange={(e) => setArquivoProva(e.target.files?.[0] || null)} />
                </label>
                <label className="flex-1 flex items-center gap-2 bg-surface-container-low border border-outline-variant rounded-lg px-4 py-3 cursor-pointer">
                  <span className="material-symbols-outlined text-secondary">fact_check</span>
                  <span className="text-sm truncate">{arquivoGabarito ? arquivoGabarito.name : 'Escolher PDF do gabarito (opcional)...'}</span>
                  <input type="file" accept="application/pdf" className="hidden" onChange={(e) => setArquivoGabarito(e.target.files?.[0] || null)} />
                </label>
              </div>
              {convertendo && conv && (
                <div className="flex flex-col gap-2">
                  <BarraProgressoLote
                    titulo={conv.total ? `Convertendo a prova: ${conv.questoes} de ${conv.total} questões` : conv.questoes > 0 ? `Convertendo a prova: ${conv.questoes} questões até agora` : 'Convertendo a prova com IA'}
                    processados={conv.questoes}
                    total={conv.total || 0}
                    unidade="questões"
                    indeterminado={!conv.total}
                    detalhe={`${conv.etapa} · ${formatarTempo(agora - conv.inicio)} decorridos${conv.modelo ? ` · modelo ${conv.modelo}${conv.tentativa > 1 ? ` (tentativa ${conv.tentativa})` : ''}` : ''} · limite de 5 min`}
                  />
                  {conv.avisos.length > 0 && (
                    <p className="text-xs text-on-surface-variant bg-surface-container-high rounded-lg p-2">{conv.avisos[conv.avisos.length - 1]}</p>
                  )}
                  {conv.previa && (
                    <pre className="text-[11px] leading-snug bg-surface-container-high rounded-lg p-2 max-h-24 overflow-hidden whitespace-pre-wrap text-on-surface-variant">{conv.previa}</pre>
                  )}
                </div>
              )}
              {!convertendo && avisoConversao && (
                <p className="text-sm bg-secondary-container/40 rounded-lg p-3">{avisoConversao}</p>
              )}
              {erroConversao && (
                <p className="text-error text-sm bg-error-container/40 rounded-lg p-3">{erroConversao}</p>
              )}
              <button
                type="button"
                onClick={handleConverterComIA}
                disabled={!arquivoProva || convertendo}
                className="self-start bg-primary text-on-primary font-bold py-2.5 px-5 rounded-full text-sm hover:opacity-90 active:scale-95 transition-all duration-200 flex items-center gap-2 disabled:opacity-50"
              >
                {convertendo ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Convertendo...
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-lg">auto_awesome</span> Converter com IA
                  </>
                )}
              </button>
              {convertendo && (
                <button type="button" onClick={() => abortRef.current?.abort()} className="self-start text-on-surface-variant font-bold py-2 px-4 rounded-full text-sm hover:bg-surface-variant/50">
                  Cancelar conversão
                </button>
              )}
              <p className="text-outline text-xs">
                O texto gerado aparece no campo abaixo, editável — nada é importado até você revisar e confirmar. Sempre confere se as respostas marcadas com * batem com o gabarito real antes de importar.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label className="font-headline font-bold">Texto das Questões (Markdown)</label>
                <div className="flex items-center gap-4">
                  <label className="text-primary text-label-sm font-bold cursor-pointer inline-flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm">description</span> Abrir arquivo .md
                    <input
                      type="file"
                      accept=".md,.markdown,.txt,text/markdown,text/plain"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void abrirArquivoMd(f);
                      }}
                    />
                  </label>
                  <button type="button" onClick={() => setMostrarExemplo((v) => !v)} className="text-primary text-label-sm font-bold">
                    {mostrarExemplo ? 'Esconder' : 'Ver'} formato esperado
                  </button>
                </div>
              </div>
              {erroArquivoMd && <p className="text-error text-xs">{erroArquivoMd}</p>}
              {mostrarExemplo && (
                <div className="flex flex-col gap-2">
                  <p className="text-outline text-xs">
                    Vai converter fora do sistema (Gemini, ChatGPT…)? Copie o prompt abaixo, cole na IA junto com o PDF da prova (e o gabarito, se tiver) e cole aqui a resposta.
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(promptParaIAExterna({ soQuatro: fase?.formato_questoes === 'multipla_a_d' }));
                        setPromptCopiado(true);
                        setTimeout(() => setPromptCopiado(false), 2500);
                      } catch {
                        setPromptCopiado(false);
                      }
                    }}
                    className="self-start bg-secondary-container text-on-secondary-container px-3 py-1.5 rounded-lg text-label-sm font-bold"
                  >
                    {promptCopiado ? 'Prompt copiado!' : 'Copiar prompt para a IA'}
                  </button>
                  <pre className="text-xs bg-surface-container-high p-3 rounded-lg overflow-x-auto whitespace-pre-wrap">{modeloPorFormato(fase?.formato_questoes === 'multipla_a_d')}</pre>
                </div>
              )}
              <TextareaComImagem
                value={markdown}
                onChange={setMarkdown}
                semPrevia
                rows={12}
                className="w-full min-h-64 bg-surface-container-low border border-outline-variant rounded-lg p-4 focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none transition-colors resize-y font-mono text-sm"
                placeholder={'### Questão 1\nO que é...\nA) alternativa A\nB) alternativa B...'}
              />
              <p className="text-outline text-xs">
                Questão com gráfico, foto ou mapa: põe o cursor no lugar da figura (ou troque o "[figura: ...]" que a IA escreveu) e clique em <b>Inserir imagem</b> ou cole um print. Tabelas podem ficar em Markdown.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <label className="font-headline font-bold">Gabarito (Opcional)</label>
              <input
                value={gabaritoTexto}
                onChange={(e) => setGabaritoTexto(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-4 focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none transition-colors font-mono text-sm"
                placeholder="Ex: 1:C 2:A 3:D..."
              />
            </div>
            <div className="flex justify-end mt-2">
              <button
                type="button"
                onClick={handlePrever}
                disabled={!markdown.trim()}
                className="bg-primary text-on-primary font-bold text-sm py-2.5 px-5 rounded-full hover:shadow-md hover:opacity-90 active:scale-95 transition-all duration-200 flex items-center gap-2 disabled:opacity-60"
              >
                <span className="material-symbols-outlined">visibility</span> Ver Prévia
              </button>
            </div>
          </section>
        )}

        {/* Etapa 2 — prévia */}
        {etapa === 'previa' && (
          <section className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_-4px_rgba(134,78,90,0.15)] border border-surface-variant p-6 md:p-8 flex flex-col gap-6">
            <div className="flex items-center justify-between border-b border-surface-variant pb-4">
              <h3 className="font-headline font-bold text-lg flex items-center gap-2">
                {preview.length > 0 ? (
                  <><span className="material-symbols-outlined text-secondary">check_circle</span> {preview.length} questões reconhecidas</>
                ) : (
                  <><span className="material-symbols-outlined text-error">error</span> Nenhuma questão reconhecida</>
                )}
              </h3>
            </div>

            {preview.length === 0 ? (
              <p className="text-on-surface-variant">Não reconheci nenhuma questão nesse texto. Confere se o formato bate com o exemplo.</p>
            ) : (
              <div className="flex flex-col gap-4 max-h-96 overflow-y-auto pr-2">
                {preview.map((q) => {
                  const avisos = avisosDaQuestao(q, fase?.formato_questoes ?? null);
                  return (
                  <details key={q.numero} className={`bg-surface-container p-4 rounded-lg border flex flex-col gap-2 ${avisos.length ? 'border-amber-400' : 'border-surface-variant'}`}>
                    <summary className="cursor-pointer list-none flex flex-col gap-2">
                    <div className="flex justify-between items-start flex-wrap gap-2">
                      <span className="text-label-sm bg-secondary/20 text-on-secondary-container px-2 py-1 rounded-full border border-secondary/20">Questão {q.numero}</span>
                      {q.disciplina && <span className="text-label-sm text-on-surface-variant">{q.disciplina}</span>}
                    </div>
                    <p className="line-clamp-2">{q.enunciado.replace(/!\[[^\]]*\]\([^)]*\)/g, '[imagem]')}</p>
                    <p className="text-label-sm text-on-surface-variant">{q.alternativas.length} alternativas{q.textoApoio && ' · com texto de apoio'} · toque para ver inteira</p>
                    {avisos.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {avisos.map((av) => (
                          <span key={av} className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">{av}</span>
                        ))}
                      </div>
                    )}
                    </summary>
                    <div className="mt-3 flex flex-col gap-2 border-t border-surface-variant pt-3">
                      {q.textoApoio && <TextoQuestao texto={q.textoApoio} className="text-sm italic text-on-surface-variant max-h-48 overflow-y-auto" />}
                      <TextoQuestao texto={q.enunciado} className="text-sm font-semibold" />
                      {q.alternativas.map((alt) => (
                        <div key={alt.letra} className={`text-sm flex gap-2 ${alt.correta ? 'text-secondary font-bold' : ''}`}>
                          <span>{alt.correta ? '✔' : ''}{alt.letra})</span>
                          <TextoQuestao texto={alt.texto} />
                        </div>
                      ))}
                    </div>
                    {figurasPendentes(q).map((marcador) => {
                      const chave = `${q.numero}|${marcador}`;
                      return (
                        <label key={marcador} className="mt-2 flex items-center gap-2 text-xs font-bold text-primary cursor-pointer">
                          <span className="material-symbols-outlined text-sm">{enviandoFigura === chave ? 'hourglass_top' : 'add_photo_alternate'}</span>
                          {enviandoFigura === chave ? 'Enviando...' : `Enviar imagem: ${marcador.replace(/^\[figura:\s*/i, '').replace(/\]$/, '')}`}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={!!enviandoFigura}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (f) void enviarFigura(q.numero, marcador, f);
                            }}
                          />
                        </label>
                      );
                    })}
                    {q.topicoCaminho && (
                      <p className="text-label-sm flex items-center gap-1 text-secondary">
                        <span className="material-symbols-outlined text-sm">account_tree</span> {q.topicoCaminho}
                      </p>
                    )}
                  </details>
                  );
                })}
              </div>
            )}

            {erroFigura && <p className="text-error text-sm">{erroFigura}</p>}
            {preview.some((q) => figurasPendentes(q).length > 0) && (
              <p className="text-xs text-amber-900 bg-amber-100 rounded-lg px-3 py-2">
                Há figuras pendentes. Abra a questão e use <b>Enviar imagem</b> (print ou recorte do PDF). Se importar assim mesmo, a figura aparece como aviso e dá para enviar depois, editando a questão.
              </p>
            )}

            {importando && progresso && (
              <div className="mb-2">
                <div className="flex justify-between text-sm text-on-surface-variant mb-1.5">
                  <span>Importando questão {progresso.atual} de {progresso.total}...</span>
                  <span className="font-bold">{Math.round((progresso.atual / progresso.total) * 100)}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-surface-variant overflow-hidden">
                  <div
                    className="h-full rounded-full bg-secondary transition-all duration-300 ease-out"
                    style={{ width: `${(progresso.atual / progresso.total) * 100}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-between items-center mt-2">
              <button type="button" onClick={() => setEtapa('entrada')} className="text-on-surface-variant font-bold py-2.5 px-5 rounded-full text-sm hover:bg-surface-variant/50 active:scale-95 transition-all duration-200">
                Voltar e Editar
              </button>
              {preview.length > 0 && (
                <button
                  type="button"
                  onClick={handleImportar}
                  disabled={importando}
                  className="bg-secondary text-on-secondary font-bold text-sm py-2.5 px-5 rounded-full hover:shadow-md hover:opacity-90 active:scale-95 transition-all duration-200 flex items-center gap-2 disabled:opacity-60"
                >
                  <span className="material-symbols-outlined">upload_file</span> {importando ? 'Importando...' : `Importar ${preview.length} questões`}
                </button>
              )}
            </div>
          </section>
        )}

        {/* Etapa 3 — resultado */}
        {etapa === 'resultado' && resumo && (
          <section className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_-4px_rgba(134,78,90,0.15)] border border-surface-variant p-6 md:p-8 flex flex-col gap-6 items-center text-center">
            <div className="w-20 h-20 rounded-full bg-secondary-container flex items-center justify-center mb-2">
              <span className="material-symbols-outlined text-4xl text-on-secondary-container">celebration</span>
            </div>
            <h3 className="font-headline font-extrabold text-2xl">Importação Concluída!</h3>
            <div className="w-full max-w-md bg-surface-container-low border border-surface-variant rounded-xl p-6 flex flex-col gap-4 text-left mt-2">
              <div className="flex justify-between items-center pb-3 border-b border-surface-variant">
                <span>Sucesso</span>
                <span className="font-headline font-bold text-secondary text-lg">{resumo.importadas}</span>
              </div>
              <div className={`flex justify-between items-center ${resumo.topicoExatoEncontrado > 0 || resumo.semDisciplinaEncontrada > 0 ? 'pb-3 border-b border-surface-variant' : ''}`}>
                <span className="flex items-center gap-2"><span className="material-symbols-outlined text-sm">content_copy</span> Ignoradas (Duplicadas)</span>
                <span className="font-headline font-bold text-on-surface-variant text-lg">{resumo.puladasDuplicadas}</span>
              </div>
              {resumo.topicoExatoEncontrado > 0 && (
                <div className={`flex justify-between items-center ${resumo.semDisciplinaEncontrada > 0 ? 'pb-3 border-b border-surface-variant' : ''}`}>
                  <span className="flex items-center gap-2"><span className="material-symbols-outlined text-sm">account_tree</span> Tópico/subtópico exato identificado</span>
                  <span className="font-headline font-bold text-secondary text-lg">{resumo.topicoExatoEncontrado}</span>
                </div>
              )}
              {resumo.semDisciplinaEncontrada > 0 && (
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-2"><span className="material-symbols-outlined text-sm">link_off</span> Assuntos não vinculados</span>
                  <span className="font-headline font-bold text-error text-lg">{resumo.semDisciplinaEncontrada}</span>
                </div>
              )}
            </div>
            <Link href={voltarUrl}>
              <button className="mt-4 bg-primary-container text-on-primary-container font-bold py-2.5 px-5 rounded-full text-sm hover:shadow-md hover:opacity-90 active:scale-95 transition-all duration-200">
                Ir para Minhas Questões
              </button>
            </Link>
          </section>
        )}
      </div>
    </div>
  );
}
