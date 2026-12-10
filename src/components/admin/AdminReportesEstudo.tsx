'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { getReportesErro, getReportesRecebidos, atualizarStatusReporte } from '@/lib/supabase/estudo';
import type { QuestaoReporteComContexto } from '@/lib/supabase/estudo';
import type { StatusReporteQuestao } from '@/types/estudo';

const TIPO_LABEL: Record<string, string> = {
  gabarito_incorreto: 'Gabarito incorreto',
  erro_digitacao: 'Erro de digitação',
  imagem_quebrada: 'Imagem quebrada',
  outro: 'Outro',
};

const STATUS_INFO: Record<StatusReporteQuestao, { label: string; bg: string }> = {
  pendente: { label: 'Pendente', bg: 'bg-error-container/40 text-on-error-container' },
  revisado: { label: 'Revisado', bg: 'bg-tertiary-container/50 text-on-tertiary-container' },
  resolvido: { label: 'Resolvido', bg: 'bg-secondary-container/50 text-on-secondary-container' },
};

/** Aba admin de notificações — pedido em 16/set/2026: "Criar
 *  uma aba de notificações no painel do administrador para listar,
 *  revisar e editar as questões reportadas." */
export function AdminReportesEstudo() {
  const [reportes, setReportes] = useState<QuestaoReporteComContexto[]>([]);
  const [reportesRecebidos, setReportesRecebidos] = useState<QuestaoReporteComContexto[]>([]);
  const [aba, setAba] = useState<'enviados' | 'recebidos'>('enviados');
  const [loading, setLoading] = useState(true);
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusReporteQuestao>('todos');

  const carregar = useCallback(async () => {
    const [enviados, recebidos] = await Promise.all([getReportesErro(), getReportesRecebidos()]);
    setReportes(enviados);
    setReportesRecebidos(recebidos);
    setLoading(false);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function handleAtualizarStatus(id: string, status: StatusReporteQuestao) {
    try {
      await atualizarStatusReporte(id, status);
      setReportes((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
      setReportesRecebidos((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    } catch {
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    }
  }

  const listaAtual = aba === 'enviados' ? reportes : reportesRecebidos;
  const filtrados = filtroStatus === 'todos' ? listaAtual : listaAtual.filter((r) => r.status === filtroStatus);
  const pendentes = reportes.filter((r) => r.status === 'pendente').length;
  const pendentesRecebidos = reportesRecebidos.filter((r) => r.status === 'pendente').length;

  if (loading) return <p className="text-on-surface-variant">Carregando...</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="font-headline font-bold text-xl">Reportes de Erro — Módulo Estudo</h2>
        <div className="flex items-center gap-1 p-1 bg-surface-container-low rounded-full">
          {(['todos', 'pendente', 'revisado', 'resolvido'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFiltroStatus(s)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${filtroStatus === s ? 'bg-primary text-on-primary' : 'text-on-surface-variant'}`}
            >
              {s === 'todos' ? 'Todos' : STATUS_INFO[s].label}
            </button>
          ))}
        </div>
      </div>

      {/* Duas abas — pedido em 17/set/2026: reportes que EU
          enviei (nas minhas próprias questões) vs reportes RECEBIDOS
          (alguém incorporou uma questão minha do Acervo Compartilhado
          e reportou um erro nela). */}
      <div className="flex gap-2 border-b border-outline-variant/20">
        <button
          type="button"
          onClick={() => setAba('enviados')}
          className={`px-4 py-2 text-sm font-bold border-b-2 transition-colors ${aba === 'enviados' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant'}`}
        >
          Meus Reportes {pendentes > 0 && <span className="ml-1 text-xs bg-error-container/40 text-on-error-container px-1.5 py-0.5 rounded-full">{pendentes}</span>}
        </button>
        <button
          type="button"
          onClick={() => setAba('recebidos')}
          className={`px-4 py-2 text-sm font-bold border-b-2 transition-colors ${aba === 'recebidos' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant'}`}
        >
          Recebidos (Acervo Compartilhado) {pendentesRecebidos > 0 && <span className="ml-1 text-xs bg-error-container/40 text-on-error-container px-1.5 py-0.5 rounded-full">{pendentesRecebidos}</span>}
        </button>
      </div>

      {aba === 'recebidos' && (
        <p className="text-xs text-on-surface-variant bg-tertiary-container/30 rounded-lg p-3">
          Esses reportes vieram de usuários que incorporaram uma questão sua do Acervo Compartilhado — nenhum dado pessoal ou de desempenho deles é exibido, só o problema reportado na questão original.
        </p>
      )}

      {filtrados.length === 0 ? (
        <p className="text-on-surface-variant text-center py-12">Nenhum reporte {filtroStatus !== 'todos' ? `com status "${STATUS_INFO[filtroStatus].label}"` : 'ainda'}.</p>
      ) : (
        <div className="space-y-3">
          {filtrados.map((r) => (
            <div key={r.id} className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/20 shadow-sm space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-outline bg-surface-container px-2 py-0.5 rounded-full">Q-{r.questaoNumeroSequencial}</span>
                  <span className="text-xs font-bold bg-primary-container/40 text-on-primary-container px-2.5 py-0.5 rounded-full">{TIPO_LABEL[r.tipo] || r.tipo}</span>
                  <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${STATUS_INFO[r.status as StatusReporteQuestao].bg}`}>{STATUS_INFO[r.status as StatusReporteQuestao].label}</span>
                </div>
                <span className="text-xs text-on-surface-variant">{new Date(r.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
              </div>
              <p className="text-sm line-clamp-2">{r.questaoEnunciado}</p>
              {r.descricao && <p className="text-xs text-on-surface-variant bg-surface-container-low rounded-lg p-2">{r.descricao}</p>}
              <div className="flex items-center gap-2 pt-1">
                <Link href={`/estudo/questoes/${aba === 'recebidos' ? r.questao_origem_id : r.questao_id}/editar`} className="text-xs font-bold text-primary flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">edit</span> Editar questão
                </Link>
                <select value={r.status} onChange={(e) => handleAtualizarStatus(r.id, e.target.value as StatusReporteQuestao)} className="ml-auto text-xs bg-surface-container-low border border-outline-variant/30 rounded-full px-3 py-1.5 font-bold">
                  <option value="pendente">Pendente</option>
                  <option value="revisado">Revisado</option>
                  <option value="resolvido">Resolvido</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
