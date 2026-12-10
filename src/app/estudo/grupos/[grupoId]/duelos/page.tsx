'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';
import { getMeusGrupos, getMembrosDoGrupo, getMeusDuelos, getRespostasDaTentativa } from '@/lib/supabase/estudo';
import type { Grupo, GrupoMembroComPerfil, Duelo } from '@/types/estudo';

const STATUS_INFO: Record<string, { label: string; bg: string; text: string }> = {
  pendente: { label: 'Pendente', bg: 'bg-surface-container-highest', text: 'text-primary' },
  aceito: { label: 'Em Andamento', bg: 'bg-secondary-container', text: 'text-on-secondary-container' },
  recusado: { label: 'Recusado', bg: 'bg-surface-variant', text: 'text-on-surface-variant' },
  concluido: { label: 'Concluído', bg: 'bg-primary-fixed', text: 'text-on-primary-fixed' },
};

interface Placar {
  minhasCorretas: number;
  minhasRespondidas: number;
  corretasAdversario: number;
  respondidasAdversario: number;
}

function Avatar({ nome, avatarUrl }: { nome: string; avatarUrl: string | null }) {
  if (avatarUrl) {
    return <img src={avatarUrl} alt={nome} className="w-12 h-12 rounded-full object-cover border-2 border-secondary-container" />;
  }
  return (
    <div className="w-12 h-12 rounded-full bg-surface-container-high flex items-center justify-center text-primary font-bold text-lg border-2 border-secondary-container">
      {nome.charAt(0).toUpperCase()}
    </div>
  );
}

