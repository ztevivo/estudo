'use client';

import { useState } from 'react';
import Link from 'next/link';
import { reportarErroQuestao } from '@/lib/supabase/estudo';
import type { TipoReporteQuestao } from '@/types/estudo';

const TIPOS: { value: TipoReporteQuestao; label: string }[] = [
  { value: 'gabarito_incorreto', label: 'Gabarito está incorreto' },
  { value: 'erro_digitacao', label: 'Erro de digitação/formatação' },
  { value: 'imagem_quebrada', label: 'Imagem quebrada ou faltando' },
  { value: 'outro', label: 'Outro problema' },
];

/** Modal de "Reportar Erro" — pedido em 16/set/2026, pra
 *  poder avisar divergências (gabarito errado, erro de digitação,
 *  imagem quebrada) direto da tela de resolver. Reaproveitado nas
 *  duas telas de resolução (avulsa e por cargo). */
export function ReportarErroModal({ questaoId, onFechar }: { questaoId: string; onFechar: () => void }) {
  const [tipo, setTipo] = useState<TipoReporteQuestao>('gabarito_incorreto');
  const [descricao, setDescricao] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [deAcervoCompartilhado, setDeAcervoCompartilhado] = useState(false);

  async function handleEnviar() {
    setEnviando(true);
    try {
      const resultado = await reportarErroQuestao(questaoId, tipo, descricao.trim() || null);
      setDeAcervoCompartilhado(resultado.deAcervoCompartilhado);
      setEnviado(true);
    } catch {
      alert('Não deu pra enviar o reporte agora. Tenta de novo em instantes.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={onFechar}>
      <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl shadow-xl border border-outline-variant/30 p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        {enviado ? (
          <div className="text-center py-6 space-y-4">
            <span className="material-symbols-outlined text-4xl text-secondary">check_circle</span>
            <div>
              <p className="font-bold">Reporte registrado.</p>
              {deAcervoCompartilhado ? (
                <p className="text-sm text-on-surface-variant mt-1">
                  Essa questão veio do Acervo Compartilhado — seu reporte foi encaminhado pra quem compartilhou, pra que ela mesma possa corrigir. Você não precisa fazer nada aqui.
                </p>
              ) : (
                <p className="text-sm text-on-surface-variant mt-1">
                  Como essa questão é do seu próprio acervo, você mesmo pode corrigir agora — sem precisar de aprovação de ninguém.
                </p>
              )}
            </div>
            <div className="flex items-center justify-center gap-3">
              <button type="button" onClick={onFechar} className="bg-surface-container text-on-surface font-bold px-5 py-2.5 rounded-full">
                {deAcervoCompartilhado ? 'Fechar' : 'Continuar depois'}
              </button>
              {!deAcervoCompartilhado && (
                <Link href={`/estudo/questoes/${questaoId}/editar`} className="inline-flex items-center gap-2 bg-primary text-on-primary font-bold px-5 py-2.5 rounded-full">
                  <span className="material-symbols-outlined text-lg">edit</span> Corrigir agora
                </Link>
              )}
            </div>
          </div>
        ) : (
          <>
            <h3 className="font-headline font-bold text-lg flex items-center gap-2">
              <span className="material-symbols-outlined text-error">flag</span> Reportar erro nessa questão
            </h3>
            <div className="space-y-2">
              {TIPOS.map((t) => (
                <label key={t.value} className="flex items-center gap-2.5 cursor-pointer p-2.5 rounded-lg hover:bg-surface-container-low">
                  <input type="radio" checked={tipo === t.value} onChange={() => setTipo(t.value)} className="w-4 h-4 accent-primary" />
                  <span className="text-sm">{t.label}</span>
                </label>
              ))}
            </div>
            <textarea
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              rows={3}
              placeholder="Detalhe o problema, se quiser (opcional)..."
              className="w-full bg-surface-container-low border border-outline-variant/30 rounded-lg p-3 text-sm"
            />
            <div className="flex gap-3">
              <button type="button" onClick={onFechar} className="flex-1 bg-surface-container text-on-surface font-bold py-3 rounded-full">
                Cancelar
              </button>
              <button type="button" onClick={handleEnviar} disabled={enviando} className="flex-1 bg-primary text-on-primary font-bold py-3 rounded-full disabled:opacity-60">
                {enviando ? 'Enviando...' : 'Enviar reporte'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
