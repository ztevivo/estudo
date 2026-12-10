'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Toast } from '@/components/ui';
import { DicaEstudo } from '@/components/estudo/DicaEstudo';
import { TopicoPicker } from '@/components/estudo/TopicoPicker';
import {
  createQuestao, updateQuestao, setAlternativas, setTopicosDaQuestao,
  getConteudoProgramatico, getConteudoProgramaticoAvulso, montarArvoreConteudo,
  marcarQuestaoAnulada, reverterAnulacaoQuestao, registrarAlteracaoGabarito,
} from '@/lib/supabase/estudo';
import { FORMATO_QUESTOES_LABEL } from '@/types/estudo';
import type { ConteudoItemComFilhos, FormatoQuestoesFase, QuestaoCompleta, TipoQuestao } from '@/types/estudo';

import TextareaComImagem from './TextareaComImagem';
interface QuestaoFormProps {
  /** Todos opcionais — omitir os 3 cria uma questão AVULSA (banco de
   *  questões, sem vínculo com nenhuma prova). Pedido em
   *  30/ago/2026. */
  concursoId?: string;
  cargoId?: string;
  faseId?: string;
  questao?: QuestaoCompleta;
  onSalvo?: () => void;
  /** Formato da prova inteira, definido na fase (02/out/2026). Questão
   *  NOVA já nasce nesse formato; cada questão ainda pode mudar. */
  formatoPadrao?: FormatoQuestoesFase | null;
}

type AlternativaEdicao = { letra: string; texto: string; correta: boolean };

const TIPO_OPTIONS: { value: TipoQuestao; label: string }[] = [
  { value: 'multipla_escolha', label: 'Múltipla Escolha' },
  { value: 'certo_errado', label: 'Certo/Errado' },
  { value: 'discursiva', label: 'Discursiva' },
];

function letraParaIndice(i: number) {
  return String.fromCharCode(65 + i); // A, B, C...
}

const ALTERNATIVAS_CE: AlternativaEdicao[] = [{ letra: 'C', texto: 'Certo', correta: false }, { letra: 'E', texto: 'Errado', correta: false }];

function alternativasVazias(qtd: number): AlternativaEdicao[] {
  return Array.from({ length: qtd }, (_, i) => ({ letra: letraParaIndice(i), texto: '', correta: false }));
}

function tipoDoFormato(formato: FormatoQuestoesFase | null | undefined): TipoQuestao | null {
  if (formato === 'certo_errado') return 'certo_errado';
  if (formato === 'discursiva') return 'discursiva';
  if (formato === 'multipla_a_e' || formato === 'multipla_a_d') return 'multipla_escolha';
  return null;
}

