'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CabecalhoSecao } from '@/components/estudo/CabecalhoSecao';
import { Button, BarraProgressoLote } from '@/components/ui';
import { getCargoById, importarConteudoProgramatico, type ResultadoImportacaoConteudo } from '@/lib/supabase/estudo';
import { parseMarkdownConteudo, type ItemConteudoImportado } from '@/lib/estudo/parseMarkdownConteudo';
import { aplicarGruposImportados, sincronizarRegrasPorGrupo } from '@/lib/supabase/estudo-grupos';
import type { Cargo } from '@/types/estudo';

const EXEMPLO = `# Conhecimentos Básicos
## Língua Portuguesa
### Interpretação de texto
### Ortografia
#### Acentuação gráfica
#### Crase
# Conhecimentos Específicos
## Direito Constitucional
### Direitos e Garantias Fundamentais
#### Direitos individuais
#### Direitos coletivos
### Organização do Estado`;

type Etapa = 'entrada' | 'previa' | 'resultado';

export default function ImportarConteudoPage({ params }: { params: { id: string; cargoId: string } }) {
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [loading, setLoading] = useState(true);
  const [etapa, setEtapa] = useState<Etapa>('entrada');
  const [markdown, setMarkdown] = useState('');
  const [mostrarExemplo, setMostrarExemplo] = useState(false);
  const [itens, setItens] = useState<ItemConteudoImportado[]>([]);
  const [importando, setImportando] = useState(false);
  const [progresso, setProgresso] = useState({ processados: 0, total: 0 });
  const [resultado, setResultado] = useState<ResultadoImportacaoConteudo | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    getCargoById(params.cargoId).then((cg) => { setCargo(cg); setLoading(false); });
  }, [params.cargoId]);

  function handlePrever() {
    const parsed = parseMarkdownConteudo(markdown);
    if (parsed.length === 0) {
      setErro('Não reconheci nenhum item nesse texto. Confere se cada linha começa com ## (disciplina), ### (tópico) etc.');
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
      const r = await importarConteudoProgramatico(params.cargoId, itens, (processados, total) => setProgresso({ processados, total }));
      // Bloco ("# ...") de cada disciplina + vínculo automático com a
      // regra de aprovação de mesmo nome.
      if (itens.some((it) => it.nivel === 2 && it.grupo)) {
        await aplicarGruposImportados(params.cargoId, itens);
        await sincronizarRegrasPorGrupo(params.cargoId);
      }
      setResultado(r);
      setEtapa('resultado');
    } catch (error) {
      console.error('Erro importando conteúdo programático:', error);
      setErro('Não deu pra importar agora. Tenta de novo em instantes.');
      setEtapa('entrada');
    } finally {
      setImportando(false);
    }
  }

  if (loading || !cargo) {
    return <div className="pt-6 pb-8"><div className="rounded-3xl bg-surface-container-high animate-pulse-soft" style={{ height: 300 }} /></div>;
  }

  return (
    <div className="pt-4 pb-10 max-w-3xl mx-auto px-4">
      <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/conteudo`} className="text-primary text-sm font-bold flex items-center gap-1 mb-3">
        <span className="material-symbols-outlined text-lg">arrow_back</span> Voltar ao conteúdo programático
      </Link>
      <CabecalhoSecao icon="upload_file" rotulo="CONTEÚDO" titulo="Importar Conteúdo Programático" colorKey="secondary-light" />
      <p className="text-on-surface-variant text-sm mt-0.5 mb-6">
        Cola o texto em Markdown com as matérias e subitens (convertido por fora, a partir do edital) e importa tudo de uma vez.
      </p>

      {etapa === 'entrada' && (
        <section className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_-4px_rgba(134,78,90,0.15)] border border-surface-variant p-6 md:p-8 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <label className="font-headline font-bold">Texto do Conteúdo (Markdown)</label>
            <button type="button" onClick={() => setMostrarExemplo((v) => !v)} className="text-primary text-sm font-bold">
              {mostrarExemplo ? 'Esconder' : 'Ver'} formato esperado
            </button>
          </div>
          {mostrarExemplo && (
            <div className="bg-surface-container-low rounded-lg p-4 flex flex-col gap-2">
              <p className="text-xs text-on-surface-variant">
                Cada linha começa com um ou mais <strong>#</strong>. A quantidade de # define o nível: <strong>##</strong> é a disciplina
                (nível mais alto), <strong>###</strong> é filho da última disciplina, <strong>####</strong> é filho do último tópico, e
                assim por diante — sem limite de profundidade. Uma linha com <strong>um único #</strong> é o
                <strong> bloco</strong> (ex.: <em># Conhecimentos Básicos</em>): vale pras disciplinas ## que vêm abaixo, até o
                próximo #, e a regra de aprovação com o mesmo nome já marca essas disciplinas sozinha. Se um item já existir nesse cargo (mesmo texto, mesmo pai), ele é
                reaproveitado em vez de duplicado.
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
            <h1 className="font-headline font-bold text-xl mb-1">Prévia — {itens.length} item(ns) reconhecido(s)</h1>
            <p className="text-on-surface-variant text-sm">
              Confere se a hierarquia bateu certo antes de importar. Itens que já existirem nesse cargo (mesmo texto, mesmo pai) não
              geram duplicata — a estrutura existente é reaproveitada.
            </p>
          </div>
          <div className="bg-surface-container-low rounded-lg p-4 max-h-96 overflow-y-auto flex flex-col gap-1">
            {itens.map((item, i) => (
              <div key={i}>
              {item.nivel === 2 && item.grupo && (i === 0 || itens.slice(0, i).reverse().find((a) => a.nivel === 2)?.grupo !== item.grupo) && (
                <p className="text-[11px] font-bold uppercase text-secondary mt-2 mb-0.5 flex items-center gap-1" style={{ letterSpacing: '0.05em' }}>
                  <span className="material-symbols-outlined text-sm">folder</span> Bloco: {item.grupo}
                </p>
              )}
              <p style={{ paddingLeft: (item.nivel - 2) * 20, fontSize: item.nivel === 2 ? 14 : 13 }} className={item.nivel === 2 ? 'font-bold' : 'text-on-surface-variant'}>
                {item.nivel > 2 && <span className="text-outline">↳ </span>}
                {item.texto}
                {item.nivel === 2 && (
                  <span className={`ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${item.grupo ? 'bg-secondary-container/60 text-on-secondary-container' : 'bg-surface-container text-outline'}`}>
                    {item.grupo || 'Sem bloco'}
                  </span>
                )}
              </p>
              </div>
            ))}
          </div>
          {importando && <BarraProgressoLote titulo="Importando conteúdo programático" processados={progresso.processados} total={progresso.total} unidade="itens" />}
          <div className="flex items-center gap-3">
            <Button variant="ghost" onClick={() => setEtapa('entrada')} disabled={importando}>Voltar e editar</Button>
            <Button onClick={handleConfirmar} disabled={importando}>
              {importando ? 'Importando...' : 'Confirmar Importação'}
            </Button>
          </div>
        </section>
      )}

      {etapa === 'resultado' && resultado && (
        <section className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_-4px_rgba(134,78,90,0.15)] border border-surface-variant p-6 md:p-8 flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-secondary text-3xl">check_circle</span>
            <h1 className="font-headline font-bold text-xl">Importação concluída</h1>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg p-4 bg-secondary-container/30">
              <p className="text-on-surface-variant text-xs font-bold uppercase">Itens criados</p>
              <p className="font-headline font-extrabold text-2xl text-secondary">{resultado.criados}</p>
            </div>
            <div className="rounded-lg p-4 bg-surface-container-low">
              <p className="text-on-surface-variant text-xs font-bold uppercase">Reaproveitados nesse cargo</p>
              <p className="font-headline font-extrabold text-2xl">{resultado.reaproveitadosNoCargo}</p>
              <p className="text-outline text-[11px] mt-0.5">Já existiam aqui — não duplicamos.</p>
            </div>
          </div>

          {resultado.jaExisteEmOutroConcurso.length > 0 && (
            <div className="rounded-lg p-4 bg-primary-container/25 flex flex-col gap-2">
              <p className="font-bold text-sm flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-lg">info</span>
                {resultado.jaExisteEmOutroConcurso.length} desses itens já existe(m) em outro concurso seu
              </p>
              <p className="text-on-surface-variant text-xs">
                Como cada concurso tem sua própria árvore, foi criada uma linha própria pra esse cargo também — mas você não precisou
                redigitar do zero, só confirmar que é a mesma matéria/subitem:
              </p>
              <ul className="text-xs text-on-surface-variant list-disc pl-4 flex flex-col gap-0.5">
                {resultado.jaExisteEmOutroConcurso.slice(0, 12).map((it, i) => (
                  <li key={i}>
                    <strong className="text-on-surface">{it.texto}</strong> — também em {it.cargoNome}
                  </li>
                ))}
                {resultado.jaExisteEmOutroConcurso.length > 12 && <li>e mais {resultado.jaExisteEmOutroConcurso.length - 12}...</li>}
              </ul>
            </div>
          )}

          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/conteudo`}>
            <Button className="w-full">Ver Conteúdo Programático</Button>
          </Link>
        </section>
      )}
    </div>
  );
}
