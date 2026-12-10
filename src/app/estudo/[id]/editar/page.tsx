'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { ConcursoForm } from '@/components/estudo/ConcursoForm';
import { getConcursoById } from '@/lib/supabase/estudo';
import type { Concurso } from '@/types/estudo';

export default function EditarConcursoPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setConcurso(await getConcursoById(params.id));
      setLoading(false);
    }
    load();
  }, [params.id]);

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!concurso) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Concurso não encontrado</p>
        <Button variant="primary" onClick={() => router.push('/estudo')}>Voltar</Button>
      </div>
    );
  }

  return <ConcursoForm concurso={concurso} />;
}
