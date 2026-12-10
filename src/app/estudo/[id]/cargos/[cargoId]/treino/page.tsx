'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui';
import { TopicoPicker } from '@/components/estudo/TopicoPicker';
import {
  getCargoById, getConteudoProgramatico, montarArvoreConteudo, getContagemQuestoesPorTopico,
  getQuestoesDoCargoParaTreino, iniciarTentativa,
} from '@/lib/supabase/estudo';
import type { Cargo, ConteudoItemComFilhos, Questao } from '@/types/estudo';

export default function ConfigurarTreinoPage({ params }: { params: { id: string; cargoId: string } }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [arvore, setArvore] = useState<ConteudoItemComFilhos[]>([]);
  const [contagens, setContagens] = useState<Record<string, number>>({});
  const [topicoIds, setTopicoIds] = useState<string[]>([]);
  const [apenasErros, setApenasErros] = useState(false);
  const [loading, setLoading] = useState(true);

  const [buscando, setBuscando] = useState(false);
  const [questoesEncontradas, setQuestoesEncontradas] = useState<Questao[]>([]);
  const [iniciando, setIniciando] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    async function load() {
      const [cg, itens, cont] = await Promise.all([
        getCargoById(params.cargoId),
        getConteudoProgramatico(params.cargoId),
        getContagemQuestoesPorTopico(params.cargoId),
      ]);
      setCargo(cg);
      setArvore(montarArvoreConteudo(itens));
      setContagens(cont);

      // Pedido em 22/set/2026: clicar em "Praticar" numa
      // disciplina específica da Prova Objetiva já chega aqui com o
      // filtro pré-selecionado (?materiaId=...), incluindo os
      // subtópicos dela — sem precisar escolher tudo de novo na mão.
      const materiaId = searchParams.get('materiaId');
      if (materiaId) {
        const idsDoRamo = new Set<string>([materiaId]);
        let mudou = true;
        while (mudou) {
          mudou = false;
          for (const item of itens) {
            if (item.parent_id && idsDoRamo.has(item.parent_id) && !idsDoRamo.has(item.id)) {
              idsDoRamo.add(item.id);
              mudou = true;
            }
          }
        }
        setTopicoIds(Array.from(idsDoRamo));
      }

      setLoading(false);
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.cargoId]);

  // Prévia ao vivo — busca de novo (com um pequeno debounce) toda vez
  // que o filtro muda, sem precisar de um botão "Ver quantas questões".
  useEffect(() => {
    if (loading) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      setBuscando(true);
      try {
        const encontradas = await getQuestoesDoCargoParaTreino(params.cargoId, topicoIds, apenasErros);
        setQuestoesEncontradas(encontradas);
      } finally {
        setBuscando(false);
      }
    }, 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicoIds, apenasErros, loading]);

  async function handleIniciar() {
    if (questoesEncontradas.length === 0) return;
    setIniciando(true);
    try {
      const tentativa = await iniciarTentativa({
        tipo: 'treino_avulso',
        cargo_id: params.cargoId,
        filtros_aplicados: {
          cargo_id: params.cargoId,
          topico_ids: topicoIds,
          apenas_erros_anteriores: apenasErros,
          questao_ids: questoesEncontradas.map((q) => q.id),
        },
      });
      router.push(`/estudo/${params.id}/cargos/${params.cargoId}/tentativas/${tentativa.id}`);
    } catch (err) {
      console.error('Erro ao iniciar treino:', err);
      alert('Não deu pra iniciar agora. Tenta de novo em instantes.');
      setIniciando(false);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!cargo) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Cargo não encontrado</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}`)}>Voltar</Button>
      </div>
    );
  }

  const total = questoesEncontradas.length;
  const podeIniciar = total > 0 && !buscando;

  return (
    <div className="pt-6 pb-8 space-y-6">
      <Link href={`/estudo/${params.id}/cargos/${cargo.id}`} className="text-primary text-sm font-bold flex items-center gap-1">
        <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao cargo
      </Link>

      <header>
        <h1 className="font-headline font-extrabold text-2xl md:text-3xl text-primary">Configurar Treino</h1>
        <p className="text-on-surface-variant mt-1">Personalize sua sessão de estudos escolhendo os tópicos exatos que quer focar hoje — puxa questões do seu acervo geral, com foco nos assuntos de {cargo.nome_cargo}.</p>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Árvore de tópicos */}
        <section className="xl:col-span-8 bg-surface-container-lowest rounded-2xl estudo-shadow p-6 md:p-8 relative overflow-hidden">
          <div className="absolute -top-10 -right-10 w-32 h-32 bg-primary-container opacity-20 rounded-full blur-2xl pointer-events-none" />
          <div className="flex items-center gap-3 mb-5 relative z-10">
            <span className="material-symbols-outlined text-primary">menu_book</span>
            <h2 className="font-headline font-bold text-lg">Disciplinas e Tópicos</h2>
          </div>
          <div className="relative z-10">
            <TopicoPicker arvore={arvore} selecionados={topicoIds} onChange={setTopicoIds} contagens={contagens} />
          </div>
          <p className="text-label-sm text-on-surface-variant mt-3 relative z-10">Nada marcado = todas as matérias entram no treino.</p>
        </section>

        {/* Coluna direita */}
        <section className="xl:col-span-4 flex flex-col gap-5">
          <div className="bg-surface-container-lowest rounded-2xl p-6 estudo-shadow flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">history</span>
                <h3 className="font-headline font-bold">Filtro de Erros</h3>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" checked={apenasErros} onChange={(e) => setApenasErros(e.target.checked)} className="sr-only peer" />
                <div className="w-14 h-7 bg-surface-variant rounded-full peer peer-checked:bg-secondary transition-colors after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:after:translate-x-full" />
              </label>
            </div>
            <p className="text-on-surface-variant text-sm">Só as que já errei antes</p>
          </div>

          <div className="bg-primary-container/20 rounded-2xl p-5 estudo-shadow flex gap-4 items-start">
            <div className="w-16 h-16 rounded-full bg-surface-container-lowest shrink-0 overflow-hidden border-2 border-primary-container flex items-center justify-center">
              <span className="material-symbols-outlined text-primary text-3xl">tips_and_updates</span>
            </div>
            <div>
              <h4 className="font-headline font-bold text-on-primary-container mb-1">Dica</h4>
              <p className="text-on-surface-variant text-sm leading-tight">Focar nos seus erros passados é a maneira mais rápida de fortalecer sua memória. Você consegue!</p>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-6 estudo-shadow flex flex-col items-center text-center">
            <div className="w-20 h-20 rounded-full bg-surface-container mb-3 flex items-center justify-center">
              <span className="material-symbols-outlined text-4xl text-primary">quiz</span>
            </div>
            <h2 className="font-headline font-bold text-xl mb-1">
              {buscando ? 'Contando...' : `${total} ${total === 1 ? 'questão selecionada' : 'questões selecionadas'}`}
            </h2>
            <p className="text-on-surface-variant text-sm mb-5">Pronto para começar seu treino focado?</p>
            <button
              type="button"
              onClick={handleIniciar}
              disabled={!podeIniciar || iniciando}
              className={`w-full py-4 px-6 rounded-full font-headline font-bold shadow-sm transition-all duration-300 flex justify-center items-center gap-2 ${
                podeIniciar
                  ? 'bg-primary text-on-primary hover:opacity-90 hover:scale-[1.02] cursor-pointer'
                  : 'bg-surface-variant text-on-surface-variant cursor-not-allowed opacity-70'
              }`}
            >
              {iniciando ? 'Iniciando...' : 'Iniciar Treino'} <span className="material-symbols-outlined">arrow_forward</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