export function QuestaoForm({ concursoId, cargoId, faseId, questao, onSalvo, formatoPadrao }: QuestaoFormProps) {
  const router = useRouter();
  const isEdit = !!questao;

  const [numeroNaProva, setNumeroNaProva] = useState(questao?.numero_na_prova?.toString() || '');
  // Quantas alternativas uma múltipla escolha nova ganha: A–E → 5,
  // qualquer outro caso (A–D ou sem formato) → 4, como antes.
  const qtdAlternativasPadrao = formatoPadrao === 'multipla_a_e' ? 5 : 4;
  const [tipo, setTipo] = useState<TipoQuestao>(questao?.tipo || tipoDoFormato(formatoPadrao) || 'multipla_escolha');
  const [textoApoio, setTextoApoio] = useState(questao?.texto_apoio || '');
  const [enunciado, setEnunciado] = useState(questao?.enunciado || '');
  const [gabaritoComentado, setGabaritoComentado] = useState(questao?.gabarito_comentado || '');
  const [gerandoIA, setGerandoIA] = useState(false);
  const [erroIA, setErroIA] = useState<string | null>(null);
  const [topicoIds, setTopicoIds] = useState<string[]>(questao?.topicoIds || []);
  const [sugerindoTopico, setSugerindoTopico] = useState(false);
  const [erroSugestaoTopico, setErroSugestaoTopico] = useState<string | null>(null);
  const [avisoNovoTopicoForaDoEdital, setAvisoNovoTopicoForaDoEdital] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(questao?.ativo ?? true);
  const [processandoAtivo, setProcessandoAtivo] = useState(false);

  const [alternativas, setAlternativasState] = useState<AlternativaEdicao[]>(() => {
    if (questao?.alternativas.length) {
      return questao.alternativas.map((a) => ({ letra: a.letra, texto: a.texto, correta: a.correta }));
    }
    const tipoInicial = questao?.tipo || tipoDoFormato(formatoPadrao) || 'multipla_escolha';
    if (tipoInicial === 'certo_errado') return ALTERNATIVAS_CE;
    // Em edição de questão existente, mantém o comportamento antigo (4).
    return alternativasVazias(questao ? 4 : qtdAlternativasPadrao);
  });

  const [buscaTopico, setBuscaTopico] = useState('');
  const [arvoreConteudo, setArvoreConteudo] = useState<ConteudoItemComFilhos[]>([]);
  const [loading, setLoading] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Anulação / histórico (só em edição)
  const [processandoAnulacao, setProcessandoAnulacao] = useState(false);
  const [alterandoGabarito, setAlterandoGabarito] = useState(false);
  const [gabaritoAnteriorForm, setGabaritoAnteriorForm] = useState('');
  const [gabaritoNovoForm, setGabaritoNovoForm] = useState('');
  const [observacaoGabarito, setObservacaoGabarito] = useState('');
  const [salvandoAlteracaoGabarito, setSalvandoAlteracaoGabarito] = useState(false);

  useEffect(() => {
    const buscar = cargoId ? getConteudoProgramatico(cargoId) : getConteudoProgramaticoAvulso();
    buscar.then((itens) => setArvoreConteudo(montarArvoreConteudo(itens)));
  }, [cargoId]);

  function mudarTipo(novoTipo: TipoQuestao) {
    setTipo(novoTipo);
    if (novoTipo === 'certo_errado') {
      setAlternativasState(ALTERNATIVAS_CE);
    } else if (novoTipo === 'multipla_escolha' && tipo !== 'multipla_escolha') {
      setAlternativasState(alternativasVazias(qtdAlternativasPadrao));
    }
  }

  function alterarTextoAlternativa(idx: number, texto: string) {
    setAlternativasState((prev) => prev.map((a, i) => (i === idx ? { ...a, texto } : a)));
  }

  function marcarCorreta(idx: number) {
    setAlternativasState((prev) => prev.map((a, i) => ({ ...a, correta: i === idx })));
  }

  function adicionarAlternativa() {
    setAlternativasState((prev) => [...prev, { letra: letraParaIndice(prev.length), texto: '', correta: false }]);
  }

  function removerAlternativa(idx: number) {
    setAlternativasState((prev) =>
      prev.filter((_, i) => i !== idx).map((a, i) => ({ ...a, letra: letraParaIndice(i) }))
    );
  }

  function erro(msg: string) {
    setToastMsg(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  }

  async function handleGerarComIA() {
    if (!questao) return; // só disponível editando uma questão já salva (precisa de id, alternativas e tópicos já persistidos)
    setGerandoIA(true);
    setErroIA(null);
    try {
      const resp = await fetch('/api/estudo/gerar-gabarito-comentado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questaoId: questao.id }),
      });
      const resultado = await resp.json();
      if (!resultado.ok) {
        setErroIA(resultado.motivo || 'Não deu pra gerar agora.');
        return;
      }
      setGabaritoComentado(resultado.comentario);
    } catch (error) {
      console.error('Erro gerando gabarito comentado com IA:', error);
      setErroIA('Não deu pra conectar com a IA agora. Tenta de novo em instantes.');
    } finally {
      setGerandoIA(false);
    }
  }

  async function handleSugerirTopico() {
    if (!questao) return;
    setSugerindoTopico(true);
    setErroSugestaoTopico(null);
    setAvisoNovoTopicoForaDoEdital(null);
    try {
      const resp = await fetch('/api/estudo/sugerir-topico', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questaoId: questao.id, cargoId: cargoId || null }),
      });
      const resultado = await resp.json();
      if (!resultado.ok) {
        setErroSugestaoTopico(resultado.motivo || 'Não deu pra sugerir agora.');
        return;
      }
      if (!resultado.sugestao) {
        setErroSugestaoTopico(resultado.motivo || 'A IA não encontrou um tópico com confiança suficiente.');
        return;
      }
      // Corrigido em 17/set/2026: quando a IA cria um tópico NOVO
      // (nenhum já cadastrado bateu), a árvore local precisa recarregar
      // pra mostrar esse nó novo, e o usuário precisa ver um aviso bem
      // claro de que esse assunto não estava no edital original.
      if (resultado.sugestao.foraDoEdital) {
        const buscar = cargoId ? getConteudoProgramatico(cargoId) : getConteudoProgramaticoAvulso();
        const itens = await buscar;
        setArvoreConteudo(montarArvoreConteudo(itens));
        setAvisoNovoTopicoForaDoEdital(resultado.sugestao.caminho);
      }
      if (!topicoIds.includes(resultado.sugestao.topicoId)) {
        setTopicoIds((prev) => [...prev, resultado.sugestao.topicoId]);
      }
    } catch (error) {
      console.error('Erro sugerindo tópico com IA:', error);
      setErroSugestaoTopico('Não deu pra conectar com a IA agora. Tenta de novo em instantes.');
    } finally {
      setSugerindoTopico(false);
    }
  }

  async function handleSubmit() {
    if (!enunciado.trim()) {
      erro('Digite o enunciado da questão.');
      return;
    }
    if (tipo !== 'discursiva' && !alternativas.some((a) => a.correta)) {
      erro('Marque qual alternativa é a correta.');
      return;
    }

    setLoading(true);
    try {
      const input = {
        numero_na_prova: numeroNaProva ? parseInt(numeroNaProva, 10) : null,
        tipo,
        texto_apoio: textoApoio.trim() || null,
        enunciado: enunciado.trim(),
        gabarito_comentado: gabaritoComentado.trim() || null,
      };

      const salva = isEdit && questao ? await updateQuestao(questao.id, input) : await createQuestao({ fase_id: faseId || null, ...input });

      if (tipo === 'discursiva') {
        await setAlternativas(salva.id, []);
      } else {
        await setAlternativas(
          salva.id,
          alternativas.filter((a) => a.texto.trim()).map((a) => ({ letra: a.letra, texto: a.texto.trim(), correta: a.correta }))
        );
      }
      // Corrigido em 16/set/2026: questões avulsas TAMBÉM podem ter
      // tópicos agora (árvore avulsa/reaproveitável do usuário) — não
      // faz mais sentido bloquear o salvamento só pra quem tem cargo.
      await setTopicosDaQuestao(salva.id, topicoIds);

      if (onSalvo) {
        onSalvo();
      } else if (concursoId && cargoId && faseId) {
        router.push(`/estudo/${concursoId}/cargos/${cargoId}/fases/${faseId}/questoes`);
        router.refresh();
      } else {
        router.push('/estudo/questoes');
        router.refresh();
      }
    } catch (err) {
      console.error('Erro ao salvar questão:', err);
      erro('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setLoading(false);
    }
  }

  async function handleAlternarAtivo() {
    if (!questao) return;
    setProcessandoAtivo(true);
    try {
      const novoValor = !ativo;
      await updateQuestao(questao.id, { ativo: novoValor });
      setAtivo(novoValor);
    } catch (err) {
      console.error('Erro ao alternar ativo/inativo:', err);
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    } finally {
      setProcessandoAtivo(false);
    }
  }

  async function handleMarcarAnulada() {
    if (!questao) return;
    if (!confirm('Marcar essa questão como anulada? Fica registrado no histórico.')) return;
    setProcessandoAnulacao(true);
    try {
      await marcarQuestaoAnulada(questao.id);
      window.location.reload();
    } catch (err) {
      console.error('Erro ao marcar anulada:', err);
      alert('Não deu pra registrar agora. Tenta de novo em instantes.');
    } finally {
      setProcessandoAnulacao(false);
    }
  }

  async function handleReverterAnulacao() {
    if (!questao) return;
    setProcessandoAnulacao(true);
    try {
      await reverterAnulacaoQuestao(questao.id);
      window.location.reload();
    } catch (err) {
      console.error('Erro ao reverter anulação:', err);
      alert('Não deu pra reverter agora. Tenta de novo em instantes.');
    } finally {
      setProcessandoAnulacao(false);
    }
  }

  async function handleRegistrarAlteracaoGabarito() {
    if (!questao || !gabaritoNovoForm.trim()) return;
    setSalvandoAlteracaoGabarito(true);
    try {
      await registrarAlteracaoGabarito(questao.id, gabaritoAnteriorForm.trim(), gabaritoNovoForm.trim(), observacaoGabarito.trim() || undefined);
      setAlterandoGabarito(false);
      setGabaritoAnteriorForm('');
      setGabaritoNovoForm('');
      setObservacaoGabarito('');
      window.location.reload();
    } catch (err) {
      console.error('Erro ao registrar alteração de gabarito:', err);
      alert('Não deu pra registrar agora. Tenta de novo em instantes.');
    } finally {
      setSalvandoAlteracaoGabarito(false);
    }
  }

  function filtrarArvore(nos: ConteudoItemComFilhos[], termo: string): ConteudoItemComFilhos[] {
    if (!termo.trim()) return nos;
    const alvo = termo.trim().toLowerCase();
    return nos
      .map((no) => {
        const filhosFiltrados = filtrarArvore(no.filhos, termo);
        const bateAqui = no.texto.toLowerCase().includes(alvo);
        if (bateAqui || filhosFiltrados.length > 0) {
          return { ...no, filhos: filhosFiltrados };
        }
        return null;
      })
      .filter((no): no is ConteudoItemComFilhos => no !== null);
  }

  const arvoreFiltrada = filtrarArvore(arvoreConteudo, buscaTopico);

  const textareaClasse = 'w-full rounded-xl bg-surface-container-low border border-transparent focus:border-secondary focus:ring-1 focus:ring-secondary p-4 outline-none transition-all resize-y placeholder:text-outline';
  const inputClasse = 'w-full rounded-xl bg-surface-container-low border border-transparent focus:border-secondary focus:ring-1 focus:ring-secondary px-4 py-3 outline-none transition-all placeholder:text-outline';
  const labelClasse = 'block text-label-sm font-bold text-on-surface-variant mb-2 uppercase';

  return (
    <div className="pb-16">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h2 className="font-headline font-extrabold text-2xl">
            {isEdit ? 'Editar Questão' : 'Nova Questão'} {isEdit && questao && <span className="text-outline text-lg font-bold">(Q-{questao.numero_sequencial})</span>}
          </h2>
          <p className="text-on-surface-variant mt-1">Configure os detalhes, textos e opções de resposta.</p>
        </div>
        <div className="flex items-center gap-3 w-full md:w-auto">
          <button type="button" onClick={() => router.back()} className="flex-1 md:flex-none px-5 py-2.5 rounded-full text-sm text-primary bg-surface-container-low hover:bg-surface-variant transition-colors font-bold">
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="flex-1 md:flex-none px-5 py-2.5 rounded-full text-sm text-on-primary bg-primary hover:opacity-90 shadow-md shadow-primary/20 transition-all active:scale-95 font-bold disabled:opacity-60"
          >
            {loading ? 'Salvando...' : isEdit ? 'Salvar Alterações' : 'Salvar Questão'}
          </button>
        </div>
      </div>

      {!isEdit && (
        <DicaEstudo texto="Se a questão tiver um texto de apoio (contexto antes da pergunta), cole ele separado — várias questões podem compartilhar o mesmo texto." className="mb-6" />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Coluna principal */}
        <div className="lg:col-span-8 space-y-5">
          <section className="bg-surface-container-lowest rounded-2xl p-6 estudo-shadow">
            <h3 className="font-headline font-bold mb-5 flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">category</span> Tipo e Identificação
            </h3>
            <div className="flex flex-col sm:flex-row gap-4 mb-5">
              <div className="w-full sm:w-1/3">
                <label className={labelClasse}>Número na Prova</label>
                <input type="number" value={numeroNaProva} onChange={(e) => setNumeroNaProva(e.target.value)} placeholder="Ex: 42" className={inputClasse} />
              </div>
            </div>
            <label className={`${labelClasse} mb-3`}>Tipo de Questão</label>
            {formatoPadrao && (
              <p className="text-xs text-on-surface-variant mb-3 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm text-secondary">info</span>
                <span>
                  Formato da prova: <strong>{FORMATO_QUESTOES_LABEL[formatoPadrao]}</strong> (pode mudar só nesta questão)
                </span>
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              {TIPO_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => mudarTipo(opt.value)}
                  className={`px-5 py-2.5 rounded-full font-bold transition-all active:scale-95 ${
                    tipo === opt.value ? 'bg-primary-container text-on-primary-container shadow-sm' : 'bg-surface-container text-on-surface-variant hover:bg-surface-variant'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          <section className="bg-surface-container-lowest rounded-2xl p-6 estudo-shadow">
            <h3 className="font-headline font-bold mb-5 flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">edit_document</span> Textos da Questão
            </h3>
            <div className="space-y-5">
              <div>
                <label className={labelClasse}>Texto de Apoio (opcional)</label>
                <TextareaComImagem value={textoApoio} onChange={setTextoApoio} rows={4} placeholder="Insira o texto base para interpretação... (tabelas em Markdown e imagens são aceitas)" className={textareaClasse} descricaoPadrao="figura do texto de apoio" />
              </div>
              <div>
                <label className={labelClasse}>Enunciado *</label>
                <TextareaComImagem value={enunciado} onChange={setEnunciado} rows={4} placeholder="Digite a pergunta ou comando da questão..." className={textareaClasse} descricaoPadrao="figura do enunciado" />
              </div>
            </div>
          </section>

          <section className="bg-surface-container-lowest rounded-2xl p-6 estudo-shadow" style={{ minHeight: 240 }}>
            <h3 className="font-headline font-bold mb-5 flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">rule</span> Respostas
            </h3>

            {tipo === 'discursiva' ? (
              <p className="text-on-surface-variant text-sm">Questão discursiva não tem alternativas — use o campo de gabarito comentado abaixo pra descrever a resposta esperada.</p>
            ) : (
              <div className="space-y-4">
                <span className="text-label-sm text-on-surface-variant uppercase" style={{ letterSpacing: '0.04em' }}>Marque a correta</span>
                {alternativas.map((a, idx) => (
                  <div key={idx} className={`flex items-start gap-3 p-3 rounded-xl transition-colors group ${a.correta ? 'bg-primary-container/10 border border-primary-container/30' : 'hover:bg-surface-container-low'}`}>
                    <div className="flex flex-col items-center gap-2 pt-2">
                      <span className={`w-8 h-8 flex items-center justify-center rounded-full font-headline font-bold ${a.correta ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-variant text-on-surface-variant'}`}>{a.letra}</span>
                      <input type="radio" name="alternativa-correta" checked={a.correta} onChange={() => marcarCorreta(idx)} className="w-5 h-5 accent-primary" />
                    </div>
                    <div className="flex-grow">
                      <TextareaComImagem
                        value={a.texto}
                        onChange={(v) => alterarTextoAlternativa(idx, v)}
                        disabled={tipo === 'certo_errado'}
                        descricaoPadrao={`figura da alternativa ${a.letra}`}
                        rows={2}
                        placeholder={`Texto da alternativa ${a.letra}`}
                        className={`w-full rounded-lg bg-surface-container-lowest border ${a.correta ? 'border-primary-container' : 'border-outline-variant/50'} focus:border-secondary focus:ring-1 focus:ring-secondary p-3 outline-none transition-all resize-y disabled:opacity-70`}
                      />
                    </div>
                    {tipo === 'multipla_escolha' && alternativas.length > 2 && (
                      <button type="button" onClick={() => removerAlternativa(idx)} className="pt-3 text-outline hover:text-error transition-colors" aria-label="Remover">
                        <span className="material-symbols-outlined">delete</span>
                      </button>
                    )}
                  </div>
                ))}
                {tipo === 'multipla_escolha' && (
                  <button type="button" onClick={adicionarAlternativa} className="mt-2 flex items-center gap-2 text-primary font-bold hover:bg-primary-container/50 px-4 py-2 rounded-full transition-colors w-fit">
                    <span className="material-symbols-outlined">add</span> Adicionar Alternativa
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="bg-surface-container-lowest rounded-2xl p-6 estudo-shadow">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-5">
              <h3 className="font-headline font-bold flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">tips_and_updates</span>
                {tipo === 'discursiva' ? 'Resposta Esperada / Gabarito' : 'Gabarito Comentado'}
              </h3>
              {isEdit && questao && (
                <button
                  type="button"
                  onClick={handleGerarComIA}
                  disabled={gerandoIA}
                  className="px-4 py-2 rounded-full bg-primary-container/50 text-on-primary-container text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                >
                  {gerandoIA ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" /> Gerando...
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-sm">auto_awesome</span> Gerar com IA
                    </>
                  )}
                </button>
              )}
            </div>
            {erroIA && <p className="text-error text-xs bg-error-container/30 rounded-lg p-2 mb-3">{erroIA}</p>}
            {isEdit && questao && (
              <p className="text-xs text-on-surface-variant mb-3">A IA sugere um texto — revise e edite antes de salvar. Nada é gravado até você clicar em Salvar.</p>
            )}
            <TextareaComImagem
              value={gabaritoComentado}
              onChange={setGabaritoComentado}
              descricaoPadrao="figura do comentário"
              rows={5}
              placeholder={tipo === 'discursiva' ? 'O que a resposta ideal deveria conter, pra você comparar depois...' : 'Explicação detalhada para ajudar a entender a resposta correta...'}
              className={textareaClasse}
            />
          </section>

          {isEdit && questao && (
            <section className="bg-surface-container-lowest rounded-2xl p-6 estudo-shadow">
              <h3 className="font-headline font-bold mb-4">Anulação e Histórico</h3>
              <div className="flex flex-wrap gap-2 mb-4">
                {questao.situacao === 'vigente' ? (
                  <Button variant="secondary" size="sm" onClick={handleMarcarAnulada} isLoading={processandoAnulacao}>Marcar como anulada</Button>
                ) : (
                  <Button variant="secondary" size="sm" onClick={handleReverterAnulacao} isLoading={processandoAnulacao}>Reverter anulação</Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setAlterandoGabarito((v) => !v)}>Registrar alteração de gabarito</Button>
              </div>

              {alterandoGabarito && (
                <div className="space-y-3 mb-4 p-4 rounded-xl bg-surface-container-low">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input value={gabaritoAnteriorForm} onChange={(e) => setGabaritoAnteriorForm(e.target.value)} placeholder="Gabarito anterior (ex: C)" className={inputClasse} />
                    <input value={gabaritoNovoForm} onChange={(e) => setGabaritoNovoForm(e.target.value)} placeholder="Gabarito novo (ex: D)" className={inputClasse} />
                  </div>
                  <input value={observacaoGabarito} onChange={(e) => setObservacaoGabarito(e.target.value)} placeholder="Observação (opcional)" className={inputClasse} />
                  <Button size="sm" onClick={handleRegistrarAlteracaoGabarito} isLoading={salvandoAlteracaoGabarito}>Salvar</Button>
                </div>
              )}

              {questao.historico.length > 0 && (
                <div className="space-y-2">
                  {questao.historico.map((h) => (
                    <div key={h.id} className="text-sm border-l-2 border-outline-variant pl-3">
                      <p className="font-bold">{h.tipo_evento === 'anulada' ? 'Anulada' : 'Gabarito alterado'} — {h.data_evento}</p>
                      {h.tipo_evento === 'gabarito_alterado' && (
                        <p className="text-on-surface-variant">{h.gabarito_anterior} → {h.gabarito_novo}</p>
                      )}
                      {h.observacao && <p className="text-on-surface-variant">{h.observacao}</p>}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Sidebar */}
        <div className="lg:col-span-4 space-y-5">
          {isEdit && (
            <section className="bg-surface-container-lowest rounded-2xl p-6 estudo-shadow space-y-6">
              <h3 className="font-headline font-bold flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">settings_applications</span> Controle
              </h3>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold">Status da Questão</p>
                  <p className="text-label-sm text-on-surface-variant mt-0.5">{ativo ? 'Visível para treinos' : 'Fora dos treinos novos'}</p>
                </div>
                <button
                  type="button"
                  onClick={handleAlternarAtivo}
                  disabled={processandoAtivo}
                  className={`relative w-12 h-6 rounded-full transition-colors ${ativo ? 'bg-primary' : 'bg-outline-variant'}`}
                >
                  <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${ativo ? 'right-0.5' : 'left-0.5'}`} />
                </button>
              </div>
              <hr className="border-surface-variant/50" />
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold">Questão Anulada</p>
                  <p className="text-label-sm text-on-surface-variant mt-0.5">{questao?.situacao === 'anulada' ? 'Removida da pontuação' : 'Vigente'}</p>
                </div>
                <span className={`material-symbols-outlined ${questao?.situacao === 'anulada' ? 'text-error' : 'text-outline-variant'}`}>
                  {questao?.situacao === 'anulada' ? 'cancel' : 'check_circle'}
                </span>
              </div>
            </section>
          )}

          <section className="bg-surface-container-lowest rounded-2xl p-6 estudo-shadow sticky top-4">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
              <h3 className="font-headline font-bold flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">account_tree</span> Conteúdo Programático
              </h3>
              {isEdit && questao && (
                <button
                  type="button"
                  onClick={handleSugerirTopico}
                  disabled={sugerindoTopico}
                  className="px-4 py-2 rounded-full bg-primary-container/50 text-on-primary-container text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                >
                  {sugerindoTopico ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" /> Sugerindo...
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-sm">auto_awesome</span> Sugerir com IA
                    </>
                  )}
                </button>
              )}
            </div>
            {erroSugestaoTopico && <p className="text-error text-xs bg-error-container/30 rounded-lg p-2 mb-3">{erroSugestaoTopico}</p>}
            {avisoNovoTopicoForaDoEdital && (
              <p className="text-xs bg-tertiary-container/40 text-on-tertiary-container rounded-lg p-2 mb-3 flex items-start gap-1.5">
                <span className="material-symbols-outlined text-sm mt-0.5">warning</span>
                <span>
                  Nenhum tópico já cadastrado bateu com essa questão — a IA criou <strong>&quot;{avisoNovoTopicoForaDoEdital}&quot;</strong>, marcado como <strong>Fora do Edital</strong>. Revise se faz sentido antes de salvar.
                </span>
              </p>
            )}
            {arvoreConteudo.length > 0 ? (
              <>
                <p className="text-on-surface-variant text-sm mb-4">
                  {cargoId ? 'Vincule os tópicos cobrados.' : 'Vincule aos tópicos avulsos/reaproveitáveis que você já tem.'}
                </p>
                <div className="relative mb-3">
                  <span className="material-symbols-outlined absolute left-3 top-2.5 text-outline text-lg">search</span>
                  <input
                    value={buscaTopico}
                    onChange={(e) => setBuscaTopico(e.target.value)}
                    placeholder="Filtrar tópicos..."
                    className="w-full rounded-full bg-surface-container-low border border-transparent focus:border-secondary focus:ring-1 focus:ring-secondary pl-10 pr-4 py-2 outline-none transition-all text-sm"
                  />
                </div>
                <div className="max-h-96 overflow-y-auto pr-1">
                  <TopicoPicker arvore={arvoreFiltrada} selecionados={topicoIds} onChange={setTopicoIds} />
                </div>
              </>
            ) : cargoId ? (
              <p className="text-on-surface-variant text-sm">Esse cargo ainda não tem conteúdo programático cadastrado.</p>
            ) : (
              <p className="text-on-surface-variant text-sm">
                Você ainda não tem nenhum tópico avulso/reaproveitável cadastrado. Eles aparecem aqui depois que você incorpora uma questão do Acervo Compartilhado, ou pode usar o &quot;Sugerir com IA&quot; acima assim que tiver algum.
              </p>
            )}
          </section>
        </div>
      </div>

      {showToast && <Toast message="Ops!" subtitle={toastMsg} type="error" onClose={() => setShowToast(false)} />}
    </div>
  );
}
