'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CabecalhoSecao } from '@/components/estudo/CabecalhoSecao';
import { Button } from '@/components/ui';
import { getCargoById, getConcursoById, getFaseById, getRegrasAprovacao, getDiscursivaConfig } from '@/lib/supabase/estudo';
import { aplicarImportacaoProva, getDisciplinasDoCargo } from '@/lib/supabase/estudo-importar-prova';
import { listarModelosAvaliacao, salvarModeloAvaliacao, aplicarModeloAvaliacao } from '@/lib/supabase/estudo-modelos-avaliacao';
import { UFS, MESES_ABREV, sugerirUf, sugerirNomeModelo, mesAnoDeData, rotuloMesAno, ordenarModelos } from '@/lib/estudo/modelosBanca';
import {
  parseMarkdownRegrasProva, casarDisciplinasDaRegra,
  type RegrasProvaImportadas, type DisciplinaParaCasar,
} from '@/lib/estudo/parseMarkdownRegrasProva';
import { FORMATO_QUESTOES_LABEL, FORMULA_NOTA_FINAL_LABEL, type Cargo, type Concurso, type Fase, type ModeloAvaliacao, type ModalidadeDiscursiva, type EfeitoLinhasFora } from '@/types/estudo';

const MODELO = `# Prova
Formato: Múltipla escolha A a D
Fórmula da nota final: PF = PO + PD
Mínimo da objetiva: 50%
Nota mínima geral: 60
Questão anulada conta para todos: sim
Desempate:
- maior idade (Estatuto da Pessoa Idosa)
- maior nota na prova objetiva

## Língua Portuguesa
Disciplinas: Língua Portuguesa
Questões: 8
Pontos por acerto: 2,0
Desconto por erro: 0
Peso: 1
Mínimo: 50%
Observação: texto livre

## Conhecimentos Específicos
Questões: 20
Pontos por acerto: 2,5

# Discursiva
Modalidade: estudo de caso
Quantidade de textos: 1
Nota máxima: 30
Nota mínima: 50%
Linhas: 20 a 40
Linhas fora do limite: desconsideradas
Critérios:
- Domínio do conhecimento técnico — 24 pontos
- Interpretação e expressão escrita — 6 pontos
Nota zero se:
- não observar as orientações do caderno
- quantidade de linhas inferior ao mínimo
Barreira: corrigidas só as dos aprovados na objetiva até 3x o número de vagas
Duração: 4h30
Tempo compartilhado com a objetiva: sim
Manuscrita: sim
Instrumento: caneta esferográfica de tinta preta, corpo transparente
Rascunho conta: não
Peso na nota final: PD vale 2x
Eixos:
- Gestão pública e governança
- Ética no serviço público
Estrutura: introdução, desenvolvimento, conclusão
Item: Estudo de caso — Gestão de TI
Disciplinas cobradas:
- Governança de TI
- Segurança da Informação
Orientação do item: resolver o caso apresentado com fundamentação técnica
Orientações da banca:
- Título: opcional e não conta como linha
- Não usar recuo de parágrafo
Regras adicionais:
- Texto em prosa, sem tópicos
Orientações de estrutura:
- Introdução: contextualizar o caso e apresentar a tese
Repertório:
- Lei Geral de Proteção de Dados (Lei nº 13.709/2018)`;

