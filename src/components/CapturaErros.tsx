'use client';

// Captura global de erros (out15): erros não tratados, promessas rejeitadas e console.error.
// O sistema usa muito console.error('Erro ao …', error) quando algo falha sem quebrar a tela —
// esses eram justamente os casos em que "não deu retorno" e o motivo se perdia no navegador.

import { useEffect } from 'react';
import { registrarErro, textoDoErro } from '@/lib/erros/registrar';

let instalado = false;

export function CapturaErros() {
  useEffect(() => {
    if (instalado) return;
    instalado = true;

    const aoErro = (ev: ErrorEvent) => {
      const { mensagem, detalhe } = textoDoErro(ev.error ?? ev.message);
      registrarErro({ origem: 'tela', mensagem, detalhe, contexto: ev.filename ? { arquivo: ev.filename, linha: ev.lineno, coluna: ev.colno } : null });
    };
    const aoRejeitar = (ev: PromiseRejectionEvent) => {
      const { mensagem, detalhe } = textoDoErro(ev.reason);
      registrarErro({ origem: 'promessa', mensagem, detalhe });
    };
    window.addEventListener('error', aoErro);
    window.addEventListener('unhandledrejection', aoRejeitar);

    // console.error continua aparecendo no navegador; só passa também para o registro.
    const original = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      original(...args);
      try {
        const textos: string[] = [];
        let detalhe: string | null = null;
        for (const a of args) {
          if (typeof a === 'string') textos.push(a);
          else {
            const t = textoDoErro(a);
            textos.push(t.mensagem);
            detalhe = detalhe || t.detalhe;
          }
        }
        // React em desenvolvimento usa "%s" nos avisos: não é erro do sistema.
        if (typeof args[0] === 'string' && /%s|%o/.test(args[0]) && /Warning|React/.test(args[0])) return;
        registrarErro({ origem: 'console', mensagem: textos.join(' ').replace(/\s+/g, ' '), detalhe });
      } catch { /* nunca quebrar o console */ }
    };

    return () => {
      window.removeEventListener('error', aoErro);
      window.removeEventListener('unhandledrejection', aoRejeitar);
      console.error = original;
      instalado = false;
    };
  }, []);
  return null;
}
