'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CabecalhoSecao } from '@/components/estudo/CabecalhoSecao';
import { Button, BarraProgressoLote } from '@/components/ui';
import { parseFasesDeMarkdown, importarFasesDeMarkdown } from '@/lib/supabase/estudo';
import type { FaseParaImportar, ModeloPaginaImportacao } from '@/lib/supabase/estudo';
import type { Fase } from '@/types/estudo';
import { formatDate } from '@/lib/utils/format';

const MODELOS_PROVA: { valor: ModeloPaginaImportacao; label: string }[] = [
  { valor: 'questoes', label: 'Prova com Questões' },
  { valor: 'discursiva_temas', label: 'Discursiva' },
  { valor: 'objetiva_e_discursiva', label: 'Objetiva e Discursiva (mesmo dia)' },
  { valor: 'taf', label: 'TAF' },
  { valor: 'psicologica', label: 'Psicológica' },
  { valor: 'exames_medicos', label: 'Exames Médicos' },
  { valor: 'investigacao_social', label: 'Investigação Social' },
  { valor: 'titulos', label: 'Prova de Títulos' },
  { valor: 'curso_formacao', label: 'Curso de Formação' },
  { valor: 'heteroidentificacao', label: 'Heteroidentificação' },
  { valor: 'nomeacao_posse', label: 'Nomeação e Posse' },
  { valor: 'prova_pratica', label: 'Prova Prática' },
  { valor: 'generico', label: 'Genérico' },
];
const MODELOS_ADMINISTRATIVA: { valor: ModeloPaginaImportacao; label: string }[] = [
  { valor: 'prazo_administrativo', label: 'Prazo Administrativo' },
  { valor: 'convocacao_resultado', label: 'Convocação/Resultado' },
];

const EXEMPLO = `1. Prova Objetiva - 15/03/2026
2. Prova Discursiva - 20/04/2026
3. Teste de Aptidão Física - 10/05/2026
4. Avaliação Psicológica`;

type Etapa = 'entrada' | 'previa' | 'resultado';

/** Importar Cronograma de Fases — pedido em 17/set/2026,
 *  seguindo a MESMA base já usada na importação de Conteúdo
 *  Programático (mesmo layout de seção, mesmas etapas
 *  entrada/prévia/resultado, mesmo componente CabecalhoSecao). Pega
 *  uma imagem do edital, converte pra Markdown numa IA externa
 *  (ChatGPT, Gemini etc.), cola aqui, e o sistema cadastra TODAS as
 *  fases de uma vez, na ordem em que apareceram — essa ordem é o que
 *  controla o cadeado depois (fase N só libera após a N-1 ser
 *  realizada). */
