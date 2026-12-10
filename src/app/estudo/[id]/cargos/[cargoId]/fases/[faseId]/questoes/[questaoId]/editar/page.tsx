'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { QuestaoForm } from '@/components/estudo/QuestaoForm';
import { getFaseById, getQuestaoCompleta } from '@/lib/supabase/estudo';
import type { FormatoQuestoesFase, QuestaoCompleta } from '@/types/estudo';

export default function EditarQuestaoPage({ params }: { params: { id: string; cargoId: string; faseId: string; questaoId: string } }) {
  const router = useRouter();
  const [questao, setQuestao] = useState<QuestaoCompleta | null>(null);
  const [formatoPadrao, setFormatoPadrao] = useState<FormatoQuestoesFase | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [q, fase] = await Promise.all([getQuestaoCompleta(params.questaoId), getFaseById(params.faseId)]);
      setQuestao(q);
      setFormatoPadrao(fase?.formato_questoes ?? null);
      setLoading(false);
    }
    load();
  }, [params.questaoId, params.faseId]);

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!questao) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Questão não encontrada</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes`)}>
          Voltar
        </Button>
      </div>
    );
  }

  return (
    <div className="pt-6">
      <QuestaoForm concursoId={params.id} cargoId={params.cargoId} faseId={params.faseId} questao={questao} formatoPadrao={formatoPadrao} />
    </div>
  );
}
