import Link from 'next/link';
import { getFases } from '@/lib/supabase/estudo';
import { formatDate } from '@/lib/utils/format';
import type { Fase } from '@/types/estudo';

/** Linha do Tempo de Prazos — etapa anterior, atual e próxima do Fluxo
 *  do Concurso (28/set/2026). Compartilhada pelas páginas de Prazo
 *  Administrativo e Convocação/Resultado. */

export function linkDaEtapaAdm(concursoId: string, cargoId: string, f: Fase): string {
  const base = `/estudo/${concursoId}/cargos/${cargoId}/fases/${f.id}`;
  if (f.modelo_pagina === 'prazo_administrativo') return `${base}/prazo`;
  if (f.modelo_pagina === 'convocacao_resultado') return `${base}/convocacao`;
  return base;
}

/** Etapas administrativas vizinhas (ordenadas por data, depois ordem). */
export async function carregarVizinhasAdm(cargoId: string, faseId: string): Promise<{ anterior: Fase | null; proxima: Fase | null; todas: Fase[] }> {
  const todas = await getFases(cargoId);
  const adm = todas
    .filter((x) => x.categoria === 'administrativa')
    .sort((a, b) => (a.data_fase || '9999').localeCompare(b.data_fase || '9999') || (a.ordem || 0) - (b.ordem || 0));
  const i = adm.findIndex((x) => x.id === faseId);
  return { anterior: i > 0 ? adm[i - 1] : null, proxima: i >= 0 && i < adm.length - 1 ? adm[i + 1] : null, todas };
}

function periodo(f: Fase): string {
  if (f.data_inicio && f.data_fase) return `${formatDate(f.data_inicio)} a ${formatDate(f.data_fase)}`;
  return f.data_fase ? formatDate(f.data_fase) : 'Sem data';
}

function Card({ f, papel, concursoId, cargoId, iconeAtual }: { f: Fase | null; papel: 'anterior' | 'atual' | 'proxima'; concursoId: string; cargoId: string; iconeAtual: string }) {
  if (!f) {
    return (
      <div className="p-4 rounded-2xl bg-surface-container-low/40 border border-dashed border-outline-variant/40 text-xs text-outline flex items-center justify-center min-h-[84px]">
        {papel === 'anterior' ? 'Primeira etapa do fluxo' : 'Última etapa do fluxo'}
      </div>
    );
  }
  const feito = f.situacao_usuario === 'fez_a_prova';
  const nome = f.tipo_fase.replace(/_/g, ' ');
  if (papel === 'atual') {
    return (
      <div className="p-4 rounded-2xl bg-primary-container/20 border-2 border-primary flex items-start gap-3">
        <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
          <span className="material-symbols-outlined text-[18px]">{feito ? 'check' : iconeAtual}</span>
        </div>
        <div className="min-w-0">
          <span className="bg-primary text-on-primary text-[10px] font-bold px-2 py-0.5 rounded-full inline-block uppercase tracking-wider">{feito ? 'Realizado' : 'Esta etapa'}</span>
          <h4 className="font-headline-md text-primary text-[15px] font-bold mt-1">{nome}</h4>
          <p className="text-xs text-on-surface font-semibold mt-0.5">{periodo(f)}</p>
        </div>
      </div>
    );
  }
  return (
    <Link href={linkDaEtapaAdm(concursoId, cargoId, f)} className={`p-4 rounded-2xl border border-outline-variant/30 flex items-start gap-3 transition-transform hover:-translate-y-0.5 ${feito ? 'bg-surface-container-low/70' : 'bg-surface-container-low/40 opacity-90 hover:opacity-100'}`}>
      <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${feito ? 'bg-secondary-container text-secondary' : 'bg-surface-container-high text-outline'}`}>
        <span className="material-symbols-outlined text-[20px]">{feito ? 'check_circle' : 'radio_button_unchecked'}</span>
      </div>
      <div className="min-w-0">
        <span className={`text-xs font-bold uppercase ${feito ? 'text-secondary' : 'text-outline'}`}>{feito ? 'Realizado ✓' : papel === 'anterior' ? 'Etapa anterior' : 'Próxima etapa'}</span>
        <h4 className="font-headline-md text-on-surface text-[15px] font-bold mt-0.5">{nome}</h4>
        <p className="text-xs text-outline mt-0.5">{periodo(f)}</p>
      </div>
    </Link>
  );
}

export function LinhaTempoPrazos({ concursoId, cargoId, atual, anterior, proxima, iconeAtual = 'hourglass_top', className = '' }: {
  concursoId: string; cargoId: string; atual: Fase; anterior: Fase | null; proxima: Fase | null; iconeAtual?: string; className?: string;
}) {
  return (
    <section className={`rounded-[2rem] bg-surface-container-lowest border border-outline-variant/30 shadow-[0_14px_34px_-4px_rgba(235,185,206,0.22),0_4px_12px_-2px_rgba(203,232,235,0.18)] p-6 md:p-8 ${className}`}>
      <div className="flex items-center justify-between mb-6 gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[22px]">timeline</span>
          <h2 className="font-headline-md text-[20px] font-bold text-on-surface">Linha do Tempo de Prazos</h2>
        </div>
        <Link href={`/estudo/${concursoId}/cargos/${cargoId}/fluxo-concurso`} className="text-xs font-bold text-primary hover:underline flex items-center gap-1">
          Ver fluxo completo <span className="material-symbols-outlined text-sm">arrow_forward</span>
        </Link>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card f={anterior} papel="anterior" concursoId={concursoId} cargoId={cargoId} iconeAtual={iconeAtual} />
        <Card f={atual} papel="atual" concursoId={concursoId} cargoId={cargoId} iconeAtual={iconeAtual} />
        <Card f={proxima} papel="proxima" concursoId={concursoId} cargoId={cargoId} iconeAtual={iconeAtual} />
      </div>
    </section>
  );
}