export default function DuelosGrupoPage({ params }: { params: { grupoId: string } }) {
  const router = useRouter();
  const [grupo, setGrupo] = useState<Grupo | null>(null);
  const [membros, setMembros] = useState<GrupoMembroComPerfil[]>([]);
  const [duelos, setDuelos] = useState<Duelo[]>([]);
  const [placares, setPlacares] = useState<Record<string, Placar>>({});
  const [meuId, setMeuId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const carregar = useCallback(async () => {
    const [{ data: userData }, gs, ms, ds] = await Promise.all([
      supabase.auth.getUser(),
      getMeusGrupos(),
      getMembrosDoGrupo(params.grupoId),
      getMeusDuelos(),
    ]);
    const uid = userData.user?.id || null;
    setMeuId(uid);
    setGrupo(gs.find((g) => g.id === params.grupoId) || null);
    setMembros(ms);
    const duelosDoGrupo = ds.filter((d) => d.grupo_id === params.grupoId);
    setDuelos(duelosDoGrupo);

    // Placar ao vivo — só faz sentido pra duelos já aceitos ou concluídos,
    // onde as duas tentativas já existem.
    const emAndamentoOuConcluidos = duelosDoGrupo.filter((d) => d.tentativa_desafiante_id && d.tentativa_desafiado_id);
    const resultados = await Promise.all(
      emAndamentoOuConcluidos.map(async (d) => {
        const [respMinhas, respAdversario] = await Promise.all([
          getRespostasDaTentativa(uid === d.desafiante_id ? d.tentativa_desafiante_id! : d.tentativa_desafiado_id!),
          getRespostasDaTentativa(uid === d.desafiante_id ? d.tentativa_desafiado_id! : d.tentativa_desafiante_id!),
        ]);
        const placar: Placar = {
          minhasCorretas: respMinhas.filter((r) => r.correta).length,
          minhasRespondidas: respMinhas.length,
          corretasAdversario: respAdversario.filter((r) => r.correta).length,
          respondidasAdversario: respAdversario.length,
        };
        return [d.id, placar] as const;
      })
    );
    setPlacares(Object.fromEntries(resultados));

    setLoading(false);
  }, [params.grupoId]);

  useEffect(() => { carregar(); }, [carregar]);

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!grupo) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Grupo não encontrado</p>
        <Button variant="primary" onClick={() => router.push('/estudo/grupos')}>Voltar</Button>
      </div>
    );
  }

  const membrosAceitos = membros.filter((m) => m.status === 'aceito');

  return (
    <div className="pt-6 pb-8">
      <Link href={`/estudo/grupos/${params.grupoId}`} className="text-primary text-sm font-bold flex items-center gap-1 mb-4">
        <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao grupo
      </Link>

      <div className="flex justify-between items-start gap-4 mb-6 flex-wrap">
        <div>
          <h1 className="font-headline font-extrabold text-2xl text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-3xl">swords</span> Arena de Duelos
          </h1>
          <p className="text-on-surface-variant text-sm mt-1">{grupo.nome} — desafie colegas e mostre seu conhecimento!</p>
        </div>
        {membrosAceitos.length > 1 && (
          <Link href={`/estudo/grupos/${params.grupoId}/duelos/novo`}>
            <button className="flex items-center gap-2 bg-primary text-on-primary font-bold text-sm py-2.5 px-5 rounded-full estudo-shadow hover:opacity-90 transition-all active:scale-95">
              <span className="material-symbols-outlined">swords</span> Criar Novo Duelo
            </button>
          </Link>
        )}
      </div>

      {duelos.length === 0 ? (
        <div className="bg-surface-container rounded-2xl p-6 border border-dashed border-outline-variant/60 flex flex-col items-center text-center gap-2">
          <span className="material-symbols-outlined text-3xl text-outline">swords</span>
          <p className="text-on-surface-variant text-sm">Nenhum duelo ainda.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {duelos.map((d) => {
            const outroId = d.desafiante_id === meuId ? d.desafiado_id : d.desafiante_id;
            const outroMembro = membros.find((m) => m.user_id === outroId);
            const outroNome = outroMembro?.display_name || 'Alguém';
            const status = STATUS_INFO[d.status];
            const placar = placares[d.id];
            const venci = d.status === 'concluido' && d.vencedor_id === meuId;
            const perdi = d.status === 'concluido' && d.vencedor_id !== null && d.vencedor_id !== meuId;
            const empate = d.status === 'concluido' && d.vencedor_id === null;

            const totalCorretas = placar ? placar.minhasCorretas + placar.corretasAdversario : 0;
            const minhaFatia = totalCorretas > 0 ? (placar!.minhasCorretas / totalCorretas) * 100 : 50;

            return (
              <Link
                key={d.id}
                href={`/estudo/grupos/${params.grupoId}/duelos/${d.id}`}
                className="group bg-surface-container-lowest rounded-3xl p-5 estudo-shadow flex flex-col gap-4 relative overflow-hidden hover:shadow-lg transition-all duration-300"
              >
                <div className="absolute -right-6 -top-6 w-24 h-24 bg-primary-container opacity-20 rounded-full group-hover:scale-150 transition-transform duration-500" />
                <div className="flex justify-between items-start z-10">
                  <div className="flex items-center gap-3">
                    <Avatar nome={outroNome} avatarUrl={outroMembro?.avatar_url || null} />
                    <div>
                      <h3 className="font-headline font-bold text-on-surface">{outroNome}</h3>
                      <p className="text-on-surface-variant text-sm">{d.questao_ids.length} questões</p>
                    </div>
                  </div>
                  <span className={`${status.bg} ${status.text} text-xs font-bold px-3 py-1 rounded-full shrink-0`}>{status.label}</span>
                </div>

                {d.status === 'aceito' && placar && (
                  <div className="flex justify-between items-center bg-surface-container-low p-3 rounded-2xl z-10">
                    <div className="flex flex-col items-center flex-1">
                      <span className="text-on-surface-variant text-sm">Você</span>
                      <span className="font-headline font-bold text-primary">{placar.minhasCorretas}/{d.questao_ids.length}</span>
                    </div>
                    <span className="font-headline font-bold text-tertiary-container">VS</span>
                    <div className="flex flex-col items-center flex-1">
                      <span className="text-on-surface-variant text-sm truncate max-w-[100px]">{outroNome}</span>
                      <span className="font-headline font-bold text-secondary">{placar.corretasAdversario}/{d.questao_ids.length}</span>
                    </div>
                  </div>
                )}

                {d.status === 'concluido' && placar && (
                  <div className="z-10">
                    <p className={`font-bold mb-2 ${venci ? 'text-primary' : perdi ? 'text-on-surface-variant' : ''}`}>
                      {venci ? '🏆 Você venceu!' : empate ? 'Empate!' : `${outroNome} venceu essa`}
                    </p>
                    <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden flex">
                      <div className="bg-primary h-full" style={{ width: `${minhaFatia}%` }} />
                      <div className="bg-secondary h-full" style={{ width: `${100 - minhaFatia}%` }} />
                    </div>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
