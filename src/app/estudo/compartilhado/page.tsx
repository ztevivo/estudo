'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import { Button } from '@/components/ui';
import { getCompartilhamentosRecebidos, getMeusCargosComConcurso, copiarConteudoDeCargo, revogarCompartilhamento } from '@/lib/supabase/estudo';
import type { Cargo, ConteudoCompartilhamentoComPerfil } from '@/types/estudo';

const ICONES_CARGO = ['card_travel', 'account_balance', 'school', 'gavel', 'local_hospital', 'engineering'];

export default function ConteudoCompartilhadoPage() {
  const [compartilhamentos, setCompartilhamentos] = useState<ConteudoCompartilhamentoComPerfil[]>([]);
  const [meusCargos, setMeusCargos] = useState<(Cargo & { concurso_nome: string })[]>([]);
  const [loading, setLoading] = useState(true);

  const [copiandoId, setCopiandoId] = useState<string | null>(null);
  const [destinoEscolhido, setDestinoEscolhido] = useState<Record<string, string>>({});
  const [processandoId, setProcessandoId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [cs, cargos] = await Promise.all([getCompartilhamentosRecebidos(), getMeusCargosComConcurso()]);
    setCompartilhamentos(cs);
    setMeusCargos(cargos);
    setLoading(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  async function handleCopiar(compartilhamentoId: string, cargoOrigemId: string) {
    const destinoId = destinoEscolhido[compartilhamentoId];
    if (!destinoId) return;
    setProcessandoId(compartilhamentoId);
    try {
      await copiarConteudoDeCargo(cargoOrigemId, destinoId);
      setCopiandoId(null);
      alert('Conteúdo copiado! Já está disponível no cargo escolhido.');
    } catch (err) {
      console.error('Erro ao copiar conteúdo compartilhado:', err);
      alert('Não deu pra copiar agora. Tenta de novo em instantes.');
    } finally {
      setProcessandoId(null);
    }
  }

  async function handleRemover(id: string) {
    if (!confirm('Remover esse compartilhamento da sua lista?')) return;
    try {
      await revogarCompartilhamento(id);
      await carregar();
    } catch (err) {
      console.error('Erro ao remover:', err);
      alert('Não deu pra remover agora. Tenta de novo em instantes.');
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  return (
    <div className="pt-6 pb-8 space-y-6">
      <header>
        <h1 className="font-headline font-extrabold text-2xl md:text-3xl text-primary">Compartilhados Comigo</h1>
        <p className="text-on-surface-variant mt-1">O conhecimento multiplica quando dividimos. Veja os materiais que seus colegas enviaram!</p>
      </header>

      {compartilhamentos.length === 0 ? (
        <div className="flex flex-col items-center justify-center text-center py-16 px-4 bg-surface-container-lowest rounded-xl estudo-shadow">
          <IconeEstudo icone="redeem" tamanho={60} className="w-28 h-28 mb-4" />
          <h2 className="font-headline font-bold text-xl text-primary mb-2">Caixa de Mimos Vazia</h2>
          <p className="text-on-surface-variant max-w-md">Ainda não recebemos mimos de estudo. Quando um colega compartilhar um conteúdo programático com você, ele aparece aqui!</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {compartilhamentos.map((c, i) => (
            <article
              key={c.id}
              className="bg-surface-container-lowest rounded-xl p-6 estudo-shadow flex flex-col gap-4 relative overflow-hidden group hover:-translate-y-1 transition-transform duration-300"
            >
              <div className="absolute top-0 right-0 bg-primary-container text-on-primary-container px-3 py-1 rounded-bl-xl text-label-sm font-bold flex items-center gap-1">
                <span className="material-symbols-outlined text-base">redeem</span> Mimo
              </div>

              <div className="flex items-start gap-4 pt-2">
                <div className="bg-surface-container w-12 h-12 rounded-full flex items-center justify-center text-primary shrink-0">
                  <span className="material-symbols-outlined text-2xl">{ICONES_CARGO[i % ICONES_CARGO.length]}</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <h2 className="font-headline font-bold text-on-surface truncate">{c.cargo_nome}</h2>
                  <span className="text-on-surface-variant text-sm flex items-center gap-1 truncate">
                    <span className="material-symbols-outlined text-base shrink-0">gavel</span> {c.concurso_nome}
                  </span>
                </div>
              </div>

              <div className="bg-surface-dim rounded-lg p-3 flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-lg">person</span>
                <span className="text-on-surface-variant text-sm">Compartilhado por <strong className="text-on-surface">{c.compartilhado_por_nome || 'alguém'}</strong></span>
              </div>

              {copiandoId === c.id ? (
                <div className="space-y-2 pt-2 border-t border-surface-variant">
                  <select
                    value={destinoEscolhido[c.id] || ''}
                    onChange={(e) => setDestinoEscolhido((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    className="w-full px-4 py-3 rounded-lg bg-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary text-sm"
                  >
                    <option value="">Copiar pra qual dos seus cargos?</option>
                    {meusCargos.map((cg) => (
                      <option key={cg.id} value={cg.id}>{cg.concurso_nome} — {cg.nome_cargo}</option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <Button size="sm" className="flex-1" onClick={() => handleCopiar(c.id, c.cargo_id)} isLoading={processandoId === c.id} disabled={!destinoEscolhido[c.id]}>
                      Confirmar
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setCopiandoId(null)}>Cancelar</Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 mt-auto pt-4 border-t border-surface-variant">
                  <button
                    type="button"
                    onClick={() => setCopiandoId(c.id)}
                    className="flex-1 bg-primary text-on-primary font-bold py-3 px-4 rounded-full hover:opacity-90 active:scale-95 transition-all shadow-[0_4px_12px_rgba(134,78,90,0.2)]"
                  >
                    Copiar para minha base
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemover(c.id)}
                    aria-label="Remover"
                    className="w-12 h-12 rounded-full border border-outline-variant flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error hover:border-error-container active:scale-95 transition-all shrink-0 md:opacity-0 group-hover:opacity-100"
                  >
                    <span className="material-symbols-outlined">delete</span>
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
