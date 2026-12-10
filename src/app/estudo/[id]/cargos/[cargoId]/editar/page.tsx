'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { CargoForm } from '@/components/estudo/CargoForm';
import { getCargoById } from '@/lib/supabase/estudo';
import type { Cargo } from '@/types/estudo';

export default function EditarCargoPage({ params }: { params: { id: string; cargoId: string } }) {
  const router = useRouter();
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setCargo(await getCargoById(params.cargoId));
      setLoading(false);
    }
    load();
  }, [params.cargoId]);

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

  return <CargoForm concursoId={params.id} cargo={cargo} />;
}
