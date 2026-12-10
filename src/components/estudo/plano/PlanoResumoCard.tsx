'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getPlanoAtivo, getSessoes, getSessaoAtiva, getQuestoesResolvidas } from '@/lib/supabase/estudo';
import { hojeISOLocal } from '@/lib/utils/format';
import { formatarMinutos, diaLocal, DIA_POR_INDICE, DIAS, somarDias, montarGradeSemanal, segundosDecorridos } from '@/lib/estudo/planoEstudos';

type Resumo = {
  status: 'em_dia' | 'atrasado' | 'inicio';
  feitoHoje: number;
  planejadoHoje: number;
  questoesHoje: number;
  metaQuestoes: number;
  proximo: { nome: string; minutos: number } | null;
  emAndamento: boolean;
};

/** "Plano de Estudos Ativo" — card compacto da tela 3 do Stitch, para o
 *  hub da fase. Tudo real: horas e questões de hoje, próximo bloco e se
 *  a semana está em dia (feito ≥ 80% do planejado até ontem). */
export function PlanoResumoCard({ concursoId, cargoId }: { concursoId: string; cargoId: string }) {
  const [resumo, setResumo] = useState<Resumo | null | undefined>(undefined);

  useEffect(() => {
    (async () => {
      const dados = await getPlanoAtivo(cargoId);
      if (!dados) { setResumo(null); return; }
      const { plano, materias } = dados;
      const hoje = hojeISOLocal();
      const [a, m, d] = hoje.split('-').map(Number);
      const indiceSemana = (new Date(a, m - 1, d).getDay() + 6) % 7;
      const segunda = somarDias(hoje, -indiceSemana);
      const [sessoes, ativa, questoes] = await Promise.all([
        getSessoes(plano.id, `${segunda}T00:00:00-03:00`),
        getSessaoAtiva(plano.id),
        getQuestoesResolvidas(`${hoje}T00:00:00-03:00`, new Date(Date.now() + 60000).toISOString()),
      ]);
      const diaHoje = DIA_POR_INDICE[new Date().getDay()];
      const feitoHoje = sessoes.filter((s) => diaLocal(s.inicio) === hoje).reduce((acc, s) => acc + (s.minutos || 0), 0) + (ativa ? Math.floor(segundosDecorridos(ativa) / 60) : 0);
      const questoesHoje = questoes.reduce((acc, q) => acc + q.total, 0) + sessoes.filter((s) => diaLocal(s.inicio) === hoje).reduce((acc, s) => acc + (s.questoes_fora || 0), 0);
      const planejadoAteOntem = DIAS.slice(0, indiceSemana).reduce((acc, dia) => acc + (plano.minutos_por_dia[dia] || 0), 0);
      const feitoAteOntem = sessoes.filter((s) => diaLocal(s.inicio) < hoje).reduce((acc, s) => acc + (s.minutos || 0), 0);
      const status = hoje <= plano.data_inicio || planejadoAteOntem === 0 ? 'inicio' : feitoAteOntem >= planejadoAteOntem * 0.8 ? 'em_dia' : 'atrasado';
      let proximo: Resumo['proximo'] = null;
      if (plano.metodo === 'grade') {
        const b = montarGradeSemanal(plano, materias)[diaHoje][0];
        const mat = b && materias.find((x) => x.id === b.materiaId);
        if (mat) proximo = { nome: mat.nome, minutos: b.minutos };
      } else if (materias.length > 0) {
        const mat = materias[plano.ponteiro_ciclo % materias.length];
        proximo = { nome: mat.nome, minutos: mat.minutos_por_volta };
      }
      setResumo({ status, feitoHoje, planejadoHoje: plano.minutos_por_dia[diaHoje] || 0, questoesHoje, metaQuestoes: plano.meta_questoes_dia || 0, proximo, emAndamento: !!ativa });
    })();
  }, [cargoId]);

  if (resumo === undefined) return null;
  const base = `/estudo/${concursoId}/cargos/${cargoId}/plano`;
  if (resumo === null) return null;
  const pct = resumo.planejadoHoje ? Math.min(100, Math.round((resumo.feitoHoje / resumo.planejadoHoje) * 100)) : 0;
  const STATUS = { em_dia: { t: 'Em dia', c: 'bg-teal-50 text-teal-700 border-teal-200' }, atrasado: { t: 'Atrasado na semana', c: 'bg-amber-50 text-amber-800 border-amber-200' }, inicio: { t: 'Começando', c: 'bg-indigo-50 text-indigo-700 border-indigo-200' } }[resumo.status];

  return (
    <div className="bg-white rounded-3xl p-5 border border-stone-200/80 shadow-sm flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full ${resumo.emAndamento ? 'bg-teal-500 animate-pulse' : 'bg-teal-500'}`} />
          <h3 className="text-base font-bold text-slate-800">Plano de Estudos Ativo</h3>
        </div>
        <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${STATUS.c}`}>● {STATUS.t}</span>
      </div>
      <div className="flex flex-col gap-2 bg-stone-50/70 p-3.5 rounded-2xl border border-stone-200/60">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500 font-medium">Meta de hoje</span>
          <span className="font-bold text-slate-800">{formatarMinutos(resumo.feitoHoje)} / {resumo.planejadoHoje ? formatarMinutos(resumo.planejadoHoje) : 'folga'}</span>
        </div>
        <div className="w-full h-2 rounded-full bg-stone-200 overflow-hidden"><div className="h-full bg-teal-600 rounded-full" style={{ width: `${pct}%` }} /></div>
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1 font-semibold text-teal-700"><span className="material-symbols-outlined text-[13px]">task_alt</span>{resumo.questoesHoje} de {resumo.metaQuestoes} questões feitas</span>
          <span className="font-bold text-indigo-700">{pct}%</span>
        </div>
      </div>
      {resumo.proximo && (
        <div className="flex items-center justify-between p-2.5 rounded-xl border border-stone-200/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><span className="material-symbols-outlined text-[16px]">play_arrow</span></span>
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 font-medium">{resumo.emAndamento ? 'Sessão em andamento' : 'Próximo bloco'}</p>
              <p className="text-xs font-bold text-slate-800 truncate">{resumo.proximo.nome}</p>
            </div>
          </div>
          <span className="text-[11px] font-bold text-slate-500 bg-stone-100 px-2 py-1 rounded-md shrink-0">{formatarMinutos(resumo.proximo.minutos)} planejada</span>
        </div>
      )}
      <Link href={base} className="w-full py-2 px-3 rounded-xl bg-stone-100 hover:bg-stone-200/70 text-indigo-700 font-bold text-xs flex items-center justify-center gap-1.5">
        Abrir plano completo <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
      </Link>
    </div>
  );
}
