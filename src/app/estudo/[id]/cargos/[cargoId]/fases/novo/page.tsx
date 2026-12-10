'use client';

import { useEffect, useState } from 'react';
import { FaseForm } from '@/components/estudo/FaseForm';
import { getCargoById } from '@/lib/supabase/estudo';
import type { Cargo } from '@/types/estudo';

export default function NovaFasePage({ params }: { params: { id: string; cargoId: string } }) {
  const [cargo, setCargo] = useState<Cargo | null>(null);

  useEffect(() => {
    getCargoById(params.cargoId).then(setCargo);
  }, [params.cargoId]);

  return <FaseForm concursoId={params.id} cargoId={params.cargoId} cargoNome={cargo?.nome_cargo} />;
}
