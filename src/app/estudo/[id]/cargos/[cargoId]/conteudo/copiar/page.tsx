'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Card } from '@/components/ui';
import { CabecalhoSecao } from '@/components/estudo/CabecalhoSecao';
import { getCargoById, getConcursos, getCargos, copiarConteudoDeCargo, getDisciplinasReutilizaveis, copiarConteudoDeItemOrfao } from '@/lib/supabase/estudo';
import type { Cargo, Concurso, ConteudoItem } from '@/types/estudo';

export default function CopiarConteudoPage({ params }: { params: { id: string; cargoId: string } }) {
  const router = useRouter();
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concursos, setConcursos] = useState<Concurso[]>([]);
  const [concursoOrigemId, setConcursoOrigemId] = useState('');
  const [cargosOrigem, setCargosOrigem] = useState<Cargo[]>([]);
  const [cargoOrigemId, setCargoOrigemId] = useState('');
  const [loading, setLoading] = useState(true);
  const [copiando, setCopiando] = useState(false);
  const [feito, setFeito] = useState(false);
  const [modo, setModo] = useState<'concurso' | 'avulsa'>('concurso');
  const [disciplinasAvulsas, setDisciplinasAvulsas] = useState<ConteudoItem[]>([]);
  const [disciplinaAvulsaId, setDisciplinaAvulsaId] = useState('');

  useEffect(() => {
    async function load() {
      const [cg, cs, avulsas] = await Promise.all([getCargoById(params.cargoId), getConcursos(), getDisciplinasReutilizaveis()]);
      setCargo(cg);
      setConcursos(cs);
      setDisciplinasAvulsas(avulsas);
      setLoading(false);
    }
    load();
  }, [params.cargoId]);

  async function selecionarConcursoOrigem(id: string) {
    setConcursoOrigemId(id);
    setCargoOrigemId('');
    setCargosOrigem(id ? await getCargos(id) : []);
  }

  async function handleCopiar() {
    setCopiando(true);
    try {
      if (modo === 'avulsa') {
        if (!disciplinaAvulsaId) return;
        await copiarConteudoDeItemOrfao(disciplinaAvulsaId, params.cargoId);
      } else {
        if (!cargoOrigemId) return;
        await copiarConteudoDeCargo(cargoOrigemId, params.cargoId);
      }
      setFeito(true);
    } catch (err) {
      console.error('Erro ao copiar conteúdo programático:', err);
      alert('Não deu pra copiar agora. Tenta de novo em instantes.');
    } finally {
      setCopiando(false);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!cargo) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Cargo não encontrado</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}`)}>Voltar</Button>
      </div>
    );
  }

  return (
    <div className="pt-6 space-y-6">
      <div>
        <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/conteudo`} className="text-primary text-sm font-bold flex items-center gap-1 mb-1">
          <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao conteúdo programático
        </Link>
        <CabecalhoSecao icon="content_paste" rotulo="CONTEÚDO" titulo="Copiar de outro cargo" colorKey="secondary-light" />
        <p className="text-on-surface-variant text-sm mt-0.5">Puxa a árvore inteira do cargo escolhido pra dentro de {cargo.nome_cargo} — não apaga nem substitui nada que já existe, só adiciona.</p>
      </div>

      {feito ? (
        <Card>
          <p className="text-body-md text-center py-4">Conteúdo copiado! ✅</p>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/conteudo`}>
            <Button className="w-full">Ver conteúdo programático</Button>
          </Link>
        </Card>
      ) : (
        <Card>
          <div className="space-y-3">
            <div className="flex gap-1 p-1 rounded-full bg-surface-container-high w-fit">
              <button
                type="button"
                onClick={() => setModo('concurso')}
                className={`px-4 py-1.5 rounded-full font-bold text-sm transition-colors ${modo === 'concurso' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'}`}
              >
                De outro concurso
              </button>
              <button
                type="button"
                onClick={() => setModo('avulsa')}
                className={`px-4 py-1.5 rounded-full font-bold text-sm transition-colors ${modo === 'avulsa' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'}`}
              >
                Disciplina guardada ({disciplinasAvulsas.length})
              </button>
            </div>

            {modo === 'concurso' ? (
              <>
                <select
                  value={concursoOrigemId}
                  onChange={(e) => selecionarConcursoOrigem(e.target.value)}
                  className="w-full px-4 py-3 rounded-lg bg-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">Concurso de origem</option>
                  {concursos.map((c) => (
                    <option key={c.id} value={c.id}>{c.nome}</option>
                  ))}
                </select>
                <select
                  value={cargoOrigemId}
                  onChange={(e) => setCargoOrigemId(e.target.value)}
                  disabled={!concursoOrigemId}
                  className="w-full px-4 py-3 rounded-lg bg-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">Cargo de origem</option>
                  {cargosOrigem.map((cg) => (
                    <option key={cg.id} value={cg.id}>{cg.nome_cargo}</option>
                  ))}
                </select>
              </>
            ) : disciplinasAvulsas.length === 0 ? (
              <p className="text-on-surface-variant text-sm py-4 text-center">
                Nenhuma disciplina guardada ainda — elas aparecem aqui quando um concurso com conteúdo cadastrado é excluído.
              </p>
            ) : (
              <select
                value={disciplinaAvulsaId}
                onChange={(e) => setDisciplinaAvulsaId(e.target.value)}
                className="w-full px-4 py-3 rounded-lg bg-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">Disciplina guardada</option>
                {disciplinasAvulsas.map((d) => (
                  <option key={d.id} value={d.id}>{d.texto}</option>
                ))}
              </select>
            )}

            <Button
              className="w-full"
              onClick={handleCopiar}
              isLoading={copiando}
              disabled={modo === 'concurso' ? !cargoOrigemId : !disciplinaAvulsaId}
            >
              Copiar conteúdo
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
