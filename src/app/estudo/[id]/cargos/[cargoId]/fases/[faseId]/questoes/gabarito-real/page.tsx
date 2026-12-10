'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { TrilhaEstudo } from '@/components/estudo/TrilhaEstudo';
import {
  getFaseById, getCargoById, getConcursoById, getQuestoes, getAlternativasPorQuestaoIds, getRespostasReaisPorQuestaoIds,
  salvarRespostaReal, removerRespostaReal,
} from '@/lib/supabase/estudo';
import { parseGabaritoTexto } from '@/lib/estudo/parseMarkdownProva';
import type { Cargo, Concurso, Fase, Questao, QuestaoAlternativa, QuestaoRespostaReal } from '@/types/estudo';

export default function GabaritoRealPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const router = useRouter();
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [questoes, setQuestoes] = useState<Questao[]>([]);
  const [alternativasPorQuestao, setAlternativasPorQuestao] = useState<Record<string, QuestaoAlternativa[]>>({});
  const [respostas, setRespostas] = useState<Record<string, QuestaoRespostaReal>>({});
  const [loading, setLoading] = useState(true);
  const [salvandoId, setSalvandoId] = useState<string | null>(null);

  // Colar em lote — pedido em 31/ago/2026: mesmo formato
  // já usado pro gabarito oficial ("1:C, 2:A..."), mas aplicado nas
  // SUAS respostas pessoais (o que você marcou de verdade na prova),
  // em vez de clicar questão por questão.
  const [mostrarColagem, setMostrarColagem] = useState(false);
  const [textoColagem, setTextoColagem] = useState('');
  const [aplicandoColagem, setAplicandoColagem] = useState(false);
  const [resultadoColagem, setResultadoColagem] = useState<{ aplicadas: number; naoEncontradas: number[] } | null>(null);

  const carregar = useCallback(async () => {
    const [f, qs, cg] = await Promise.all([getFaseById(params.faseId), getQuestoes(params.faseId), getCargoById(params.cargoId)]);
    setFase(f);
    setQuestoes(qs);
    setCargo(cg);
    if (cg) setConcurso(await getConcursoById(cg.concurso_id));
    const ids = qs.map((q) => q.id);
    const [alts, resp] = await Promise.all([getAlternativasPorQuestaoIds(ids), getRespostasReaisPorQuestaoIds(ids)]);
    setAlternativasPorQuestao(alts);
    setRespostas(resp);
    setLoading(false);
  }, [params.faseId, params.cargoId]);

  useEffect(() => { carregar(); }, [carregar]);

  async function handleMarcar(questaoId: string, letra: string) {
    setSalvandoId(questaoId);
    try {
      await salvarRespostaReal(questaoId, letra);
      const [alts, resp] = await Promise.all([
        getAlternativasPorQuestaoIds([questaoId]),
        getRespostasReaisPorQuestaoIds([questaoId]),
      ]);
      setAlternativasPorQuestao((prev) => ({ ...prev, ...alts }));
      setRespostas((prev) => ({ ...prev, ...resp }));
    } catch (err) {
      console.error('Erro ao marcar resposta real:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvandoId(null);
    }
  }

  async function handleLimpar(questaoId: string) {
    setSalvandoId(questaoId);
    try {
      await removerRespostaReal(questaoId);
      setRespostas((prev) => {
        const novo = { ...prev };
        delete novo[questaoId];
        return novo;
      });
    } catch (err) {
      console.error('Erro ao limpar resposta real:', err);
      alert('Não deu pra limpar agora. Tenta de novo em instantes.');
    } finally {
      setSalvandoId(null);
    }
  }

  async function handleAplicarColagem() {
    const mapa = parseGabaritoTexto(textoColagem);
    if (mapa.size === 0) {
      alert('Não reconheci nenhuma resposta nesse texto. Confere o formato — ex: "1:C, 2:A, 3:E".');
      return;
    }
    setAplicandoColagem(true);
    const naoEncontradas: number[] = [];
    let aplicadas = 0;
    try {
      for (const [numero, letra] of Array.from(mapa)) {
        const questao = questoes.find((q) => q.numero_na_prova === numero);
        if (!questao) {
          naoEncontradas.push(numero);
          continue;
        }
        await salvarRespostaReal(questao.id, letra);
        aplicadas += 1;
      }
      const ids = questoes.map((q) => q.id);
      const [alts, resp] = await Promise.all([getAlternativasPorQuestaoIds(ids), getRespostasReaisPorQuestaoIds(ids)]);
      setAlternativasPorQuestao(alts);
      setRespostas(resp);
      setResultadoColagem({ aplicadas, naoEncontradas });
      setTextoColagem('');
    } catch (err) {
      console.error('Erro ao aplicar respostas em lote:', err);
      alert('Não deu pra aplicar agora. Tenta de novo em instantes.');
    } finally {
      setAplicandoColagem(false);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!fase) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Fase não encontrada</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}/cargos/${params.cargoId}`)}>Voltar</Button>
      </div>
    );
  }

  const marcadas = Object.keys(respostas).length;
  const acertos = Object.values(respostas).filter((r) => r.correta === true).length;
  const erros = Object.values(respostas).filter((r) => r.correta === false).length;
  const percentualMarcadas = questoes.length > 0 ? Math.round((marcadas / questoes.length) * 100) : 0;

  return (
    <div className="pt-6 pb-10 space-y-6">
      <div className="space-y-2">
        <TrilhaEstudo
          itens={[
            { label: concurso?.nome || 'Concurso', href: `/estudo/${params.id}` },
            { label: cargo?.nome_cargo || 'Cargo', href: `/estudo/${params.id}/cargos/${params.cargoId}` },
            { label: fase?.tipo_fase.replace(/_/g, ' ') || 'Fase', href: `/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}` },
            { label: 'Banco de Questões', href: `/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes` },
            { label: 'Cartão-Resposta' },
          ]}
        />
        <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes`} className="text-primary text-sm font-bold flex items-center gap-1">
          <span className="material-symbols-outlined text-base">arrow_back</span> Voltar pro banco de questões
        </Link>
      </div>

      {questoes.length === 0 ? (
        <p className="text-on-surface-variant text-sm">Nenhuma questão cadastrada nessa fase ainda.</p>
      ) : (
        <>
          {/* Resumo */}
          <section className="grid grid-cols-1 md:grid-cols-12 gap-5">
            <div className="md:col-span-7 lg:col-span-8 bg-surface-container-lowest rounded-xl p-6 flex items-center gap-5 estudo-shadow border border-primary/10 relative overflow-hidden">
              <div className="absolute -right-10 -top-10 w-40 h-40 bg-primary-container/30 rounded-full blur-2xl" />
              <div className="w-20 h-20 md:w-24 md:h-24 rounded-full overflow-hidden shrink-0 border-4 border-surface shadow-sm z-10 relative">
                <IconeEstudo icone="fact_check" tamanho={40} className="w-full h-full" />
              </div>
              <div className="z-10">
                <h2 className="font-headline font-bold text-lg text-primary mb-1">Cartão-Resposta</h2>
                <p className="text-on-surface-variant leading-relaxed">
                  Opcional — marque o que você realmente respondeu em cada questão da prova, pra usar como referência nos treinos. Se não lembrar, pode deixar em branco.
                </p>
              </div>
            </div>

            <div className="md:col-span-5 lg:col-span-4 grid grid-cols-2 gap-2">
              <div className="col-span-2 bg-surface-container rounded-xl p-4 flex items-center justify-between shadow-sm border border-surface-variant/50">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                    <span className="material-symbols-outlined">edit_document</span>
                  </div>
                  <div>
                    <p className="text-label-sm text-on-surface-variant uppercase" style={{ letterSpacing: '0.04em' }}>Marcadas</p>
                    <p className="font-headline font-bold">{marcadas} <span className="text-on-surface-variant/60 text-sm">/ {questoes.length}</span></p>
                  </div>
                </div>
                <div className="w-12 h-2 bg-surface-variant rounded-full overflow-hidden shrink-0">
                  <div className="h-full bg-primary rounded-full" style={{ width: `${percentualMarcadas}%` }} />
                </div>
              </div>
              <div className="bg-secondary-container/30 rounded-xl p-4 flex flex-col justify-center items-start shadow-sm border border-secondary/20">
                <span className="material-symbols-outlined text-secondary mb-1">check_circle</span>
                <p className="font-headline font-bold text-xl text-secondary">{acertos}</p>
                <p className="text-label-sm text-on-secondary-container">Acertos</p>
              </div>
              <div className="bg-error-container/30 rounded-xl p-4 flex flex-col justify-center items-start shadow-sm border border-error/20">
                <span className="material-symbols-outlined text-error mb-1">cancel</span>
                <p className="font-headline font-bold text-xl text-error">{erros}</p>
                <p className="text-label-sm text-on-error-container">Erros</p>
              </div>
            </div>
          </section>

          {/* Colar em lote — pedido em 31/ago/2026 */}
          <section className="bg-surface-container-lowest rounded-xl p-5 estudo-shadow border border-outline-variant/20">
            <button
              type="button"
              onClick={() => setMostrarColagem((v) => !v)}
              className="flex items-center gap-2 font-bold text-primary"
            >
              <span className="material-symbols-outlined">{mostrarColagem ? 'expand_less' : 'content_paste'}</span>
              Colar respostas em lote (em vez de marcar uma por uma)
            </button>
            {mostrarColagem && (
              <div className="mt-4 space-y-3">
                <p className="text-on-surface-variant text-sm">
                  Mesmo formato do gabarito oficial — um número e uma letra por questão, separados por vírgula, espaço ou quebra de linha. Ex: <code className="bg-surface-container px-1.5 py-0.5 rounded">1:C, 2:A, 3:E</code>
                </p>
                <textarea
                  value={textoColagem}
                  onChange={(e) => setTextoColagem(e.target.value)}
                  rows={4}
                  placeholder="1:C, 2:A, 3:E, 4:B..."
                  className="w-full rounded-xl bg-surface-container-low border border-transparent focus:border-secondary focus:ring-1 focus:ring-secondary p-3 outline-none transition-all font-mono text-sm"
                />
                <Button size="sm" onClick={handleAplicarColagem} isLoading={aplicandoColagem}>Aplicar</Button>
                {resultadoColagem && (
                  <p className="text-sm">
                    <span className="text-secondary font-bold">{resultadoColagem.aplicadas} resposta(s) aplicada(s).</span>
                    {resultadoColagem.naoEncontradas.length > 0 && (
                      <span className="text-error ml-2">
                        Número(s) sem questão correspondente nessa fase: {resultadoColagem.naoEncontradas.join(', ')}.
                      </span>
                    )}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Lista de questões */}
          <section>
            <h3 className="font-headline font-bold text-lg mb-3">Questões</h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
              {questoes.map((q) => {
                const alternativas = alternativasPorQuestao[q.id] || [];
                const resposta = respostas[q.id];
                const respondida = !!resposta;
                const corretaLetra = alternativas.find((a) => a.correta)?.letra;

                const corBarra = !respondida ? 'bg-surface-variant/60' : resposta.correta ? 'bg-secondary' : 'bg-error';

                return (
                  <div key={q.id} className={`bg-surface-container-lowest rounded-xl p-4 shadow-sm border relative overflow-hidden ${respondida ? (resposta.correta ? 'border-secondary/30' : 'border-error/30') : 'border-surface-variant/60'} ${!respondida ? 'opacity-80' : ''}`}>
                    <div className={`absolute left-0 top-0 bottom-0 w-1 ${corBarra}`} />
                    <div className="flex items-center justify-between gap-3 pl-2 flex-wrap">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`font-headline font-bold w-8 text-center shrink-0 ${respondida ? (resposta.correta ? 'text-secondary' : 'text-error') : 'text-on-surface-variant'}`}>
                          {q.numero_na_prova != null ? String(q.numero_na_prova).padStart(2, '0') : '—'}
                        </span>
                        <span className="truncate text-on-surface-variant text-sm">{q.enunciado}</span>
                      </div>
                    </div>

                    {q.tipo === 'discursiva' ? (
                      <p className="text-label-sm text-on-surface-variant italic mt-2 pl-2">Discursiva — sem gabarito de letra.</p>
                    ) : (
                      <div className="flex items-center gap-1.5 mt-3 pl-2 flex-wrap">
                        {alternativas.map((a) => {
                          const selecionada = resposta?.resposta_marcada === a.letra;
                          const ehACorreta = a.letra === corretaLetra;
                          let classe = 'border border-outline-variant text-on-surface-variant hover:bg-surface-variant';
                          if (selecionada && respondida) {
                            classe = resposta.correta ? 'bg-secondary text-on-secondary shadow-md scale-110' : 'bg-error text-on-error shadow-md scale-110';
                          } else if (!selecionada && respondida && !resposta.correta && ehACorreta) {
                            classe = 'border border-secondary text-secondary bg-secondary-container/30';
                          }
                          return (
                            <button
                              key={a.id}
                              type="button"
                              disabled={salvandoId === q.id}
                              onClick={() => handleMarcar(q.id, a.letra)}
                              className={`relative w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all ${classe}`}
                            >
                              {a.letra}
                              {!selecionada && respondida && !resposta.correta && ehACorreta && (
                                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-secondary rounded-full border border-surface-container-lowest" />
                              )}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => handleLimpar(q.id)}
                          disabled={!respondida || salvandoId === q.id}
                          className={`ml-1 p-1.5 rounded-full transition-colors ${respondida ? 'text-outline hover:text-error hover:bg-error-container/50' : 'text-outline-variant cursor-not-allowed'}`}
                          aria-label="Limpar"
                        >
                          <span className="material-symbols-outlined text-lg">backspace</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