function montarPrompt(cargoNome: string): string {
  return `Você vai converter as regras de um edital de concurso (PDF anexo) em Markdown, num formato EXATO que um sistema vai ler automaticamente.

CARGO: "${cargoNome}". Use SOMENTE as regras que valem para esse cargo. Se o edital tiver tabelas diferentes por cargo, pegue só a desse cargo.

REGRAS IMPORTANTES:
- NÃO invente nada. Se uma informação não estiver no edital, simplesmente OMITA a linha (não escreva "não informado").
- Responda só com o Markdown, sem comentários antes ou depois.
- Use exatamente os nomes de chave do modelo abaixo (com dois-pontos). Números com vírgula são aceitos (ex.: 2,5).
- Uma seção "## Nome" para CADA disciplina da prova objetiva (ou para cada BLOCO, quando o mínimo/peso do edital for por bloco — ex.: "## Conhecimentos Básicos"; nesse caso liste as disciplinas do bloco em "Disciplinas:").
- "Pontos por acerto" = valor de CADA questão daquela disciplina (no edital às vezes aparece como "peso" ou "valor da questão").
- "Peso" = peso da disciplina/bloco na média ponderada (só se o edital usar média ponderada; senão omita).
- "Mínimo" de cada disciplina: escreva com unidade — "50%", "4 acertos" ou "8 pontos". Omita se não houver mínimo por disciplina.
- "Desconto por erro": número de pontos perdidos por questão errada (ex.: estilo Cebraspe "1 errada anula 1 certa" → escreva "Desconto por erro: 1 errada anula 1 certa"). Omita se não houver.
- Formato aceito: "Certo/Errado", "Múltipla escolha A a E", "Múltipla escolha A a D" ou "Discursiva".
- Fórmula da nota final aceita: "média ponderada", "soma das regras", "PF = PO + PD", "média de PO e PD", ou com pesos, ex.: "PF = 1*PO + 2*PD".
- "Nota da objetiva": escreva "média ponderada das regras" quando o edital calcula a PO como média ponderada das provas/blocos (ex.: FCC — Conhecimentos Gerais e Específicos valem 0 a 10 cada, PO = (1×CG + 2×CE)/3). Nesse caso, em cada regra use "Pontos por acerto" = 10 ÷ nº de questões e "Peso" = peso do bloco. Omita se a PO for a soma simples dos pontos.
- "Mínimo da objetiva" é o mínimo GLOBAL da prova objetiva (ex.: "50%" ou "50 pontos").
- Desempate: liste os critérios na ordem do edital, um por linha começando com "- ".
- Se houver prova discursiva/redação, inclua a seção "# Discursiva". Modalidade aceita: redação, questão discursiva, caso concreto, peça, estudo de caso. "Linhas fora do limite" aceita: desconsideradas, zera, desconta, sem efeito.
- Critérios da discursiva: um por linha, "- Nome do critério — N pontos".
- "Nota zero se": um motivo por linha, como está no edital.
- "Eixos" = os assuntos/eixos temáticos que o edital diz que a redação/discursiva vai cobrar (um por linha, "- "). Se o edital disser apenas que o tema é de interesse geral/atualidades, escreva "Eixos: tema de interesse geral". Se o edital não disser nada, omita.
- "Estrutura": partes que o edital exige no texto (ex.: "introdução, desenvolvimento, conclusão"). Omita se não houver.
- "Disciplinas cobradas": disciplinas do conteúdo programático que a discursiva cobra (um por linha). "Orientação do item": o que o edital manda o candidato fazer nesse item. "Item": nome do item, se o edital der um (opcional).
- "Orientações da banca", "Regras adicionais", "Orientações de estrutura" e "Repertório": um por linha, no formato "- Título: conteúdo" (ou só o texto). Use para instruções do edital/caderno sobre a redação que não cabem nas outras chaves (título, recuo, letra, prosa, legislação de referência etc.).
- "Manuscrita", "Rascunho conta" e "Tempo compartilhado com a objetiva": responda "sim" ou "não". "Instrumento": caneta/cor exigida. "Peso na nota final": como a nota da discursiva entra na nota final, em texto.

MODELO:

${MODELO}`;
}

const MODALIDADE_LABEL: Record<ModalidadeDiscursiva, string> = {
  redacao: 'Redação', questao_discursiva: 'Questão discursiva', caso_concreto: 'Caso concreto', peca: 'Peça', estudo_caso: 'Estudo de caso',
};
const EFEITO_LINHAS_LABEL: Record<EfeitoLinhasFora, string> = {
  zera: 'Zera a prova', desconta: 'Desconta pontos', sem_efeito: 'Excedentes desconsideradas / sem efeito', nao_informado: 'Não informado',
};

