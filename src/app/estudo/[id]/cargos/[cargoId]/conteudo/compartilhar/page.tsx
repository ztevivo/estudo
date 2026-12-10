'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Card } from '@/components/ui';
import { CabecalhoSecao } from '@/components/estudo/CabecalhoSecao';
import {
  getCargoById, getMeusGrupos, getMembrosDoGrupo,
  compartilharConteudoComUsuario, getCompartilhamentosFeitos, revogarCompartilhamento,
} from '@/lib/supabase/estudo';
import type { Cargo, Grupo, GrupoMembroComPerfil, ConteudoCompartilhamentoComPerfil } from '@/types/estudo';

export default function CompartilharConteudoPage({ params }: { params: { id: string; cargoId: string } }) {
  const router = useRouter();
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [grupoEscolhidoId, setGrupoEscolhidoId] = useState('');
  const [membrosDoGrupo, setMembrosDoGrupo] = useState<GrupoMembroComPerfil[]>([]);
  const [membroEscolhidoId, setMembroEscolhidoId] = useState('');
  const [compartilhamentosFeitos, setCompartilhamentosFeitos] = useState<ConteudoCompartilhamentoComPerfil[]>([]);
  const [loading, setLoading] = useState(true);
  const [compartilhando, setCompartilhando] = useState(false);

  const carregar = useCallback(async () => {
    const [cg, gs, feitos] = await Promise.all([getCargoById(params.cargoId), getMeusGrupos(), getCompartilhamentosFeitos(params.cargoId)]);
    setCargo(cg);
    setGrupos(gs);
    setCompartilhamentosFeitos(feitos);
    setLoading(false);
  }, [params.cargoId]);

  useEffect(() => { carregar(); }, [carregar]);

  async function selecionarGrupo(id: string) {
    setGrupoEscolhidoId(id);
    setMembroEscolhidoId('');
    setMembrosDoGrupo(id ? await getMembrosDoGrupo(id) : []);
  }

  async function handleCompartilhar() {
    if (!membroEscolhidoId) return;
    setCompartilhando(true);
    try {
      await compartilharConteudoComUsuario(params.cargoId, membroEscolhidoId);
      setGrupoEscolhidoId('');
      setMembroEscolhidoId('');
      await carregar();
    } catch (err: any) {
      console.error('Erro ao compartilhar:', err);
      alert(err?.message || 'Não deu pra compartilhar agora. Tenta de novo em instantes.');
    } finally {
      setCompartilhando(false);
    }
  }

  async function handleRevogar(id: string) {
    if (!confirm('Revogar esse compartilhamento? A pessoa perde acesso a esse conteúdo programático.')) return;
    try {
      await revogarCompartilhamento(id);
      await carregar();
    } catch (err) {
      console.error('Erro ao revogar:', err);
      alert('Não deu pra revogar agora. Tenta de novo em instantes.');
    }
  }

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

  return (
    <div className="pt-6 space-y-6">
      <div>
        <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/conteudo`} className="text-primary text-sm font-bold flex items-center gap-1 mb-1">
          <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao conteúdo programático
        </Link>
        <CabecalhoSecao icon="share" rotulo="CONTEÚDO" titulo="Compartilhar com colega" colorKey="secondary-light" />
        <p className="text-on-surface-variant text-sm mt-0.5">
          A pessoa escolhida passa a ver só o conteúdo programático de {cargo.nome_cargo} (não as fases, questões ou dados do concurso).
        </p>
      </div>

      <Card>
        <div className="space-y-3">
          <select
            value={grupoEscolhidoId}
            onChange={(e) => selecionarGrupo(e.target.value)}
            className="w-full px-4 py-3 rounded-lg bg-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Escolha o grupo</option>
            {grupos.map((g) => (
              <option key={g.id} value={g.id}>{g.nome}</option>
            ))}
          </select>
          <select
            value={membroEscolhidoId}
            onChange={(e) => setMembroEscolhidoId(e.target.value)}
            disabled={!grupoEscolhidoId}
            className="w-full px-4 py-3 rounded-lg bg-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Escolha o colega</option>
            {membrosDoGrupo.filter((m) => m.status === 'aceito').map((m) => (
              <option key={m.user_id} value={m.user_id}>{m.display_name || m.email}</option>
            ))}
          </select>
          <Button className="w-full" onClick={handleCompartilhar} isLoading={compartilhando} disabled={!membroEscolhidoId}>Compartilhar</Button>
        </div>
      </Card>

      {compartilhamentosFeitos.length > 0 && (
        <Card>
          <p className="text-label-sm font-bold text-on-surface-variant mb-2">Compartilhado com</p>
          <div className="space-y-2">
            {compartilhamentosFeitos.map((c) => (
              <div key={c.id} className="flex items-center justify-between">
                <span className="text-body-md">{c.compartilhado_por_nome || 'Alguém'}</span>
                <button type="button" onClick={() => handleRevogar(c.id)} className="text-error text-label-sm font-bold">Revogar</button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
