'use client';

import { useEffect, useState } from 'react';
import { QuestaoForm } from '@/components/estudo/QuestaoForm';
import { getFaseById } from '@/lib/supabase/estudo';
import type { FormatoQuestoesFase } from '@/types/estudo';

export default function NovaQuestaoPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  // Busca a fase antes de montar o form: o formato da prova (C/E, A–E,
  // A–D, discursiva) define como a questão nova já nasce.
  const [formatoPadrao, setFormatoPadrao] = useState<FormatoQuestoesFase | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getFaseById(params.faseId).then((fase) => {
      setFormatoPadrao(fase?.formato_questoes ?? null);
      setLoading(false);
    });
  }, [params.faseId]);

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  return (
    <div className="pt-6">
      <QuestaoForm concursoId={params.id} cargoId={params.cargoId} faseId={params.faseId} formatoPadrao={formatoPadrao} />
    </div>
  );
}