function fmt(n: number | null | undefined): string {
  if (n == null) return '—';
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

const campo = 'bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 focus:border-secondary focus:outline-none text-sm';
const cartao = 'bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_-4px_rgba(134,78,90,0.15)] border border-surface-variant p-6 md:p-8 flex flex-col gap-4';

type Etapa = 'entrada' | 'previa';

/** Importar Regras da Prova (Markdown) — pedido em
 *  02/out/2026: o edital vem em PDF, ele converte por fora no Gemini
 *  (com o prompt pronto desta tela), cola aqui e a fase inteira é
 *  preenchida — formato das questões, fórmula da nota final, mínimos,
 *  desempate, regras por disciplina/bloco e a discursiva (config,
 *  critérios e motivos de nota zero). Mesmo padrão das importações de
 *  Conteúdo e Cronograma: colar/enviar MD → prévia → confirmar. */
export default function ImportarRegrasProvaPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const router = useRouter();
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [fase, setFase] = useState<Fase | null>(null);
  const [disciplinas, setDisciplinas] = useState<DisciplinaParaCasar[]>([]);
  const [regrasAtuais, setRegrasAtuais] = useState(0);
  const [temDiscursiva, setTemDiscursiva] = useState(false);
  const [loading, setLoading] = useState(true);

  const [etapa, setEtapa] = useState<Etapa>('entrada');
  const [markdown, setMarkdown] = useState('');
  const [mostrarPrompt, setMostrarPrompt] = useState(false);
  const [mostrarModelo, setMostrarModelo] = useState(false);
  const [copiado, setCopiado] = useState<'prompt' | 'modelo' | null>(null);
  const [parsed, setParsed] = useState<RegrasProvaImportadas | null>(null);
  const [modoRegras, setModoRegras] = useState<'substituir' | 'adicionar'>('substituir');
  const [criarFaltantes, setCriarFaltantes] = useState(true);
  const [importando, setImportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Histórico da banca (02/out/2026): registra essas regras como modelo
  // da banca (certame/UF/mês/ano) e aplica a partir dele.
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [modelosBanca, setModelosBanca] = useState<ModeloAvaliacao[]>([]);
  const [modeloCarregado, setModeloCarregado] = useState<ModeloAvaliacao | null>(null);
  const [registrar, setRegistrar] = useState(true);
  const [meta, setMeta] = useState({ banca: '', nome: '', orgao: '', certame: '', cargo_referencia: '', uf: '', mes: '', ano: '' });

  useEffect(() => {
    (async () => {
      const [cg, f, discs, regras, disc] = await Promise.all([
        getCargoById(params.cargoId), getFaseById(params.faseId), getDisciplinasDoCargo(params.cargoId),
        getRegrasAprovacao(params.faseId), getDiscursivaConfig(params.faseId),
      ]);
      setCargo(cg);
      setFase(f);
      setDisciplinas(discs.map((d) => ({ id: d.id, texto: d.texto, grupo: d.grupo ?? null })));
      setRegrasAtuais(regras.length);
      setTemDiscursiva(!!disc);
      setModoRegras(regras.length > 0 ? 'substituir' : 'adicionar');
      const cc = cg ? await getConcursoById(cg.concurso_id) : null;
      setConcurso(cc);
      const { mes, ano } = mesAnoDeData(cc?.data_publicacao_edital);
      const uf = sugerirUf(cc?.nome, cc?.orgao);
      setMeta({
        banca: cc?.banca || '',
        nome: sugerirNomeModelo(cc?.orgao || cc?.nome || '', ano, cg?.nome_cargo),
        orgao: cc?.orgao || '',
        certame: cc?.nome || '',
        cargo_referencia: cg?.nome_cargo || '',
        uf,
        mes: mes ? String(mes) : '',
        ano: ano ? String(ano) : '',
      });
      if (cc?.banca) setModelosBanca(ordenarModelos(await listarModelosAvaliacao(cc.banca), uf || null));
      setLoading(false);
    })();
  }, [params.cargoId, params.faseId]);

  const prompt = useMemo(() => montarPrompt(cargo?.nome_cargo || 'informe o cargo'), [cargo]);

  const casamentos = useMemo(() => (parsed ? parsed.regras.map((r) => casarDisciplinasDaRegra(r, disciplinas)) : []), [parsed, disciplinas]);
  const totais = useMemo(() => {
    if (!parsed) return { questoes: 0, pontos: 0 };
    return {
      questoes: parsed.regras.reduce((s, r) => s + (r.questoes || 0), 0),
      pontos: Math.round(parsed.regras.reduce((s, r) => s + (r.total_pontos || 0), 0) * 1000) / 1000,
    };
  }, [parsed]);
  const faltantes = casamentos.flatMap((c) => c.faltantes);

  async function copiar(texto: string, qual: 'prompt' | 'modelo') {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(qual);
      setTimeout(() => setCopiado(null), 2000);
    } catch {
      setErro('Não consegui copiar automaticamente — selecione o texto e copie manualmente.');
    }
  }

  function handleArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    const leitor = new FileReader();
    leitor.onload = () => setMarkdown(String(leitor.result || ''));
    leitor.readAsText(arquivo, 'utf-8');
    e.target.value = '';
  }

  function handlePrever() {
    const r = parseMarkdownRegrasProva(markdown);
    const reconheceuAlgo = r.regras.length > 0 || r.discursiva || r.prova.formato_questoes || r.prova.formula_nota_final || r.prova.criterios_desempate.length > 0;
    if (!reconheceuAlgo) {
      setErro('Não reconheci nada nesse texto. Confere se segue o modelo (# Prova, ## Disciplina, # Discursiva).');
      return;
    }
    setErro(null);
    setParsed(r);
    setEtapa('previa');
  }

  function usarModelo(m: ModeloAvaliacao) {
    setMarkdown(m.markdown);
    setModeloCarregado(m);
    // Aplicar o modelo como está não cria outro registro; se o MD for
    // ajustado, dá pra marcar "Registrar" e salvar como modelo novo.
    setRegistrar(false);
    setErro(null);
  }

  const modeloIntacto = !!modeloCarregado && modeloCarregado.markdown === markdown;

  async function handleConfirmar() {
    if (!parsed) return;
    const opcoes = { modoRegras, criarDisciplinasFaltantes: criarFaltantes };
    if (registrar && (!meta.banca.trim() || !meta.nome.trim())) {
      setErro('Para registrar no histórico da banca, preencha a Banca e o Nome do modelo (ou desmarque a opção).');
      return;
    }
    setImportando(true);
    setErro(null);
    try {
      if (registrar) {
        const num = (v: string) => (v.trim() ? Number(v) : null);
        const modelo = await salvarModeloAvaliacao({
          banca: meta.banca.trim(),
          nome: meta.nome.trim(),
          orgao: meta.orgao.trim() || null,
          certame: meta.certame.trim() || null,
          cargo_referencia: meta.cargo_referencia.trim() || null,
          uf: meta.uf || null,
          mes: num(meta.mes),
          ano: num(meta.ano),
          markdown,
          concurso_origem_id: concurso?.id ?? null,
        });
        if (!modelo) throw new Error('Modelo não foi gravado.');
        await aplicarModeloAvaliacao(modelo.id, params.faseId, params.cargoId, opcoes);
      } else if (modeloIntacto && modeloCarregado) {
        await aplicarModeloAvaliacao(modeloCarregado.id, params.faseId, params.cargoId, opcoes);
      } else {
        await aplicarImportacaoProva(params.faseId, params.cargoId, parsed, opcoes);
      }
      router.push(`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/prova`);
    } catch (error) {
      console.error('Erro importando regras da prova:', error);
      setErro('Não deu pra importar agora. Tenta de novo em instantes — se o erro continuar, parte das regras pode já ter sido gravada; confira na tela da prova.');
      setImportando(false);
    }
  }

  if (loading) {
    return <div className="pt-6 pb-8"><div className="rounded-3xl bg-surface-container-high animate-pulse-soft" style={{ height: 300 }} /></div>;
  }

  const voltarHref = `/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/prova`;
  const p = parsed?.prova;
  const d = parsed?.discursiva;

  return (
    <div className="pt-4 pb-10 max-w-3xl mx-auto px-4">
      <Link href={voltarHref} className="text-primary text-sm font-bold flex items-center gap-1 mb-3">
        <span className="material-symbols-outlined text-lg">arrow_back</span> Voltar à prova
      </Link>
      <CabecalhoSecao icon="upload_file" rotulo="PROVA" titulo="Importar Regras da Prova" colorKey="secondary-light" />
      <p className="text-on-surface-variant text-sm mt-0.5 mb-6">
        {cargo?.nome_cargo ? <><strong>{cargo.nome_cargo}</strong>{fase ? ` · ${fase.tipo_fase.replace(/_/g, ' ')}` : ''}. </> : null}
        Converte o edital (PDF) em Markdown no Gemini com o prompt abaixo, cola aqui e a prova inteira é preenchida: formato, fórmula da nota
        final, mínimos, desempate, regras por disciplina/bloco e a discursiva.
      </p>

      {etapa === 'entrada' && (
        <div className="flex flex-col gap-5">
          {/* Modelos já registrados da banca (02/out/2026) */}
          {concurso?.banca && (
            <section className={cartao}>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary">history_edu</span>
                  <h2 className="font-headline font-bold">Usar modelo já registrado da banca {concurso.banca}</h2>
                </div>
                <Link href={`/estudo/modelos-avaliacao?banca=${encodeURIComponent(concurso.banca)}`} className="text-primary text-sm font-bold">Ver todos</Link>
              </div>
              {modelosBanca.length === 0 ? (
                <p className="text-xs text-on-surface-variant">
                  Nenhum modelo dessa banca ainda. Ao importar abaixo, as regras ficam registradas no histórico da banca e da próxima vez é só escolher aqui.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {modelosBanca.map((m) => {
                    const mesmaUf = !!meta.uf && m.uf === meta.uf;
                    const ativo = modeloCarregado?.id === m.id;
                    return (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={() => usarModelo(m)}
                          className={`w-full text-left rounded-xl p-3 border transition-colors ${ativo ? 'border-primary bg-primary-container/30' : 'border-outline-variant/40 hover:bg-surface-container-low'}`}
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-on-surface">{m.nome}</span>
                            {m.uf && (
                              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${mesmaUf ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-container text-on-surface-variant'}`}>
                                {m.uf}{mesmaUf ? ' · mesma UF' : ''}
                              </span>
                            )}
                            {(m.mes || m.ano) && <span className="text-[11px] text-outline">{rotuloMesAno(m.mes, m.ano)}</span>}
                            {ativo && <span className="material-symbols-outlined text-primary text-base ml-auto">check_circle</span>}
                          </div>
                          {m.resumo && <p className="text-xs text-on-surface-variant mt-0.5">{m.resumo}</p>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {modeloCarregado && (
                <p className="text-xs text-on-surface-variant">
                  Markdown de <strong>{modeloCarregado.nome}</strong> carregado no campo abaixo — confira na prévia ou ajuste antes de aplicar.
                </p>
              )}
            </section>
          )}

          {/* Prompt para o Gemini */}
          <section className={cartao}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">auto_awesome</span>
                <h2 className="font-headline font-bold">1. Prompt para o Gemini</h2>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setMostrarPrompt((v) => !v)} className="text-primary text-sm font-bold">
                  {mostrarPrompt ? 'Esconder' : 'Ver'} prompt
                </button>
                <Button size="sm" variant="secondary" icon={copiado === 'prompt' ? 'check' : 'content_copy'} onClick={() => copiar(prompt, 'prompt')}>
                  {copiado === 'prompt' ? 'Copiado!' : 'Copiar'}
                </Button>
              </div>
            </div>
            <p className="text-xs text-on-surface-variant">
              Anexa o PDF do edital no Gemini, cola esse prompt e copia a resposta. O prompt já pede só as regras do cargo
              <strong> {cargo?.nome_cargo || ''}</strong> e proíbe inventar dados.
            </p>
            {mostrarPrompt && (
              <pre className="text-xs bg-surface-container-low p-3 rounded-lg overflow-x-auto whitespace-pre-wrap max-h-80 overflow-y-auto">{prompt}</pre>
            )}
          </section>

          {/* Entrada */}
          <section className={cartao}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <label className="font-headline font-bold" htmlFor="md-regras">2. Markdown das regras</label>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setMostrarModelo((v) => !v)} className="text-primary text-sm font-bold">
                  {mostrarModelo ? 'Esconder' : 'Ver'} formato esperado
                </button>
                <label className="text-primary text-sm font-bold cursor-pointer flex items-center gap-1">
                  <span className="material-symbols-outlined text-base">upload</span> Enviar .md
                  <input type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" className="hidden" onChange={handleArquivo} />
                </label>
              </div>
            </div>
            {mostrarModelo && (
              <div className="bg-surface-container-low rounded-lg p-4 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-xs text-on-surface-variant">
                    <strong># Prova</strong> traz a configuração geral; cada <strong>## seção</strong> é uma regra (disciplina ou bloco —
                    &quot;Disciplinas:&quot; aceita nome de bloco, ex. &quot;Conhecimentos Básicos&quot;, e casa todas as disciplinas
                    daquele grupo); <strong># Discursiva</strong> é opcional. Chaves com ou sem acento, números com vírgula, mínimos em
                    &quot;50%&quot;, &quot;4 acertos&quot; ou &quot;8 pontos&quot;. Linhas omitidas não alteram o que já está cadastrado.
                  </p>
                  <Button size="sm" variant="ghost" icon={copiado === 'modelo' ? 'check' : 'content_copy'} onClick={() => copiar(MODELO, 'modelo')}>
                    {copiado === 'modelo' ? 'Copiado!' : 'Copiar'}
                  </Button>
                </div>
                <pre className="text-xs bg-surface-container-lowest p-3 rounded-lg overflow-x-auto whitespace-pre-wrap">{MODELO}</pre>
              </div>
            )}
            {erro && <p className="text-error text-sm bg-error-container/40 rounded-lg p-3">{erro}</p>}
            <textarea
              id="md-regras"
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              className="w-full h-72 bg-surface-container-low border border-outline-variant rounded-lg p-4 focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none transition-colors resize-y font-mono text-sm"
              placeholder={MODELO}
            />
            <Button onClick={handlePrever} disabled={!markdown.trim()} className="self-start">
              Ver Prévia
            </Button>
          </section>
        </div>
      )}

      {etapa === 'previa' && parsed && p && (
        <section className={cartao}>
          <div>
            <h1 className="font-headline font-bold text-xl mb-1">Prévia da importação</h1>
            <p className="text-on-surface-variant text-sm">Confere se os números bateram com o edital antes de gravar.</p>
          </div>

          {parsed.avisos.length > 0 && (
            <div className="rounded-lg p-3 bg-tertiary-container/30 border border-tertiary-container flex flex-col gap-1">
              <p className="text-sm font-bold flex items-center gap-1.5"><span className="material-symbols-outlined text-tertiary text-lg">warning</span> Avisos</p>
              <ul className="text-xs text-on-surface-variant list-disc pl-5 flex flex-col gap-0.5">
                {parsed.avisos.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          )}

          {/* Configuração da prova */}
          <div className="bg-surface-container-low rounded-lg p-4 flex flex-col gap-2">
            <h2 className="font-bold text-sm flex items-center gap-1.5"><span className="material-symbols-outlined text-primary text-lg">tune</span> Configuração da prova</h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <div><dt className="text-outline">Formato</dt><dd className="font-bold">{p.formato_questoes ? FORMATO_QUESTOES_LABEL[p.formato_questoes] : '— (mantém o atual)'}</dd></div>
              <div>
                <dt className="text-outline">Fórmula da nota final</dt>
                <dd className="font-bold">
                  {p.formula_nota_final ? FORMULA_NOTA_FINAL_LABEL[p.formula_nota_final] : '— (mantém a atual)'}
                  {(p.peso_nota_objetiva != null || p.peso_nota_discursiva != null) && ` · pesos PO ${fmt(p.peso_nota_objetiva ?? 1)} / PD ${fmt(p.peso_nota_discursiva ?? 1)}`}
                </dd>
              </div>
              <div><dt className="text-outline">Mínimo da objetiva</dt><dd className="font-bold">{p.minimo_objetiva_valor != null ? `${fmt(p.minimo_objetiva_valor)}${p.minimo_objetiva_tipo === 'percentual' ? '%' : ' pontos'}` : '—'}</dd></div>
              <div><dt className="text-outline">Nota mínima geral</dt><dd className="font-bold">{fmt(p.nota_minima_geral)}</dd></div>
              <div><dt className="text-outline">Questão anulada conta para todos</dt><dd className="font-bold">{p.anulada_conta_acerto == null ? '—' : p.anulada_conta_acerto ? 'Sim' : 'Não'}</dd></div>
            </dl>
            {p.criterios_desempate.length > 0 && (
              <div className="text-xs">
                <p className="text-outline mb-0.5">Desempate (na ordem)</p>
                <ol className="list-decimal pl-5 flex flex-col gap-0.5">
                  {p.criterios_desempate.map((c, i) => <li key={i}>{c}</li>)}
                </ol>
              </div>
            )}
          </div>

          {/* Regras */}
          {parsed.regras.length > 0 && (
            <div className="flex flex-col gap-2">
              <h2 className="font-bold text-sm flex items-center gap-1.5"><span className="material-symbols-outlined text-secondary text-lg">rule</span> Regras de aprovação ({parsed.regras.length})</h2>
              <div className="overflow-x-auto rounded-lg border border-outline-variant/40">
                <table className="w-full text-xs">
                  <thead className="bg-surface-container-low text-on-surface-variant">
                    <tr>
                      <th className="text-left p-2">Regra</th>
                      <th className="text-right p-2">Questões</th>
                      <th className="text-right p-2">Pts/acerto</th>
                      <th className="text-right p-2">Total</th>
                      <th className="text-right p-2">Desconto</th>
                      <th className="text-right p-2">Peso</th>
                      <th className="text-left p-2">Mínimo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.regras.map((r, i) => {
                      const c = casamentos[i];
                      const minimo = r.minimo_percentual != null ? `${fmt(r.minimo_percentual)}%` : r.minimo_acertos != null ? `${fmt(r.minimo_acertos)} acertos` : r.minimo_pontos != null ? `${fmt(r.minimo_pontos)} pts` : '—';
                      return (
                        <tr key={i} className="border-t border-outline-variant/30 align-top">
                          <td className="p-2">
                            <p className="font-bold">{r.nome}</p>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {c.alvos.map((a, j) => a.disciplinas.length > 0 ? (
                                a.disciplinas.map((dsc) => (
                                  <span key={`${j}-${dsc.id}`} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-secondary-container/50 text-on-secondary-container text-[11px]" title={a.via === 'bloco' ? `pelo bloco "${a.alvo}"` : a.via === 'parcial' ? `nome parecido com "${a.alvo}"` : undefined}>
                                    <span className="material-symbols-outlined text-[13px]">check</span>{dsc.texto}{a.via === 'parcial' ? ' ≈' : ''}
                                  </span>
                                ))
                              ) : (
                                <span key={j} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-tertiary-container/50 text-on-tertiary-container text-[11px]">
                                  <span className="material-symbols-outlined text-[13px]">warning</span>{a.alvo} — {criarFaltantes ? 'será criada' : 'não encontrada'}
                                </span>
                              ))}
                            </div>
                            {r.observacao && <p className="text-on-surface-variant mt-1 whitespace-pre-wrap">{r.observacao}</p>}
                          </td>
                          <td className="p-2 text-right">{fmt(r.questoes)}</td>
                          <td className="p-2 text-right">{fmt(r.pontos_por_acerto)}</td>
                          <td className="p-2 text-right font-bold">{fmt(r.total_pontos)}</td>
                          <td className="p-2 text-right">{fmt(r.desconto_por_erro ?? 0)}</td>
                          <td className="p-2 text-right">{fmt(r.peso ?? 1)}</td>
                          <td className="p-2">{minimo}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-surface-container-low font-bold">
                    <tr className="border-t border-outline-variant/40">
                      <td className="p-2">Soma</td>
                      <td className="p-2 text-right">{totais.questoes}</td>
                      <td className="p-2" />
                      <td className="p-2 text-right text-secondary">{fmt(totais.pontos)} pts</td>
                      <td className="p-2" colSpan={3} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Discursiva */}
          {d && (
            <div className="bg-surface-container-low rounded-lg p-4 flex flex-col gap-2">
              <h2 className="font-bold text-sm flex items-center gap-1.5"><span className="material-symbols-outlined text-tertiary text-lg">edit_note</span> Discursiva</h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                <div><dt className="text-outline">Modalidade</dt><dd className="font-bold">{d.modalidade ? MODALIDADE_LABEL[d.modalidade] : '—'}{d.quantidade_textos != null ? ` · ${d.quantidade_textos} texto(s)` : ''}</dd></div>
                <div><dt className="text-outline">Nota</dt><dd className="font-bold">máx. {fmt(d.nota_maxima)} · mín. {d.nota_minima != null ? `${fmt(d.nota_minima)}${d.nota_minima_tipo === 'percentual' ? '%' : ' pts'}` : '—'}</dd></div>
                <div><dt className="text-outline">Linhas</dt><dd className="font-bold">{d.linhas_min != null || d.linhas_max != null ? `${fmt(d.linhas_min)} a ${fmt(d.linhas_max)}` : '—'}</dd></div>
                <div><dt className="text-outline">Linhas fora do limite</dt><dd className="font-bold">{d.efeito_linhas_fora ? EFEITO_LINHAS_LABEL[d.efeito_linhas_fora] : '—'}</dd></div>
                {d.duracao_minutos != null && <div><dt className="text-outline">Duração</dt><dd className="font-bold">{d.duracao_minutos} min</dd></div>}
                {d.barreira_texto && <div className="sm:col-span-2"><dt className="text-outline">Barreira</dt><dd className="font-bold whitespace-pre-wrap">{d.barreira_texto}</dd></div>}
                {d.estrutura.length > 0 && <div className="sm:col-span-2"><dt className="text-outline">Estrutura exigida</dt><dd className="font-bold">{d.estrutura.join(' · ')}</dd></div>}
                {(d.manuscrita != null || d.instrumento) && (
                  <div><dt className="text-outline">Manuscrita</dt><dd className="font-bold">{d.manuscrita == null ? '—' : d.manuscrita ? 'Sim' : 'Não'}{d.instrumento ? ` · ${d.instrumento}` : ''}</dd></div>
                )}
                {d.rascunho_conta != null && <div><dt className="text-outline">Rascunho conta</dt><dd className="font-bold">{d.rascunho_conta ? 'Sim' : 'Não'}</dd></div>}
                {d.tempo_compartilhado != null && <div><dt className="text-outline">Tempo compartilhado com a objetiva</dt><dd className="font-bold">{d.tempo_compartilhado ? 'Sim' : 'Não'}</dd></div>}
                {d.peso_nota_final_texto && <div><dt className="text-outline">Peso na nota final</dt><dd className="font-bold">{d.peso_nota_final_texto}</dd></div>}
              </dl>
              {d.eixos.length > 0 && (
                <div className="text-xs">
                  <p className="text-outline mb-0.5">Eixos do edital ({d.eixos.length}) — vão para o cronograma de temas da IA</p>
                  <div className="flex flex-wrap gap-1">
                    {d.eixos.map((e, i) => <span key={i} className="px-1.5 py-0.5 rounded-full bg-secondary-container/50 text-on-secondary-container text-[11px]">{e}</span>)}
                  </div>
                </div>
              )}
              {(d.disciplinas_cobradas.length > 0 || d.orientacao_item || d.titulo_item) && (
                <div className="text-xs">
                  <p className="text-outline mb-0.5">Item da discursiva{d.titulo_item ? `: ${d.titulo_item}` : ''}</p>
                  {d.disciplinas_cobradas.length > 0 && <p><span className="text-outline">Disciplinas cobradas:</span> <strong>{d.disciplinas_cobradas.join(', ')}</strong></p>}
                  {d.orientacao_item && <p className="whitespace-pre-wrap"><span className="text-outline">Orientação:</span> {d.orientacao_item}</p>}
                </div>
              )}
              {d.guia.length > 0 && (
                <div className="text-xs">
                  <p className="text-outline mb-0.5">
                    Guia da discursiva ({d.guia.length}):{' '}
                    {([['orientacao_banca', 'orientações da banca'], ['regra_adicional', 'regras adicionais'], ['estrutura', 'orientações de estrutura'], ['repertorio', 'repertório']] as const)
                      .map(([tipo, rotulo]) => ({ rotulo, n: d.guia.filter((g) => g.tipo === tipo).length }))
                      .filter((x) => x.n > 0)
                      .map((x) => `${x.n} ${x.rotulo}`)
                      .join(' · ')}
                  </p>
                  <ul className="list-disc pl-5 flex flex-col gap-0.5">
                    {d.guia.map((g, i) => <li key={i}><strong>{g.titulo}</strong>{g.conteudo ? ` — ${g.conteudo}` : ''}</li>)}
                  </ul>
                </div>
              )}
              {d.criterios.length > 0 && (
                <div className="text-xs">
                  <p className="text-outline mb-0.5">Critérios de correção (soma {fmt(d.criterios.reduce((s, c) => s + (c.pontos || 0), 0))})</p>
                  <ul className="flex flex-col gap-0.5">
                    {d.criterios.map((c, i) => (
                      <li key={i} className="flex items-center justify-between gap-2">
                        <span>{c.nome} <span className="text-outline">({c.grupo === 'expressao' ? 'expressão' : 'conteúdo'})</span></span>
                        <span className="font-bold shrink-0">{c.pontos != null ? `${fmt(c.pontos)} pts` : 'sem peso'}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {d.zeradores.length > 0 && (
                <div className="text-xs">
                  <p className="text-outline mb-0.5">Nota zero se ({d.zeradores.length})</p>
                  <ul className="list-disc pl-5 flex flex-col gap-0.5">
                    {d.zeradores.map((z, i) => <li key={i}>{z.descricao}{z.efeito !== 'zera' ? ` (${z.efeito})` : ''}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Histórico da banca */}
          <div className="rounded-lg p-4 border border-outline-variant/40 flex flex-col gap-3">
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" className="mt-1" checked={registrar} onChange={(e) => setRegistrar(e.target.checked)} />
              <span className="text-sm">
                <strong>Registrar no histórico da banca</strong> — guarda essas regras como um modelo da banca (certame, UF, mês e ano)
                pra reaplicar em outros cargos e concursos sem refazer a importação.
                {modeloCarregado && !registrar && (
                  <span className="block text-xs text-on-surface-variant mt-0.5">
                    {modeloIntacto
                      ? <>Vai aplicar o modelo <strong>{modeloCarregado.nome}</strong> como está (sem criar outro registro).</>
                      : <>O Markdown foi alterado em relação a <strong>{modeloCarregado.nome}</strong> — marque para salvar como modelo novo.</>}
                  </span>
                )}
              </span>
            </label>
            {registrar && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">Banca *</span>
                  <input value={meta.banca} onChange={(e) => setMeta({ ...meta, banca: e.target.value })} className={campo} placeholder="Ex.: Cesgranrio" />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">Nome do modelo *</span>
                  <input value={meta.nome} onChange={(e) => setMeta({ ...meta, nome: e.target.value })} className={campo} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">Órgão</span>
                  <input value={meta.orgao} onChange={(e) => setMeta({ ...meta, orgao: e.target.value })} className={campo} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">Certame / edital</span>
                  <input value={meta.certame} onChange={(e) => setMeta({ ...meta, certame: e.target.value })} className={campo} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">Cargo de referência</span>
                  <input value={meta.cargo_referencia} onChange={(e) => setMeta({ ...meta, cargo_referencia: e.target.value })} className={campo} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">UF</span>
                  <select value={meta.uf} onChange={(e) => setMeta({ ...meta, uf: e.target.value })} className={campo}>
                    <option value="">— (nacional / não informado)</option>
                    {UFS.map((u) => <option key={u.sigla} value={u.sigla}>{u.sigla} — {u.nome}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">Mês</span>
                  <select value={meta.mes} onChange={(e) => setMeta({ ...meta, mes: e.target.value })} className={campo}>
                    <option value="">—</option>
                    {MESES_ABREV.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">Ano</span>
                  <input type="number" min={1990} max={2100} value={meta.ano} onChange={(e) => setMeta({ ...meta, ano: e.target.value })} className={campo} />
                </label>
              </div>
            )}
          </div>

          {/* Opções */}
          <div className="rounded-lg p-4 border border-outline-variant/40 flex flex-col gap-3">
            <p className="font-bold text-sm">Como gravar</p>
            <div className="flex flex-col gap-2 text-sm">
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="radio" name="modo" className="mt-1" checked={modoRegras === 'substituir'} onChange={() => setModoRegras('substituir')} />
                <span>
                  <strong>Substituir</strong> — apaga as {regrasAtuais} regra(s) atuais da fase
                  {d && temDiscursiva ? ' e os critérios/motivos de nota zero atuais da discursiva' : ''}
                  {d && d.guia.length > 0 ? ' (e o guia da discursiva)' : ''}
                  {d && d.eixos.length > 0 ? '; os eixos do edital substituem os atuais' : ''} e grava as do Markdown.
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="radio" name="modo" className="mt-1" checked={modoRegras === 'adicionar'} onChange={() => setModoRegras('adicionar')} />
                <span><strong>Adicionar</strong> — mantém o que já existe e acrescenta (critérios, motivos, eixos e orientações repetidos são ignorados).</span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer pt-2 border-t border-outline-variant/30">
                <input type="checkbox" className="mt-1" checked={criarFaltantes} onChange={(e) => setCriarFaltantes(e.target.checked)} />
                <span>
                  <strong>Criar disciplinas faltantes</strong> no conteúdo programático
                  {faltantes.length > 0 ? ` (${faltantes.length}: ${faltantes.join(', ')})` : ' (nenhuma faltando)'}. Sem isso, a regra é
                  gravada sem essas disciplinas vinculadas.
                </span>
              </label>
            </div>
          </div>

          {erro && <p className="text-error text-sm bg-error-container/40 rounded-lg p-3">{erro}</p>}
          <div className="flex items-center gap-3">
            <Button variant="ghost" onClick={() => setEtapa('entrada')} disabled={importando}>Voltar e editar</Button>
            <Button onClick={handleConfirmar} disabled={importando}>
              {importando ? 'Importando...' : 'Confirmar Importação'}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
