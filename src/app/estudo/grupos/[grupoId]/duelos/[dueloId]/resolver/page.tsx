'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui';
import {
  getTentativaById, getQuestoesPorIds, getAlternativasPorQuestaoIds,
  getRespostasDaTentativa, registrarResposta, finalizarTentativa, verificarConclusaoDuelo, getCargoById,
} from '@/lib/supabase/estudo';
import type { Cargo, Questao, QuestaoAlternativa, Tentativa } from '@/types/estudo';

import TextoQuestao from '@/components/estudo/TextoQuestao';
const FRASES_INCENTIVO = [
  'Você consegue! Leia com atenção, a resposta está nos detalhes.',
  'Respira fundo e confia no que você estudou.',
  'Cada questão é uma chance de mostrar o que você sabe!',
];

function formatarTempo(segundos: number): string {
  const m = Math.floor(segundos / 60).toString().padStart(2, '0');
  const s = (segundos % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export default function ResolverDueloPage({ params }: { params: { grupoId: string; dueloId: string } }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tentativaId = searchParams.get('tentativa');

  const [tentativa, setTentativa] = useState<Tentativa | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [questoes, setQuestoes] = useState<Questao[]>([]);
  const [alternativasPorQuestao, setAlternativasPorQuestao] = useState<Record<string, QuestaoAlternativa[]>>({});
  const [loading, setLoading] = useState(true);

  const [indice, setIndice] = useState(0);
  const [respostaLetra, setRespostaLetra] = useState<string | null>(null);
  const [discursivaRespondida, setDiscursivaRespondida] = useState(false);
  const [salvandoResposta, setSalvandoResposta] = useState(false);
  const [tempoAtivo, setTempoAtivo] = useState(0);
  const inicioQuestaoRef = useRef<number>(Date.now());
  const [finalizando, setFinalizando] = useState(false);
  const [finalizado, setFinalizado] = useState(false);

  const carregar = useCallback(async () => {
    if (!tentativaId) {
      setLoading(false);
      return;
    }
    const t = await getTentativaById(tentativaId);
    if (!t) {
      setLoading(false);
      return;
    }
    setTentativa(t);
    if (t.cargo_id) setCargo(await getCargoById(t.cargo_id));

    const questaoIds = (t.filtros_aplicados as { questao_ids?: string[] } | null)?.questao_ids || [];
    const [qs, respostas] = await Promise.all([getQuestoesPorIds(questaoIds), getRespostasDaTentativa(t.id)]);
    setQuestoes(qs);
    setAlternativasPorQuestao(await getAlternativasPorQuestaoIds(qs.map((q) => q.id)));

    if (t.finalizado_em) {
      setFinalizado(true);
    } else {
      const respostasMap = new Set(respostas.map((r) => r.questao_id));
      const primeiraNaoRespondida = qs.findIndex((q) => !respostasMap.has(q.id));
      setIndice(primeiraNaoRespondida >= 0 ? primeiraNaoRespondida : 0);
      setTempoAtivo(t.tempo_total_segundos || 0);
    }
    setLoading(false);
  }, [tentativaId]);

  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    if (finalizado) return;
    const intervalo = setInterval(() => setTempoAtivo((v) => v + 1), 1000);
    return () => clearInterval(intervalo);
  }, [finalizado]);

  useEffect(() => {
    inicioQuestaoRef.current = Date.now();
    setRespostaLetra(null);
    setDiscursivaRespondida(false);
  }, [indice]);

  const questaoAtual = questoes[indice];
  const alternativasAtuais = questaoAtual ? alternativasPorQuestao[questaoAtual.id] || [] : [];
  const ultimaQuestao = indice === questoes.length - 1;
  const frase = FRASES_INCENTIVO[indice % FRASES_INCENTIVO.length];

  async function salvarRespostaAtual(): Promise<boolean> {
    if (!tentativa || !questaoAtual) return false;
    const tempoGasto = Math.round((Date.now() - inicioQuestaoRef.current) / 1000);

    let resposta: string | null = null;
    let correta: boolean | null = null;

    if (questaoAtual.tipo === 'discursiva') {
      if (!discursivaRespondida) {
        alert('Marca "Já respondi" antes de continuar.');
        return false;
      }
      resposta = 'respondida';
    } else {
      if (!respostaLetra) {
        alert('Escolhe uma alternativa antes de continuar.');
        return false;
      }
      resposta = respostaLetra;
      correta = alternativasAtuais.find((a) => a.correta)?.letra === respostaLetra;
    }

    setSalvandoResposta(true);
    try {
      await registrarResposta(tentativa.id, questaoAtual.id, resposta, correta, tempoGasto);
      return true;
    } catch (err) {
      console.error('Erro ao registrar resposta:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
      return false;
    } finally {
      setSalvandoResposta(false);
    }
  }

  async function handleProxima() {
    const ok = await salvarRespostaAtual();
    if (!ok) return;
    setIndice((i) => i + 1);
  }

  async function handleFinalizar() {
    if (!tentativa) return;
    if (!ultimaQuestao) {
      const ok = await salvarRespostaAtual();
      if (!ok) return;
    }
    setFinalizando(true);
    try {
      await finalizarTentativa(tentativa.id, tempoAtivo, 0);
      await verificarConclusaoDuelo(params.dueloId);
      router.push(`/estudo/grupos/${params.grupoId}/duelos/${params.dueloId}`);
    } catch (err) {
      console.error('Erro ao finalizar duelo:', err);
      alert('Não deu pra finalizar agora. Tenta de novo em instantes.');
      setFinalizando(false);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!tentativa || questoes.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Não foi possível carregar essa resolução.</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/grupos/${params.grupoId}/duelos/${params.dueloId}`)}>Voltar</Button>
      </div>
    );
  }

  if (finalizado) {
    router.replace(`/estudo/grupos/${params.grupoId}/duelos/${params.dueloId}`);
    return null;
  }

  return (
    <div className="pt-6 pb-8 flex justify-center">
      <div className="w-full max-w-4xl bg-surface-container-lowest rounded-3xl estudo-shadow p-6 md:p-8 flex flex-col md:flex-row gap-6 animate-slide-up" style={{ opacity: 0 }}>
        {/* Coluna do quiz */}
        <div className="flex-1 flex flex-col">
          <header className="flex justify-between items-center mb-6 pb-4 border-b border-surface-container-high">
            <div>
              <span className="text-label-sm text-on-surface-variant uppercase" style={{ letterSpacing: '0.05em' }}>{cargo?.nome_cargo || 'Duelo'}</span>
              <h2 className="font-headline font-bold text-lg text-primary">Questão {indice + 1} de {questoes.length}</h2>
            </div>
            <div className="flex items-center gap-2 bg-surface-container py-2 px-4 rounded-full border border-surface-container-highest shadow-sm">
              <span className="material-symbols-outlined text-secondary text-lg">timer</span>
              <span className="font-headline font-bold">{formatarTempo(tempoAtivo)}</span>
            </div>
          </header>

          <div className="w-full h-2.5 bg-surface-container-high rounded-full mb-6 overflow-hidden">
            <div
              className="h-full bg-secondary rounded-full transition-all duration-500 ease-out"
              style={{ width: `${((indice + 1) / questoes.length) * 100}%` }}
            />
          </div>

          {questaoAtual.texto_apoio && (
            <div className="bg-surface-container-low p-5 rounded-xl border border-surface-container-high mb-4">
              <TextoQuestao leitura className="text-on-surface text-[15px]" texto={questaoAtual.texto_apoio} />
            </div>
          )}

          <TextoQuestao leitura className="text-[17px] font-medium text-on-background mb-5" texto={questaoAtual.enunciado} />

          {questaoAtual.tipo === 'discursiva' ? (
            <label className="flex items-center gap-2 cursor-pointer mb-6 bg-surface-container-low p-4 rounded-xl">
              <input
                type="checkbox"
                checked={discursivaRespondida}
                onChange={(e) => setDiscursivaRespondida(e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              <span className="font-bold">Já respondi</span>
            </label>
          ) : (
            <div className="flex flex-col gap-3 mb-6">
              {alternativasAtuais.map((a) => {
                const selecionada = respostaLetra === a.letra;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setRespostaLetra(a.letra)}
                    className={`w-full text-left border-2 p-4 rounded-xl transition-all duration-200 flex items-center gap-4 ${
                      selecionada ? 'bg-primary-container border-primary shadow-[0_4px_15px_rgba(134,78,90,0.15)] scale-[1.01]' : 'bg-surface-container-lowest border-outline-variant hover:border-secondary hover:bg-secondary-container/20'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold shrink-0 ${selecionada ? 'bg-primary text-on-primary' : 'bg-surface-container-high text-on-surface-variant'}`}>
                      {a.letra}
                    </div>
                    <TextoQuestao leitura as="span" className={`flex-1 min-w-0 text-[16px] ${selecionada ? 'text-on-primary-container' : ''}`} texto={a.texto} />
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-auto">
            {ultimaQuestao ? (
              <Button onClick={handleFinalizar} isLoading={finalizando || salvandoResposta} className="w-full">Finalizar duelo</Button>
            ) : (
              <button
                type="button"
                onClick={handleProxima}
                disabled={salvandoResposta}
                className="w-full bg-primary hover:opacity-90 text-on-primary px-5 py-2.5 rounded-full text-sm font-bold transition-colors shadow-[0_4px_12px_rgba(134,78,90,0.2)] disabled:opacity-60"
              >
                Confirmar Resposta
              </button>
            )}
          </div>
        </div>

        {/* Ilustração — só desktop */}
        <div className="hidden md:flex flex-col w-56 bg-surface-container-highest rounded-2xl p-6 items-center justify-center relative shrink-0">
          <div className="relative z-10 flex flex-col items-center text-center">
            <div className="w-32 h-32 mb-4 bg-surface-container-lowest rounded-full shadow-md flex items-center justify-center border-4 border-surface p-2">
              <IconeEstudo icone="swords" tamanho={56} className="w-full h-full" />
            </div>
            <div className="bg-surface-container-lowest p-4 rounded-2xl shadow-sm">
              <p className="text-on-surface-variant text-sm">{frase}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
