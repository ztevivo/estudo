'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CabecalhoSecao } from '@/components/estudo/CabecalhoSecao';
import { supabase } from '@/lib/supabase/client';
import { getConcursos, getCargos, getFases } from '@/lib/supabase/estudo';
import type { Cargo, Concurso, Fase } from '@/types/estudo';

/** Importar prova (06/dez/2026, pedido do dono): caminho único para
 *  cadastrar as questões de uma prova específica a partir do Banco de
 *  Questões ou da lista de concursos — escolhe concurso › cargo › etapa
 *  da prova e cai na importação daquela etapa (Markdown, IA ou manual). */

const FORMATO_LABEL: Record<string, string> = {
  certo_errado: 'Certo ou errado',
  multipla_a_e: 'Múltipla escolha A a E',
  multipla_a_d: 'Múltipla escolha A a D',
  discursiva: 'Discursiva',
};

const campo = 'w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2.5 focus:border-secondary focus:outline-none text-sm';

/** Etapas com cara de prova primeiro (as que já têm formato de questão definido). */
function pareceProva(f: Fase): boolean {
  return !!f.formato_questoes || /prova|objetiva|discursiva|reda[cç][aã]o/i.test(f.tipo_fase || '');
}

function ImportarProvaConteudo() {
  const router = useRouter();
  const busca = useSearchParams();
  const [concursos, setConcursos] = useState<Concurso[]>([]);
  const [cargos, setCargos] = useState<Cargo[]>([]);
  const [fases, setFases] = useState<Fase[]>([]);
  const [qtdPorFase, setQtdPorFase] = useState<Record<string, number>>({});
  const [concursoId, setConcursoId] = useState(busca.get('concurso') || '');
  const [cargoId, setCargoId] = useState(busca.get('cargo') || '');
  const [faseId, setFaseId] = useState('');
  const [mostrarTodas, setMostrarTodas] = useState(false);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    getConcursos().then((c) => {
      setConcursos(c);
      setCarregando(false);
    });
  }, []);

  useEffect(() => {
    setCargos([]);
    setFases([]);
    if (!concursoId) return;
    getCargos(concursoId).then((c) => {
      setCargos(c);
      if (c.length === 1) setCargoId(c[0].id);
      else if (!c.some((x) => x.id === cargoId)) setCargoId('');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concursoId]);

  useEffect(() => {
    setFases([]);
    setFaseId('');
    setQtdPorFase({});
    if (!cargoId) return;
    getFases(cargoId).then(async (f) => {
      setFases(f);
      const provas = f.filter(pareceProva);
      if (provas.length === 1) setFaseId(provas[0].id);
      if (f.length) {
        const { data } = await supabase.from('estudo_questao').select('fase_id').in('fase_id', f.map((x) => x.id));
        const cont: Record<string, number> = {};
        (data || []).forEach((r: { fase_id: string }) => {
          cont[r.fase_id] = (cont[r.fase_id] || 0) + 1;
        });
        setQtdPorFase(cont);
      }
    });
  }, [cargoId]);

  const fasesVisiveis = useMemo(() => {
    const provas = fases.filter(pareceProva);
    return mostrarTodas || provas.length === 0 ? fases : provas;
  }, [fases, mostrarTodas]);

  const concurso = concursos.find((c) => c.id === concursoId);
  const fase = fases.find((f) => f.id === faseId);
  const base = concursoId && cargoId && faseId ? `/estudo/${concursoId}/cargos/${cargoId}/fases/${faseId}` : null;

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <div>
        <Link href="/estudo/questoes" className="text-primary text-sm font-bold flex items-center gap-1 mb-3">
          <span className="material-symbols-outlined text-base">arrow_back</span> Banco de Questões
        </Link>
        <CabecalhoSecao icon="upload_file" rotulo="ESTUDO" titulo="Importar prova" colorKey="secondary-light" />
        <p className="text-on-surface-variant text-sm mt-1">
          Escolha a prova (concurso, cargo e etapa) e cadastre as questões dela de uma vez: colando o Markdown, convertendo o PDF com IA ou
          uma a uma. Funciona para qualquer banca — múltipla escolha A–D ou A–E, certo/errado, discursiva, com tabelas, gráficos e imagens.
        </p>
      </div>

      <section className="bg-surface-container-lowest rounded-2xl p-5 estudo-shadow flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="font-bold text-sm">1. Concurso</span>
          <select value={concursoId} onChange={(e) => setConcursoId(e.target.value)} className={campo} disabled={carregando}>
            <option value="">{carregando ? 'Carregando...' : 'Selecione o concurso'}</option>
            {concursos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}{c.banca ? ` — ${c.banca}` : ''}
              </option>
            ))}
          </select>
          {!carregando && concursos.length === 0 && (
            <span className="text-xs text-on-surface-variant">
              Você ainda não tem concursos. Pegue um pronto no <Link href="/estudo/catalogo" className="font-bold underline">catálogo</Link> ou{' '}
              <Link href="/estudo/novo" className="font-bold underline">cadastre à mão</Link>.
            </span>
          )}
        </label>

        {concursoId && (
          <label className="flex flex-col gap-1.5">
            <span className="font-bold text-sm">2. Cargo</span>
            <select value={cargoId} onChange={(e) => setCargoId(e.target.value)} className={campo}>
              <option value="">{cargos.length ? 'Selecione o cargo' : 'Nenhum cargo cadastrado neste concurso'}</option>
              {cargos.map((c) => (
                <option key={c.id} value={c.id}>{c.nome_cargo}</option>
              ))}
            </select>
          </label>
        )}

        {cargoId && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-bold text-sm">3. Etapa da prova</span>
              {fases.some((f) => !pareceProva(f)) && fases.some(pareceProva) && (
                <button type="button" onClick={() => setMostrarTodas((v) => !v)} className="text-xs font-bold text-primary">
                  {mostrarTodas ? 'Mostrar só as provas' : 'Mostrar todas as etapas'}
                </button>
              )}
            </div>
            {fases.length === 0 ? (
              <p className="text-xs text-on-surface-variant">Este cargo ainda não tem etapas. Cadastre a etapa da prova na página do cargo.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {fasesVisiveis.map((f) => (
                  <label
                    key={f.id}
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${faseId === f.id ? 'border-secondary bg-secondary-container/30' : 'border-outline-variant/50 hover:bg-surface-container-low'}`}
                  >
                    <input type="radio" name="fase" checked={faseId === f.id} onChange={() => setFaseId(f.id)} className="mt-1 accent-secondary" />
                    <span className="flex flex-col">
                      <span className="font-semibold text-sm">{f.tipo_fase.replace(/_/g, ' ')}</span>
                      <span className="text-xs text-on-surface-variant">
                        {f.formato_questoes ? FORMATO_LABEL[f.formato_questoes] || f.formato_questoes : 'Formato das questões não definido'}
                        {' · '}
                        {qtdPorFase[f.id] ? `${qtdPorFase[f.id]} questões cadastradas` : 'nenhuma questão ainda'}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {base && (
        <section className="bg-surface-container-lowest rounded-2xl p-5 estudo-shadow flex flex-col gap-3">
          <h3 className="font-headline font-bold">Como você quer cadastrar?</h3>
          {fase && !fase.formato_questoes && (
            <p className="text-xs bg-amber-50 text-amber-900 rounded-lg p-2">
              Dica: defina o formato das questões dessa etapa (A–D, A–E, certo/errado…) na página da etapa — a importação usa isso para
              conferir o número de alternativas e montar o pedido à IA.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => router.push(`${base}/questoes/importar`)}
              className="text-left p-4 rounded-xl border border-secondary bg-secondary-container/30 hover:bg-secondary-container/50 transition-colors"
            >
              <span className="material-symbols-outlined text-secondary">upload_file</span>
              <p className="font-bold mt-1">Importar a prova inteira</p>
              <p className="text-xs text-on-surface-variant">Cole o Markdown ou envie o PDF para a IA converter. Revise na prévia antes de gravar.</p>
            </button>
            <Link
              href={`${base}/questoes`}
              className="text-left p-4 rounded-xl border border-outline-variant hover:bg-surface-container-low transition-colors"
            >
              <span className="material-symbols-outlined text-primary">edit_note</span>
              <p className="font-bold mt-1">Cadastrar uma a uma</p>
              <p className="text-xs text-on-surface-variant">Abre o banco de questões dessa prova, com o formulário que aceita imagens, tabelas e gabarito.</p>
            </Link>
          </div>
          {concurso && (
            <p className="text-xs text-outline">
              {concurso.nome} › {cargos.find((c) => c.id === cargoId)?.nome_cargo} › {fase?.tipo_fase}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

export default function ImportarProvaPage() {
  return (
    <Suspense fallback={<p className="text-on-surface-variant">Carregando...</p>}>
      <ImportarProvaConteudo />
    </Suspense>
  );
}
