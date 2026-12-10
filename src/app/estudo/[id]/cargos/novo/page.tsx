import { CargoForm } from '@/components/estudo/CargoForm';

export default function NovoCargoPage({ params }: { params: { id: string } }) {
  return <CargoForm concursoId={params.id} />;
}
