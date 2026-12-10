import { redirect } from 'next/navigation';

// A entrada do sistema é a lista de concursos do Estudo.
export default function Inicio() {
  redirect('/estudo');
}
