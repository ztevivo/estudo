'use client';

// Erro ao desenhar uma tela (out15): em vez da tela branca, mostra uma saída e registra o erro
// na aba "Saúde do Sistema" do Admin.

import { useEffect } from 'react';
import Link from 'next/link';
import { registrarErro } from '@/lib/erros/registrar';

export default function ErroTela({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    registrarErro({ origem: 'tela', mensagem: error.message || 'Erro ao abrir a tela', detalhe: error.stack || null, contexto: error.digest ? { digest: error.digest } : null });
  }, [error]);

  return (
    <main className="flex-1 flex items-center justify-center px-6 py-16">
      <div className="max-w-md w-full text-center flex flex-col items-center gap-4">
        <span className="material-symbols-outlined text-5xl text-on-surface-variant">sentiment_dissatisfied</span>
        <h1 className="text-xl font-bold">Algo deu errado nesta tela</h1>
        <p className="text-sm text-on-surface-variant">
          O erro foi registrado para análise. Você pode tentar de novo ou voltar ao início — seus dados não foram perdidos.
        </p>
        <div className="flex gap-3">
          <button type="button" onClick={reset} className="px-5 py-2.5 rounded-full font-bold text-white" style={{ background: 'var(--color-primary, #864e5a)' }}>
            Tentar de novo
          </button>
          <Link href="/" className="px-5 py-2.5 rounded-full font-bold border border-outline-variant">Ir para o início</Link>
        </div>
      </div>
    </main>
  );
}
