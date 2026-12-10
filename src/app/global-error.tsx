'use client';

// Erro no próprio layout raiz (out15): último recurso — precisa do próprio <html>.

import { useEffect } from 'react';
import { registrarErro } from '@/lib/erros/registrar';

export default function ErroGeral({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    registrarErro({ origem: 'tela', mensagem: `[layout] ${error.message || 'Erro geral'}`, detalhe: error.stack || null, contexto: error.digest ? { digest: error.digest } : null });
  }, [error]);

  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: 'system-ui, sans-serif', display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center', margin: 0, background: '#fbf9f7', color: '#1e1830' }}>
        <div style={{ maxWidth: 420, textAlign: 'center', padding: 24 }}>
          <h1 style={{ fontSize: 20 }}>O Estudo encontrou um erro</h1>
          <p style={{ fontSize: 14, color: '#514345' }}>O erro foi registrado. Tente de novo; se continuar, recarregue a página.</p>
          <button type="button" onClick={reset} style={{ marginTop: 12, padding: '10px 20px', borderRadius: 999, border: 0, background: '#864e5a', color: '#fff', fontWeight: 700 }}>
            Tentar de novo
          </button>
        </div>
      </body>
    </html>
  );
}
