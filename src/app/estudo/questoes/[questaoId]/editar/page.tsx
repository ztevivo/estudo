'use client';

import { useEffect, useState } from 'react';
import { QuestaoForm } from '@/components/estudo/QuestaoForm';
import { getQuestaoCompleta, getFaseById, getCargoById } from '@/lib/supabase/estudo';
import type { QuestaoCompleta } from '@/types/estudo';

export default function EditarQuestaoDoBancoPage({ params }: { params: { questaoId: string } }) {
  const [questao, setQuestao] = useState<QuestaoCompleta | null | undefined>(undefined);
  const [vinculo, setVinculo] = useState<{ concursoId?: string; cargoId?: string; faseId?: string }>({});

  useEffect(() => {
    getQuestaoCompleta(params.questaoId).then(async (q) => {
      setQuestao(q);
      // Corrigido em 16/set/2026: essa tela não sabia resolver o
      // vínculo real da questão (fase→cargo→concurso), então SEMPRE
      // mostrava "avulsa, sem prova vinculada" pro QuestaoForm — mesmo
      // pra questões que têm, sim, uma prova de verdade por trás.
      if (q?.fase_id) {
        const fase = await getFaseById(q.fase_id);
        if (fase?.cargo_id) {
          const cargo = await getCargoById(fase.cargo_id);
          if (cargo) setVinculo({ concursoId: cargo.concurso_id, cargoId: cargo.id, faseId: fase.id });
        }
      }
    });
  }, [params.questaoId]);

  if (questao === undefined) {
    return <p className="text-on-surface-variant text-center py-12">Carregando...</p>;
  }
  if (questao === null) {
    return <p className="text-on-surface-variant text-center py-12">Questão não encontrada.</p>;
  }

  return (
    <QuestaoForm
      questao={questao}
      concursoId={vinculo.concursoId}
      cargoId={vinculo.cargoId}
      faseId={vinculo.faseId}
      onSalvo={() => (window.location.href = '/estudo/questoes')}
    />
  );
}
