'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui';
import { getModeloAvaliacao, listarModelosAvaliacao, aplicarModeloAvaliacao } from '@/lib/supabase/estudo-modelos-avaliacao';
import { ordenarModelos, rotuloMesAno, sugerirUf } from '@/lib/estudo/modelosBanca';
import { formatDate } from '@/lib/utils/format';
import { ModeloMarkdownModal } from '@/components/estudo/ModeloMarkdownModal';
import type { Concurso, Fase, ModeloAvaliacao } from '@/types/estudo';

/** Modelo da banca aplicado nesta fase (02/out/2026). Cada banca aplica
 *  regras diferentes conforme certame/UF/mês/ano — aqui mostra qual
 *  modelo preencheu as regras, ou oferece os modelos registrados da banca
 *  do concurso pra preencher tudo de uma vez. */
export function ModeloBancaCard({
  fase, concurso, cargoId, importarHref, onAplicado,
}: { fase: Fase; concurso: Concurso | null; cargoId: string; importarHref: string; onAplicado: () => void }) {
  const banca = concurso?.banca?.trim() || '';
  const ufConcurso = sugerirUf(concurso?.nome, concurso?.orgao);
  const [aplicado, setAplicado] = useState<ModeloAvaliacao | null>(null);
  const [modelos, setModelos] = useState<ModeloAvaliacao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [trocando, setTrocando] = useState(false);
  const [vendo, setVendo] = useState<ModeloAvaliacao | null>(null);
  const [aplicandoId, setAplicandoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setCarregando(true);
      const [m, lista] = await Promise.all([
        fase.modelo_avaliacao_id ? getModeloAvaliacao(fase.modelo_avaliacao_id) : Promise.resolve(null),
        banca ? listarModelosAvaliacao(banca) : Promise.resolve([] as ModeloAvaliacao[]),
      ]);
      if (!vivo) return;
      setAplicado(m);
      setModelos(ordenarModelos(lista, ufConcurso || null));
      setCarregando(false);
    })();
    return () => { vivo = false; };
  }, [fase.modelo_avaliacao_id, fase.modelo_avaliacao_aplicado_em, banca, ufConcurso]);

  async function aplicar(m: ModeloAvaliacao) {
    if (!window.confirm(`Aplicar "${m.nome}" a este cargo?\n\nSubstitui as regras atuais desta fase (regras de aprovação, fórmula da nota, mínimos, desempate e discursiva).`)) return;
    setAplicandoId(m.id);
    setErro(null);
    try {
      await aplicarModeloAvaliacao(m.id, fase.id, cargoId, { modoRegras: 'substituir', criarDisciplinasFaltantes: true });
      setTrocando(false);
      onAplicado();
    } catch (e) {
      console.error('Erro aplicando modelo da banca:', e);
      setErro('Não deu pra aplicar o modelo agora. Tenta de novo em instantes — parte das regras pode já ter sido gravada.');
    } finally {
      setAplicandoId(null);
    }
  }

  if (carregando) return <div className="h-20 rounded-2xl bg-surface-container-high animate-pulse" />;

  const verTodosHref = `/estudo/modelos-avaliacao${banca ? `?banca=${encodeURIComponent(banca)}` : ''}`;
  const metaDe = (m: ModeloAvaliacao) => [m.banca, m.uf, rotuloMesAno(m.mes, m.ano)].filter(Boolean).join(' · ');

  return (
    <section className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/30 estudo-shadow space-y-3">
      {aplicado && !trocando ? (
        <>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <p className="text-xs text-outline font-bold flex items-center gap-1">
                <span className="material-symbols-outlined text-sm text-primary">history_edu</span> Modelo da banca aplicado
              </p>
              <h2 className="font-headline font-bold text-on-surface">{aplicado.nome}</h2>
              <p className="text-xs text-on-surface-variant">
                {metaDe(aplicado)}
                {fase.modelo_avaliacao_aplicado_em ? ` · aplicado em ${formatDate(fase.modelo_avaliacao_aplicado_em)}` : ''}
              </p>
              {aplicado.resumo && <p className="text-xs text-on-surface mt-1">{aplicado.resumo}</p>}
            </div>
            <Link href={verTodosHref} className="text-primary text-xs font-bold">Ver todos</Link>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon="visibility" onClick={() => setVendo(aplicado)}>Ver regras do modelo</Button>
            <Button size="sm" variant="ghost" icon="swap_horiz" onClick={() => setTrocando(true)}>Trocar modelo</Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-bold text-sm text-on-surface flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary text-lg">history_edu</span>
                {banca ? `Modelos registrados da banca ${banca}` : 'Modelos registrados da banca'}
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Cada banca pode calcular diferente conforme o certame, a UF e o ano. Escolha um modelo pra preencher as regras deste cargo automaticamente.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {trocando && <button type="button" onClick={() => setTrocando(false)} className="text-on-surface-variant text-xs font-bold">Cancelar</button>}
              <Link href={verTodosHref} className="text-primary text-xs font-bold">Ver todos</Link>
            </div>
          </div>

          {!banca ? (
            <p className="text-xs text-on-surface-variant bg-surface-container-low rounded-xl p-3">
              Este concurso ainda não tem banca cadastrada. Informe a banca na edição do concurso para ver os modelos dela.
            </p>
          ) : modelos.length === 0 ? (
            <div className="bg-surface-container-low rounded-xl p-4 border border-dashed border-outline-variant/50 space-y-2">
              <p className="text-xs text-on-surface-variant">
                Nenhum modelo da {banca} registrado ainda. Importe as regras do edital uma vez — elas ficam guardadas no histórico da banca e da próxima vez é só aplicar.
              </p>
              <Link href={importarHref} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-container text-on-primary-container text-xs font-bold hover:opacity-90">
                <span className="material-symbols-outlined text-sm">upload_file</span> Importar regras e registrar
              </Link>
            </div>
          ) : (
            <ul className="space-y-2">
              {modelos.map((m) => {
                const mesmaUf = !!ufConcurso && m.uf === ufConcurso;
                const atual = m.id === aplicado?.id;
                return (
                  <li key={m.id} className="bg-surface-container-low rounded-xl p-3 border border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-on-surface">{m.nome}</span>
                        {mesmaUf && <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-bold">mesma UF</span>}
                        {atual && <span className="px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[11px] font-bold">atual</span>}
                      </div>
                      <p className="text-[11px] text-outline">{metaDe(m)}</p>
                      {m.resumo && <p className="text-xs text-on-surface-variant">{m.resumo}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button type="button" onClick={() => setVendo(m)} className="text-primary text-xs font-bold">Ver</button>
                      <Button size="sm" icon="playlist_add_check" onClick={() => aplicar(m)} isLoading={aplicandoId === m.id} disabled={!!aplicandoId}>
                        Aplicar a este cargo
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {erro && <p className="text-error text-sm bg-error-container/40 rounded-lg p-3">{erro}</p>}
      {vendo && <ModeloMarkdownModal modelo={vendo} onFechar={() => setVendo(null)} />}
    </section>
  );
}
