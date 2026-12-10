'use client';

import { useCallback, useEffect, useState } from 'react';
import { getLembretesFase, salvarLembreteFase } from '@/lib/supabase/estudo';
import { formatDate, formatDateExtenso, somarDiasISO } from '@/lib/utils/format';
import type { LembreteFase } from '@/types/estudo';

const OPCOES = [
  { dias: 7, titulo: '7 dias antes' },
  { dias: 1, titulo: '1 dia antes' },
  { dias: 0, titulo: 'No dia do encerramento' },
];

/** Lembretes de prazo (28/set/2026) — liga os avisos por fase. O envio
 *  é feito 1x por dia, às 8h de Brasília, por estudo_disparar_lembretes()
 *  (pg_cron): notificação no sino e/ou e-mail pela fila do Brevo. */
export function LembretesFase({ faseId, dataFase, className = '' }: { faseId: string; dataFase: string | null; className?: string }) {
  const [lembretes, setLembretes] = useState<LembreteFase[]>([]);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => setLembretes(await getLembretesFase(faseId)), [faseId]);
  useEffect(() => { carregar(); }, [carregar]);

  const porDias = (d: number) => lembretes.find((l) => l.dias_antes === d);
  const algum = lembretes.find((l) => l.ativo) || lembretes[0];
  const canalApp = algum ? algum.canal_app : true;
  const canalEmail = algum ? algum.canal_email : true;

  async function alternar(dias: number) {
    setSalvando(true);
    try {
      const l = porDias(dias);
      await salvarLembreteFase(faseId, dias, { ativo: !(l?.ativo ?? false), canal_app: canalApp, canal_email: canalEmail });
      await carregar();
    } catch (err) {
      console.error('Erro ao salvar lembrete:', err);
      alert('Não deu pra salvar o lembrete agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function mudarCanal(campo: 'canal_app' | 'canal_email', valor: boolean) {
    const outro = campo === 'canal_app' ? canalEmail : canalApp;
    if (!valor && !outro) {
      alert('Deixe pelo menos um canal ligado (sino ou e-mail).');
      return;
    }
    setSalvando(true);
    try {
      for (const o of OPCOES) {
        if (porDias(o.dias)) await salvarLembreteFase(faseId, o.dias, { [campo]: valor });
      }
      if (lembretes.length === 0) await salvarLembreteFase(faseId, 7, { ativo: false, canal_app: campo === 'canal_app' ? valor : canalApp, canal_email: campo === 'canal_email' ? valor : canalEmail });
      await carregar();
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className={className}>
      <div className="flex items-center justify-between mb-4 gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[22px]">notifications_active</span>
          <h3 className="font-headline-md text-[18px] font-bold text-on-surface">Lembretes</h3>
        </div>
        <div className="flex items-center gap-1 text-[11px] font-bold">
          <button type="button" disabled={salvando} onClick={() => mudarCanal('canal_app', !canalApp)} className={`px-2 py-0.5 rounded-full ${canalApp ? 'bg-primary-container text-primary' : 'bg-surface-container text-outline line-through'}`}>Sino</button>
          <button type="button" disabled={salvando} onClick={() => mudarCanal('canal_email', !canalEmail)} className={`px-2 py-0.5 rounded-full ${canalEmail ? 'bg-primary-container text-primary' : 'bg-surface-container text-outline line-through'}`}>E-mail</button>
        </div>
      </div>
      {!dataFase ? (
        <p className="text-xs text-outline">Cadastre o prazo para ativar os lembretes.</p>
      ) : (
        <>
          <p className="text-xs text-outline mb-4">Escolha quando ser avisado (às 8h, horário de Brasília):</p>
          <div className="space-y-3.5">
            {OPCOES.map((o) => {
              const l = porDias(o.dias);
              const ligado = !!l?.ativo;
              const data = somarDiasISO(dataFase, -o.dias);
              return (
                <label key={o.dias} className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-sm text-on-surface font-semibold">{o.titulo}</p>
                    <p className="text-xs text-outline">{formatDateExtenso(data)}{l?.ultimo_envio ? ` · enviado em ${formatDate(l.ultimo_envio)}` : ''}</p>
                  </div>
                  <input type="checkbox" className="sr-only peer" checked={ligado} disabled={salvando} onChange={() => alternar(o.dias)} />
                  <span className="w-11 h-6 bg-surface-container-highest rounded-full relative shrink-0 transition-colors peer-checked:bg-primary after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5" />
                </label>
              );
            })}
          </div>
          <p className="text-[11px] text-outline mt-4">Os avisos param sozinhos quando a etapa é marcada como realizada ou "não se aplica".</p>
        </>
      )}
    </div>
  );
}
