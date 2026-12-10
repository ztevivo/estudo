'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';
import { getDueloById, getMembrosDoGrupo, getCargoById, aceitarDuelo, recusarDuelo, iniciarTentativaDuelo, getTentativaById } from '@/lib/supabase/estudo';
import type { Cargo, Duelo, GrupoMembroComPerfil, Tentativa } from '@/types/estudo';

const STATUS_LABEL: Record<string, string> = {
  pendente: 'Pendente',
  aceito: 'Aceito — pode resolver',
  recusado: 'Recusado',
  concluido: 'Concluído',
};

export default function DetalheDueloPage({ params }: { params: { grupoId: string; dueloId: string } }) {
  const router = useRouter();
  const [duelo, setDuelo] = useState<Duelo | null>(null);
  const [membros, setMembros] = useState<GrupoMembroComPerfil[]>([]);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [meuId, setMeuId] = useState<string | null>(null);
  const [minhaTentativa, setMinhaTentativa] = useState<Tentativa | null>(null);
  const [loading, setLoading] = useState(true);
  const [processando, setProcessando] = useState(false);

  const carregar = useCallback(async () => {
    const [{ data: userData }, d, ms] = await Promise.all([
      supabase.auth.getUser(),
      getDueloById(params.dueloId),
      getMembrosDoGrupo(params.grupoId),
    ]);
    const uid = userData.user?.id || null;
    setMeuId(uid);
    setDuelo(d);
    setMembros(ms);

    if (d) {
      setCargo(await getCargoById(d.cargo_id));
      const minhaTentativaId = uid === d.desafiante_id ? d.tentativa_desafiante_id : d.tentativa_desafiado_id;
      if (minhaTentativaId) setMinhaTentativa(await getTentativaById(minhaTentativaId));
    }
    setLoading(false);
  }, [params.dueloId, params.grupoId]);

  useEffect(() => { carregar(); }, [carregar]);

  async function handleAceitar() {
    if (!duelo) return;
    setProcessando(true);
    try {
      await aceitarDuelo(duelo.id);
      await carregar();
    } catch (err) {
      console.error('Erro ao aceitar duelo:', err);
      alert('Não deu pra aceitar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  async function handleRecusar() {
    if (!duelo) return;
    setProcessando(true);
    try {
      await recusarDuelo(duelo.id);
      await carregar();
    } catch (err) {
      console.error('Erro ao recusar duelo:', err);
      alert('Não deu pra recusar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  async function handleIniciar() {
    if (!duelo) return;
    setProcessando(true);
    try {
      const tentativa = await iniciarTentativaDuelo(duelo);
      router.push(`/estudo/grupos/${params.grupoId}/duelos/${duelo.id}/resolver?tentativa=${tentativa.id}`);
    } catch (err) {
      console.error('Erro ao iniciar duelo:', err);
      alert('Não deu pra iniciar agora. Tenta de novo em instantes.');
      setProcessando(false);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!duelo) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Duelo não encontrado</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/grupos/${params.grupoId}/duelos`)}>Voltar</Button>
      </div>
    );
  }

  const souDesafiado = meuId === duelo.desafiado_id;
  const souDesafiante = meuId === duelo.desafiante_id;
  const outroId = souDesafiante ? duelo.desafiado_id : duelo.desafiante_id;
  const outroNome = membros.find((m) => m.user_id === outroId)?.display_name || 'Alguém';

  return (
    <div className="pt-6 pb-8">
      <Link href={`/estudo/grupos/${params.grupoId}/duelos`} className="text-primary text-sm font-bold flex items-center gap-1 mb-4">
        <span className="material-symbols-outlined text-base">arrow_back</span> Voltar aos duelos
      </Link>

      <div className="bg-surface-container-lowest rounded-3xl p-6 estudo-shadow max-w-md mx-auto flex flex-col items-center text-center">
        {/* VS */}
        <div className="relative w-full h-40 mb-6 flex justify-center items-center">
          <div className="absolute inset-0 bg-gradient-to-tr from-primary-container/40 to-surface-bright rounded-2xl" />
          <div className="z-10 flex items-center justify-between w-full px-6">
            <div className="flex flex-col items-center">
              <div className="w-20 h-20 bg-white rounded-full shadow-md flex items-center justify-center border-4 border-primary-container p-1">
                <IconeEstudo icone="person" tamanho={36} className="w-full h-full" />
              </div>
              <span className="font-bold mt-2">Você</span>
            </div>
            <div className="w-12 h-12 bg-surface-container-lowest rounded-full shadow-lg flex items-center justify-center border-2 border-primary z-20 -mx-2 rotate-12">
              <span className="font-headline font-extrabold text-primary text-sm">VS</span>
            </div>
            <div className="flex flex-col items-center">
              <div className="w-20 h-20 bg-white rounded-full shadow-md flex items-center justify-center border-4 border-secondary-container p-1">
                <IconeEstudo icone="person" tamanho={36} className="w-full h-full" />
              </div>
              <span className="font-bold mt-2 truncate max-w-[80px]">{outroNome}</span>
            </div>
          </div>
        </div>

        <div className="w-full bg-surface-container-low rounded-2xl p-4 flex flex-col gap-3 mb-6 text-left">
          <div className="flex justify-between items-center">
            <span className="text-on-surface-variant text-sm">Cargo</span>
            <span className="font-headline font-bold">{cargo?.nome_cargo || '—'}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-on-surface-variant text-sm">Questões</span>
            <span className="font-headline font-bold">{duelo.questao_ids.length}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-on-surface-variant text-sm">Status</span>
            <span className="font-headline font-bold">{STATUS_LABEL[duelo.status]}</span>
          </div>
        </div>

        {duelo.status === 'pendente' && souDesafiado && (
          <div className="flex gap-2 w-full">
            <Button className="flex-1" onClick={handleAceitar} isLoading={processando}>Aceitar</Button>
            <Button className="flex-1" variant="secondary" onClick={handleRecusar} isLoading={processando}>Recusar</Button>
          </div>
        )}

        {duelo.status === 'pendente' && souDesafiante && (
          <p className="text-on-surface-variant text-sm">Aguardando {outroNome} aceitar o desafio.</p>
        )}

        {duelo.status === 'aceito' && (
          minhaTentativa?.finalizado_em ? (
            <p className="text-on-surface-variant text-sm">Você já respondeu — aguardando {outroNome} terminar.</p>
          ) : (
            <button
              type="button"
              onClick={handleIniciar}
              disabled={processando}
              className="w-full bg-primary text-on-primary font-headline font-bold py-4 rounded-full estudo-shadow hover:opacity-90 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span className="material-symbols-outlined">play_arrow</span> {minhaTentativa ? 'Continuar duelo' : 'Iniciar duelo agora'}
            </button>
          )
        )}

        {duelo.status === 'recusado' && <p className="text-on-surface-variant text-sm">Esse duelo foi recusado.</p>}

        {duelo.status === 'concluido' && (
          <p className="font-headline font-bold text-lg">
            {duelo.vencedor_id === meuId ? '🏆 Você venceu!' : duelo.vencedor_id === null ? 'Empate!' : `${outroNome} venceu.`}
          </p>
        )}
      </div>
    </div>
  );
}