export default function ImportarFasesPage({ params }: { params: { id: string; cargoId: string } }) {
  const [etapa, setEtapa] = useState<Etapa>('entrada');
  const [markdown, setMarkdown] = useState('');
  const [mostrarExemplo, setMostrarExemplo] = useState(false);
  const [itens, setItens] = useState<FaseParaImportar[]>([]);
  const [importando, setImportando] = useState(false);
  const [progresso, setProgresso] = useState({ processados: 0, total: 0 });
  const [criadas, setCriadas] = useState<Fase[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  function handlePrever() {
    const parsed = parseFasesDeMarkdown(markdown);
    if (parsed.length === 0) {
      setErro('Não reconheci nenhuma fase nesse texto. Confere se cada linha tem o nome da fase (e, se souber, a data).');
      return;
    }
    setErro(null);
    setItens(parsed);
    setEtapa('previa');
  }

  async function handleConfirmar() {
    setImportando(true);
    setProgresso({ processados: 0, total: itens.length });
    try {
      const r = await importarFasesDeMarkdown(params.cargoId, itens, (processados, total) => setProgresso({ processados, total }));
      setCriadas(r);
      setEtapa('resultado');
    } catch (error) {
      console.error('Erro importando cronograma de fases:', error);
      setErro('Não deu pra importar agora. Tenta de novo em instantes.');
      setEtapa('entrada');
    } finally {
      setImportando(false);
    }
  }

  return (
    <div className="pt-4 pb-10 max-w-3xl mx-auto px-4">
      <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`} className="text-primary text-sm font-bold flex items-center gap-1 mb-3">
        <span className="material-symbols-outlined text-lg">arrow_back</span> Voltar ao Cargo
      </Link>
      <CabecalhoSecao icon="upload_file" rotulo="FASES" titulo="Importar Cronograma de Fases" colorKey="secondary-light" />
      <p className="text-on-surface-variant text-sm mt-0.5 mb-6">
        Cola o texto em Markdown com as fases e datas (convertido por fora, a partir do edital) e importa tudo de uma vez, na ordem certa.
      </p>

      {etapa === 'entrada' && (
        <section className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_-4px_rgba(134,78,90,0.15)] border border-surface-variant p-6 md:p-8 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <label className="font-headline font-bold">Texto do Cronograma (Markdown)</label>
            <button type="button" onClick={() => setMostrarExemplo((v) => !v)} className="text-primary text-sm font-bold">
              {mostrarExemplo ? 'Esconder' : 'Ver'} formato esperado
            </button>
          </div>
          {mostrarExemplo && (
            <div className="bg-surface-container-low rounded-lg p-4 flex flex-col gap-2">
              <p className="text-xs text-on-surface-variant">
                Uma fase por linha, numerada ou com marcador (&quot;-&quot;/&quot;*&quot;). A ORDEM das linhas é o que define a sequência
                real de acesso — a fase 2 só libera depois que a 1 for realizada, então a ordem em que você cola aqui importa mais do
                que as datas. Sem data reconhecida numa linha, a fase entra sem data — você preenche depois.
              </p>
              <p className="text-xs text-on-surface-variant bg-tertiary-container/30 rounded-lg p-2">
                <strong>Se o cargo já tem fase cadastrada:</strong> a importação sempre entra DEPOIS das que já existem — nunca no meio.
                Se alguma fase importada repetir uma que você já tinha (ex: sua &quot;Prova Objetiva&quot; e a &quot;Aplicação da Prova
                Objetiva&quot; do edital), exclui uma das duas depois e ajusta a ordem se precisar.
              </p>
              <pre className="text-xs bg-surface-container-lowest p-3 rounded-lg overflow-x-auto whitespace-pre-wrap">{EXEMPLO}</pre>
            </div>
          )}
          {erro && <p className="text-error text-sm bg-error-container/40 rounded-lg p-3">{erro}</p>}
          <textarea
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            className="w-full h-72 bg-surface-container-low border border-outline-variant rounded-lg p-4 focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none transition-colors resize-y font-mono text-sm"
            placeholder={EXEMPLO}
          />
          <Button onClick={handlePrever} disabled={!markdown.trim()} className="self-start">
            Ver Prévia
          </Button>
        </section>
      )}

      {etapa === 'previa' && (
        <section className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_-4px_rgba(134,78,90,0.15)] border border-surface-variant p-6 md:p-8 flex flex-col gap-4">
          <div>
            <h1 className="font-headline font-bold text-xl mb-1">Prévia — {itens.length} fase(s) reconhecida(s)</h1>
            <p className="text-on-surface-variant text-sm">Confere se a ordem e as datas bateram certo antes de importar.</p>
          </div>
          <div className="bg-surface-container-low rounded-lg p-4 max-h-96 overflow-y-auto flex flex-col gap-2">
            {itens.map((item, i) => (
              <div key={item.ordem} className="flex items-center gap-2 flex-wrap">
                <span className="w-7 h-7 rounded-full bg-primary-container text-primary text-xs font-bold flex items-center justify-center shrink-0">{item.ordem}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-sm truncate">{item.tipo_fase}</p>
                  <p className="text-xs text-on-surface-variant">{item.data_fase ? formatDate(item.data_fase) : 'Sem data'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setItens((prev) => prev!.map((x, j) => (j === i ? { ...x, categoria: x.categoria === 'prova' ? 'administrativa' : 'prova', modelo_pagina: x.categoria === 'prova' ? 'prazo_administrativo' : 'questoes' } : x)))}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold ${item.categoria === 'prova' ? 'bg-primary-container text-primary' : 'bg-secondary-container text-on-secondary-container'}`}
                  title="Clique pra corrigir se identifiquei errado"
                >
                  {item.categoria === 'prova' ? 'Prova' : 'Administrativa'}
                </button>
                <select
                  value={item.modelo_pagina}
                  onChange={(e) => setItens((prev) => prev!.map((x, j) => (j === i ? { ...x, modelo_pagina: e.target.value as ModeloPaginaImportacao } : x)))}
                  className="shrink-0 bg-surface-container-low text-xs font-bold rounded-full px-2 py-1"
                  title="Modelo de página detectado — corrija se precisar"
                >
                  {(item.categoria === 'prova' ? MODELOS_PROVA : MODELOS_ADMINISTRATIVA).map((m) => (
                    <option key={m.valor} value={m.valor}>{m.label}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <p className="text-xs text-on-surface-variant">
            <strong>Prova</strong> = etapa que você estuda e realiza (entra na Jornada de Fases e Provas, com cadeado). <strong>Administrativa</strong> = prazo/marco do concurso (inscrição, isenção, pagamento, resultado — entra no Fluxo do Concurso, sem cadeado). O modelo de página é a tela específica que abre pra essa fase — o sistema tenta adivinhar pelo nome, mas confira e corrija se precisar.
          </p>
          {importando && <BarraProgressoLote titulo="Importando cronograma" processados={progresso.processados} total={progresso.total} unidade="fases" />}
          <div className="flex items-center gap-3">
            <Button variant="ghost" onClick={() => setEtapa('entrada')} disabled={importando}>Voltar e editar</Button>
            <Button onClick={handleConfirmar} disabled={importando}>
              {importando ? 'Importando...' : 'Confirmar Importação'}
            </Button>
          </div>
        </section>
      )}

      {etapa === 'resultado' && criadas && (
        <section className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_-4px_rgba(134,78,90,0.15)] border border-surface-variant p-6 md:p-8 flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-secondary text-3xl">check_circle</span>
            <h1 className="font-headline font-bold text-xl">Cronograma importado</h1>
          </div>

          <div className="rounded-lg p-4 bg-secondary-container/30">
            <p className="text-on-surface-variant text-xs font-bold uppercase">Fases criadas</p>
            <p className="font-headline font-extrabold text-2xl text-secondary">{criadas.length}</p>
          </div>

          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`}>
            <Button className="w-full">Ver Jornada de Fases</Button>
          </Link>
        </section>
      )}
    </div>
  );
}
