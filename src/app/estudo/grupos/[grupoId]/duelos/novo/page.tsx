'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Card } from '@/components/ui';
import { CabecalhoSecao } from '@/components/estudo/CabecalhoSecao';
import { supabase } from '@/lib/supabase/client';
import {
  getMembrosDoGrupo, getMeusCargosComConcurso, getQuestoesDoCargoParaTreino, criarDuelo,
} from '@/lib/supabase/estudo';
import type { Cargo, GrupoMembroComPerfil, Questao } from '@/types/estudo';

export default function NovoDueloPage({ params }: { params: { grupoId: string } }) {
  const router = useRouter();
  const [meuId, setMeuId] = useState<string | null>(null);
  const [membros, setMembros] = useState<GrupoMembroComPerfil[]>([]);
  const [cargos, setCargos] = useState<(Cargo & { concurso_nome: string })[]>([]);
  const [loading, setLoading] = useState(true);

  const [desafiadoId, setDesafiadoId] = useState('');
  const [cargoId, setCargoId] = useState('');
  const [questoesDisponiveis, setQuestoesDisponiveis] = useState<Questao[]>([]);
  const [questaoIds, setQuestaoIds] = useState<string[]>([]);
  const [carregandoQuestoes, setCarregandoQuestoes] = useState(false);
  const [criando, setCriando] = useState(false);

  const carregarQuestoes = useCallback(async (id: string) => {
    setCarregandoQuestoes(true);
    const qs = await getQuestoesDoCargoParaTreino(id, [], false);
    setQuestoesDisponiveis(qs);
    setQuestaoIds([]);
    setCarregandoQuestoes(false);
  }, []);

  useEffect(() => {
    async function load() {
      const [{ data: userData }, ms, cgs] = await Promise.all([
        supabase.auth.getUser(),
        getMembrosDoGrupo(params.grupoId),
        getMeusCargosComConcurso(),
      ]);
      setMeuId(userData.user?.id || null);
      setMembros(ms);
      setCargos(cgs);
      setLoading(false);
    }
    load();
  }, [params.grupoId]);

  function toggleQuestao(id: string) {
    setQuestaoIds((prev) => (prev.includes(id) ? prev.filter((q) => q !== id) : [...prev, id]));
  }

  async function handleCriar() {
    if (!desafiadoId || !cargoId || questaoIds.length === 0) return;
    setCriando(true);
    try {
      const duelo = await criarDuelo(params.grupoId, desafiadoId, cargoId, questaoIds);
      router.push(`/estudo/grupos/${params.grupoId}/duelos/${duelo.id}`);
    } catch (err) {
      console.error('Erro ao criar duelo:', err);
      alert('Não deu pra criar o duelo agora. Tenta de novo em instantes.');
      setCriando(false);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  const adversariosPossiveis = membros.filter((m) => m.status === 'aceito' && m.user_id !== meuId);

  return (
    <div className="pt-6 space-y-6">
      <div>
        <Link href={`/estudo/grupos/${params.grupoId}/duelos`} className="text-primary text-sm font-bold flex items-center gap-1 mb-1">
          <span className="material-symbols-outlined text-base">arrow_back</span> Voltar aos duelos
        </Link>
        <CabecalhoSecao icon="swords" rotulo="DUELO" titulo="Desafiar" colorKey="tertiary-light" />
      </div>

      <Card>
        <label className="text-label-sm font-bold text-on-surface-variant">Adversário</label>
        <select
          value={desafiadoId}
          onChange={(e) => setDesafiadoId(e.target.value)}
          className="w-full mt-1 px-4 py-3 rounded-lg bg-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="">Escolha quem desafiar</option>
          {adversariosPossiveis.map((m) => (
            <option key={m.user_id} value={m.user_id}>{m.display_name || m.email}</option>
          ))}
        </select>
      </Card>

      <Card>
        <label className="text-label-sm font-bold text-on-surface-variant">Cargo (as questões vêm dele)</label>
        <select
          value={cargoId}
          onChange={(e) => { setCargoId(e.target.value); if (e.target.value) carregarQuestoes(e.target.value); }}
          className="w-full mt-1 px-4 py-3 rounded-lg bg-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="">Escolha o cargo</option>
          {cargos.map((c) => (
            <option key={c.id} value={c.id}>{c.concurso_nome} — {c.nome_cargo}</option>
          ))}
        </select>
      </Card>

      {cargoId && (
        <div>
          <label className="text-label-sm font-bold text-on-surface-variant">Questões do duelo ({questaoIds.length} escolhidas)</label>
          {carregandoQuestoes ? (
            <div className="animate-pulse h-32 bg-surface-container-high rounded-lg mt-1" />
          ) : questoesDisponiveis.length === 0 ? (
            <p className="text-on-surface-variant text-sm mt-1">Esse cargo ainda não tem questões cadastradas.</p>
          ) : (
            <div className="space-y-2 mt-1 max-h-80 overflow-y-auto">
              {questoesDisponiveis.map((q) => (
                <label key={q.id} className="flex items-start gap-2 p-3 rounded-lg bg-surface-container-high cursor-pointer">
                  <input
                    type="checkbox"
                    checked={questaoIds.includes(q.id)}
                    onChange={() => toggleQuestao(q.id)}
                    className="w-4 h-4 mt-1 accent-primary"
                  />
                  <span className="text-body-md line-clamp-2">{q.enunciado}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      <Button onClick={handleCriar} isLoading={criando} disabled={!desafiadoId || !cargoId || questaoIds.length === 0} className="w-full">
        Enviar desafio
      </Button>
    </div>
  );
}
