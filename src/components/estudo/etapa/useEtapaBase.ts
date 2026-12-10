'use client';

import { useCallback, useEffect, useState } from 'react';
import { getFaseById, getCargoById, getConcursoById, getFases, getEtapaConfig } from '@/lib/supabase/estudo';
import type { Fase, Cargo, Concurso, EtapaConfig } from '@/types/estudo';

/** Carrega o básico de qualquer página de etapa (28/set/2026): fase,
 *  cargo, concurso, número da fase entre as de mesma categoria e as
 *  regras gerais da etapa (estudo_fase_etapa_config). */
export function useEtapaBase(params: { cargoId: string; faseId: string }) {
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [posicao, setPosicao] = useState<number | null>(null);
  const [config, setConfig] = useState<EtapaConfig | null>(null);
  const [todas, setTodas] = useState<Fase[]>([]);
  const [loading, setLoading] = useState(true);

  const recarregarFase = useCallback(async () => {
    const f = await getFaseById(params.faseId);
    setFase(f);
    return f;
  }, [params.faseId]);

  useEffect(() => {
    let vivo = true;
    async function carregar() {
      const [f, cg, cfg, fs] = await Promise.all([getFaseById(params.faseId), getCargoById(params.cargoId), getEtapaConfig(params.faseId), getFases(params.cargoId)]);
      if (!vivo) return;
      setFase(f);
      setCargo(cg);
      setConfig(cfg);
      setTodas(fs);
      if (f) {
        const mesmas = fs.filter((x) => x.categoria === f.categoria);
        const i = mesmas.findIndex((x) => x.id === f.id);
        setPosicao(i >= 0 ? i + 1 : null);
      }
      if (cg) {
        const c = await getConcursoById(cg.concurso_id);
        if (vivo) setConcurso(c);
      }
      if (vivo) setLoading(false);
    }
    carregar();
    return () => { vivo = false; };
  }, [params.faseId, params.cargoId]);

  return { fase, cargo, concurso, posicao, config, setConfig, todas, loading, recarregarFase };
}

export const CARATER_OPCOES = [
  { valor: 'eliminatorio', rotulo: 'Eliminatório' },
  { valor: 'classificatorio', rotulo: 'Classificatório' },
  { valor: 'eliminatorio_classificatorio', rotulo: 'Eliminatório e Classificatório' },
];

export function rotuloCarater(c: EtapaConfig['carater'] | undefined, complementoEliminatorio = ''): string | null {
  if (!c) return null;
  if (c === 'eliminatorio') return `Caráter Eliminatório${complementoEliminatorio ? ` (${complementoEliminatorio})` : ''}`;
  if (c === 'classificatorio') return 'Caráter Classificatório';
  return 'Caráter Eliminatório e Classificatório';
}

/** Lê um valor de config.textos como texto / número. */
export function texto(config: EtapaConfig | null, chave: string): string {
  const v = config?.textos?.[chave];
  return v == null ? '' : String(v);
}

export function numero(config: EtapaConfig | null, chave: string): number | null {
  const v = config?.textos?.[chave];
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export const CARD_ETAPA = 'rounded-[2rem] bg-surface-container-lowest border border-outline-variant/30 shadow-[0_16px_40px_-10px_rgba(235,185,206,0.18),0_4px_12px_-2px_rgba(203,232,235,0.15)]';
