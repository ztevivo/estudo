'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BadgeEstudo } from '@/components/estudo/BadgeEstudo';
import { supabase } from '@/lib/supabase/client';

import TextoQuestao from '@/components/estudo/TextoQuestao';
interface QuestaoCompartilhada {
  id: string;
  tipo: string;
  textoApoio: string | null;
  enunciado: string;
  gabaritoComentado: string | null;
  numeroSequencial: number;
  alternativas: { letra: string; texto: string; correta: boolean }[];
  topicos: string[];
}

const TIPO_LABEL: Record<string, string> = {
  multipla_escolha: 'Múltipla Escolha',
  certo_errado: 'Certo/Errado',
  discursiva: 'Discursiva',
};

/** Acervo Compartilhado — pedido em 16/set/2026: navegar
 *  questões que outros usuários deixaram disponíveis, e incorporar
 *  (copiar só o conteúdo) pro próprio banco, sem nenhum vínculo de
 *  volta pra questão original. */
export default function AcervoCompartilhadoPage() {
  const [questoes, setQuestoes] = useState<QuestaoCompartilhada[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [incorporando, setIncorporando] = useState<string | null>(null);
  const [incorporadas, setIncorporadas] = useState<Record<string, string>>({});
  const [gabaritosVisiveis, setGabaritosVisiveis] = useState<Set<string>>(new Set());

  const carregar = useCallback(async () => {
    setErro(null);
    const { data: sessao } = await supabase.auth.getSession();
    const token = sessao?.session?.access_token;
    if (!token) {
      setErro('Sessão inválida — tenta recarregar a página.');
      setLoading(false);
      return;
    }
    try {
      const resp = await fetch('/api/estudo/acervo-compartilhado', { headers: { Authorization: `Bearer ${token}` } });
      const resultado = await resp.json();
      if (!resultado.ok) {
        setErro(resultado.motivo || 'Não deu pra carregar o acervo agora.');
      } else {
        setQuestoes(resultado.questoes);
      }
    } catch {
      setErro('Não deu pra conectar agora. Tenta de novo em instantes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  function toggleGabarito(id: string) {
    setGabaritosVisiveis((prev) => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  async function handleIncorporar(questaoId: string) {
    setIncorporando(questaoId);
    try {
      const { data: sessao } = await supabase.auth.getSession();
      const token = sessao?.session?.access_token;
      const resp = await fetch('/api/estudo/acervo-compartilhado/incorporar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ questaoId }),
      });
      const resultado = await resp.json();
      if (!resultado.ok) {
        alert(resultado.motivo || 'Não deu pra incorporar agora.');
        return;
      }
      setIncorporadas((prev) => ({ ...prev, [questaoId]: resultado.questaoId }));
    } catch {
      alert('Não deu pra conectar agora. Tenta de novo em instantes.');
    } finally {
      setIncorporando(null);
    }
  }

  return (
    <div className="pb-16 space-y-6">
      <div>
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="font-headline font-extrabold text-2xl flex items-center gap-2">
            <span className="material-symbols-outlined text-primary">group</span> Acervo Compartilhado
          </h1>
          <Link href="/estudo/questoes" className="text-primary text-sm font-bold flex items-center gap-1 ml-auto">
            <span className="material-symbols-outlined text-base">arrow_back</span> Banco de Questões
          </Link>
        </div>
        <p className="text-on-surface-variant mt-1">
          Questões que outros usuários deixaram disponíveis. Incorporar copia só o conteúdo (enunciado, alternativas, gabarito, tópicos) — nunca prova, histórico ou dado pessoal de quem compartilhou.
        </p>
      </div>

      {loading ? (
        <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />
      ) : erro ? (
        <p className="text-error text-center py-12">{erro}</p>
      ) : questoes.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 bg-surface-container-low rounded-2xl border-2 border-dashed border-outline-variant space-y-3">
          <span className="material-symbols-outlined text-6xl text-outline">group_off</span>
          <p className="font-headline font-bold text-outline text-center px-6">Nenhuma questão compartilhada por outros usuários ainda.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {questoes.map((q) => {
            const jaIncorporada = incorporadas[q.id];
            return (
              <div key={q.id} className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/20 shadow-sm space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <BadgeEstudo variante="destaque">{TIPO_LABEL[q.tipo] || q.tipo}</BadgeEstudo>
                  {q.topicos.map((t, i) => (
                    <BadgeEstudo key={i} variante="info">{t}</BadgeEstudo>
                  ))}
                </div>
                {q.textoApoio && <TextoQuestao className="text-xs text-on-surface-variant bg-surface-container-low rounded-lg p-2" texto={q.textoApoio} />}
                <p className="text-sm">{q.enunciado}</p>
                {q.alternativas.length > 0 && (
                  <ul className="text-sm space-y-1 pl-1">
                    {q.alternativas.map((a) => (
                      <li key={a.letra} className={gabaritosVisiveis.has(q.id) && a.correta ? 'text-secondary font-bold' : 'text-on-surface-variant'}>
                        ({a.letra}) <TextoQuestao as="span" texto={a.texto} />
                      </li>
                    ))}
                  </ul>
                )}
                {q.alternativas.length > 0 && (
                  <button type="button" onClick={() => toggleGabarito(q.id)} className="text-xs font-bold text-primary flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm">{gabaritosVisiveis.has(q.id) ? 'visibility_off' : 'visibility'}</span>
                    {gabaritosVisiveis.has(q.id) ? 'Ocultar gabarito' : 'Ver gabarito'}
                  </button>
                )}
                <div className="pt-2 border-t border-outline-variant/20 flex items-center justify-end">
                  {jaIncorporada ? (
                    <Link href={`/estudo/questoes/${jaIncorporada}/editar`} className="text-sm font-bold text-secondary flex items-center gap-1">
                      <span className="material-symbols-outlined text-base">check_circle</span> Incorporada — abrir no seu banco
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleIncorporar(q.id)}
                      disabled={incorporando === q.id}
                      className="px-4 py-2 rounded-full bg-primary text-on-primary text-sm font-bold flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <span className="material-symbols-outlined text-base">download</span> {incorporando === q.id ? 'Incorporando...' : 'Incorporar pro meu banco'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
