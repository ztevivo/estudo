'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { FaseForm } from '@/components/estudo/FaseForm';
import { getFaseById, getCargoById } from '@/lib/supabase/estudo';
import type { Cargo, Fase } from '@/types/estudo';

export default function EditarFasePage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const router = useRouter();
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [f, cg] = await Promise.all([getFaseById(params.faseId), getCargoById(params.cargoId)]);
      setFase(f);
      setCargo(cg);
      setLoading(false);
    }
    load();
  }, [params.faseId, params.cargoId]);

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

  return <FaseForm concursoId={params.id} cargoId={params.cargoId} fase={fase} cargoNome={cargo?.nome_cargo} />;
}
