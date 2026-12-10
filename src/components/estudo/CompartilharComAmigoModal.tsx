'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';

/** Modal de "Compartilhar com um amigo específico" — pedido por
 *  o dono em 16/set/2026, diferente do compartilhamento público. */
export function CompartilharComAmigoModal({ questaoIds, onFechar }: { questaoIds: string[]; onFechar: () => void }) {
  const [email, setEmail] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; mensagem: string } | null>(null);

  async function handleEnviar() {
    if (!email.trim()) return;
    setEnviando(true);
    setResultado(null);
    try {
      const { data: sessao } = await supabase.auth.getSession();
      const token = sessao?.session?.access_token;
      const resp = await fetch('/api/estudo/compartilhar-com-amigo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ questaoIds, emailAmigo: email.trim() }),
      });
      const json = await resp.json();
      if (json.ok) {
        setResultado({ ok: true, mensagem: `${json.quantidade} questão(ões) compartilhada(s) com ${email.trim()}.` });
      } else {
        setResultado({ ok: false, mensagem: json.motivo || 'Não deu pra compartilhar agora.' });
      }
    } catch {
      setResultado({ ok: false, mensagem: 'Não deu pra conectar agora. Tenta de novo em instantes.' });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={onFechar}>
      <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl shadow-xl border border-outline-variant/30 p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-headline font-bold text-lg flex items-center gap-2">
          <span className="material-symbols-outlined text-secondary">person_add</span> Compartilhar com um amigo
        </h3>
        <p className="text-sm text-on-surface-variant">
          {questaoIds.length === 1 ? 'Essa questão' : `Essas ${questaoIds.length} questões`} ficam visíveis só pra essa pessoa — diferente do "Compartilhar" público, que qualquer usuário vê.
        </p>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="e-mail do seu amigo"
          className="w-full bg-surface-container-low border border-outline-variant/30 rounded-lg p-3 text-sm"
        />
        {resultado && <p className={`text-sm ${resultado.ok ? 'text-secondary' : 'text-error'}`}>{resultado.mensagem}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onFechar} className="flex-1 bg-surface-container text-on-surface font-bold py-3 rounded-full">
            {resultado?.ok ? 'Fechar' : 'Cancelar'}
          </button>
          {!resultado?.ok && (
            <button type="button" onClick={handleEnviar} disabled={enviando || !email.trim()} className="flex-1 bg-primary text-on-primary font-bold py-3 rounded-full disabled:opacity-60">
              {enviando ? 'Enviando...' : 'Compartilhar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
