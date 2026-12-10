import { supabase } from './client';
import { requireUserId } from './auth-helpers';
import { hojeISOLocal, somarDiasISO } from '@/lib/utils/format';
import type { QuestaoParseada } from '@/lib/estudo/parseMarkdownProva';
import { similaridadeTexto, classificarSimilaridade } from '@/lib/estudo/similaridadeTexto';
import {
  Concurso, CreateConcursoInput, UpdateConcursoInput,
  EditalVersao, CreateEditalVersaoInput,
  Cargo, CreateCargoInput, UpdateCargoInput,
  Fase, CreateFaseInput, UpdateFaseInput,
  FaseAnexo, TipoAnexoFase, FaseDisciplinaResultado,
  ChecklistItem, CreateChecklistItemInput, UpdateChecklistItemInput, StatusChecklistItem,
  CriterioAvaliacao, CreateCriterioAvaliacaoInput, UpdateCriterioAvaliacaoInput,
  RegistroCriterio, CreateRegistroCriterioInput, TafConfig, EtapaConfig, FicRegistro, SecaoFic, PsicoItem, PassoFase, ComprovanteFase, ComunicadoFase, RecursoFase, PenalidadeFase, SimuladoPratico, DisciplinaCurso, LembreteFase,
  TemaCotado, CreateTemaCotadoInput, PraticaTema, CreatePraticaTemaInput,
  CronogramaTemas, UpdateCronogramaTemasInput,
  CorrecaoIA, CorrecaoMentor, CreateCorrecaoMentorInput, AnaliseMentorIA,
  LocalProva, SalvarLocalProvaInput, AlertaConcurso, CreateAlertaConcursoInput,
  PlanoEstudo, PlanoMateria, PlanoFase, MaterialEstudo, CreateMaterialInput, SessaoEstudo, QuestoesResolvidasDia, RevisaoEstudo,
  DiscursivaConfig, SalvarDiscursivaConfigInput, ZeradorDiscursiva, CreateZeradorDiscursivaInput, GuiaDiscursiva, CreateGuiaDiscursivaInput, ItemDiscursiva, CreateItemDiscursivaInput,
  UpdatePraticaTemaInput, RedacaoModelo,
  CadernoCaligrafia, CreateCadernoCaligrafiaInput, PraticaCaligrafia, TextoBancoCaligrafia,
  CategoriaTitulo, CreateCategoriaTituloInput, DocumentoTitulo, CreateDocumentoTituloInput, UpdateDocumentoTituloInput,
  RegraAprovacao, CreateRegraAprovacaoInput, UpdateRegraAprovacaoInput, ResultadoRegraAprovacao, ResultadoNotaFase, FormulaNotaFinal,
  ConteudoItem, CreateConteudoItemInput, UpdateConteudoItemInput, ConteudoItemComFilhos,
  Questao, CreateQuestaoInput, UpdateQuestaoInput, QuestaoAlternativa, TipoQuestao,
  QuestaoGabaritoHistorico, QuestaoCompleta, QuestaoRespostaReal,
  Tentativa, CreateTentativaInput, TentativaResposta, TentativaPausa,
  EstatisticaTopico,
  Grupo, GrupoMembro, GrupoMembroComPerfil, RankingMembro, Duelo,
  ConteudoCompartilhamento, ConteudoCompartilhamentoComPerfil,
  ProximaProva, ResumoDashboardEstudo,
  QuestaoReporte, TipoReporteQuestao, StatusReporteQuestao,
} from '@/types/estudo';

// ============================================
// MÓDULO — acesso liberado?
// ============================================

export async function userHasEstudoModule(): Promise<boolean> {
  const { data, error } = await supabase.rpc('user_has_estudo_module');
  if (error) {
    console.error('Error checking estudo module access:', error);
    return false;
  }
  return !!data;
}

// ============================================
// CONCURSO
// ============================================

export async function getConcursos(): Promise<Concurso[]> {
  const { data, error } = await supabase
    .from('estudo_concurso')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching concursos:', error);
    return [];
  }
  return data || [];
}

export async function getConcursoById(id: string): Promise<Concurso | null> {
  const { data, error } = await supabase.from('estudo_concurso').select('*').eq('id', id).single();
  if (error) {
    console.error('Error fetching concurso:', error);
    return null;
  }
  return data;
}

export async function createConcurso(input: CreateConcursoInput): Promise<Concurso> {
  const user_id = await requireUserId();
  const id = crypto.randomUUID();

  // Sem `.select()` de propósito — mesmo motivo do createCarteira em
  // investimentos.ts: INSERT ... RETURNING falha com a política de SELECT
  // desta tabela (user_can_view_concurso(), que consulta a própria
  // estudo_concurso), mesmo o INSERT sozinho e o SELECT sozinho
  // funcionando perfeitamente cada um por si. Gera o id no front-end pra
  // já saber pra onde navegar, e busca a linha de novo (consulta separada,
  // sem esse problema) só pra devolver os dados completos e corretos.
  const { error } = await supabase.from('estudo_concurso').insert([{ ...input, id, user_id }]);

  if (error) {
    console.error('Error creating concurso:', error);
    throw error;
  }

  const criado = await getConcursoById(id);
  if (!criado) throw new Error('Concurso criado, mas não foi possível recarregá-lo.');
  return criado;
}

/** Inscrição paga (16/out/2026, pedido do dono): ao marcar como paga, o concurso passa para
 *  "Vou fazer" (se estava Avaliando ou Não vou fazer) e as etapas de pagamento da inscrição de todos
 *  os cargos ficam como feitas. Ao desmarcar, essas etapas voltam para "aguardando" (o status de
 *  interesse não volta sozinho). */
export async function marcarInscricaoPaga(concurso: Concurso, paga: boolean): Promise<Concurso> {
  const mudarStatus = paga && (concurso.status_interesse === 'avaliando' || concurso.status_interesse === 'nao_vou_fazer');
  const atualizado = await updateConcurso(concurso.id, { inscricao_paga: paga, ...(mudarStatus ? { status_interesse: 'vou_fazer' as const } : {}) });
  const { data: cargos } = await supabase.from('estudo_cargo').select('id').eq('concurso_id', concurso.id);
  const ids = (cargos || []).map((c: { id: string }) => c.id);
  if (ids.length) {
    const { data: fases } = await supabase.from('estudo_fase').select('id, tipo_fase, situacao_usuario').in('cargo_id', ids);
    const pagamento = (fases || []).filter(
      (f: { tipo_fase: string | null }) => /pagamento|pagar|boleto/i.test(f.tipo_fase || '') && /inscri|taxa/i.test(f.tipo_fase || '') && !/isen/i.test(f.tipo_fase || '')
    );
    const alvo = paga ? 'fez_a_prova' : 'aguardando';
    const mudar = pagamento.filter((f: { situacao_usuario: string }) => f.situacao_usuario !== alvo).map((f: { id: string }) => f.id);
    if (mudar.length) {
      const { error } = await supabase.from('estudo_fase').update({ situacao_usuario: alvo }).in('id', mudar);
      if (error) console.error('Erro atualizando etapas de pagamento da inscrição:', error);
    }
  }
  return atualizado;
}

export async function updateConcurso(id: string, input: UpdateConcursoInput): Promise<Concurso> {
  // Mesmo motivo do createConcurso: sem `.select()`, pra não depender do
  // RETURNING junto com a política de SELECT desta tabela.
  const { error } = await supabase.from('estudo_concurso').update(input).eq('id', id);
  if (error) {
    console.error('Error updating concurso:', error);
    throw error;
  }

  const atualizado = await getConcursoById(id);
  if (!atualizado) throw new Error('Concurso atualizado, mas não foi possível recarregá-lo.');
  return atualizado;
}

export async function deleteConcurso(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_concurso').delete().eq('id', id);
  if (error) {
    console.error('Error deleting concurso:', error);
    return false;
  }
  return true;
}

// Duplica o concurso e seus cargos (sem as fases/anexos — cada nova edição
// de um concurso normalmente tem datas/resultados diferentes, então faz
// mais sentido recomeçar as fases do zero, mas reaproveitar cargos/vagas/
// remuneração, que costumam se repetir de uma edição pra outra).
export async function duplicateConcurso(original: Concurso): Promise<Concurso> {
  const novo = await createConcurso({
    nome: `${original.nome} (cópia)`,
    orgao: original.orgao,
    banca: original.banca,
    link_oficial: original.link_oficial,
    status_interesse: 'avaliando',
  });

  const cargos = await getCargos(original.id);
  for (const cargo of cargos) {
    await createCargo({
      concurso_id: novo.id,
      nome_cargo: cargo.nome_cargo,
      vagas_gerais: cargo.vagas_gerais,
      vagas_cadastro_reserva: cargo.vagas_cadastro_reserva,
      remuneracao: cargo.remuneracao,
      valor_inscricao: cargo.valor_inscricao,
      requisitos: cargo.requisitos,
    });
  }

  return novo;
}

// ============================================
// VERSÃO DE EDITAL (retificações)
// ============================================

export async function getEditalVersoes(concursoId: string): Promise<EditalVersao[]> {
  const { data, error } = await supabase
    .from('estudo_concurso_edital_versao')
    .select('*')
    .eq('concurso_id', concursoId)
    .order('numero_versao', { ascending: true });

  if (error) {
    console.error('Error fetching versões de edital:', error);
    return [];
  }
  return data || [];
}

// ============================================
// PROGRESSO GLOBAL DO CONCURSO (dados reais, cruzando todos os cargos)
// ============================================

export interface ProgressoConcurso {
  topicosEstudados: number;
  topicosTotal: number;
  diasAteProva: number | null;
}

export async function getProgressoConcurso(concursoId: string): Promise<ProgressoConcurso> {
  const { data: cargos } = await supabase.from('estudo_cargo').select('id').eq('concurso_id', concursoId);
  const cargoIds = (cargos || []).map((c) => c.id);
  if (cargoIds.length === 0) return { topicosEstudados: 0, topicosTotal: 0, diasAteProva: null };

  const { data: topicos } = await supabase.from('estudo_conteudo_programatico').select('id').in('cargo_id', cargoIds);
  const topicosTotal = (topicos || []).length;

  const { data: fases } = await supabase.from('estudo_fase').select('id, data_fase').in('cargo_id', cargoIds).not('data_fase', 'is', null);
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  let diasAteProva: number | null = null;
  (fases || []).forEach((f) => {
    const data = new Date(`${f.data_fase}T00:00:00`);
    if (data >= hoje) {
      const diferenca = Math.round((data.getTime() - hoje.getTime()) / 86400000);
      if (diasAteProva === null || diferenca < diasAteProva) diasAteProva = diferenca;
    }
  });

  // Precisa de TODAS as fases (não só com data) pra achar as questões.
  const { data: todasFases } = await supabase.from('estudo_fase').select('id').in('cargo_id', cargoIds);
  const todosFaseIds = (todasFases || []).map((f) => f.id);

  let topicosEstudados = 0;
  if (todosFaseIds.length > 0) {
    const { data: questoes } = await supabase.from('estudo_questao').select('id').in('fase_id', todosFaseIds);
    const questaoIds = (questoes || []).map((q) => q.id);

    const { data: tentativas } = await supabase.from('estudo_tentativa').select('id').in('cargo_id', cargoIds);
    const tentativaIds = (tentativas || []).map((t) => t.id);

    if (questaoIds.length > 0 && tentativaIds.length > 0) {
      const { data: respostas } = await supabase
        .from('estudo_tentativa_resposta')
        .select('questao_id')
        .in('tentativa_id', tentativaIds)
        .in('questao_id', questaoIds);
      const questaoIdsRespondidas = new Set((respostas || []).map((r) => r.questao_id));

      if (questaoIdsRespondidas.size > 0) {
        const { data: questaoTopico } = await supabase
          .from('estudo_questao_topico')
          .select('topico_id, questao_id')
          .in('questao_id', Array.from(questaoIdsRespondidas));
        const topicosComAtividade = new Set((questaoTopico || []).map((qt) => qt.topico_id));
        topicosEstudados = topicosComAtividade.size;
      }
    }
  }

  return { topicosEstudados, topicosTotal, diasAteProva };
}

export async function createEditalVersao(input: CreateEditalVersaoInput): Promise<EditalVersao> {
  const id = crypto.randomUUID();
  const { error } = await supabase.from('estudo_concurso_edital_versao').insert([{ ...input, id }]);
  if (error) {
    console.error('Error creating versão de edital:', error);
    throw error;
  }

  const { data, error: fetchError } = await supabase
    .from('estudo_concurso_edital_versao')
    .select('*')
    .eq('id', id)
    .single();
  if (fetchError || !data) {
    console.error('Error fetching versão de edital recém-criada:', fetchError);
    throw fetchError || new Error('Versão de edital criada, mas não foi possível recarregá-la.');
  }
  return data;
}

export async function deleteEditalVersao(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_concurso_edital_versao').delete().eq('id', id);
  if (error) {
    console.error('Error deleting versão de edital:', error);
    return false;
  }
  return true;
}

// ============================================
// CARGO
// ============================================

export async function getCargos(concursoId: string): Promise<Cargo[]> {
  const { data, error } = await supabase
    .from('estudo_cargo')
    .select('*')
    .eq('concurso_id', concursoId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching cargos:', error);
    return [];
  }
  return data || [];
}

export async function getCargoById(id: string): Promise<Cargo | null> {
  const { data, error } = await supabase.from('estudo_cargo').select('*').eq('id', id).single();
  if (error) {
    console.error('Error fetching cargo:', error);
    return null;
  }
  return data;
}

export async function createCargo(input: CreateCargoInput): Promise<Cargo> {
  const id = crypto.randomUUID();
  const { error } = await supabase.from('estudo_cargo').insert([{ ...input, id }]);
  if (error) {
    console.error('Error creating cargo:', error);
    throw error;
  }

  const criado = await getCargoById(id);
  if (!criado) throw new Error('Cargo criado, mas não foi possível recarregá-lo.');
  return criado;
}

export async function updateCargo(id: string, input: UpdateCargoInput): Promise<Cargo> {
  const { error } = await supabase.from('estudo_cargo').update(input).eq('id', id);
  if (error) {
    console.error('Error updating cargo:', error);
    throw error;
  }

  const atualizado = await getCargoById(id);
  if (!atualizado) throw new Error('Cargo atualizado, mas não foi possível recarregá-lo.');
  return atualizado;
}

export async function deleteCargo(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_cargo').delete().eq('id', id);
  if (error) {
    console.error('Error deleting cargo:', error);
    return false;
  }
  return true;
}

export async function duplicateCargo(original: Cargo): Promise<Cargo> {
  return createCargo({
    concurso_id: original.concurso_id,
    nome_cargo: `${original.nome_cargo} (cópia)`,
    vagas_gerais: original.vagas_gerais,
    vagas_cadastro_reserva: original.vagas_cadastro_reserva,
    remuneracao: original.remuneracao,
    valor_inscricao: original.valor_inscricao,
    requisitos: original.requisitos,
  });
}

// ============================================
// FASE
// ============================================

export async function getFases(cargoId: string): Promise<Fase[]> {
  const { data, error } = await supabase
    .from('estudo_fase')
    .select('*')
    .eq('cargo_id', cargoId)
    .order('ordem', { ascending: true, nullsFirst: false })
    .order('data_fase', { ascending: true, nullsFirst: false });

  if (error) {
    console.error('Error fetching fases:', error);
    return [];
  }
  return data || [];
}

export async function getFaseById(id: string): Promise<Fase | null> {
  const { data, error } = await supabase.from('estudo_fase').select('*').eq('id', id).single();
  if (error) {
    console.error('Error fetching fase:', error);
    return null;
  }
  return data;
}

export async function createFase(input: CreateFaseInput): Promise<Fase> {
  const id = crypto.randomUUID();
  let ordem = input.ordem;
  if (ordem == null) {
    // Sem ordem explícita — calcula a próxima posição da sequência
    // desse cargo (última fase + 1), pra sempre entrar no final.
    const { data: existentes } = await supabase.from('estudo_fase').select('ordem').eq('cargo_id', input.cargo_id).order('ordem', { ascending: false, nullsFirst: false }).limit(1);
    ordem = (existentes?.[0]?.ordem || 0) + 1;
  }
  const { error } = await supabase.from('estudo_fase').insert([{ ...input, id, ordem }]);
  if (error) {
    console.error('Error creating fase:', error);
    throw error;
  }

  const criada = await getFaseById(id);
  if (!criada) throw new Error('Fase criada, mas não foi possível recarregá-la.');
  return criada;
}

export async function updateFase(id: string, input: UpdateFaseInput): Promise<Fase> {
  const { error } = await supabase.from('estudo_fase').update(input).eq('id', id);
  if (error) {
    console.error('Error updating fase:', error);
    throw error;
  }

  const atualizada = await getFaseById(id);
  if (!atualizada) throw new Error('Fase atualizada, mas não foi possível recarregá-la.');
  return atualizada;
}

export async function deleteFase(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase').delete().eq('id', id);
  if (error) {
    console.error('Error deleting fase:', error);
    return false;
  }
  return true;
}

export async function duplicateFase(original: Fase): Promise<Fase> {
  return createFase({
    cargo_id: original.cargo_id,
    tipo_fase: `${original.tipo_fase} (cópia)`,
    situacao_usuario: 'aguardando',
  });
}

// ============================================
// ANEXO DE FASE (prova / gabarito)
// ============================================

export async function getFaseAnexos(faseId: string): Promise<FaseAnexo[]> {
  const { data, error } = await supabase
    .from('estudo_fase_anexo')
    .select('*')
    .eq('fase_id', faseId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching anexos da fase:', error);
    return [];
  }
  return data || [];
}

export async function createFaseAnexo(faseId: string, tipoAnexo: TipoAnexoFase, arquivoUrl: string): Promise<FaseAnexo> {
  const id = crypto.randomUUID();
  const { error } = await supabase
    .from('estudo_fase_anexo')
    .insert([{ id, fase_id: faseId, tipo_anexo: tipoAnexo, arquivo_url: arquivoUrl }]);

  if (error) {
    console.error('Error creating anexo da fase:', error);
    throw error;
  }

  const { data, error: fetchError } = await supabase.from('estudo_fase_anexo').select('*').eq('id', id).single();
  if (fetchError || !data) {
    console.error('Error fetching anexo recém-criado:', fetchError);
    throw fetchError || new Error('Anexo criado, mas não foi possível recarregá-lo.');
  }
  return data;
}

export async function deleteFaseAnexo(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_anexo').delete().eq('id', id);
  if (error) {
    console.error('Error deleting anexo da fase:', error);
    return false;
  }
  return true;
}

// ============================================
// CHECKLIST DE ITENS (Exames Médicos, Investigação Social, Nomeação/Posse)
// ============================================

export async function getChecklistItems(faseId: string): Promise<ChecklistItem[]> {
  const { data, error } = await supabase
    .from('estudo_fase_checklist_item')
    .select('*')
    .eq('fase_id', faseId)
    .order('ordem', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) {
    console.error('Error fetching checklist items:', error);
    return [];
  }
  return data || [];
}

export async function createChecklistItem(input: CreateChecklistItemInput): Promise<ChecklistItem> {
  const id = crypto.randomUUID();
  let ordem = input.ordem;
  if (ordem == null) {
    const { data: existentes } = await supabase.from('estudo_fase_checklist_item').select('ordem').eq('fase_id', input.fase_id).order('ordem', { ascending: false }).limit(1);
    ordem = (existentes?.[0]?.ordem || 0) + 1;
  }
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_checklist_item').insert([{ ...input, id, ordem }]);
  if (error) {
    console.error('Error creating checklist item:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_checklist_item').select('*').eq('id', id).maybeSingle();
  return data;
}

export async function updateChecklistItem(id: string, input: UpdateChecklistItemInput): Promise<ChecklistItem> {
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_checklist_item').update(input).eq('id', id);
  if (error) {
    console.error('Error updating checklist item:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_checklist_item').select('*').eq('id', id).maybeSingle();
  return data;
}

export async function deleteChecklistItem(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_checklist_item').delete().eq('id', id);
  if (error) {
    console.error('Error deleting checklist item:', error);
    return false;
  }
  return true;
}

/** Regras gerais da etapa (caráter, aviso do edital, entrega, validade). */
export async function getEtapaConfig(faseId: string): Promise<EtapaConfig | null> {
  const { data, error } = await supabase.from('estudo_fase_etapa_config').select('*').eq('fase_id', faseId).maybeSingle();
  if (error) {
    console.error('Error fetching config da etapa:', error);
    return null;
  }
  return data as EtapaConfig | null;
}

export async function salvarEtapaConfig(faseId: string, input: Partial<Pick<EtapaConfig, 'carater' | 'aviso_edital' | 'data_entrega' | 'validade_dias' | 'modelo_url' | 'regulacao' | 'recurso_info' | 'textos'>>): Promise<EtapaConfig | null> {
  // BUG_RLS_RETURNING: upsert sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_etapa_config').upsert([{ fase_id: faseId, ...input, updated_at: new Date().toISOString() }], { onConflict: 'fase_id' });
  if (error) {
    console.error('Error saving config da etapa:', error);
    throw error;
  }
  return getEtapaConfig(faseId);
}

/** FIC — registros biográficos do usuário (RLS: só o dono vê). */
export async function getFicRegistros(): Promise<FicRegistro[]> {
  const { data, error } = await supabase.from('estudo_fic_registro').select('*').order('secao').order('ordem').order('created_at');
  if (error) {
    console.error('Error fetching FIC:', error);
    return [];
  }
  return (data || []) as FicRegistro[];
}

export async function salvarFicRegistro(input: { id?: string; secao: SecaoFic; titulo: string; detalhe?: string | null; periodo?: string | null; confirmado?: boolean }): Promise<void> {
  // BUG_RLS_RETURNING: sem .select() depois de gravar.
  if (input.id) {
    const { id, ...resto } = input;
    const { error } = await supabase.from('estudo_fic_registro').update(resto).eq('id', id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('estudo_fic_registro').insert([{ ...input, id: crypto.randomUUID() }]);
  if (error) throw error;
}

export async function excluirFicRegistro(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fic_registro').delete().eq('id', id);
  if (error) {
    console.error('Error deleting FIC:', error);
    return false;
  }
  return true;
}

/** Avaliação Psicológica — aptidões, contraindicações e baterias. */
export async function getPsicoItens(faseId: string): Promise<PsicoItem[]> {
  const { data, error } = await supabase.from('estudo_fase_psico_item').select('*').eq('fase_id', faseId).order('ordem').order('created_at');
  if (error) {
    console.error('Error fetching itens psico:', error);
    return [];
  }
  return (data || []) as PsicoItem[];
}

export async function salvarPsicoItem(input: Partial<Omit<PsicoItem, 'created_at'>> & { fase_id: string; tipo: PsicoItem['tipo']; nome: string }): Promise<void> {
  // BUG_RLS_RETURNING: sem .select() depois de gravar.
  if (input.id) {
    const { id, ...resto } = input;
    const { error } = await supabase.from('estudo_fase_psico_item').update(resto).eq('id', id);
    if (error) throw error;
    return;
  }
  const { data: ult } = await supabase.from('estudo_fase_psico_item').select('ordem').eq('fase_id', input.fase_id).order('ordem', { ascending: false }).limit(1);
  const { error } = await supabase.from('estudo_fase_psico_item').insert([{ ...input, id: crypto.randomUUID(), ordem: (ult?.[0]?.ordem || 0) + 1 }]);
  if (error) throw error;
}

export async function excluirPsicoItem(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_psico_item').delete().eq('id', id);
  if (error) {
    console.error('Error deleting item psico:', error);
    return false;
  }
  return true;
}

/** Passo a passo de etapas administrativas. */
export async function getPassosFase(faseId: string): Promise<PassoFase[]> {
  const { data, error } = await supabase.from('estudo_fase_passo').select('*').eq('fase_id', faseId).order('ordem').order('created_at');
  if (error) {
    console.error('Error fetching passos:', error);
    return [];
  }
  return (data || []) as PassoFase[];
}

export async function criarPassosFase(faseId: string, passos: { texto: string; descricao?: string | null; data_limite?: string | null }[]): Promise<void> {
  if (passos.length === 0) return;
  const { data: ult } = await supabase.from('estudo_fase_passo').select('ordem').eq('fase_id', faseId).order('ordem', { ascending: false }).limit(1);
  const base = ult?.[0]?.ordem || 0;
  // BUG_RLS_RETURNING: insert sem .select().
  const { error } = await supabase.from('estudo_fase_passo').insert(passos.map((p, i) => ({ id: crypto.randomUUID(), fase_id: faseId, texto: p.texto, descricao: p.descricao || null, data_limite: p.data_limite || null, ordem: base + i + 1 })));
  if (error) throw error;
}

export async function atualizarPassoFase(id: string, input: Partial<Pick<PassoFase, 'texto' | 'descricao' | 'data_limite' | 'concluido_em'>>): Promise<void> {
  const { error } = await supabase.from('estudo_fase_passo').update(input).eq('id', id);
  if (error) throw error;
}

export async function excluirPassoFase(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_passo').delete().eq('id', id);
  return !error;
}

/** Comprovantes de etapas administrativas. */
export async function getComprovantesFase(faseId: string): Promise<ComprovanteFase[]> {
  const { data, error } = await supabase.from('estudo_fase_comprovante').select('*').eq('fase_id', faseId).order('created_at', { ascending: false });
  if (error) {
    console.error('Error fetching comprovantes:', error);
    return [];
  }
  return (data || []) as ComprovanteFase[];
}

export async function criarComprovanteFase(input: { fase_id: string; nome_arquivo: string; tamanho_bytes: number | null; arquivo_url: string }): Promise<void> {
  const { error } = await supabase.from('estudo_fase_comprovante').insert([{ ...input, id: crypto.randomUUID() }]);
  if (error) throw error;
}

export async function excluirComprovanteFase(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_comprovante').delete().eq('id', id);
  return !error;
}

/** Convocação / Resultado — dados do comunicado. */
export async function getComunicadoFase(faseId: string): Promise<ComunicadoFase | null> {
  const { data, error } = await supabase.from('estudo_fase_comunicado').select('*').eq('fase_id', faseId).maybeSingle();
  if (error) {
    console.error('Error fetching comunicado:', error);
    return null;
  }
  return data as ComunicadoFase | null;
}

export async function salvarComunicadoFase(faseId: string, input: Partial<Omit<ComunicadoFase, 'fase_id' | 'created_at' | 'updated_at'>>): Promise<ComunicadoFase | null> {
  // BUG_RLS_RETURNING: upsert sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_comunicado').upsert([{ fase_id: faseId, ...input, updated_at: new Date().toISOString() }], { onConflict: 'fase_id' });
  if (error) throw error;
  return getComunicadoFase(faseId);
}

export async function getRecursosFase(faseId: string): Promise<RecursoFase[]> {
  const { data, error } = await supabase.from('estudo_fase_recurso').select('*').eq('fase_id', faseId).order('created_at', { ascending: false });
  if (error) {
    console.error('Error fetching recursos:', error);
    return [];
  }
  return (data || []) as RecursoFase[];
}

export async function salvarRecursoFase(input: Partial<Omit<RecursoFase, 'created_at'>> & { fase_id: string; item: string }): Promise<void> {
  if (input.id) {
    const { id, ...resto } = input;
    const { error } = await supabase.from('estudo_fase_recurso').update(resto).eq('id', id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('estudo_fase_recurso').insert([{ ...input, id: crypto.randomUUID() }]);
  if (error) throw error;
}

export async function excluirRecursoFase(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_recurso').delete().eq('id', id);
  return !error;
}

/** Tabelas simples por fase (penalidades, simulados práticos,
 *  disciplinas do curso) — mesmo padrão: lista, grava sem .select(). */
async function listarPorFase<T>(tabela: string, faseId: string, ordem: { col: string; asc: boolean }[]): Promise<T[]> {
  let q = supabase.from(tabela).select('*').eq('fase_id', faseId);
  for (const o of ordem) q = q.order(o.col, { ascending: o.asc });
  const { data, error } = await q;
  if (error) {
    console.error(`Error fetching ${tabela}:`, error);
    return [];
  }
  return (data || []) as T[];
}

async function gravarPorFase(tabela: string, input: Record<string, unknown> & { id?: string }): Promise<void> {
  if (input.id) {
    const { id, ...resto } = input;
    const { error } = await supabase.from(tabela).update(resto).eq('id', id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from(tabela).insert([{ ...input, id: crypto.randomUUID() }]);
  if (error) throw error;
}

async function excluirPorId(tabela: string, id: string): Promise<boolean> {
  const { error } = await supabase.from(tabela).delete().eq('id', id);
  return !error;
}

export const getPenalidadesFase = (faseId: string) => listarPorFase<PenalidadeFase>('estudo_fase_penalidade', faseId, [{ col: 'created_at', asc: true }]);
export const salvarPenalidadeFase = (input: Partial<PenalidadeFase> & { fase_id: string; descricao: string }) => gravarPorFase('estudo_fase_penalidade', input);
export const excluirPenalidadeFase = (id: string) => excluirPorId('estudo_fase_penalidade', id);

export const getSimuladosPraticos = (faseId: string) => listarPorFase<SimuladoPratico>('estudo_fase_simulado_pratico', faseId, [{ col: 'data', asc: false }, { col: 'created_at', asc: false }]);
export const salvarSimuladoPratico = (input: Partial<SimuladoPratico> & { fase_id: string }) => gravarPorFase('estudo_fase_simulado_pratico', input);
export const excluirSimuladoPratico = (id: string) => excluirPorId('estudo_fase_simulado_pratico', id);

export const getDisciplinasCurso = (faseId: string) => listarPorFase<DisciplinaCurso>('estudo_fase_disciplina_curso', faseId, [{ col: 'ordem', asc: true }, { col: 'created_at', asc: true }]);
export const salvarDisciplinaCurso = (input: Partial<DisciplinaCurso> & { fase_id: string; nome: string }) => gravarPorFase('estudo_fase_disciplina_curso', input);
export const excluirDisciplinaCurso = (id: string) => excluirPorId('estudo_fase_disciplina_curso', id);

/** Lembretes de prazo da pessoa logada nesta fase (RLS: só os dela). */
export async function getLembretesFase(faseId: string): Promise<LembreteFase[]> {
  const { data, error } = await supabase.from('estudo_fase_lembrete').select('*').eq('fase_id', faseId).order('dias_antes', { ascending: false });
  if (error) {
    console.error('Error fetching lembretes:', error);
    return [];
  }
  return (data || []) as LembreteFase[];
}

/** Liga/desliga (ou ajusta canais de) um lembrete — upsert por
 *  (fase, usuário, dias_antes); user_id vem do default auth.uid(). */
export async function salvarLembreteFase(faseId: string, diasAntes: number, input: Partial<Pick<LembreteFase, 'ativo' | 'canal_app' | 'canal_email'>>): Promise<void> {
  const { data: existente } = await supabase.from('estudo_fase_lembrete').select('id').eq('fase_id', faseId).eq('dias_antes', diasAntes).maybeSingle();
  if (existente?.id) {
    const { error } = await supabase.from('estudo_fase_lembrete').update(input).eq('id', existente.id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('estudo_fase_lembrete').insert([{ id: crypto.randomUUID(), fase_id: faseId, dias_antes: diasAntes, ...input }]);
  if (error) throw error;
}

// ============================================
// CRITÉRIOS DE AVALIAÇÃO (TAF e Prova Prática)
// ============================================

export async function getCriteriosAvaliacao(faseId: string): Promise<CriterioAvaliacao[]> {
  const { data, error } = await supabase.from('estudo_fase_criterio').select('*').eq('fase_id', faseId).order('ordem', { ascending: true });
  if (error) {
    console.error('Error fetching critérios de avaliação:', error);
    return [];
  }
  return data || [];
}

export async function createCriterioAvaliacao(input: CreateCriterioAvaliacaoInput): Promise<CriterioAvaliacao> {
  const id = crypto.randomUUID();
  let ordem = input.ordem;
  if (ordem == null) {
    const { data: existentes } = await supabase.from('estudo_fase_criterio').select('ordem').eq('fase_id', input.fase_id).order('ordem', { ascending: false }).limit(1);
    ordem = (existentes?.[0]?.ordem || 0) + 1;
  }
  // BUG_RLS_RETURNING (corrigido 24/set/2026): insert sem .select().
  const { error } = await supabase.from('estudo_fase_criterio').insert([{ ...input, id, ordem }]);
  if (error) {
    console.error('Error creating critério de avaliação:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_criterio').select('*').eq('id', id).maybeSingle();
  return data as CriterioAvaliacao;
}

export async function updateCriterioAvaliacao(id: string, input: UpdateCriterioAvaliacaoInput): Promise<CriterioAvaliacao> {
  const { error } = await supabase.from('estudo_fase_criterio').update(input).eq('id', id);
  if (error) {
    console.error('Error updating critério de avaliação:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_criterio').select('*').eq('id', id).maybeSingle();
  return data as CriterioAvaliacao;
}

export async function deleteCriterioAvaliacao(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_criterio').delete().eq('id', id);
  if (error) {
    console.error('Error deleting critério de avaliação:', error);
    return false;
  }
  return true;
}

export async function getRegistrosCriterio(criterioId: string): Promise<RegistroCriterio[]> {
  const { data, error } = await supabase.from('estudo_fase_criterio_registro').select('*').eq('criterio_id', criterioId).order('data_simulado', { ascending: false });
  if (error) {
    console.error('Error fetching registros de critério:', error);
    return [];
  }
  return data || [];
}

/** Busca os registros mais recentes de TODOS os critérios de uma fase
 *  de uma vez (evita N chamadas, uma por critério) — usado pra
 *  montar o "último registro" de cada item na lista. */
export async function getUltimosRegistrosPorCriterio(faseId: string): Promise<Record<string, RegistroCriterio>> {
  const criterios = await getCriteriosAvaliacao(faseId);
  const criterioIds = criterios.map((c) => c.id);
  if (criterioIds.length === 0) return {};

  const { data, error } = await supabase
    .from('estudo_fase_criterio_registro')
    .select('*')
    .in('criterio_id', criterioIds)
    .order('data_simulado', { ascending: false });
  if (error || !data) {
    console.error('Error fetching últimos registros de critério:', error);
    return {};
  }

  const ultimos: Record<string, RegistroCriterio> = {};
  for (const registro of data) {
    if (!ultimos[registro.criterio_id]) ultimos[registro.criterio_id] = registro;
  }
  return ultimos;
}

export async function createRegistroCriterio(input: CreateRegistroCriterioInput): Promise<RegistroCriterio> {
  const id = crypto.randomUUID();
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_criterio_registro').insert([{ ...input, id }]);
  if (error) {
    console.error('Error creating registro de critério:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_criterio_registro').select('*').eq('id', id).maybeSingle();
  return data;
}

/** Configuração geral do TAF da fase (caráter, vestimenta, atestado). */
export async function getTafConfig(faseId: string): Promise<TafConfig | null> {
  const { data, error } = await supabase.from('estudo_fase_taf_config').select('*').eq('fase_id', faseId).maybeSingle();
  if (error) {
    console.error('Error fetching config TAF:', error);
    return null;
  }
  return data as TafConfig | null;
}

export async function salvarTafConfig(faseId: string, input: Partial<Pick<TafConfig, 'carater' | 'vestimenta' | 'atestado'>>): Promise<TafConfig | null> {
  // BUG_RLS_RETURNING: upsert sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_taf_config').upsert([{ fase_id: faseId, ...input, updated_at: new Date().toISOString() }], { onConflict: 'fase_id' });
  if (error) {
    console.error('Error saving config TAF:', error);
    throw error;
  }
  return getTafConfig(faseId);
}

// ============================================
// TEMAS COTADOS (Prova Discursiva) + PRÁTICA DE REDAÇÃO
// ============================================

export async function getTemasCotados(faseId: string): Promise<TemaCotado[]> {
  const { data, error } = await supabase.from('estudo_fase_tema').select('*').eq('fase_id', faseId).order('ordem', { ascending: true });
  if (error) {
    console.error('Error fetching temas cotados:', error);
    return [];
  }
  return data || [];
}

export async function createTemaCotado(input: CreateTemaCotadoInput): Promise<TemaCotado> {
  const id = crypto.randomUUID();
  let ordem = input.ordem;
  if (ordem == null) {
    const { data: existentes } = await supabase.from('estudo_fase_tema').select('ordem').eq('fase_id', input.fase_id).order('ordem', { ascending: false }).limit(1);
    ordem = (existentes?.[0]?.ordem || 0) + 1;
  }
  // Cadastro manual (a grande maioria dos casos que chamam essa
  // função pelo app) já nasce aceito — só a rota de geração por IA
  // passa aceito:false explicitamente, pra pendurar na revisão.
  const aceito = input.aceito ?? true;
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_tema').insert([{ ...input, id, ordem, aceito }]);
  if (error) {
    console.error('Error creating tema cotado:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_tema').select('*').eq('id', id).maybeSingle();
  return data;
}

export async function updateTemaCotado(id: string, input: Partial<Omit<CreateTemaCotadoInput, 'fase_id'>>): Promise<TemaCotado> {
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_tema').update(input).eq('id', id);
  if (error) {
    console.error('Error updating tema cotado:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_tema').select('*').eq('id', id).maybeSingle();
  return data;
}

export async function deleteTemaCotado(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_tema').delete().eq('id', id);
  if (error) {
    console.error('Error deleting tema cotado:', error);
    return false;
  }
  return true;
}

export async function getPraticasTema(temaId: string): Promise<PraticaTema[]> {
  const { data, error } = await supabase.from('estudo_fase_tema_pratica').select('*').eq('tema_id', temaId).order('data_pratica', { ascending: false });
  if (error) {
    console.error('Error fetching práticas de tema:', error);
    return [];
  }
  return data || [];
}

/** TODAS as práticas de todos os temas de uma fase de uma vez — pra
 *  métricas agregadas (total de redações, média geral, tempo médio),
 *  sem precisar de N chamadas. */
export async function getTodasPraticasDaFase(faseId: string): Promise<PraticaTema[]> {
  const temas = await getTemasCotados(faseId);
  const temaIds = temas.map((t) => t.id);
  if (temaIds.length === 0) return [];
  const { data, error } = await supabase.from('estudo_fase_tema_pratica').select('*').in('tema_id', temaIds).order('data_pratica', { ascending: false });
  if (error) {
    console.error('Error fetching todas as práticas da fase:', error);
    return [];
  }
  return data || [];
}

/** Últimas práticas de TODOS os temas de uma fase de uma vez — evita
 *  N chamadas, uma por tema. */
export async function getUltimasPraticasPorTema(faseId: string): Promise<Record<string, PraticaTema>> {
  const temas = await getTemasCotados(faseId);
  const temaIds = temas.map((t) => t.id);
  if (temaIds.length === 0) return {};

  const { data, error } = await supabase
    .from('estudo_fase_tema_pratica')
    .select('*')
    .in('tema_id', temaIds)
    .order('data_pratica', { ascending: false });
  if (error || !data) {
    console.error('Error fetching últimas práticas de tema:', error);
    return {};
  }

  const ultimas: Record<string, PraticaTema> = {};
  for (const pratica of data) {
    if (!ultimas[pratica.tema_id]) ultimas[pratica.tema_id] = pratica;
  }
  return ultimas;
}

export async function createPraticaTema(input: CreatePraticaTemaInput): Promise<PraticaTema> {
  const id = crypto.randomUUID();
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_tema_pratica').insert([{ ...input, id }]);
  if (error) {
    console.error('Error creating prática de tema:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_tema_pratica').select('*').eq('id', id).maybeSingle();
  return data;
}

/** Atualiza uma prática já existente — pedido em
 *  23/set/2026, principalmente pra retomar um rascunho (completar
 *  nota/texto depois) e marcar como concluída. */
export async function updatePraticaTema(id: string, input: UpdatePraticaTemaInput): Promise<PraticaTema> {
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_tema_pratica').update(input).eq('id', id);
  if (error) {
    console.error('Error updating prática de tema:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_tema_pratica').select('*').eq('id', id).maybeSingle();
  return data;
}

export async function getRedacoesModeloDoTema(temaId: string): Promise<RedacaoModelo[]> {
  const { data, error } = await supabase.from('estudo_fase_tema_redacao_modelo').select('*').eq('tema_id', temaId).order('gerado_em', { ascending: false });
  if (error) {
    console.error('Error fetching redações modelo:', error);
    return [];
  }
  return data || [];
}

// ============================================
// CADERNO DE CALIGRAFIA (Grupo C — Prova Discursiva)
// ============================================

export async function getCadernosCaligrafiaDaFase(faseId: string): Promise<CadernoCaligrafia[]> {
  const { data, error } = await supabase.from('estudo_caderno_caligrafia').select('*').eq('fase_id', faseId).order('created_at', { ascending: false });
  if (error) {
    console.error('Error fetching cadernos de caligrafia:', error);
    return [];
  }
  return data || [];
}

export async function createCadernoCaligrafia(input: CreateCadernoCaligrafiaInput): Promise<CadernoCaligrafia> {
  const id = crypto.randomUUID();
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_caderno_caligrafia').insert([{ ...input, id }]);
  if (error) {
    console.error('Error creating caderno de caligrafia:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_caderno_caligrafia').select('*').eq('id', id).maybeSingle();
  return data;
}

export async function deleteCadernoCaligrafia(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_caderno_caligrafia').delete().eq('id', id);
  if (error) {
    console.error('Error deleting caderno de caligrafia:', error);
    return false;
  }
  return true;
}

export async function getPraticasCaligrafia(cadernoId: string): Promise<PraticaCaligrafia[]> {
  const { data, error } = await supabase.from('estudo_caderno_caligrafia_pratica').select('*').eq('caderno_id', cadernoId).order('data_pratica', { ascending: false });
  if (error) {
    console.error('Error fetching práticas de caligrafia:', error);
    return [];
  }
  return data || [];
}

/** Registra o upload da foto — a análise da IA fica pra depois, via
 *  rota dedicada (igual ao padrão da correção de redação). */
export async function createPraticaCaligrafia(cadernoId: string, fotoUrl: string, dataPratica: string): Promise<PraticaCaligrafia> {
  const id = crypto.randomUUID();
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_caderno_caligrafia_pratica').insert([{ id, caderno_id: cadernoId, foto_url: fotoUrl, data_pratica: dataPratica }]);
  if (error) {
    console.error('Error creating prática de caligrafia:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_caderno_caligrafia_pratica').select('*').eq('id', id).maybeSingle();
  return data;
}

// Banco de Textos Avulso (global, compartilhado) — getBancoTextosCaligrafia
export async function getBancoTextosCaligrafia(categoria?: string): Promise<TextoBancoCaligrafia[]> {
  let query = supabase.from('estudo_banco_textos_caligrafia').select('*').order('gerado_em', { ascending: false });
  if (categoria) query = query.eq('categoria', categoria);
  const { data, error } = await query;
  if (error) {
    console.error('Error fetching banco de textos de caligrafia:', error);
    return [];
  }
  return data || [];
}

// ============================================
// CRONOGRAMA DE GERAÇÃO DE TEMAS POR IA (Discursiva)
// ============================================

export async function getCronogramaTemas(faseId: string): Promise<CronogramaTemas | null> {
  const { data, error } = await supabase.from('estudo_fase_cronograma_temas').select('*').eq('fase_id', faseId).maybeSingle();
  if (error) {
    console.error('Error fetching cronograma de temas:', error);
    return null;
  }
  return data;
}

/** Cria ou atualiza o cronograma dessa fase (upsert simples, já que é
 *  1 linha por fase — pedido em 22/set/2026). */
export async function salvarCronogramaTemas(faseId: string, input: UpdateCronogramaTemasInput): Promise<CronogramaTemas> {
  const { error } = await supabase.from('estudo_fase_cronograma_temas').upsert([{ fase_id: faseId, ...input }]);
  if (error) {
    console.error('Error salvando cronograma de temas:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_cronograma_temas').select('*').eq('fase_id', faseId).maybeSingle();
  return data as CronogramaTemas;
}

// ============================================
// REGRAS DA PROVA DISCURSIVA (edital) — 23/set/2026
// Código novo já no padrão do BUG_RLS_RETURNING: id gerado no
// cliente, insert/update/upsert SEM .select() encadeado, e releitura
// separada quando a tela precisa do registro atualizado.
// ============================================

export async function getDiscursivaConfig(faseId: string): Promise<DiscursivaConfig | null> {
  const { data, error } = await supabase.from('estudo_fase_discursiva_config').select('*').eq('fase_id', faseId).maybeSingle();
  if (error) {
    console.error('Error fetching config da discursiva:', error);
    return null;
  }
  return data;
}

export async function salvarDiscursivaConfig(faseId: string, input: SalvarDiscursivaConfigInput): Promise<DiscursivaConfig | null> {
  const { error } = await supabase.from('estudo_fase_discursiva_config').upsert([{ fase_id: faseId, ...input, updated_at: new Date().toISOString() }]);
  if (error) {
    console.error('Error salvando config da discursiva:', error);
    throw error;
  }
  return getDiscursivaConfig(faseId);
}

export async function getItensDiscursiva(faseId: string): Promise<ItemDiscursiva[]> {
  const { data, error } = await supabase.from('estudo_fase_discursiva_item').select('*').eq('fase_id', faseId).order('ordem', { ascending: true });
  if (error) {
    console.error('Error fetching itens da discursiva:', error);
    return [];
  }
  return data || [];
}

export async function createItemDiscursiva(input: CreateItemDiscursivaInput): Promise<string> {
  const id = crypto.randomUUID();
  const { data: existentes } = await supabase.from('estudo_fase_discursiva_item').select('ordem').eq('fase_id', input.fase_id).order('ordem', { ascending: false }).limit(1);
  const ordem = (existentes?.[0]?.ordem || 0) + 1;
  const { error } = await supabase.from('estudo_fase_discursiva_item').insert([{ ...input, id, ordem }]);
  if (error) {
    console.error('Error creating item da discursiva:', error);
    throw error;
  }
  return id;
}

export async function updateItemDiscursiva(id: string, input: Partial<Omit<CreateItemDiscursivaInput, 'fase_id'>>): Promise<void> {
  const { error } = await supabase.from('estudo_fase_discursiva_item').update(input).eq('id', id);
  if (error) {
    console.error('Error updating item da discursiva:', error);
    throw error;
  }
}

export async function deleteItemDiscursiva(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_discursiva_item').delete().eq('id', id);
  if (error) {
    console.error('Error deleting item da discursiva:', error);
    return false;
  }
  return true;
}

export async function getZeradoresDiscursiva(faseId: string): Promise<ZeradorDiscursiva[]> {
  const { data, error } = await supabase.from('estudo_fase_discursiva_zerador').select('*').eq('fase_id', faseId).order('ordem', { ascending: true });
  if (error) {
    console.error('Error fetching zeradores da discursiva:', error);
    return [];
  }
  return data || [];
}

export async function createZeradorDiscursiva(input: CreateZeradorDiscursivaInput): Promise<string> {
  const id = crypto.randomUUID();
  const { data: existentes } = await supabase.from('estudo_fase_discursiva_zerador').select('ordem').eq('fase_id', input.fase_id).order('ordem', { ascending: false }).limit(1);
  const ordem = (existentes?.[0]?.ordem || 0) + 1;
  const { error } = await supabase.from('estudo_fase_discursiva_zerador').insert([{ ...input, id, ordem }]);
  if (error) {
    console.error('Error creating zerador da discursiva:', error);
    throw error;
  }
  return id;
}

export async function updateZeradorDiscursiva(id: string, input: Partial<Omit<CreateZeradorDiscursivaInput, 'fase_id'>>): Promise<void> {
  const { error } = await supabase.from('estudo_fase_discursiva_zerador').update(input).eq('id', id);
  if (error) {
    console.error('Error updating zerador da discursiva:', error);
    throw error;
  }
}

export async function deleteZeradorDiscursiva(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_discursiva_zerador').delete().eq('id', id);
  if (error) {
    console.error('Error deleting zerador da discursiva:', error);
    return false;
  }
  return true;
}

export async function getGuiaDiscursiva(faseId: string): Promise<GuiaDiscursiva[]> {
  const { data, error } = await supabase.from('estudo_fase_discursiva_guia').select('*').eq('fase_id', faseId).order('ordem', { ascending: true });
  if (error) {
    console.error('Error fetching guia da discursiva:', error);
    return [];
  }
  return data || [];
}

export async function createGuiaDiscursiva(input: CreateGuiaDiscursivaInput): Promise<string> {
  const id = crypto.randomUUID();
  const { data: existentes } = await supabase.from('estudo_fase_discursiva_guia').select('ordem').eq('fase_id', input.fase_id).order('ordem', { ascending: false }).limit(1);
  const ordem = (existentes?.[0]?.ordem || 0) + 1;
  const { error } = await supabase.from('estudo_fase_discursiva_guia').insert([{ ...input, id, ordem }]);
  if (error) {
    console.error('Error creating item do guia da discursiva:', error);
    throw error;
  }
  return id;
}

export async function updateGuiaDiscursiva(id: string, input: Partial<Omit<CreateGuiaDiscursivaInput, 'fase_id'>>): Promise<void> {
  const { error } = await supabase.from('estudo_fase_discursiva_guia').update(input).eq('id', id);
  if (error) {
    console.error('Error updating item do guia da discursiva:', error);
    throw error;
  }
}

export async function deleteGuiaDiscursiva(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_discursiva_guia').delete().eq('id', id);
  if (error) {
    console.error('Error deleting item do guia da discursiva:', error);
    return false;
  }
  return true;
}

// ============================================
// CORREÇÃO DE REDAÇÃO (Grupo B — Nível 1 e Nível 2)
// ============================================

/** Última correção IA de cada prática (24/set/2026 — Indicador de
 *  Preparação por nota e nota da prova completa). */
export async function getUltimasCorrecoesIA(praticaIds: string[]): Promise<Record<string, CorrecaoIA>> {
  if (praticaIds.length === 0) return {};
  const { data, error } = await supabase.from('estudo_pratica_correcao_ia').select('*').in('pratica_id', praticaIds).order('gerado_em', { ascending: false });
  if (error) {
    console.error('Error fetching correções IA da fase:', error);
    return {};
  }
  const mapa: Record<string, CorrecaoIA> = {};
  for (const c of (data || []) as CorrecaoIA[]) if (!mapa[c.pratica_id]) mapa[c.pratica_id] = c;
  return mapa;
}

export async function getCorrecaoIA(praticaId: string): Promise<CorrecaoIA | null> {
  const { data, error } = await supabase.from('estudo_pratica_correcao_ia').select('*').eq('pratica_id', praticaId).order('gerado_em', { ascending: false }).limit(1).maybeSingle();
  if (error) {
    console.error('Error fetching correção IA:', error);
    return null;
  }
  return data;
}

export async function getCorrecaoMentor(praticaId: string): Promise<CorrecaoMentor | null> {
  const { data, error } = await supabase.from('estudo_pratica_correcao_mentor').select('*').eq('pratica_id', praticaId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) {
    console.error('Error fetching correção do mentor:', error);
    return null;
  }
  return data;
}

export async function createCorrecaoMentor(input: CreateCorrecaoMentorInput): Promise<CorrecaoMentor> {
  const id = crypto.randomUUID();
  // BUG_RLS_RETURNING (corrigido 24/set/2026): insert sem .select().
  const { error } = await supabase.from('estudo_pratica_correcao_mentor').insert([{ ...input, id }]);
  if (error) {
    console.error('Error creating correção do mentor:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_pratica_correcao_mentor').select('*').eq('id', id).maybeSingle();
  return data as CorrecaoMentor;
}

export async function getAnaliseMentorIA(correcaoMentorId: string): Promise<AnaliseMentorIA | null> {
  const { data, error } = await supabase.from('estudo_pratica_correcao_mentor_analise_ia').select('*').eq('correcao_mentor_id', correcaoMentorId).order('gerado_em', { ascending: false }).limit(1).maybeSingle();
  if (error) {
    console.error('Error fetching análise da IA sobre o mentor:', error);
    return null;
  }
  return data;
}

// ============================================
// PROVA DE TÍTULOS — categorias (alíneas) + documentos
// ============================================

export async function getCategoriasTitulo(faseId: string): Promise<CategoriaTitulo[]> {
  const { data, error } = await supabase.from('estudo_fase_titulo_categoria').select('*').eq('fase_id', faseId).order('ordem', { ascending: true });
  if (error) {
    console.error('Error fetching categorias de título:', error);
    return [];
  }
  return data || [];
}

export async function createCategoriaTitulo(input: CreateCategoriaTituloInput): Promise<CategoriaTitulo> {
  const id = crypto.randomUUID();
  let ordem = input.ordem;
  if (ordem == null) {
    const { data: existentes } = await supabase.from('estudo_fase_titulo_categoria').select('ordem').eq('fase_id', input.fase_id).order('ordem', { ascending: false }).limit(1);
    ordem = (existentes?.[0]?.ordem || 0) + 1;
  }
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_titulo_categoria').insert([{ ...input, id, ordem }]);
  if (error) {
    console.error('Error creating categoria de título:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_titulo_categoria').select('*').eq('id', id).maybeSingle();
  return data;
}

/** Edita uma categoria (alínea) — 28/set/2026. Sem .select() (BUG_RLS_RETURNING). */
export async function updateCategoriaTitulo(id: string, input: Partial<Omit<CreateCategoriaTituloInput, 'fase_id'>>): Promise<void> {
  const { error } = await supabase.from('estudo_fase_titulo_categoria').update(input).eq('id', id);
  if (error) throw error;
}

export async function deleteCategoriaTitulo(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_titulo_categoria').delete().eq('id', id);
  if (error) {
    console.error('Error deleting categoria de título:', error);
    return false;
  }
  return true;
}

/** Documentos de TODAS as categorias de uma fase de uma vez — evita
 *  N chamadas, uma por categoria. */
export async function getDocumentosTituloDaFase(faseId: string): Promise<Record<string, DocumentoTitulo[]>> {
  const categorias = await getCategoriasTitulo(faseId);
  const categoriaIds = categorias.map((c) => c.id);
  if (categoriaIds.length === 0) return {};

  const { data, error } = await supabase
    .from('estudo_fase_titulo_documento')
    .select('*')
    .in('categoria_id', categoriaIds)
    .order('created_at', { ascending: true });
  if (error || !data) {
    console.error('Error fetching documentos de título:', error);
    return {};
  }

  const porCategoria: Record<string, DocumentoTitulo[]> = {};
  for (const doc of data) {
    if (!porCategoria[doc.categoria_id]) porCategoria[doc.categoria_id] = [];
    porCategoria[doc.categoria_id].push(doc);
  }
  return porCategoria;
}

export async function createDocumentoTitulo(input: CreateDocumentoTituloInput): Promise<DocumentoTitulo> {
  const id = crypto.randomUUID();
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_titulo_documento').insert([{ ...input, id }]);
  if (error) {
    console.error('Error creating documento de título:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_titulo_documento').select('*').eq('id', id).maybeSingle();
  return data;
}

export async function updateDocumentoTitulo(id: string, input: UpdateDocumentoTituloInput): Promise<DocumentoTitulo> {
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_titulo_documento').update(input).eq('id', id);
  if (error) {
    console.error('Error updating documento de título:', error);
    throw error;
  }
  const { data } = await supabase.from('estudo_fase_titulo_documento').select('*').eq('id', id).maybeSingle();
  return data;
}

export async function deleteDocumentoTitulo(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_titulo_documento').delete().eq('id', id);
  if (error) {
    console.error('Error deleting documento de título:', error);
    return false;
  }
  return true;
}

// ============================================
// REGRAS DE APROVAÇÃO (Prova Objetiva) + CÁLCULO AUTOMÁTICO
// ============================================

export async function getRegrasAprovacao(faseId: string): Promise<RegraAprovacao[]> {
  const { data, error } = await supabase.from('estudo_fase_regra_aprovacao').select('*').eq('fase_id', faseId).order('ordem', { ascending: true });
  if (error) {
    console.error('Error fetching regras de aprovação:', error);
    return [];
  }
  return data || [];
}

export async function getMateriasDaRegra(regraId: string): Promise<string[]> {
  const { data, error } = await supabase.from('estudo_fase_regra_materia').select('materia_id').eq('regra_id', regraId);
  if (error) {
    console.error('Error fetching matérias da regra:', error);
    return [];
  }
  return (data || []).map((v) => v.materia_id);
}

export async function createRegraAprovacao(input: CreateRegraAprovacaoInput): Promise<RegraAprovacao> {
  const id = crypto.randomUUID();
  const { materia_ids, ...regraInput } = input;
  let ordem = regraInput.ordem;
  if (ordem == null) {
    const { data: existentes } = await supabase.from('estudo_fase_regra_aprovacao').select('ordem').eq('fase_id', input.fase_id).order('ordem', { ascending: false }).limit(1);
    ordem = (existentes?.[0]?.ordem || 0) + 1;
  }
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_regra_aprovacao').insert([{ ...regraInput, id, ordem }]);
  if (error) {
    console.error('Error creating regra de aprovação:', error);
    throw error;
  }
  if (materia_ids && materia_ids.length > 0) {
    await supabase.from('estudo_fase_regra_materia').insert(materia_ids.map((materia_id) => ({ regra_id: id, materia_id })));
  }
  const { data } = await supabase.from('estudo_fase_regra_aprovacao').select('*').eq('id', id).maybeSingle();
  return data;
}

export async function updateRegraAprovacao(id: string, input: UpdateRegraAprovacaoInput): Promise<RegraAprovacao> {
  const { materia_ids, ...regraInput } = input;
  // BUG_RLS_RETURNING (corrigido 25/set/2026): grava sem .select(), relê separado.
  const { error } = await supabase.from('estudo_fase_regra_aprovacao').update(regraInput).eq('id', id);
  if (error) {
    console.error('Error updating regra de aprovação:', error);
    throw error;
  }
  if (materia_ids) {
    await supabase.from('estudo_fase_regra_materia').delete().eq('regra_id', id);
    if (materia_ids.length > 0) {
      await supabase.from('estudo_fase_regra_materia').insert(materia_ids.map((materia_id) => ({ regra_id: id, materia_id })));
    }
  }
  const { data } = await supabase.from('estudo_fase_regra_aprovacao').select('*').eq('id', id).maybeSingle();
  return data;
}

export async function deleteRegraAprovacao(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_fase_regra_aprovacao').delete().eq('id', id);
  if (error) {
    console.error('Error deleting regra de aprovação:', error);
    return false;
  }
  return true;
}

/** Calcula automaticamente o resultado de cada regra a partir do
 *  CARTÃO-RESPOSTA REAL (estudo_questao_resposta_real) — pedido por
 *  o dono em 22/set/2026, pra funcionar com qualquer banca:
 *  1. Pra cada regra, pega as matérias vinculadas.
 *  2. Busca as questões dessas matérias (via estudo_questao_topico)
 *     que pertencem a essa fase.
 *  3. Cruza com as respostas reais já registradas, soma acertos/erros.
 *  4. Aplica pontos_por_acerto / pontos_desconto_por_erro / peso
 *     dessa regra específica, e verifica o mínimo (se não bateu,
 *     marca eliminado NESSE bloco).
 *  Sem cartão-resposta real registrado ainda, acertos/erros vêm 0 —
 *  nunca inventa um resultado. */
export async function calcularResultadoRegras(faseId: string): Promise<ResultadoNotaFase> {
  // 02/out/2026 — modelagem genérica (edital SEAD/AP IDCAP + PC AP):
  // pontos por acerto por bloco/disciplina, desconto por erro, mínimo
  // por bloco (acertos, % ou pontos), mínimo GLOBAL da objetiva, anulada
  // conta como acerto, e fórmula da nota final (média ponderada, soma,
  // PF = PO + PD, média de PO e PD).
  const regras = await getRegrasAprovacao(faseId);
  const { data: faseData } = await supabase.from('estudo_fase').select('*').eq('id', faseId).single();
  const fase = (faseData || {}) as Partial<Fase>;
  const formula: FormulaNotaFinal = (fase.formula_nota_final as FormulaNotaFinal) || 'media_ponderada';
  const notaMinimaGeral: number | null = fase.nota_minima_geral ?? null;
  const anuladaContaAcerto = fase.anulada_conta_acerto === true;
  const motivosEliminacao: string[] = [];

  const vazio: ResultadoNotaFase = { resultados: [], notaFinal: null, eliminadoGeral: false, formula, notaObjetiva: null, notaDiscursiva: null, origemNotaDiscursiva: null, notaObjetivaMaxima: null, motivosEliminacao };

  // Questões da fase (com situação, pra tratar anuladas)
  const { data: questoesDaFase } = await supabase.from('estudo_questao').select('id, situacao').eq('fase_id', faseId);
  const questaoIdsDaFase = (questoesDaFase || []).map((q) => q.id);
  const anuladas = new Set((questoesDaFase || []).filter((q) => q.situacao === 'anulada').map((q) => q.id));

  const respostaPorQuestao: Record<string, boolean> = {};
  if (questaoIdsDaFase.length > 0) {
    const { data: respostasReais } = await supabase.from('estudo_questao_resposta_real').select('questao_id, correta').in('questao_id', questaoIdsDaFase);
    (respostasReais || []).forEach((r) => { if (r.correta != null) respostaPorQuestao[r.questao_id] = r.correta; });
  }

  // Árvore do conteúdo do cargo — a regra marca a DISCIPLINA, mas a
  // questão costuma estar marcada num subtópico; expande pra todos os
  // descendentes (antes só contava questão marcada na disciplina).
  const filhosPorPai: Record<string, string[]> = {};
  if (fase.cargo_id) {
    const itens = await getConteudoProgramatico(fase.cargo_id);
    itens.forEach((it) => { if (it.parent_id) (filhosPorPai[it.parent_id] ||= []).push(it.id); });
  }
  const expandir = (ids: string[]): string[] => {
    const out = new Set<string>();
    const pilha = [...ids];
    while (pilha.length) {
      const id = pilha.pop()!;
      if (out.has(id)) continue;
      out.add(id);
      (filhosPorPai[id] || []).forEach((f) => pilha.push(f));
    }
    return Array.from(out);
  };

  const resultados: ResultadoRegraAprovacao[] = [];
  let somaPonderada = 0;
  let somaPesos = 0;
  let somaPontos = 0;
  let maximoPossivel = 0;
  let temMaximo = true;
  let eliminadoGeral = false;

  for (const regra of regras) {
    const materiaIds = expandir(await getMateriasDaRegra(regra.id));
    let acertos = 0;
    let erros = 0;

    if (materiaIds.length > 0 && questaoIdsDaFase.length > 0) {
      const { data: vinculos } = await supabase.from('estudo_questao_topico').select('questao_id').in('topico_id', materiaIds).in('questao_id', questaoIdsDaFase);
      const questaoIdsDaRegra = new Set((vinculos || []).map((v) => v.questao_id));
      questaoIdsDaRegra.forEach((qid) => {
        if (anuladas.has(qid)) { if (anuladaContaAcerto) acertos += 1; return; }
        if (respostaPorQuestao[qid] === true) acertos += 1;
        else if (respostaPorQuestao[qid] === false) erros += 1;
      });
    }

    const pontuacao = acertos * regra.pontos_por_acerto - erros * regra.pontos_desconto_por_erro;
    let eliminado = false;
    if (regra.minimo_acertos != null && acertos < regra.minimo_acertos) eliminado = true;
    if (regra.minimo_percentual != null && regra.questoes_previstas) {
      const percentualObtido = (acertos / regra.questoes_previstas) * 100;
      if (percentualObtido < regra.minimo_percentual) eliminado = true;
    }
    if (regra.minimo_pontos != null && pontuacao < regra.minimo_pontos) eliminado = true;
    if (eliminado) { eliminadoGeral = true; motivosEliminacao.push(`Abaixo do mínimo em "${regra.nome}".`); }

    resultados.push({ regra, acertos, erros, pontuacao, eliminado });
    const peso = regra.peso ?? 1;
    somaPonderada += pontuacao * peso;
    somaPesos += peso;
    somaPontos += pontuacao * peso;
    if (regra.questoes_previstas) maximoPossivel += regra.questoes_previstas * regra.pontos_por_acerto * peso;
    else temMaximo = false;
  }

  if (regras.length === 0 && formula === 'media_ponderada') return vazio;

  // PO = soma dos pontos (padrão) ou média ponderada das regras (FCC).
  const mediaPonderadaPO = fase.composicao_nota_objetiva === 'media_ponderada' && somaPesos > 0;
  const notaObjetivaMaxima = regras.length > 0 && temMaximo ? (mediaPonderadaPO ? maximoPossivel / somaPesos : maximoPossivel) : null;
  const temResposta = Object.keys(respostaPorQuestao).length > 0 || anuladas.size > 0;
  const notaObjetiva = regras.length > 0 && temResposta ? (mediaPonderadaPO ? somaPontos / somaPesos : somaPontos) : null;

  // Mínimo global da objetiva
  if (notaObjetiva != null && fase.minimo_objetiva_valor != null) {
    const minimo = fase.minimo_objetiva_tipo === 'percentual'
      ? (notaObjetivaMaxima != null ? (fase.minimo_objetiva_valor / 100) * notaObjetivaMaxima : null)
      : fase.minimo_objetiva_valor;
    if (minimo != null && notaObjetiva < minimo) {
      eliminadoGeral = true;
      motivosEliminacao.push(`Objetiva abaixo do mínimo (${minimo.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} pts).`);
    }
  }

  // Nota discursiva (PD): resultado da própria fase; senão, da fase
  // discursiva do mesmo cargo (comunicado ou nota da fase).
  let notaDiscursiva: number | null = null;
  let origemNotaDiscursiva: string | null = null;
  let faseDaDiscursiva: string | null = null;
  const usaDiscursiva = formula === 'soma_objetiva_discursiva' || formula === 'media_objetiva_discursiva';
  if (usaDiscursiva) {
    const comunicado = await getComunicadoFase(faseId);
    if (comunicado?.nota_discursiva != null) {
      notaDiscursiva = Number(comunicado.nota_discursiva);
      origemNotaDiscursiva = 'Resultado desta fase';
      faseDaDiscursiva = faseId;
    } else if (fase.cargo_id) {
      const { data: irmas } = await supabase.from('estudo_fase').select('id, tipo_fase, nota, modelo_pagina').eq('cargo_id', fase.cargo_id).eq('modelo_pagina', 'discursiva_temas');
      for (const irma of irmas || []) {
        const com = await getComunicadoFase(irma.id);
        const valor = com?.nota_discursiva ?? irma.nota;
        if (valor != null) {
          notaDiscursiva = Number(valor);
          origemNotaDiscursiva = irma.tipo_fase;
          faseDaDiscursiva = irma.id;
          break;
        }
      }
      if (!faseDaDiscursiva && (irmas || []).length > 0) faseDaDiscursiva = irmas![0].id;
    }
    if (!faseDaDiscursiva) faseDaDiscursiva = faseId;
    // Mínimo da discursiva (config da prova discursiva)
    const config = await getDiscursivaConfig(faseDaDiscursiva);
    if (notaDiscursiva != null && config?.nota_minima != null) {
      const minimoPd = config.nota_minima_tipo === 'percentual'
        ? (config.nota_maxima != null ? (config.nota_minima / 100) * config.nota_maxima : null)
        : config.nota_minima;
      if (minimoPd != null && notaDiscursiva < minimoPd) {
        eliminadoGeral = true;
        motivosEliminacao.push(`Discursiva abaixo do mínimo (${minimoPd.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} pts).`);
      }
    }
  }

  const pO = fase.peso_nota_objetiva ?? 1;
  const pD = fase.peso_nota_discursiva ?? 1;
  let notaFinal: number | null = null;
  switch (formula) {
    case 'media_ponderada':
      // Fórmula original (22/set/2026) — mantida idêntica.
      notaFinal = questaoIdsDaFase.length > 0 && somaPesos > 0 ? somaPonderada / somaPesos : null;
      break;
    case 'soma_regras':
      notaFinal = notaObjetiva;
      break;
    case 'soma_objetiva_discursiva':
      notaFinal = notaObjetiva != null || notaDiscursiva != null ? (notaObjetiva ?? 0) * pO + (notaDiscursiva ?? 0) * pD : null;
      break;
    case 'media_objetiva_discursiva':
      notaFinal = notaObjetiva != null || notaDiscursiva != null ? ((notaObjetiva ?? 0) * pO + (notaDiscursiva ?? 0) * pD) / ((pO + pD) || 1) : null;
      break;
  }

  if (notaMinimaGeral != null && notaFinal != null && notaFinal < notaMinimaGeral) {
    eliminadoGeral = true;
    motivosEliminacao.push(`Nota final abaixo do mínimo geral (${notaMinimaGeral}).`);
  }
  return { resultados, notaFinal, eliminadoGeral, formula, notaObjetiva, notaDiscursiva, origemNotaDiscursiva, notaObjetivaMaxima, motivosEliminacao };
}

// ============================================
// CARTÃO-RESPOSTA REAL (opcional, por questão)
// ============================================

export async function getRespostasReaisPorQuestaoIds(questaoIds: string[]): Promise<Record<string, QuestaoRespostaReal>> {
  if (questaoIds.length === 0) return {};
  const { data, error } = await supabase.from('estudo_questao_resposta_real').select('*').in('questao_id', questaoIds);
  if (error) {
    console.error('Error fetching respostas reais em lote:', error);
    return {};
  }
  const mapa: Record<string, QuestaoRespostaReal> = {};
  (data || []).forEach((r) => { mapa[r.questao_id] = r; });
  return mapa;
}

// Salva (ou substitui) o que o usuário marcou de verdade naquela questão.
// Calcula `correta` sozinho comparando com a alternativa correta — exceto
// discursiva, que fica sempre null (não dá pra saber automaticamente).
export async function salvarRespostaReal(questaoId: string, respostaMarcada: string): Promise<void> {
  const questao = await getQuestaoById(questaoId);
  if (!questao) throw new Error('Questão não encontrada.');

  let correta: boolean | null = null;
  if (questao.tipo !== 'discursiva') {
    const alternativas = await getAlternativas(questaoId);
    correta = alternativas.find((a) => a.correta)?.letra === respostaMarcada;
  }

  const { error: deleteError } = await supabase.from('estudo_questao_resposta_real').delete().eq('questao_id', questaoId);
  if (deleteError) {
    console.error('Error limpando resposta real anterior:', deleteError);
    throw deleteError;
  }

  const { error } = await supabase.from('estudo_questao_resposta_real').insert([{
    id: crypto.randomUUID(), questao_id: questaoId, resposta_marcada: respostaMarcada, correta,
  }]);
  if (error) {
    console.error('Error salvando resposta real:', error);
    throw error;
  }
}

export async function removerRespostaReal(questaoId: string): Promise<void> {
  const { error } = await supabase.from('estudo_questao_resposta_real').delete().eq('questao_id', questaoId);
  if (error) {
    console.error('Error removendo resposta real:', error);
    throw error;
  }
}

// ============================================
// IMPORTAÇÃO EM LOTE (a partir do markdown parseado)
// ============================================

export interface ResumoImportacao {
  importadas: number;
  puladasDuplicadas: number;
  semDisciplinaEncontrada: number;
  /** Quantas questões vieram com a tag [TOPICO: ...] e bateram
   *  exatamente com um item da árvore (tópico/subtópico, não só
   *  disciplina) — pedido em 31/ago/2026. */
  topicoExatoEncontrado: number;
}

export async function importarQuestoesDeMarkdown(
  faseId: string,
  cargoId: string,
  questoesParseadas: QuestaoParseada[],
  gabaritoMap: Map<number, string>,
  /** Callback opcional pra acompanhar o progresso — pedido por
   *  o dono em 31/ago/2026 (barra de progresso na importação).
   *  Chamado a cada questão processada, com o total pra calcular %. */
  onProgress?: (processadas: number, total: number) => void
): Promise<ResumoImportacao> {
  const existentes = await getQuestoes(faseId);
  const formatoFase = (await getFaseById(faseId))?.formato_questoes ?? null;
  const numerosExistentes = new Set(existentes.map((q) => q.numero_na_prova).filter((n): n is number => n != null));
  // Corrigido em 16/set/2026: BUG REAL — muitas provas numeram as
  // questões POR DISCIPLINA (ex: Geografia 1-10, História 1-10),
  // reiniciando a numeração em cada matéria. O sistema tratava
  // qualquer colisão de número como duplicata e PULAVA a questão
  // inteira, mesmo quando o enunciado era completamente diferente —
  // causando perda silenciosa de questões novas (ex: importar
  // Geografia/História depois de Língua Portuguesa, com números que
  // reiniciam do 1, fazia tudo ser descartado como "já existe").
  // Agora só marca como duplicata de verdade se o número BATER *e* o
  // enunciado for parecido (≥70% de similaridade de texto).
  const enunciadoPorNumero = new Map<number, string[]>();
  existentes.forEach((q) => {
    if (q.numero_na_prova != null) {
      if (!enunciadoPorNumero.has(q.numero_na_prova)) enunciadoPorNumero.set(q.numero_na_prova, []);
      enunciadoPorNumero.get(q.numero_na_prova)!.push(q.enunciado);
    }
  });

  const itensConteudo = await getConteudoProgramatico(cargoId);
  const disciplinasRaiz = itensConteudo.filter((i) => !i.parent_id);
  function acharDisciplina(nome: string | null): string | null {
    if (!nome) return null;
    const alvo = nome.trim().toLowerCase();
    return disciplinasRaiz.find((d) => d.texto.trim().toLowerCase() === alvo)?.id || null;
  }

  // Caminho completo de cada item da árvore (ex: "Língua Portuguesa >
  // Concordância > Concordância Verbal"), pra casar com a tag
  // [TOPICO: ...] do markdown — pedido em 31/ago/2026,
  // pra identificar tópico/subtópico automaticamente, não só a
  // disciplina raiz.
  const porId = new Map(itensConteudo.map((i) => [i.id, i]));
  function construirCaminho(itemId: string): string {
    const partes: string[] = [];
    let atualId: string | null = itemId;
    while (atualId) {
      const item = porId.get(atualId);
      if (!item) break;
      partes.unshift(item.texto.trim());
      atualId = item.parent_id;
    }
    return partes.join(' > ');
  }
  const caminhoParaId = new Map<string, string>();
  for (const item of itensConteudo) {
    caminhoParaId.set(construirCaminho(item.id).toLowerCase(), item.id);
  }
  function acharPorCaminho(caminho: string | null): string | null {
    if (!caminho) return null;
    const exato = caminhoParaId.get(caminho.trim().toLowerCase());
    if (exato) return exato;

    // Casamento aproximado — pedido em 16/set/2026: a IA
    // já manda o caminho até o subtópico, mas uma diferença mínima de
    // grafia (acento, espaço, plural) fazia o casamento EXATO falhar e
    // cair pra disciplina inteira. Aqui, se o último segmento do
    // caminho sugerido pela IA bater por similaridade de texto (≥80%)
    // com o nome de algum item da árvore, usa esse item — mesmo que o
    // caminho completo não seja idêntico.
    const ultimoSegmento = caminho.split('>').pop()?.trim();
    if (!ultimoSegmento) return null;
    let melhorId: string | null = null;
    let melhorPercentual = 0;
    for (const item of itensConteudo) {
      const percentual = similaridadeTexto(ultimoSegmento, item.texto);
      if (percentual > melhorPercentual) {
        melhorPercentual = percentual;
        melhorId = item.id;
      }
    }
    return classificarSimilaridade(melhorPercentual) ? melhorId : null;
  }

  let importadas = 0;
  let puladasDuplicadas = 0;
  let semDisciplinaEncontrada = 0;
  let topicoExatoEncontrado = 0;

  for (let i = 0; i < questoesParseadas.length; i++) {
    const q = questoesParseadas[i];
    if (numerosExistentes.has(q.numero)) {
      const enunciadosExistentes = enunciadoPorNumero.get(q.numero) || [];
      const pareceIgual = enunciadosExistentes.some((e) => similaridadeTexto(q.enunciado, e) >= 70);
      if (pareceIgual) {
        puladasDuplicadas += 1;
        onProgress?.(i + 1, questoesParseadas.length);
        continue;
      }
      // Número colidiu mas o enunciado é diferente — provavelmente a
      // prova numera por disciplina (reinicia a cada matéria). Não é
      // duplicata de verdade, então segue e importa normalmente.
    }

    // 02/out/2026 — questão que veio COM alternativas (A)...(E) é
    // sempre múltipla escolha, como antes. Sem alternativas, o tipo
    // não fica claro no markdown: usa o formato da prova definido na
    // fase (C/E ganha as alternativas Certo/Errado; discursiva fica
    // sem alternativas). Sem formato na fase, mantém o comportamento
    // antigo (múltipla escolha).
    let tipo: TipoQuestao = 'multipla_escolha';
    let alternativasImportadas = q.alternativas;
    if (q.alternativas.length === 0) {
      if (formatoFase === 'certo_errado') {
        tipo = 'certo_errado';
        alternativasImportadas = [
          { letra: 'C', texto: 'Certo', correta: false },
          { letra: 'E', texto: 'Errado', correta: false },
        ];
      } else if (formatoFase === 'discursiva') {
        tipo = 'discursiva';
      }
    }

    const criada = await createQuestao({
      fase_id: faseId,
      numero_na_prova: q.numero,
      tipo,
      texto_apoio: q.textoApoio,
      enunciado: q.enunciado,
    });

    if (alternativasImportadas.length > 0) {
      await setAlternativas(
        criada.id,
        alternativasImportadas.map((a) => ({
          letra: a.letra,
          texto: a.texto,
          correta: gabaritoMap.size > 0 ? gabaritoMap.get(q.numero) === a.letra : a.correta,
        }))
      );
    }

    const topicoExatoId = acharPorCaminho(q.topicoCaminho);
    if (topicoExatoId) {
      await setTopicosDaQuestao(criada.id, [topicoExatoId]);
      topicoExatoEncontrado += 1;
    } else {
      const disciplinaId = acharDisciplina(q.disciplina);
      if (disciplinaId) {
        await setTopicosDaQuestao(criada.id, [disciplinaId]);
      } else {
        semDisciplinaEncontrada += 1;
      }
    }

    importadas += 1;
    onProgress?.(i + 1, questoesParseadas.length);
  }

  return { importadas, puladasDuplicadas, semDisciplinaEncontrada, topicoExatoEncontrado };
}

// ============================================
// DESEMPENHO POR DISCIPLINA DA FASE (resultado real da prova)
// ============================================

export async function getResultadosDisciplinaDaFase(faseId: string): Promise<FaseDisciplinaResultado[]> {
  const { data, error } = await supabase.from('estudo_fase_disciplina_resultado').select('*').eq('fase_id', faseId);
  if (error) {
    console.error('Error fetching desempenho por disciplina:', error);
    return [];
  }
  return data || [];
}

// Upsert manual (sem .select() encadeado, seguindo o padrão do projeto):
// apaga o registro anterior daquela disciplina nessa fase (se existir) e
// insere o novo — mais simples que tentar decidir insert vs update aqui.
export async function salvarResultadoDisciplina(faseId: string, disciplinaId: string, acertos: number, erros: number): Promise<void> {
  const { error: deleteError } = await supabase
    .from('estudo_fase_disciplina_resultado')
    .delete()
    .eq('fase_id', faseId)
    .eq('disciplina_id', disciplinaId);
  if (deleteError) {
    console.error('Error limpando resultado anterior da disciplina:', deleteError);
    throw deleteError;
  }

  const { error } = await supabase.from('estudo_fase_disciplina_resultado').insert([{
    id: crypto.randomUUID(), fase_id: faseId, disciplina_id: disciplinaId, acertos, erros,
  }]);
  if (error) {
    console.error('Error salvando resultado da disciplina:', error);
    throw error;
  }
}

// Soma o resultado OFICIAL (lançado manualmente na fase) de todas as
// provas de um cargo, por disciplina — usado no dashboard de desempenho
// (Fase 5) ao lado da análise baseada em treino/simulado.
export async function getResultadosDisciplinaDoCargo(cargoId: string): Promise<Record<string, { acertos: number; erros: number }>> {
  const { data: fases } = await supabase.from('estudo_fase').select('id').eq('cargo_id', cargoId);
  const faseIds = (fases || []).map((f) => f.id);
  if (faseIds.length === 0) return {};

  const { data: resultados } = await supabase
    .from('estudo_fase_disciplina_resultado')
    .select('disciplina_id, acertos, erros')
    .in('fase_id', faseIds);

  const agrupado: Record<string, { acertos: number; erros: number }> = {};
  (resultados || []).forEach((r) => {
    if (!agrupado[r.disciplina_id]) agrupado[r.disciplina_id] = { acertos: 0, erros: 0 };
    agrupado[r.disciplina_id].acertos += r.acertos;
    agrupado[r.disciplina_id].erros += r.erros;
  });
  return agrupado;
}

// ============================================
// CONTEÚDO PROGRAMÁTICO (Fase 2)
// ============================================

export async function getConteudoProgramatico(cargoId: string): Promise<ConteudoItem[]> {
  const { data, error } = await supabase
    .from('estudo_conteudo_programatico')
    .select('*')
    .eq('cargo_id', cargoId)
    .order('ordem', { ascending: true });

  if (error) {
    console.error('Error fetching conteúdo programático:', error);
    return [];
  }
  return data || [];
}

/** Árvore de conteúdo programático AVULSA/reaproveitável (sem cargo)
 *  do usuário — pedido em 16/set/2026, pra permitir
 *  marcar/sugerir tópico também em questões avulsas, que antes só
 *  mostravam a mensagem "sem conteúdo programático" e nunca tinham
 *  acesso a um seletor de tópicos de verdade. */
export async function getConteudoProgramaticoAvulso(): Promise<ConteudoItem[]> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('estudo_conteudo_programatico')
    .select('*')
    .eq('owner_id', userId)
    .is('cargo_id', null)
    .order('ordem', { ascending: true });

  if (error) {
    console.error('Error fetching conteúdo programático avulso:', error);
    return [];
  }
  return data || [];
}

// Monta a árvore a partir da lista plana que vem do banco — evita ficar
// fazendo uma consulta por nível.
export function montarArvoreConteudo(itens: ConteudoItem[]): ConteudoItemComFilhos[] {
  const porId = new Map<string, ConteudoItemComFilhos>();
  itens.forEach((item) => porId.set(item.id, { ...item, filhos: [] }));

  const raizes: ConteudoItemComFilhos[] = [];
  itens.forEach((item) => {
    const no = porId.get(item.id)!;
    if (item.parent_id && porId.has(item.parent_id)) {
      porId.get(item.parent_id)!.filhos.push(no);
    } else {
      raizes.push(no);
    }
  });
  return raizes;
}

export async function createConteudoItem(input: CreateConteudoItemInput): Promise<ConteudoItem> {
  const id = crypto.randomUUID();
  const { data: userData } = await supabase.auth.getUser();
  const ownerId = userData?.user?.id;
  if (!ownerId) throw new Error('Usuário não autenticado.');
  const { error } = await supabase.from('estudo_conteudo_programatico').insert([{ ...input, id, owner_id: ownerId }]);
  if (error) {
    console.error('Error creating item de conteúdo programático:', error);
    throw error;
  }

  const { data, error: fetchError } = await supabase
    .from('estudo_conteudo_programatico')
    .select('*')
    .eq('id', id)
    .single();
  if (fetchError || !data) {
    console.error('Error fetching item recém-criado:', fetchError);
    throw fetchError || new Error('Item criado, mas não foi possível recarregá-lo.');
  }
  return data;
}

export async function updateConteudoItem(id: string, input: UpdateConteudoItemInput): Promise<ConteudoItem> {
  const { error } = await supabase.from('estudo_conteudo_programatico').update(input).eq('id', id);
  if (error) {
    console.error('Error updating item de conteúdo programático:', error);
    throw error;
  }

  const { data, error: fetchError } = await supabase
    .from('estudo_conteudo_programatico')
    .select('*')
    .eq('id', id)
    .single();
  if (fetchError || !data) {
    console.error('Error fetching item atualizado:', fetchError);
    throw fetchError || new Error('Item atualizado, mas não foi possível recarregá-lo.');
  }
  return data;
}

// on delete cascade na migration já cuida de apagar os filhos junto.
export async function deleteConteudoItem(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_conteudo_programatico').delete().eq('id', id);
  if (error) {
    console.error('Error deleting item de conteúdo programático:', error);
    return false;
  }
  return true;
}

// Duplica um nó e toda a sub-árvore dele (filhos, netos...) dentro do
// MESMO cargo, como irmão do original. Só o texto do nó raiz duplicado
// ganha "(cópia)" — os filhos mantêm o texto original.
export async function duplicateConteudoItem(cargoId: string, original: ConteudoItem): Promise<ConteudoItem> {
  const todos = await getConteudoProgramatico(cargoId);
  const arvore = montarArvoreConteudo(todos);

  function encontrar(nos: ConteudoItemComFilhos[], id: string): ConteudoItemComFilhos | null {
    for (const no of nos) {
      if (no.id === id) return no;
      const achado = encontrar(no.filhos, id);
      if (achado) return achado;
    }
    return null;
  }

  const noOriginal = encontrar(arvore, original.id);
  if (!noOriginal) throw new Error('Item não encontrado pra duplicar.');

  const irmaos = todos.filter((i) => i.parent_id === original.parent_id);
  const proximaOrdem = irmaos.length > 0 ? Math.max(...irmaos.map((i) => i.ordem)) + 1 : 0;

  async function clonar(no: ConteudoItemComFilhos, novoParentId: string | null, texto: string, ordem: number): Promise<ConteudoItem> {
    const criado = await createConteudoItem({
      cargo_id: cargoId,
      parent_id: novoParentId,
      texto,
      ordem,
    });
    for (let i = 0; i < no.filhos.length; i++) {
      await clonar(no.filhos[i], criado.id, no.filhos[i].texto, i);
    }
    return criado;
  }

  return clonar(noOriginal, original.parent_id, `${original.texto} (cópia)`, proximaOrdem);
}

// Copia a árvore INTEIRA de um cargo de origem (pode ser de outro
// concurso) pra dentro do cargo de destino, preservando a hierarquia.
// Usado pelo fluxo "puxar conteúdo programático de outro cargo/concurso".
export async function copiarConteudoDeCargo(cargoOrigemId: string, cargoDestinoId: string): Promise<void> {
  const itensOrigem = await getConteudoProgramatico(cargoOrigemId);
  const arvore = montarArvoreConteudo(itensOrigem);

  async function clonar(no: ConteudoItemComFilhos, novoParentId: string | null): Promise<void> {
    const criado = await createConteudoItem({
      cargo_id: cargoDestinoId,
      parent_id: novoParentId,
      texto: no.texto,
      ordem: no.ordem,
    });
    for (const filho of no.filhos) {
      await clonar(filho, criado.id);
    }
  }

  for (const raiz of arvore) {
    await clonar(raiz, null);
  }
}

/** Disciplinas "avulsas" — sobraram de concursos/cargos já excluídos,
 *  mas continuam guardadas pra reaproveitar (pedido em
 *  31/ago/2026). Cada uma é uma raiz independente (pode escolher só
 *  algumas, não precisa ser tudo-ou-nada do cargo antigo inteiro). */
export async function getDisciplinasReutilizaveis(): Promise<ConteudoItem[]> {
  const { data, error } = await supabase
    .from('estudo_conteudo_programatico')
    .select('*')
    .is('cargo_id', null)
    .is('parent_id', null)
    .order('texto', { ascending: true });
  if (error) {
    console.error('Error fetching disciplinas reutilizáveis:', error);
    return [];
  }
  return data || [];
}

/** Copia a árvore inteira de uma disciplina avulsa (e seus
 *  descendentes) pra dentro do cargo de destino — mesma lógica de
 *  clonagem de copiarConteudoDeCargo, só que a partir de uma raiz
 *  específica em vez de um cargo_id. */
export async function copiarConteudoDeItemOrfao(itemOrigemId: string, cargoDestinoId: string): Promise<void> {
  const { data: todosOrfaos, error } = await supabase
    .from('estudo_conteudo_programatico')
    .select('*')
    .is('cargo_id', null);
  if (error) {
    console.error('Error fetching conteúdo avulso pra copiar:', error);
    throw error;
  }

  const arvoreCompleta = montarArvoreConteudo(todosOrfaos || []);
  function encontrar(nos: ConteudoItemComFilhos[]): ConteudoItemComFilhos | null {
    for (const no of nos) {
      if (no.id === itemOrigemId) return no;
      const achado = encontrar(no.filhos);
      if (achado) return achado;
    }
    return null;
  }
  const raiz = encontrar(arvoreCompleta);
  if (!raiz) throw new Error('Disciplina avulsa não encontrada.');

  async function clonar(no: ConteudoItemComFilhos, novoParentId: string | null): Promise<void> {
    const criado = await createConteudoItem({
      cargo_id: cargoDestinoId,
      parent_id: novoParentId,
      texto: no.texto,
      ordem: no.ordem,
    });
    for (const filho of no.filhos) {
      await clonar(filho, criado.id);
    }
  }
  await clonar(raiz, null);
}

export interface ResultadoImportacaoConteudo {
  criados: number;
  reaproveitadosNoCargo: number;
  jaExisteEmOutroConcurso: { texto: string; cargoNome: string }[];
}

/** Importa em lote uma lista de itens (já no formato plano do parser),
 *  criando a árvore de conteúdo programático pra esse cargo. Pedido por
 *  o dono em 14/set/2026: evitar ter que cadastrar item por item (são
 *  vários subitens), e "alertar caso a matéria e o subitem já tenha sido
 *  cadastrado em outra prova, não duplicar informação e sim reaproveitar
 *  o que tá feito".
 *
 *  Reaproveitamento tem 2 níveis, porque cada linha do banco só pertence
 *  a UM cargo (não dá pra uma disciplina ser literalmente a mesma linha
 *  em 2 concursos diferentes):
 *  1. DENTRO do próprio cargo: se o item colado já existe nesse cargo
 *     (mesmo texto, mesmo pai), reaproveita a linha existente de verdade
 *     — não cria duplicata. Evita duplicar se você colar um conteúdo
 *     que já tinha registrado parcialmente.
 *  2. Em OUTRO concurso: não dá pra reaproveitar a linha (schema não
 *     permite), mas o retorno avisa quais itens colados já existem em
 *     outro concurso seu — pra você saber que não está "inventando"
 *     conteúdo novo, só recriando uma estrutura que você já tinha
 *     descrito antes (não precisou redigitar do zero, mesmo criando uma
 *     linha nova aqui).
 */
export async function importarConteudoProgramatico(
  cargoId: string,
  itens: { texto: string; nivel: number }[],
  onProgresso?: (processados: number, total: number) => void
): Promise<ResultadoImportacaoConteudo> {
  const existentesNoCargo = await getConteudoProgramatico(cargoId);

  const { data: userData } = await supabase.auth.getUser();
  const ownerId = userData?.user?.id;
  if (!ownerId) throw new Error('Usuário não autenticado.');

  // Busca, em qualquer OUTRO cargo do mesmo dono, itens com texto igual
  // a algum dos que estão sendo importados — só pra montar o alerta,
  // não afeta o que é criado.
  const textosNormalizados = new Set(itens.map((i) => i.texto.trim().toLowerCase()));
  const { data: candidatosOutrosCargos } = await supabase
    .from('estudo_conteudo_programatico')
    .select('texto, cargo_id, estudo_cargo!inner(nome_cargo)')
    .eq('owner_id', ownerId)
    .neq('cargo_id', cargoId)
    .not('cargo_id', 'is', null);

  const jaExisteEmOutroConcurso: { texto: string; cargoNome: string }[] = [];
  const jaAlertado = new Set<string>();
  for (const c of candidatosOutrosCargos || []) {
    const norm = (c.texto as string).trim().toLowerCase();
    if (textosNormalizados.has(norm) && !jaAlertado.has(norm)) {
      jaAlertado.add(norm);
      const nomeCargo = (c as any).estudo_cargo?.nome_cargo || 'outro concurso';
      jaExisteEmOutroConcurso.push({ texto: c.texto as string, cargoNome: nomeCargo });
    }
  }

  // idPorNivel[n] = id do último item criado/reaproveitado nesse nível —
  // define quem é o pai do próximo item de nível n+1.
  const idPorNivel = new Map<number, string | null>();
  let criados = 0;
  let reaproveitadosNoCargo = 0;

  for (let i = 0; i < itens.length; i++) {
    const item = itens[i];
    const parentId = item.nivel > 2 ? idPorNivel.get(item.nivel - 1) ?? null : null;
    const textoNorm = item.texto.trim().toLowerCase();

    const existente = existentesNoCargo.find((e) => e.parent_id === parentId && e.texto.trim().toLowerCase() === textoNorm);
    if (existente) {
      idPorNivel.set(item.nivel, existente.id);
      reaproveitadosNoCargo++;
    } else {
      const criado = await createConteudoItem({ cargo_id: cargoId, parent_id: parentId, texto: item.texto });
      existentesNoCargo.push(criado); // pra um filho do MESMO import poder reaproveitar se repetir
      idPorNivel.set(item.nivel, criado.id);
      criados++;
    }

    // Zera os níveis mais fundos — um novo item nesse nível encerra
    // qualquer "ramo" anterior mais profundo.
    for (const n of Array.from(idPorNivel.keys())) {
      if (n > item.nivel) idPorNivel.delete(n);
    }
    onProgresso?.(i + 1, itens.length);
  }

  return { criados, reaproveitadosNoCargo, jaExisteEmOutroConcurso };
}

// ============================================
// QUESTÕES (Fase 3)
// ============================================

export async function contarQuestoesDoConcurso(concursoId: string): Promise<number> {
  const { data: cargos } = await supabase.from('estudo_cargo').select('id').eq('concurso_id', concursoId);
  const cargoIds = (cargos || []).map((c) => c.id);
  if (cargoIds.length === 0) return 0;

  const { data: fases } = await supabase.from('estudo_fase').select('id').in('cargo_id', cargoIds);
  const faseIds = (fases || []).map((f) => f.id);
  if (faseIds.length === 0) return 0;

  const { count, error } = await supabase.from('estudo_questao').select('id', { count: 'exact', head: true }).in('fase_id', faseIds);
  if (error) {
    console.error('Error contando questões do concurso:', error);
    return 0;
  }
  return count || 0;
}

export async function contarQuestoesDaFase(faseId: string): Promise<number> {
  const { count, error } = await supabase.from('estudo_questao').select('id', { count: 'exact', head: true }).eq('fase_id', faseId);
  if (error) {
    console.error('Error contando questões da fase:', error);
    return 0;
  }
  return count || 0;
}

export async function getQuestoes(faseId: string): Promise<Questao[]> {
  const { data, error } = await supabase
    .from('estudo_questao')
    .select('*')
    .eq('fase_id', faseId)
    .order('numero_na_prova', { ascending: true, nullsFirst: false });

  if (error) {
    console.error('Error fetching questões:', error);
    return [];
  }
  return data || [];
}

export async function getQuestaoById(id: string): Promise<Questao | null> {
  const { data, error } = await supabase.from('estudo_questao').select('*').eq('id', id).single();
  if (error) {
    console.error('Error fetching questão:', error);
    return null;
  }
  return data;
}

/** Contexto de onde uma questão está vinculada (concurso/cargo), só
 *  preenchido quando fase_id não é nulo. */
export type QuestaoDoBanco = Questao & {
  concursoId: string | null;
  concursoNome: string | null;
  cargoId: string | null;
  cargoNome: string | null;
  /** Pedido em 14/set/2026: filtros de banca/cargo/
   *  escolaridade no Banco de Questões, iguais aos já usados no resto
   *  do módulo. */
  banca: string | null;
  escolaridade: string | null;
  /** Letra da alternativa correta, já resolvida em lote — pedido por
   *  o dono em 31/ago/2026: "ao visualizar a questão, quero que
   *  apareça qual é a alternativa correta" (sem precisar abrir cada
   *  uma pra editar). Null pra discursivas ou sem gabarito marcado. */
  gabaritoLetra: string | null;
  /** Tópicos de conteúdo programático vinculados a essa questão — pra
   *  filtro por matéria e pro badge de tag na listagem. Pedido por
   *  o dono em 14/set/2026. */
  topicoIds: string[];
};

/** Banco de Questões — pedido em 30/ago/2026: lista TODAS
 *  as questões do usuário, avulsas ou vinculadas a alguma prova, num
 *  lugar só. RLS (owner_id = auth.uid()) já garante que só vêm
 *  questões do próprio usuário, mesmo as sem fase_id. */
export async function getBancoQuestoes(): Promise<QuestaoDoBanco[]> {
  const { data: questoes, error } = await supabase
    .from('estudo_questao')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching banco de questões:', error);
    return [];
  }
  if (!questoes || questoes.length === 0) return [];

  const questaoIds = questoes.map((q) => q.id);
  const { data: vinculos } = await supabase.from('estudo_questao_topico').select('questao_id, topico_id').in('questao_id', questaoIds);
  const topicosPorQuestao = new Map<string, string[]>();
  (vinculos || []).forEach((v) => {
    if (!topicosPorQuestao.has(v.questao_id)) topicosPorQuestao.set(v.questao_id, []);
    topicosPorQuestao.get(v.questao_id)!.push(v.topico_id);
  });

  const faseIds = Array.from(new Set(questoes.map((q) => q.fase_id).filter((id): id is string => !!id)));
  if (faseIds.length === 0) {
    const alternativasPorQuestao = await getAlternativasPorQuestaoIds(questaoIds);
    return questoes.map((q) => ({
      ...q,
      concursoId: null,
      concursoNome: null,
      cargoId: null,
      cargoNome: null,
      banca: null,
      escolaridade: null,
      gabaritoLetra: alternativasPorQuestao[q.id]?.find((a) => a.correta)?.letra || null,
      topicoIds: topicosPorQuestao.get(q.id) || [],
    }));
  }

  const { data: fases } = await supabase
    .from('estudo_fase')
    .select('id, cargo_id, estudo_cargo(id, nome_cargo, escolaridade, concurso_id, estudo_concurso(id, nome, banca))')
    .in('id', faseIds);

  const contextoPorFase = new Map<string, { concursoId: string | null; concursoNome: string | null; cargoId: string | null; cargoNome: string | null; banca: string | null; escolaridade: string | null }>();
  for (const f of fases || []) {
    const cargo = (f as any).estudo_cargo;
    contextoPorFase.set(f.id, {
      cargoId: cargo?.id || null,
      cargoNome: cargo?.nome_cargo || null,
      escolaridade: cargo?.escolaridade || null,
      concursoId: cargo?.estudo_concurso?.id || null,
      concursoNome: cargo?.estudo_concurso?.nome || null,
      banca: cargo?.estudo_concurso?.banca || null,
    });
  }

  const alternativasPorQuestao = await getAlternativasPorQuestaoIds(questaoIds);

  return questoes.map((q) => ({
    ...q,
    concursoId: q.fase_id ? contextoPorFase.get(q.fase_id)?.concursoId || null : null,
    concursoNome: q.fase_id ? contextoPorFase.get(q.fase_id)?.concursoNome || null : null,
    cargoId: q.fase_id ? contextoPorFase.get(q.fase_id)?.cargoId || null : null,
    cargoNome: q.fase_id ? contextoPorFase.get(q.fase_id)?.cargoNome || null : null,
    banca: q.fase_id ? contextoPorFase.get(q.fase_id)?.banca || null : null,
    escolaridade: q.fase_id ? contextoPorFase.get(q.fase_id)?.escolaridade || null : null,
    gabaritoLetra: alternativasPorQuestao[q.id]?.find((a) => a.correta)?.letra || null,
    topicoIds: topicosPorQuestao.get(q.id) || [],
  }));
}

export interface CorrespondenciaDuplicidade {
  questaoId: string;
  percentual: number;
  classificacao: 'duplicada' | 'possivel_duplicada';
  enunciado: string;
  concursoNome: string | null;
  cargoNome: string | null;
  banca: string | null;
  avulsa: boolean;
}

/** Detecção de duplicidade/recorrência entre questões do próprio
 *  usuário — Opção A confirmada em 14/set/2026: compara
 *  TEXTO normalizado (trigramas + Jaccard), sem gastar IA. Roda sobre
 *  todas as questões de uma vez (O(n²), mas n é pequeno o bastante —
 *  centenas de questões, não milhares — pra rodar em memória sem
 *  problema). Retorna, por questão, as correspondências encontradas
 *  (não retorna nada pra quem não tem nenhuma). */
export async function getCorrespondenciasDuplicidade(): Promise<Record<string, CorrespondenciaDuplicidade[]>> {
  const { data: questoes, error } = await supabase.from('estudo_questao').select('id, enunciado, fase_id').eq('situacao', 'vigente');
  if (error || !questoes || questoes.length < 2) return {};

  const faseIds = Array.from(new Set(questoes.map((q) => q.fase_id).filter((id): id is string => !!id)));
  const contextoPorFase = new Map<string, { concursoNome: string | null; cargoNome: string | null; banca: string | null }>();
  if (faseIds.length > 0) {
    const { data: fases } = await supabase.from('estudo_fase').select('id, cargo_id, estudo_cargo(nome_cargo, concurso_id, estudo_concurso(nome, banca))').in('id', faseIds);
    for (const f of fases || []) {
      const cargo = (f as any).estudo_cargo;
      contextoPorFase.set(f.id, {
        cargoNome: cargo?.nome_cargo || null,
        concursoNome: cargo?.estudo_concurso?.nome || null,
        banca: cargo?.estudo_concurso?.banca || null,
      });
    }
  }

  function contexto(faseId: string | null) {
    if (!faseId) return { concursoNome: null, cargoNome: null, banca: null, avulsa: true };
    const c = contextoPorFase.get(faseId);
    return { concursoNome: c?.concursoNome || null, cargoNome: c?.cargoNome || null, banca: c?.banca || null, avulsa: false };
  }

  const resultado: Record<string, CorrespondenciaDuplicidade[]> = {};

  for (let i = 0; i < questoes.length; i++) {
    for (let j = i + 1; j < questoes.length; j++) {
      const a = questoes[i];
      const b = questoes[j];
      const percentual = similaridadeTexto(a.enunciado, b.enunciado);
      const classificacao = classificarSimilaridade(percentual);
      if (!classificacao) continue;

      if (!resultado[a.id]) resultado[a.id] = [];
      if (!resultado[b.id]) resultado[b.id] = [];
      resultado[a.id].push({ questaoId: b.id, percentual, classificacao, enunciado: b.enunciado, ...contexto(b.fase_id) });
      resultado[b.id].push({ questaoId: a.id, percentual, classificacao, enunciado: a.enunciado, ...contexto(a.fase_id) });
    }
  }

  return resultado;
}

export async function getAlternativas(questaoId: string): Promise<QuestaoAlternativa[]> {
  const { data, error } = await supabase
    .from('estudo_questao_alternativa')
    .select('*')
    .eq('questao_id', questaoId)
    .order('letra', { ascending: true });

  if (error) {
    console.error('Error fetching alternativas:', error);
    return [];
  }
  return data || [];
}

// Busca as alternativas de várias questões de uma vez (usado na tela de
// resolução, pra não fazer uma consulta por questão).
export async function getAlternativasPorQuestaoIds(questaoIds: string[]): Promise<Record<string, QuestaoAlternativa[]>> {
  if (questaoIds.length === 0) return {};
  const { data, error } = await supabase
    .from('estudo_questao_alternativa')
    .select('*')
    .in('questao_id', questaoIds)
    .order('letra', { ascending: true });

  if (error) {
    console.error('Error fetching alternativas em lote:', error);
    return {};
  }

  const agrupado: Record<string, QuestaoAlternativa[]> = {};
  for (const alt of data || []) {
    if (!agrupado[alt.questao_id]) agrupado[alt.questao_id] = [];
    agrupado[alt.questao_id].push(alt);
  }
  return agrupado;
}

export async function getTopicoIdsDaQuestao(questaoId: string): Promise<string[]> {
  const { data, error } = await supabase.from('estudo_questao_topico').select('topico_id').eq('questao_id', questaoId);
  if (error) {
    console.error('Error fetching tópicos da questão:', error);
    return [];
  }
  return (data || []).map((r) => r.topico_id);
}

export async function getHistoricoGabarito(questaoId: string): Promise<QuestaoGabaritoHistorico[]> {
  const { data, error } = await supabase
    .from('estudo_questao_gabarito_historico')
    .select('*')
    .eq('questao_id', questaoId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching histórico de gabarito:', error);
    return [];
  }
  return data || [];
}

export async function getQuestaoCompleta(id: string): Promise<QuestaoCompleta | null> {
  const questao = await getQuestaoById(id);
  if (!questao) return null;
  const [alternativas, topicoIds, historico] = await Promise.all([
    getAlternativas(id),
    getTopicoIdsDaQuestao(id),
    getHistoricoGabarito(id),
  ]);
  return { ...questao, alternativas, topicoIds, historico };
}

export async function createQuestao(input: CreateQuestaoInput): Promise<Questao> {
  const id = crypto.randomUUID();
  const { data: userData } = await supabase.auth.getUser();
  const ownerId = userData?.user?.id;
  if (!ownerId) throw new Error('Usuário não autenticado.');
  const { error } = await supabase.from('estudo_questao').insert([{ ...input, id, owner_id: ownerId }]);
  if (error) {
    console.error('Error creating questão:', error);
    throw error;
  }
  const criada = await getQuestaoById(id);
  if (!criada) throw new Error('Questão criada, mas não foi possível recarregá-la.');
  return criada;
}

export async function updateQuestao(id: string, input: UpdateQuestaoInput): Promise<Questao> {
  const { error } = await supabase.from('estudo_questao').update(input).eq('id', id);
  if (error) {
    console.error('Error updating questão:', error);
    throw error;
  }
  const atualizada = await getQuestaoById(id);
  if (!atualizada) throw new Error('Questão atualizada, mas não foi possível recarregá-la.');
  return atualizada;
}

/** Aplica o mesmo UpdateQuestaoInput (ex: ativo:true, tipo:'certo_errado')
 *  numa lista de questões — pedido em 14/set/2026: "edição
 *  em lote das questões selecionadas". Chama onProgresso a cada
 *  questão processada, pra alimentar a barra de progresso genérica. */
export async function atualizarQuestoesEmLote(questaoIds: string[], input: UpdateQuestaoInput, onProgresso?: (processados: number, total: number) => void): Promise<void> {
  for (let i = 0; i < questaoIds.length; i++) {
    const { error } = await supabase.from('estudo_questao').update(input).eq('id', questaoIds[i]);
    if (error) console.error('Error atualizando questão em lote:', questaoIds[i], error);
    onProgresso?.(i + 1, questaoIds.length);
  }
}

/** Vincula um tópico a várias questões de uma vez, SEM remover os
 *  tópicos que a questão já tinha (diferente de setTopicosDaQuestao,
 *  que substitui tudo — aqui é só "adicionar mais um"). Pula
 *  silenciosamente se a questão já tiver esse tópico vinculado. */
export async function adicionarTopicoEmLote(questaoIds: string[], topicoId: string, onProgresso?: (processados: number, total: number) => void): Promise<void> {
  const { data: existentes } = await supabase.from('estudo_questao_topico').select('questao_id').eq('topico_id', topicoId).in('questao_id', questaoIds);
  const jaTem = new Set((existentes || []).map((e) => e.questao_id));

  for (let i = 0; i < questaoIds.length; i++) {
    const qId = questaoIds[i];
    if (!jaTem.has(qId)) {
      const { error } = await supabase.from('estudo_questao_topico').insert([{ questao_id: qId, topico_id: topicoId }]);
      if (error) console.error('Error vinculando tópico em lote:', qId, error);
    }
    onProgresso?.(i + 1, questaoIds.length);
  }
}

/** Exclui várias questões do banco de uma vez — pedido em
 *  14/set/2026, parte da edição em lote. */
export async function excluirQuestoesEmLote(questaoIds: string[], onProgresso?: (processados: number, total: number) => void): Promise<void> {
  for (let i = 0; i < questaoIds.length; i++) {
    const { error } = await supabase.from('estudo_questao').delete().eq('id', questaoIds[i]);
    if (error) console.error('Error excluindo questão em lote:', questaoIds[i], error);
    onProgresso?.(i + 1, questaoIds.length);
  }
}

// on delete cascade já cuida de alternativas, histórico e vínculos de tópico.
export async function deleteQuestao(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_questao').delete().eq('id', id);
  if (error) {
    console.error('Error deleting questão:', error);
    return false;
  }
  return true;
}

// Substitui TODAS as alternativas da questão pela lista informada — mais
// simples que tentar diffar item a item, e o volume por questão é sempre
// pequeno (no máximo 5-6 linhas).
export async function setAlternativas(
  questaoId: string,
  alternativas: { letra: string; texto: string; correta: boolean }[]
): Promise<void> {
  const { error: deleteError } = await supabase.from('estudo_questao_alternativa').delete().eq('questao_id', questaoId);
  if (deleteError) {
    console.error('Error clearing alternativas:', deleteError);
    throw deleteError;
  }
  if (alternativas.length === 0) return;

  const rows = alternativas.map((a) => ({ id: crypto.randomUUID(), questao_id: questaoId, ...a }));
  const { error } = await supabase.from('estudo_questao_alternativa').insert(rows);
  if (error) {
    console.error('Error creating alternativas:', error);
    throw error;
  }
}

export async function setTopicosDaQuestao(questaoId: string, topicoIds: string[]): Promise<void> {
  const { error: deleteError } = await supabase.from('estudo_questao_topico').delete().eq('questao_id', questaoId);
  if (deleteError) {
    console.error('Error clearing tópicos da questão:', deleteError);
    throw deleteError;
  }
  if (topicoIds.length === 0) return;

  const rows = topicoIds.map((topico_id) => ({ questao_id: questaoId, topico_id }));
  const { error } = await supabase.from('estudo_questao_topico').insert(rows);
  if (error) {
    console.error('Error linking tópicos à questão:', error);
    throw error;
  }
}

export async function duplicateQuestao(original: QuestaoCompleta): Promise<Questao> {
  const nova = await createQuestao({
    fase_id: original.fase_id,
    numero_na_prova: original.numero_na_prova,
    tipo: original.tipo,
    texto_apoio: original.texto_apoio,
    enunciado: `${original.enunciado} (cópia)`,
    gabarito_comentado: original.gabarito_comentado,
  });

  if (original.alternativas.length > 0) {
    await setAlternativas(nova.id, original.alternativas.map((a) => ({ letra: a.letra, texto: a.texto, correta: a.correta })));
  }
  if (original.topicoIds.length > 0) {
    await setTopicosDaQuestao(nova.id, original.topicoIds);
  }

  return nova;
}

export async function marcarQuestaoAnulada(questaoId: string, observacao?: string): Promise<void> {
  const id = crypto.randomUUID();
  const hoje = hojeISOLocal();
  const { error: historicoError } = await supabase.from('estudo_questao_gabarito_historico').insert([{
    id, questao_id: questaoId, tipo_evento: 'anulada', data_evento: hoje, observacao: observacao || null,
  }]);
  if (historicoError) {
    console.error('Error registrando anulação:', historicoError);
    throw historicoError;
  }

  const { error } = await supabase.from('estudo_questao').update({ situacao: 'anulada' }).eq('id', questaoId);
  if (error) {
    console.error('Error marcando questão como anulada:', error);
    throw error;
  }
}

export async function reverterAnulacaoQuestao(questaoId: string): Promise<void> {
  const { error } = await supabase.from('estudo_questao').update({ situacao: 'vigente' }).eq('id', questaoId);
  if (error) {
    console.error('Error revertendo anulação:', error);
    throw error;
  }
}

export async function registrarAlteracaoGabarito(
  questaoId: string,
  gabaritoAnterior: string,
  gabaritoNovo: string,
  observacao?: string
): Promise<void> {
  const id = crypto.randomUUID();
  const hoje = hojeISOLocal();
  const { error } = await supabase.from('estudo_questao_gabarito_historico').insert([{
    id, questao_id: questaoId, tipo_evento: 'gabarito_alterado',
    gabarito_anterior: gabaritoAnterior, gabarito_novo: gabaritoNovo,
    data_evento: hoje, observacao: observacao || null,
  }]);
  if (error) {
    console.error('Error registrando alteração de gabarito:', error);
    throw error;
  }
}

// ============================================
// RESOLUÇÃO (Fase 4)
// ============================================

export async function getQuestoesPorIds(ids: string[]): Promise<Questao[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from('estudo_questao').select('*').in('id', ids);
  if (error) {
    console.error('Error fetching questões por id:', error);
    return [];
  }
  // Preserva a ordem dos ids recebidos (o .in() do Supabase não garante ordem).
  const porId = new Map(data?.map((q) => [q.id, q]) || []);
  return ids.map((id) => porId.get(id)).filter((q): q is Questao => !!q);
}

// Monta a lista de questões pro treino avulso: todas as questões vigentes
// das fases do cargo, opcionalmente filtradas por tópico e/ou só as que o
// usuário já errou antes.
/** Contagem RÁPIDA do total de questões do usuário (própria +
 *  compartilhada com ele) — mesmo motivo de contarQuestoesDoCargo,
 *  usada na Página Inicial do Estudo, que carrega toda vez que
 *  entra no módulo (achado real de performance, 18/set/2026). */
export async function contarQuestoesBancoGeral(): Promise<number> {
  const { count, error } = await supabase.from('estudo_questao').select('id', { count: 'exact', head: true });
  if (error) {
    console.error('Error contando banco de questões geral:', error);
    return 0;
  }
  return count || 0;
}

/** Contagem RÁPIDA de questões vinculadas a um cargo — pedido por
 *  o dono em 18/set/2026, achado real de performance: antes, a
 *  página do cargo chamava getBancoQuestoes() (busca TODAS as
 *  questões do usuário, com join de tópicos) só pra filtrar e contar
 *  quantas eram desse cargo específico — uma das causas prováveis
 *  da navegação lenta, principalmente com o acervo crescendo. Essa
 *  função só conta (head: true, sem baixar as linhas), filtrando
 *  direto pelas fases do cargo. */
export async function contarQuestoesDoCargo(cargoId: string): Promise<number> {
  const { data: fases } = await supabase.from('estudo_fase').select('id').eq('cargo_id', cargoId);
  const faseIds = (fases || []).map((f) => f.id);
  if (faseIds.length === 0) return 0;

  const { count, error } = await supabase
    .from('estudo_questao')
    .select('id', { count: 'exact', head: true })
    .in('fase_id', faseIds);
  if (error) {
    console.error('Error contando questões do cargo:', error);
    return 0;
  }
  return count || 0;
}

// Conta quantas questões (vigentes e ativas) estão vinculadas a cada
// tópico do cargo — usado pros badges "Nq" no seletor de tópicos.
export async function getContagemQuestoesPorTopico(cargoId: string): Promise<Record<string, number>> {
  const { data: fases } = await supabase.from('estudo_fase').select('id').eq('cargo_id', cargoId);
  const faseIds = (fases || []).map((f) => f.id);
  if (faseIds.length === 0) return {};

  const { data: questoes } = await supabase
    .from('estudo_questao')
    .select('id')
    .in('fase_id', faseIds)
    .eq('ativo', true)
    .eq('situacao', 'vigente');
  const questaoIds = (questoes || []).map((q) => q.id);
  if (questaoIds.length === 0) return {};

  const { data: questaoTopico } = await supabase.from('estudo_questao_topico').select('topico_id, questao_id').in('questao_id', questaoIds);

  const contagem: Record<string, number> = {};
  (questaoTopico || []).forEach((qt) => {
    contagem[qt.topico_id] = (contagem[qt.topico_id] || 0) + 1;
  });
  return contagem;
}

export async function getContagemQuestoesPorTopicoGeral(): Promise<Record<string, number>> {
  const userId = await requireUserId();
  const { data: questoes } = await supabase.from('estudo_questao').select('id').eq('owner_id', userId).eq('ativo', true).eq('situacao', 'vigente');
  const questaoIds = (questoes || []).map((q) => q.id);
  if (questaoIds.length === 0) return {};

  const { data: questaoTopico } = await supabase.from('estudo_questao_topico').select('topico_id, questao_id').in('questao_id', questaoIds);
  const contagem: Record<string, number> = {};
  (questaoTopico || []).forEach((qt) => {
    contagem[qt.topico_id] = (contagem[qt.topico_id] || 0) + 1;
  });
  return contagem;
}

/** Mesma lógica de getQuestoesDoCargoParaTreino, mas SEM exigir um
 *  cargo — busca em TODAS as questões do usuário (avulsas ou vinculadas
 *  a qualquer prova de qualquer concurso). Pedido em
 *  14/set/2026: "às vezes o usuário só quer responder questões de
 *  matérias ou assuntos específicos", sem precisar vincular a uma
 *  prova específica — base do "Banco de Questões" central. */
export async function getQuestoesParaTreinoGeral(topicoIds: string[], apenasErrosAnteriores: boolean): Promise<Questao[]> {
  const userId = await requireUserId();
  const { data: questoes, error } = await supabase
    .from('estudo_questao')
    .select('*')
    .eq('owner_id', userId)
    .eq('situacao', 'vigente')
    .eq('ativo', true);

  if (error || !questoes) {
    console.error('Error fetching questões pra treino geral:', error);
    return [];
  }

  let filtradas = questoes;

  if (topicoIds.length > 0) {
    const { data: vinculos } = await supabase.from('estudo_questao_topico').select('questao_id').in('topico_id', topicoIds);
    const idsComTopico = new Set((vinculos || []).map((v) => v.questao_id));
    filtradas = filtradas.filter((q) => idsComTopico.has(q.id));
  }

  if (apenasErrosAnteriores) {
    const { data: respostasErradas } = await supabase
      .from('estudo_tentativa_resposta')
      .select('questao_id, tentativa_id, estudo_tentativa!inner(user_id)')
      .eq('correta', false)
      .eq('estudo_tentativa.user_id', userId);
    const idsErrados = new Set((respostasErradas || []).map((r: { questao_id: string }) => r.questao_id));

    const questaoIdsTodas = questoes.map((q) => q.id);
    if (questaoIdsTodas.length > 0) {
      const { data: errosReais } = await supabase
        .from('estudo_questao_resposta_real')
        .select('questao_id')
        .eq('correta', false)
        .in('questao_id', questaoIdsTodas);
      (errosReais || []).forEach((r: { questao_id: string }) => idsErrados.add(r.questao_id));
    }

    filtradas = filtradas.filter((q) => idsErrados.has(q.id));
  }

  return filtradas;
}

/** IDs de todas as questões que o usuário já errou antes, seja em
 *  treino/simulado/duelo dentro do app, seja no gabarito real de uma
 *  prova de verdade. Reutilizada tanto pra montar treino quanto pro
 *  filtro "Só as que errei antes" na listagem do Banco de Questões. */
export async function getQuestaoIdsErradasAnteriormente(questaoIdsRelevantes?: string[]): Promise<Set<string>> {
  const userId = await requireUserId();
  const { data: respostasErradas } = await supabase
    .from('estudo_tentativa_resposta')
    .select('questao_id, estudo_tentativa!inner(user_id)')
    .eq('correta', false)
    .eq('estudo_tentativa.user_id', userId);
  const idsErrados = new Set((respostasErradas || []).map((r: { questao_id: string }) => r.questao_id));

  let queryErrosReais = supabase.from('estudo_questao_resposta_real').select('questao_id').eq('correta', false);
  if (questaoIdsRelevantes && questaoIdsRelevantes.length > 0) queryErrosReais = queryErrosReais.in('questao_id', questaoIdsRelevantes);
  const { data: errosReais } = await queryErrosReais;
  (errosReais || []).forEach((r: { questao_id: string }) => idsErrados.add(r.questao_id));

  return idsErrados;
}

/** Pedido em 18/set/2026: antes, só buscava questões já
 *  VINCULADAS a uma fase desse cargo — ou seja, só funcionava se já
 *  existisse uma prova real cadastrada com questões. Agora busca do
 *  acervo geral (mesma base do Banco de Questões), filtrando pelos
 *  TÓPICOS do conteúdo programático desse cargo — assim dá pra
 *  treinar com foco no cargo mesmo antes de qualquer prova ser
 *  realizada, usando questões de qualquer origem (própria ou
 *  compartilhada) que caiam nos mesmos assuntos que esse cargo
 *  cobra. Sem tópico escolhido, usa TODOS os tópicos do conteúdo
 *  programático do cargo como escopo padrão (nunca "qualquer
 *  questão do sistema inteiro", sempre com foco no cargo).
 */
export async function getQuestoesDoCargoParaTreino(
  cargoId: string,
  topicoIds: string[],
  apenasErrosAnteriores: boolean
): Promise<Questao[]> {
  let topicosDeEscopo = topicoIds;
  if (topicosDeEscopo.length === 0) {
    const conteudo = await getConteudoProgramatico(cargoId);
    topicosDeEscopo = conteudo.map((item) => item.id);
  }
  if (topicosDeEscopo.length === 0) return [];

  const { data: vinculos, error: vinculosError } = await supabase.from('estudo_questao_topico').select('questao_id').in('topico_id', topicosDeEscopo);
  if (vinculosError) {
    console.error('Error fetching vínculos de tópico pro treino do cargo:', vinculosError);
    return [];
  }
  const questaoIds = Array.from(new Set((vinculos || []).map((v) => v.questao_id)));
  if (questaoIds.length === 0) return [];

  const { data: questoes, error } = await supabase
    .from('estudo_questao')
    .select('*')
    .in('id', questaoIds)
    .eq('situacao', 'vigente')
    .eq('ativo', true);
  if (error || !questoes) {
    console.error('Error fetching questões pro treino do cargo:', error);
    return [];
  }

  let filtradas = questoes;

  if (apenasErrosAnteriores) {
    const { data: user } = await supabase.auth.getUser();
    const userId = user?.user?.id;
    const { data: respostasErradas } = await supabase
      .from('estudo_tentativa_resposta')
      .select('questao_id, tentativa_id, estudo_tentativa!inner(user_id)')
      .eq('correta', false)
      .eq('estudo_tentativa.user_id', userId);
    const idsErrados = new Set((respostasErradas || []).map((r: { questao_id: string }) => r.questao_id));

    // Também conta como "errei antes" quem marcou errado no cartão-resposta
    // real da prova de verdade (não só em treino/simulado dentro do app).
    if (questaoIds.length > 0) {
      const { data: errosReais } = await supabase
        .from('estudo_questao_resposta_real')
        .select('questao_id')
        .eq('correta', false)
        .in('questao_id', questaoIds);
      (errosReais || []).forEach((r: { questao_id: string }) => idsErrados.add(r.questao_id));
    }

    filtradas = filtradas.filter((q) => idsErrados.has(q.id));
  }

  return filtradas;
}

export async function iniciarTentativa(input: CreateTentativaInput): Promise<Tentativa> {
  const user_id = await requireUserId();
  const id = crypto.randomUUID();
  const { error } = await supabase.from('estudo_tentativa').insert([{ ...input, id, user_id }]);
  if (error) {
    console.error('Error iniciando tentativa:', error);
    throw error;
  }
  const criada = await getTentativaById(id);
  if (!criada) throw new Error('Tentativa criada, mas não foi possível recarregá-la.');
  return criada;
}

export async function getTentativaById(id: string): Promise<Tentativa | null> {
  const { data, error } = await supabase.from('estudo_tentativa').select('*').eq('id', id).single();
  if (error) {
    console.error('Error fetching tentativa:', error);
    return null;
  }
  return data;
}

export async function getTentativasDoCargo(cargoId: string): Promise<Tentativa[]> {
  const { data, error } = await supabase
    .from('estudo_tentativa')
    .select('*')
    .eq('cargo_id', cargoId)
    .order('iniciado_em', { ascending: false });
  if (error) {
    console.error('Error fetching tentativas do cargo:', error);
    return [];
  }
  return data || [];
}

/** Todo o histórico de tentativas do usuário, de QUALQUER cargo ou
 *  avulsas — base da futura página de Desempenho geral. Pedido por
 *  o dono em 14/set/2026: "todo o histórico dele deve ser gravado...
 *  temos que ter um geral também". */
export async function getTentativasGerais(): Promise<Tentativa[]> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('estudo_tentativa')
    .select('*')
    .eq('user_id', userId)
    .order('iniciado_em', { ascending: false });
  if (error) {
    console.error('Error fetching tentativas gerais:', error);
    return [];
  }
  return data || [];
}

// Respondidas/corretas por tentativa, em lote — usado no histórico pra
// mostrar acertos sem precisar de uma consulta por item da lista.
export async function getEstatisticasTentativas(tentativaIds: string[]): Promise<Record<string, { respondidas: number; corretas: number }>> {
  if (tentativaIds.length === 0) return {};
  const { data } = await supabase.from('estudo_tentativa_resposta').select('tentativa_id, correta').in('tentativa_id', tentativaIds);
  const stats: Record<string, { respondidas: number; corretas: number }> = {};
  (data || []).forEach((r) => {
    if (!stats[r.tentativa_id]) stats[r.tentativa_id] = { respondidas: 0, corretas: 0 };
    stats[r.tentativa_id].respondidas += 1;
    if (r.correta) stats[r.tentativa_id].corretas += 1;
  });
  return stats;
}

/** Quantas vezes cada questão já foi respondida (em qualquer tentativa
 *  do usuário) e quantas dessas vezes foi acerto — usado no badge
 *  "Respondida Nx · Y acertos" do Banco de Questões. Pedido por
 *  o dono em 14/set/2026. */
export async function getEstatisticasPorQuestaoIds(questaoIds: string[]): Promise<Record<string, { respondidas: number; corretas: number }>> {
  if (questaoIds.length === 0) return {};
  const userId = await requireUserId();
  const { data } = await supabase
    .from('estudo_tentativa_resposta')
    .select('questao_id, correta, estudo_tentativa!inner(user_id)')
    .in('questao_id', questaoIds)
    .eq('estudo_tentativa.user_id', userId);
  const stats: Record<string, { respondidas: number; corretas: number }> = {};
  (data || []).forEach((r: any) => {
    if (!stats[r.questao_id]) stats[r.questao_id] = { respondidas: 0, corretas: 0 };
    stats[r.questao_id].respondidas += 1;
    if (r.correta) stats[r.questao_id].corretas += 1;
  });
  return stats;
}

export interface TopicoParaFiltro {
  id: string;
  texto: string;
  parentId: string | null;
  nivel: number;
  disciplinaId: string;
  cargoId: string | null;
  cargoNome: string | null;
  /** Pedido em 16/set/2026: o painel de Matérias & Tópicos
   *  precisa respeitar o filtro de Concurso selecionado — sem esse
   *  campo, não tinha como saber a qual concurso cada tópico pertence
   *  (só sabia o cargo). */
  concursoId: string | null;
  quantidadeQuestoes: number;
  /** Pedido em 17/set/2026: mostrar bem visível quando um
   *  tópico foi criado pela IA (sugestão sem correspondência
   *  confiante), não faz parte do edital original cadastrado. */
  foraDoEdital: boolean;
}

/** Todos os tópicos de conteúdo programático do usuário, de QUALQUER
 *  cargo (mais os "avulsos"/reaproveitáveis, cargo_id null), já com a
 *  contagem de questões e agrupados por disciplina raiz — base do
 *  painel "Matérias & Tópicos por Concurso" do Banco de Questões.
 *  Pedido em 14/set/2026. */
export async function getTopicosParaFiltroGeral(): Promise<TopicoParaFiltro[]> {
  const userId = await requireUserId();
  const { data: itens } = await supabase
    .from('estudo_conteudo_programatico')
    .select('id, parent_id, texto, cargo_id, fora_do_edital, estudo_cargo(nome_cargo, concurso_id)')
    .eq('owner_id', userId);
  if (!itens || itens.length === 0) return [];

  const contagemDireta = await getContagemQuestoesPorTopicoGeral();
  const porId = new Map(itens.map((i) => [i.id as string, i]));

  function disciplinaRaiz(id: string): string {
    const item = porId.get(id);
    if (!item || !item.parent_id) return id;
    return disciplinaRaiz(item.parent_id as string);
  }
  function nivel(id: string): number {
    const item = porId.get(id);
    if (!item || !item.parent_id) return 2;
    return nivel(item.parent_id as string) + 1;
  }

  // Contagem em CASCATA — pedido em 14/set/2026: um nível
  // pai deve mostrar a soma de questões vinculadas a ele + todas as de
  // seus descendentes (ex: "Direito Constitucional — 25" é a soma dos
  // subtópicos, não só das questões marcadas literalmente no nível
  // raiz). Sem isso, disciplinas com questões tageadas só no nível
  // raiz (comum quando a importação por IA não desceu até o
  // subtópico exato) apareciam com "0" nos filhos e nenhum total
  // visível em lugar nenhum.
  const filhosPorPai = new Map<string, string[]>();
  for (const item of itens) {
    if (!item.parent_id) continue;
    if (!filhosPorPai.has(item.parent_id as string)) filhosPorPai.set(item.parent_id as string, []);
    filhosPorPai.get(item.parent_id as string)!.push(item.id as string);
  }
  const contagemAcumuladaCache = new Map<string, number>();
  function contagemAcumulada(id: string): number {
    if (contagemAcumuladaCache.has(id)) return contagemAcumuladaCache.get(id)!;
    const direta = contagemDireta[id] || 0;
    const filhos = filhosPorPai.get(id) || [];
    const total = direta + filhos.reduce((soma, filhoId) => soma + contagemAcumulada(filhoId), 0);
    contagemAcumuladaCache.set(id, total);
    return total;
  }

  return itens.map((item) => ({
    id: item.id as string,
    texto: item.texto as string,
    parentId: item.parent_id as string | null,
    nivel: nivel(item.id as string),
    disciplinaId: disciplinaRaiz(item.id as string),
    cargoId: item.cargo_id as string | null,
    cargoNome: (item as any).estudo_cargo?.nome_cargo || null,
    concursoId: (item as any).estudo_cargo?.concurso_id || null,
    quantidadeQuestoes: contagemAcumulada(item.id as string),
    foraDoEdital: (item as any).fora_do_edital || false,
  }));
}

export interface DesempenhoTopico {
  topicoId: string;
  respondidas: number;
  corretas: number;
}

/** % de acerto agregado por tópico, cruzando TODAS as respostas de
 *  TODAS as tentativas do usuário com o vínculo questão↔tópico — base
 *  da árvore de desempenho por matéria. Discursivas (correta null) não
 *  entram, já que não têm certo/errado automático. */
export async function getDesempenhoPorTopicoGeral(): Promise<DesempenhoTopico[]> {
  const userId = await requireUserId();
  const { data: respostas } = await supabase
    .from('estudo_tentativa_resposta')
    .select('questao_id, correta, estudo_tentativa!inner(user_id)')
    .eq('estudo_tentativa.user_id', userId)
    .not('correta', 'is', null);

  if (!respostas || respostas.length === 0) return [];
  const questaoIds = Array.from(new Set(respostas.map((r: any) => r.questao_id as string)));
  const { data: vinculos } = await supabase.from('estudo_questao_topico').select('questao_id, topico_id').in('questao_id', questaoIds);

  const topicosPorQuestao = new Map<string, string[]>();
  (vinculos || []).forEach((v) => {
    if (!topicosPorQuestao.has(v.questao_id)) topicosPorQuestao.set(v.questao_id, []);
    topicosPorQuestao.get(v.questao_id)!.push(v.topico_id);
  });

  const agregando = new Map<string, { respondidas: number; corretas: number }>();
  (respostas as any[]).forEach((r) => {
    const topicos = topicosPorQuestao.get(r.questao_id) || [];
    topicos.forEach((topicoId) => {
      if (!agregando.has(topicoId)) agregando.set(topicoId, { respondidas: 0, corretas: 0 });
      const s = agregando.get(topicoId)!;
      s.respondidas += 1;
      if (r.correta) s.corretas += 1;
    });
  });

  return Array.from(agregando.entries()).map(([topicoId, v]) => ({ topicoId, ...v }));
}

export interface EvolucaoDia {
  data: string;
  respondidas: number;
  corretas: number;
}

/** % de acerto por dia, só nos dias em que houve pelo menos 1 resposta
 *  registrada — base do gráfico de evolução da página de Desempenho. */
export async function getEvolucaoDiariaGeral(dias = 30): Promise<EvolucaoDia[]> {
  const userId = await requireUserId();
  const desde = new Date();
  desde.setDate(desde.getDate() - dias);

  const { data: respostas } = await supabase
    .from('estudo_tentativa_resposta')
    .select('correta, respondida_em, estudo_tentativa!inner(user_id)')
    .eq('estudo_tentativa.user_id', userId)
    .gte('respondida_em', desde.toISOString())
    .not('correta', 'is', null)
    .not('respondida_em', 'is', null);

  const porDia = new Map<string, { respondidas: number; corretas: number }>();
  (respostas || []).forEach((r: any) => {
    const dia = (r.respondida_em as string).slice(0, 10);
    if (!porDia.has(dia)) porDia.set(dia, { respondidas: 0, corretas: 0 });
    const s = porDia.get(dia)!;
    s.respondidas += 1;
    if (r.correta) s.corretas += 1;
  });

  return Array.from(porDia.entries())
    .map(([data, v]) => ({ data, ...v }))
    .sort((a, b) => a.data.localeCompare(b.data));
}

export async function finalizarTentativa(id: string, tempoTotalSegundos: number, tempoPausadoSegundos: number): Promise<void> {
  const { error } = await supabase
    .from('estudo_tentativa')
    .update({
      finalizado_em: new Date().toISOString(),
      tempo_total_segundos: tempoTotalSegundos,
      tempo_pausado_total_segundos: tempoPausadoSegundos,
    })
    .eq('id', id);
  if (error) {
    console.error('Error finalizando tentativa:', error);
    throw error;
  }
}

export async function registrarPausa(tentativaId: string): Promise<TentativaPausa> {
  const id = crypto.randomUUID();
  const { error } = await supabase.from('estudo_tentativa_pausa').insert([{ id, tentativa_id: tentativaId }]);
  if (error) {
    console.error('Error registrando pausa:', error);
    throw error;
  }
  const { data, error: fetchError } = await supabase.from('estudo_tentativa_pausa').select('*').eq('id', id).single();
  if (fetchError || !data) throw fetchError || new Error('Pausa criada, mas não foi possível recarregá-la.');
  return data;
}

export async function retomarPausa(pausaId: string): Promise<void> {
  const { error } = await supabase.from('estudo_tentativa_pausa').update({ retomado_em: new Date().toISOString() }).eq('id', pausaId);
  if (error) {
    console.error('Error retomando pausa:', error);
    throw error;
  }
}

export async function getPausasDaTentativa(tentativaId: string): Promise<TentativaPausa[]> {
  const { data, error } = await supabase.from('estudo_tentativa_pausa').select('*').eq('tentativa_id', tentativaId);
  if (error) {
    console.error('Error fetching pausas:', error);
    return [];
  }
  return data || [];
}

// Grava (ou substitui) a resposta de uma questão dentro da tentativa —
// upsert pela chave única (tentativa_id, questao_id), pra permitir o
// usuário voltar e mudar a resposta antes de finalizar.
export async function registrarResposta(
  tentativaId: string,
  questaoId: string,
  respostaSelecionada: string | null,
  correta: boolean | null,
  tempoGastoSegundos: number
): Promise<void> {
  const { error } = await supabase.from('estudo_tentativa_resposta').upsert(
    [{
      tentativa_id: tentativaId,
      questao_id: questaoId,
      resposta_selecionada: respostaSelecionada,
      correta,
      tempo_gasto_segundos: tempoGastoSegundos,
      respondida_em: new Date().toISOString(),
    }],
    { onConflict: 'tentativa_id,questao_id' }
  );
  if (error) {
    console.error('Error registrando resposta:', error);
    throw error;
  }
}

export async function getRespostasDaTentativa(tentativaId: string): Promise<TentativaResposta[]> {
  const { data, error } = await supabase.from('estudo_tentativa_resposta').select('*').eq('tentativa_id', tentativaId);
  if (error) {
    console.error('Error fetching respostas da tentativa:', error);
    return [];
  }
  return data || [];
}

// ============================================
// ANÁLISE DE DESEMPENHO (Fase 5)
// ============================================

// Monta a árvore de conteúdo programático já com estatística de acerto
// acumulada (o próprio tópico + tudo que está abaixo dele), a partir de
// TODAS as tentativas já respondidas nesse cargo (qualquer treino ou
// simulado, finalizado ou não — toda resposta já registrada conta).
export async function getDesempenhoPorTopico(cargoId: string): Promise<{
  arvore: ConteudoItemComFilhos[];
  estatisticasPorTopico: Record<string, EstatisticaTopico>;
}> {
  const itens = await getConteudoProgramatico(cargoId);
  const arvore = montarArvoreConteudo(itens);

  const { data: tentativas } = await supabase.from('estudo_tentativa').select('id').eq('cargo_id', cargoId);
  const tentativaIds = (tentativas || []).map((t) => t.id);
  if (tentativaIds.length === 0) return { arvore, estatisticasPorTopico: {} };

  // Discursiva nunca tem `correta` calculada — de propósito, não entra
  // nessa análise (não dá pra saber se acertou sem correção automática).
  const { data: respostas } = await supabase
    .from('estudo_tentativa_resposta')
    .select('questao_id, correta')
    .in('tentativa_id', tentativaIds)
    .not('correta', 'is', null);

  const questaoIds = Array.from(new Set((respostas || []).map((r) => r.questao_id)));
  if (questaoIds.length === 0) return { arvore, estatisticasPorTopico: {} };

  const { data: vinculos } = await supabase
    .from('estudo_questao_topico')
    .select('questao_id, topico_id')
    .in('questao_id', questaoIds);

  const topicosPorQuestao: Record<string, string[]> = {};
  (vinculos || []).forEach((v) => {
    if (!topicosPorQuestao[v.questao_id]) topicosPorQuestao[v.questao_id] = [];
    topicosPorQuestao[v.questao_id].push(v.topico_id);
  });

  // Direto: conta cada resposta em TODOS os tópicos que a questão cobre
  // (uma questão mista soma nos dois tópicos vinculados).
  const diretoPorTopico: Record<string, EstatisticaTopico> = {};
  (respostas || []).forEach((r) => {
    const topicos = topicosPorQuestao[r.questao_id] || [];
    topicos.forEach((topicoId) => {
      if (!diretoPorTopico[topicoId]) diretoPorTopico[topicoId] = { corretas: 0, erradas: 0 };
      if (r.correta) diretoPorTopico[topicoId].corretas += 1;
      else diretoPorTopico[topicoId].erradas += 1;
    });
  });

  // Acumulado bottom-up: soma do próprio nó + todos os descendentes.
  const acumulado: Record<string, EstatisticaTopico> = {};
  function somar(no: ConteudoItemComFilhos): EstatisticaTopico {
    let corretas = diretoPorTopico[no.id]?.corretas || 0;
    let erradas = diretoPorTopico[no.id]?.erradas || 0;
    for (const filho of no.filhos) {
      const s = somar(filho);
      corretas += s.corretas;
      erradas += s.erradas;
    }
    acumulado[no.id] = { corretas, erradas };
    return { corretas, erradas };
  }
  arvore.forEach(somar);

  return { arvore, estatisticasPorTopico: acumulado };
}

export interface DesempenhoBanca {
  banca: string;
  respondidas: number;
  corretas: number;
}

/** Desempenho de treino do cargo, agrupado por BANCA — pedido por
 *  o dono em 18/set/2026, complementando o detalhamento por
 *  matéria/tópico que já existia (getDesempenhoPorTopico). Olha
 *  todas as tentativas marcadas com esse cargo_id (inclusive as do
 *  treino amplo, que já busca do acervo geral) e traça o caminho
 *  questão → fase → cargo → concurso → banca. Questões avulsas (sem
 *  fase, então sem concurso/banca) entram no grupo "Sem banca
 *  identificada" — nunca inventa uma banca que a questão não tem. */
export async function getDesempenhoPorBancaDoCargo(cargoId: string): Promise<DesempenhoBanca[]> {
  const { data: tentativas } = await supabase.from('estudo_tentativa').select('id').eq('cargo_id', cargoId);
  const tentativaIds = (tentativas || []).map((t) => t.id);
  if (tentativaIds.length === 0) return [];

  const { data: respostas } = await supabase
    .from('estudo_tentativa_resposta')
    .select('questao_id, correta')
    .in('tentativa_id', tentativaIds)
    .not('correta', 'is', null);
  if (!respostas || respostas.length === 0) return [];

  const questaoIds = Array.from(new Set(respostas.map((r) => r.questao_id)));
  const { data: questoes } = await supabase.from('estudo_questao').select('id, fase_id').in('id', questaoIds);
  const faseIdPorQuestao: Record<string, string | null> = {};
  (questoes || []).forEach((q) => { faseIdPorQuestao[q.id] = q.fase_id; });

  const faseIds = Array.from(new Set((questoes || []).map((q) => q.fase_id).filter((v): v is string => !!v)));
  const { data: fases } = faseIds.length > 0 ? await supabase.from('estudo_fase').select('id, cargo_id').in('id', faseIds) : { data: [] };
  const cargoIdPorFase: Record<string, string> = {};
  (fases || []).forEach((f) => { cargoIdPorFase[f.id] = f.cargo_id; });

  const cargoIds = Array.from(new Set(Object.values(cargoIdPorFase)));
  const { data: cargos } = cargoIds.length > 0 ? await supabase.from('estudo_cargo').select('id, concurso_id').in('id', cargoIds) : { data: [] };
  const concursoIdPorCargo: Record<string, string> = {};
  (cargos || []).forEach((c) => { concursoIdPorCargo[c.id] = c.concurso_id; });

  const concursoIds = Array.from(new Set(Object.values(concursoIdPorCargo)));
  const { data: concursos } = concursoIds.length > 0 ? await supabase.from('estudo_concurso').select('id, banca').in('id', concursoIds) : { data: [] };
  const bancaPorConcurso: Record<string, string | null> = {};
  (concursos || []).forEach((c) => { bancaPorConcurso[c.id] = c.banca; });

  function bancaDaQuestao(questaoId: string): string {
    const faseId = faseIdPorQuestao[questaoId];
    if (!faseId) return 'Sem banca identificada';
    const cargoIdDaQuestao = cargoIdPorFase[faseId];
    if (!cargoIdDaQuestao) return 'Sem banca identificada';
    const concursoIdDaQuestao = concursoIdPorCargo[cargoIdDaQuestao];
    if (!concursoIdDaQuestao) return 'Sem banca identificada';
    return bancaPorConcurso[concursoIdDaQuestao] || 'Sem banca identificada';
  }

  const agregando: Record<string, DesempenhoBanca> = {};
  respostas.forEach((r) => {
    const banca = bancaDaQuestao(r.questao_id);
    if (!agregando[banca]) agregando[banca] = { banca, respondidas: 0, corretas: 0 };
    agregando[banca].respondidas += 1;
    if (r.correta) agregando[banca].corretas += 1;
  });

  return Object.values(agregando).sort((a, b) => b.respondidas - a.respondidas);
}

// ============================================
// SOCIAL — GRUPOS (Fase 6)
// ============================================

export async function criarGrupo(nome: string): Promise<Grupo> {
  const criado_por = await requireUserId();
  const id = crypto.randomUUID();
  const { error } = await supabase.from('estudo_grupo').insert([{ id, nome, criado_por }]);
  if (error) {
    console.error('Error criando grupo:', error);
    throw error;
  }
  // user_can_view_grupo() já cobre o criador mesmo sem linha em
  // estudo_grupo_membro (checa criado_por), mas ele também entra como
  // membro "aceito" — assim aparece no ranking e pode ser escolhido como
  // adversário em duelos, igual qualquer outro membro.
  await supabase.from('estudo_grupo_membro').insert([{ id: crypto.randomUUID(), grupo_id: id, user_id: criado_por, status: 'aceito' }]);

  const { data, error: fetchError } = await supabase.from('estudo_grupo').select('*').eq('id', id).single();
  if (fetchError || !data) throw fetchError || new Error('Grupo criado, mas não foi possível recarregá-lo.');
  return data;
}

export async function getMeusGrupos(): Promise<Grupo[]> {
  const { data, error } = await supabase.from('estudo_grupo').select('*').order('created_at', { ascending: false });
  if (error) {
    console.error('Error fetching meus grupos:', error);
    return [];
  }
  return data || [];
}

export async function getConvitesPendentes(): Promise<(GrupoMembro & { grupo_nome: string })[]> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('estudo_grupo_membro')
    .select('*, estudo_grupo(nome)')
    .eq('user_id', userId)
    .eq('status', 'pendente');

  if (error) {
    console.error('Error fetching convites pendentes:', error);
    return [];
  }
  return (data || []).map((r: any) => ({ ...r, grupo_nome: r.estudo_grupo?.nome || '' }));
}

export async function convidarParaGrupo(grupoId: string, email: string): Promise<void> {
  const { data: perfil, error: buscaError } = await supabase.rpc('buscar_perfil_publico_por_email', { lookup_email: email.trim() });
  if (buscaError) {
    console.error('Error buscando perfil por e-mail:', buscaError);
    throw buscaError;
  }
  const encontrado = Array.isArray(perfil) ? perfil[0] : perfil;
  if (!encontrado) {
    throw new Error('Não encontrei nenhuma conta com esse e-mail no sistema.');
  }

  const { error } = await supabase
    .from('estudo_grupo_membro')
    .insert([{ id: crypto.randomUUID(), grupo_id: grupoId, user_id: encontrado.user_id, status: 'pendente' }]);
  if (error) {
    console.error('Error convidando membro:', error);
    throw error;
  }
}

export async function aceitarConvite(membroId: string): Promise<void> {
  const { error } = await supabase.from('estudo_grupo_membro').update({ status: 'aceito' }).eq('id', membroId);
  if (error) {
    console.error('Error aceitando convite:', error);
    throw error;
  }
}

export async function recusarConviteOuSairDoGrupo(membroId: string): Promise<void> {
  const { error } = await supabase.from('estudo_grupo_membro').delete().eq('id', membroId);
  if (error) {
    console.error('Error recusando convite/saindo do grupo:', error);
    throw error;
  }
}

export async function getMembrosDoGrupo(grupoId: string): Promise<GrupoMembroComPerfil[]> {
  const { data: membros, error } = await supabase.from('estudo_grupo_membro').select('*').eq('grupo_id', grupoId);
  if (error || !membros) {
    console.error('Error fetching membros do grupo:', error);
    return [];
  }

  const { data: perfis } = await supabase.rpc('buscar_perfis_publicos_por_ids', { ids: membros.map((m) => m.user_id) });
  const perfilPorId = new Map((perfis || []).map((p: any) => [p.user_id, p]));

  return membros.map((m) => {
    const perfil = perfilPorId.get(m.user_id) as { display_name?: string; email?: string; avatar_url?: string } | undefined;
    return {
      ...m,
      display_name: perfil?.display_name || null,
      email: perfil?.email || null,
      avatar_url: perfil?.avatar_url || null,
    };
  });
}

export async function getRankingGrupo(grupoId: string): Promise<RankingMembro[]> {
  const { data, error } = await supabase.rpc('estudo_ranking_grupo', { check_grupo_id: grupoId });
  if (error) {
    console.error('Error fetching ranking do grupo:', error);
    return [];
  }

  // Fórmula documentada na migration 085 — ajustar aqui se precisar
  // recalibrar, sem precisar de migration nova (só a matéria-prima vem
  // do banco).
  return (data || [])
    .map((m: any): RankingMembro => {
      const acertoPct = m.avaliaveis > 0 ? (m.corretas / m.avaliaveis) * 100 : 0;
      const velocidadeScore = m.tempo_medio_segundos > 0 ? Math.min(100, (60 / m.tempo_medio_segundos) * 50) : 0;
      const constanciaScore = Math.min(100, (m.dias_distintos || 0) * 10);
      const score = acertoPct * 0.5 + velocidadeScore * 0.3 + constanciaScore * 0.2;
      return {
        user_id: m.membro_user_id,
        display_name: m.display_name,
        avatar_url: m.avatar_url,
        corretas: m.corretas,
        avaliaveis: m.avaliaveis,
        tempo_medio_segundos: Math.round(m.tempo_medio_segundos || 0),
        dias_distintos: m.dias_distintos || 0,
        score: Math.round(score * 10) / 10,
      };
    })
    .sort((a: RankingMembro, b: RankingMembro) => b.score - a.score);
}

// ============================================
// SOCIAL — DUELO (Fase 6)
// ============================================

export async function getMeusCargosComConcurso(): Promise<(Cargo & { concurso_nome: string })[]> {
  const { data, error } = await supabase.from('estudo_cargo').select('*, estudo_concurso(nome)');
  if (error) {
    console.error('Error fetching meus cargos:', error);
    return [];
  }
  return (data || []).map((c: any) => ({ ...c, concurso_nome: c.estudo_concurso?.nome || '' }));
}

// ============================================
// RESUMO DO DASHBOARD (Estudo)
// ============================================

export async function getResumoDashboardEstudo(): Promise<ResumoDashboardEstudo> {
  const hojeStr = hojeISOLocal();
  const em30Dias = somarDiasISO(hojeStr, 30);

  const [concursos, cargos] = await Promise.all([getConcursos(), getMeusCargosComConcurso()]);
  const cargoPorId = new Map(cargos.map((c) => [c.id, c]));

  const totalConcursos = concursos.length;
  const inscricoesAbertas = concursos.filter((c) => c.data_inscricao_fim && c.data_inscricao_fim >= hojeStr).length;

  let provasProximas30Dias = 0;
  let proximaProva: ProximaProva | null = null;
  const proximaDataPorConcurso: Record<string, string> = {};

  if (cargos.length > 0) {
    const { data: fasesFuturas } = await supabase
      .from('estudo_fase')
      .select('id, data_fase, cargo_id')
      .in('cargo_id', cargos.map((c) => c.id))
      .not('data_fase', 'is', null)
      .gte('data_fase', hojeStr)
      // ACHADO REAL em 31/ago/2026: faltava excluir fases já marcadas
      // como realizadas — mesmo com data_fase no futuro/hoje (ex: data
      // cadastrada errada, ou o usuário fez antes da data prevista), o
      // contador continuava mostrando "dias pra prova" de algo que já
      // tinha acontecido. Só entra no cálculo quem ainda está
      // "aguardando".
      .eq('situacao_usuario', 'aguardando')
      .order('data_fase', { ascending: true });

    (fasesFuturas || []).forEach((f) => {
      const cargo = cargoPorId.get(f.cargo_id);
      if (!cargo) return;
      if (f.data_fase <= em30Dias) provasProximas30Dias += 1;
      if (!proximaDataPorConcurso[cargo.concurso_id]) proximaDataPorConcurso[cargo.concurso_id] = f.data_fase;
      if (!proximaProva) {
        proximaProva = {
          faseId: f.id,
          dataFase: f.data_fase,
          concursoId: cargo.concurso_id,
          concursoNome: cargo.concurso_nome,
          cargoNome: cargo.nome_cargo,
        };
      }
    });
  }

  return { totalConcursos, provasProximas30Dias, inscricoesAbertas, proximaProva, proximaDataPorConcurso };
}

export async function criarDuelo(grupoId: string, desafiadoId: string, cargoId: string, questaoIds: string[]): Promise<Duelo> {
  const desafiante_id = await requireUserId();
  const id = crypto.randomUUID();
  const { error } = await supabase.from('estudo_duelo').insert([{
    id, grupo_id: grupoId, desafiante_id, desafiado_id: desafiadoId, cargo_id: cargoId, questao_ids: questaoIds,
  }]);
  if (error) {
    console.error('Error criando duelo:', error);
    throw error;
  }
  const criado = await getDueloById(id);
  if (!criado) throw new Error('Duelo criado, mas não foi possível recarregá-lo.');
  return criado;
}

export async function getDueloById(id: string): Promise<Duelo | null> {
  const { data, error } = await supabase.from('estudo_duelo').select('*').eq('id', id).single();
  if (error) {
    console.error('Error fetching duelo:', error);
    return null;
  }
  return data;
}

export async function getMeusDuelos(): Promise<Duelo[]> {
  const { data, error } = await supabase.from('estudo_duelo').select('*').order('created_at', { ascending: false });
  if (error) {
    console.error('Error fetching meus duelos:', error);
    return [];
  }
  return data || [];
}

export async function aceitarDuelo(id: string): Promise<void> {
  const { error } = await supabase.from('estudo_duelo').update({ status: 'aceito' }).eq('id', id);
  if (error) {
    console.error('Error aceitando duelo:', error);
    throw error;
  }
}

export async function recusarDuelo(id: string): Promise<void> {
  const { error } = await supabase.from('estudo_duelo').update({ status: 'recusado' }).eq('id', id);
  if (error) {
    console.error('Error recusando duelo:', error);
    throw error;
  }
}

// Cria a tentativa do usuário atual pro duelo (desafiante ou desafiado,
// tanto faz) e já vincula no registro do duelo.
export async function iniciarTentativaDuelo(duelo: Duelo): Promise<Tentativa> {
  const userId = await requireUserId();
  const tentativa = await iniciarTentativa({
    tipo: 'duelo',
    cargo_id: duelo.cargo_id,
    filtros_aplicados: {
      cargo_id: duelo.cargo_id,
      topico_ids: [],
      apenas_erros_anteriores: false,
      questao_ids: duelo.questao_ids,
    },
  });

  const campo = userId === duelo.desafiante_id ? 'tentativa_desafiante_id' : 'tentativa_desafiado_id';
  const { error } = await supabase.from('estudo_duelo').update({ [campo]: tentativa.id }).eq('id', duelo.id);
  if (error) {
    console.error('Error vinculando tentativa ao duelo:', error);
    throw error;
  }
  return tentativa;
}

// Chamar depois de finalizar uma tentativa de duelo — se os dois lados já
// tiverem terminado, calcula o vencedor e fecha o duelo.
export async function verificarConclusaoDuelo(dueloId: string): Promise<void> {
  const duelo = await getDueloById(dueloId);
  if (!duelo || duelo.status === 'concluido') return;
  if (!duelo.tentativa_desafiante_id || !duelo.tentativa_desafiado_id) return;

  const [tentativaDesafiante, tentativaDesafiado] = await Promise.all([
    getTentativaById(duelo.tentativa_desafiante_id),
    getTentativaById(duelo.tentativa_desafiado_id),
  ]);
  if (!tentativaDesafiante?.finalizado_em || !tentativaDesafiado?.finalizado_em) return;

  const [respostasDesafiante, respostasDesafiado] = await Promise.all([
    getRespostasDaTentativa(duelo.tentativa_desafiante_id),
    getRespostasDaTentativa(duelo.tentativa_desafiado_id),
  ]);
  const corretasDesafiante = respostasDesafiante.filter((r) => r.correta === true).length;
  const corretasDesafiado = respostasDesafiado.filter((r) => r.correta === true).length;

  let vencedor_id: string | null = null;
  if (corretasDesafiante > corretasDesafiado) vencedor_id = duelo.desafiante_id;
  else if (corretasDesafiado > corretasDesafiante) vencedor_id = duelo.desafiado_id;
  // empate: vencedor_id fica null.

  const { error } = await supabase.from('estudo_duelo').update({ status: 'concluido', vencedor_id }).eq('id', dueloId);
  if (error) {
    console.error('Error concluindo duelo:', error);
    throw error;
  }
}

// ============================================
// COMPARTILHAMENTO DE CONTEÚDO PROGRAMÁTICO ENTRE USUÁRIOS
// ============================================

export async function compartilharConteudoComUsuario(cargoId: string, compartilhadoComUserId: string): Promise<void> {
  const compartilhado_por = await requireUserId();
  const cargo = await getCargoById(cargoId);
  if (!cargo) throw new Error('Cargo não encontrado.');
  const concurso = await getConcursoById(cargo.concurso_id);

  const { error } = await supabase.from('estudo_conteudo_compartilhamento').insert([{
    id: crypto.randomUUID(),
    cargo_id: cargoId,
    compartilhado_por,
    compartilhado_com: compartilhadoComUserId,
    cargo_nome: cargo.nome_cargo,
    concurso_nome: concurso?.nome || '',
  }]);
  if (error) {
    console.error('Error compartilhando conteúdo:', error);
    throw error;
  }
}

export async function getCompartilhamentosRecebidos(): Promise<ConteudoCompartilhamentoComPerfil[]> {
  const userId = await requireUserId();
  const { data, error } = await supabase.from('estudo_conteudo_compartilhamento').select('*').eq('compartilhado_com', userId);
  if (error || !data) {
    console.error('Error fetching compartilhamentos recebidos:', error);
    return [];
  }

  const { data: perfis } = await supabase.rpc('buscar_perfis_publicos_por_ids', { ids: data.map((c) => c.compartilhado_por) });
  const perfilPorId = new Map((perfis || []).map((p: any) => [p.user_id, p]));

  return data.map((c) => ({
    ...c,
    compartilhado_por_nome: (perfilPorId.get(c.compartilhado_por) as any)?.display_name || null,
  }));
}

export async function getCompartilhamentosFeitos(cargoId: string): Promise<ConteudoCompartilhamentoComPerfil[]> {
  const { data, error } = await supabase.from('estudo_conteudo_compartilhamento').select('*').eq('cargo_id', cargoId);
  if (error || !data) {
    console.error('Error fetching compartilhamentos feitos:', error);
    return [];
  }

  const { data: perfis } = await supabase.rpc('buscar_perfis_publicos_por_ids', { ids: data.map((c) => c.compartilhado_com) });
  const perfilPorId = new Map((perfis || []).map((p: any) => [p.user_id, p]));

  return data.map((c) => ({
    ...c,
    compartilhado_por_nome: (perfilPorId.get(c.compartilhado_com) as any)?.display_name || null,
  }));
}

export async function revogarCompartilhamento(id: string): Promise<void> {
  const { error } = await supabase.from('estudo_conteudo_compartilhamento').delete().eq('id', id);
  if (error) {
    console.error('Error revogando compartilhamento:', error);
    throw error;
  }
}

/** Reportar um erro numa questão — pedido em 16/set/2026.
 *  Disponível pra qualquer questão, durante a resolução. */
export async function reportarErroQuestao(questaoId: string, tipo: TipoReporteQuestao, descricao: string | null): Promise<{ deAcervoCompartilhado: boolean }> {
  const userId = await requireUserId();
  // Corrigido em 17/set/2026: se essa questão foi incorporada do
  // Acervo Compartilhado, o reporte precisa levar o rastro da questão
  // ORIGINAL — senão o erro fica só registrado na cópia, e quem
  // compartilhou nunca fica sabendo que teve um problema.
  const { data: questao } = await supabase.from('estudo_questao').select('origem_questao_id').eq('id', questaoId).maybeSingle();
  const questaoOrigemId = questao?.origem_questao_id || null;

  const { error } = await supabase.from('estudo_questao_reporte').insert([{ questao_id: questaoId, owner_id: userId, tipo, descricao, questao_origem_id: questaoOrigemId }]);
  if (error) {
    console.error('Error reportando erro de questão:', error);
    throw error;
  }
  return { deAcervoCompartilhado: !!questaoOrigemId };
}

export interface QuestaoReporteComContexto extends QuestaoReporte {
  questaoEnunciado: string;
  questaoNumeroSequencial: number;
}

/** Todos os reportes de erro, mais recentes primeiro — pro painel
 *  admin (aba de notificações). */
export async function getReportesErro(): Promise<QuestaoReporteComContexto[]> {
  const { data, error } = await supabase
    .from('estudo_questao_reporte')
    // questao_origem_id criou uma 2ª ligação com estudo_questao: o embed precisa dizer qual (12/11/2026).
    .select('*, estudo_questao:estudo_questao!estudo_questao_reporte_questao_id_fkey(enunciado, numero_sequencial)')
    .order('created_at', { ascending: false });
  if (error) {
    console.error('Error buscando reportes de erro:', error);
    return [];
  }
  return (data || []).map((r: any) => ({
    ...r,
    questaoEnunciado: r.estudo_questao?.enunciado || '(questão excluída)',
    questaoNumeroSequencial: r.estudo_questao?.numero_sequencial ?? 0,
  }));
}

/** Reportes recebidos em questões QUE EU COMPARTILHEI — pedido por
 *  o dono em 17/set/2026, pra fechar o ciclo: quando alguém
 *  incorpora uma questão minha e reporta um erro nela, esse reporte
 *  precisa chegar até MIM (o dono original), não só ficar registrado
 *  na cópia de quem incorporou. Depende da política de RLS que
 *  libera SELECT quando questao_origem_id aponta pra uma questão
 *  minha. */
export async function getReportesRecebidos(): Promise<QuestaoReporteComContexto[]> {
  const { data, error } = await supabase
    .from('estudo_questao_reporte')
    .select('*, questao_origem:estudo_questao!estudo_questao_reporte_questao_origem_id_fkey(enunciado, numero_sequencial)')
    .not('questao_origem_id', 'is', null)
    .order('created_at', { ascending: false });
  if (error) {
    console.error('Error buscando reportes recebidos:', error);
    return [];
  }
  return (data || []).map((r: any) => ({
    ...r,
    questaoEnunciado: r.questao_origem?.enunciado || '(questão excluída)',
    questaoNumeroSequencial: r.questao_origem?.numero_sequencial ?? 0,
  }));
}

export async function atualizarStatusReporte(id: string, status: StatusReporteQuestao): Promise<void> {
  const { error } = await supabase.from('estudo_questao_reporte').update({ status }).eq('id', id);
  if (error) {
    console.error('Error atualizando status do reporte:', error);
    throw error;
  }
}

export interface AnaliseTempoMateria {
  disciplinaId: string;
  disciplina: string;
  questoes: number;
  tempoMedioSegundos: number;
}

/** Análise de tempo por matéria de UMA tentativa específica — pedido
 *  em 16/set/2026, pro Histórico de Tentativas: quais
 *  disciplinas foram usadas, tempo médio por questão (geral e por
 *  matéria), pra dar o diagnóstico de excesso/falta de tempo. */
export async function getAnaliseTempoPorMateria(tentativaId: string): Promise<{ porMateria: AnaliseTempoMateria[]; mediaGeralSegundos: number }> {
  const { data: respostas } = await supabase.from('estudo_tentativa_resposta').select('questao_id, tempo_gasto_segundos').eq('tentativa_id', tentativaId);
  if (!respostas || respostas.length === 0) return { porMateria: [], mediaGeralSegundos: 0 };

  const questaoIds = respostas.map((r) => r.questao_id);
  const tempoPorQuestao = new Map(respostas.map((r) => [r.questao_id, r.tempo_gasto_segundos || 0]));
  const mediaGeralSegundos = Math.round(respostas.reduce((s, r) => s + (r.tempo_gasto_segundos || 0), 0) / respostas.length);

  const { data: vinculos } = await supabase.from('estudo_questao_topico').select('questao_id, topico_id').in('questao_id', questaoIds);
  if (!vinculos || vinculos.length === 0) return { porMateria: [], mediaGeralSegundos };

  const { data: todosItens } = await supabase.from('estudo_conteudo_programatico').select('id, parent_id, texto');
  const porId = new Map((todosItens || []).map((i) => [i.id as string, i]));
  function disciplinaDe(id: string): { id: string; texto: string } {
    const item = porId.get(id);
    if (!item) return { id, texto: '(desconhecida)' };
    if (!item.parent_id) return { id: item.id as string, texto: item.texto as string };
    return disciplinaDe(item.parent_id as string);
  }

  const porDisciplina = new Map<string, { texto: string; tempos: number[] }>();
  const questoesJaContadasPorDisciplina = new Map<string, Set<string>>();
  for (const v of vinculos) {
    const disc = disciplinaDe(v.topico_id);
    if (!porDisciplina.has(disc.id)) {
      porDisciplina.set(disc.id, { texto: disc.texto, tempos: [] });
      questoesJaContadasPorDisciplina.set(disc.id, new Set());
    }
    const jaContadas = questoesJaContadasPorDisciplina.get(disc.id)!;
    if (!jaContadas.has(v.questao_id)) {
      jaContadas.add(v.questao_id);
      porDisciplina.get(disc.id)!.tempos.push(tempoPorQuestao.get(v.questao_id) || 0);
    }
  }

  const porMateria: AnaliseTempoMateria[] = Array.from(porDisciplina.entries()).map(([disciplinaId, d]) => ({
    disciplinaId,
    disciplina: d.texto,
    questoes: d.tempos.length,
    tempoMedioSegundos: Math.round(d.tempos.reduce((s, t) => s + t, 0) / d.tempos.length),
  }));

  return { porMateria, mediaGeralSegundos };
}

/** Marca/desmarca uma questão como compartilhada — pedido por o dono
 *  em 16/set/2026. Só o dono pode fazer isso (RLS já garante). Quando
 *  compartilhada, o CONTEÚDO da questão (enunciado, alternativas,
 *  gabarito, tópicos) fica visível pra qualquer usuário via a rota
 *  específica do acervo compartilhado — nunca dado pessoal, histórico
 *  de desempenho ou métricas, que continuam isolados por owner_id. */
export async function definirCompartilhamentoQuestao(questaoId: string, compartilhada: boolean): Promise<void> {
  const { error } = await supabase.from('estudo_questao').update({ compartilhada }).eq('id', questaoId);
  if (error) {
    console.error('Error definindo compartilhamento da questão:', error);
    throw error;
  }
}

export async function definirCompartilhamentoEmLote(questaoIds: string[], compartilhada: boolean, onProgresso?: (processados: number, total: number) => void): Promise<void> {
  for (let i = 0; i < questaoIds.length; i++) {
    const { error } = await supabase.from('estudo_questao').update({ compartilhada }).eq('id', questaoIds[i]);
    if (error) console.error('Error definindo compartilhamento em lote:', questaoIds[i], error);
    onProgresso?.(i + 1, questaoIds.length);
  }
}

export interface FaseParaImportar {
  ordem: number;
  tipo_fase: string;
  data_fase: string | null;
  categoria: 'prova' | 'administrativa';
  /** Modelo de página sugerido pra fase — pedido em
   *  17/set/2026: além de saber se é prova ou administrativa, o
   *  sistema tenta adivinhar QUAL modelo especializado usar (TAF,
   *  Psicológica, Exames Médicos...), pra já abrir a tela certa sem
   *  precisar configurar manual depois. Sempre revisável na prévia
   *  antes de confirmar. */
  modelo_pagina: ModeloPaginaImportacao;
}

export type ModeloPaginaImportacao = 'questoes' | 'discursiva_temas' | 'objetiva_e_discursiva' | 'taf' | 'psicologica' | 'exames_medicos' | 'investigacao_social' | 'titulos' | 'curso_formacao' | 'heteroidentificacao' | 'nomeacao_posse' | 'prova_pratica' | 'prazo_administrativo' | 'convocacao_resultado' | 'generico';

// Palavras que indicam uma prova/avaliação de verdade (o usuário
// estuda e realiza) — o resto entra como marco administrativo do
// Fluxo do Concurso. Heurística simples, sempre revisável na prévia
// antes de confirmar a importação — nunca decide sem o usuário ver.
const PALAVRAS_PROVA = ['prova', 'objetiva', 'discursiva', 'redação', 'redacao', 'títulos', 'titulos', 'aptidão física', 'aptidao fisica', 'taf', 'psicológ', 'psicolog', 'oral', 'prática', 'pratica', 'exame', 'avaliação', 'avaliacao', 'teste físico', 'teste fisico'];

function detectarCategoriaFase(nomeFase: string): 'prova' | 'administrativa' {
  const nomeNormalizado = nomeFase.toLowerCase();
  // "Publicação do Resultado da Prova" menciona "prova" mas É um
  // marco administrativo (divulgação), não uma prova em si — checa
  // isso primeiro pra não classificar errado. "Divulgação" e
  // "gabarito"/"edital" adicionados em 18/set/2026 — achado real:
  // "Divulgação dos Gabaritos... das Provas Objetivas" tava caindo
  // pra 'prova' por engano, já que não batia com nenhuma palavra
  // administrativa até então, só com "prova" no fim da frase.
  if (nomeNormalizado.includes('publicação') || nomeNormalizado.includes('publicacao') || nomeNormalizado.includes('divulgação') || nomeNormalizado.includes('divulgacao') || nomeNormalizado.includes('disponibilização') || nomeNormalizado.includes('disponibilizacao') || nomeNormalizado.includes('resultado') || nomeNormalizado.includes('convocação') || nomeNormalizado.includes('convocacao') || nomeNormalizado.includes('inscri') || nomeNormalizado.includes('isenção') || nomeNormalizado.includes('isencao') || nomeNormalizado.includes('pagamento') || nomeNormalizado.includes('recurso') || nomeNormalizado.includes('impugnação') || nomeNormalizado.includes('impugnacao') || nomeNormalizado.includes('edital') || nomeNormalizado.includes('gabarito') || nomeNormalizado.includes('cartão') || nomeNormalizado.includes('cartao') || nomeNormalizado.includes('cadastral')) {
    return 'administrativa';
  }
  return PALAVRAS_PROVA.some((p) => nomeNormalizado.includes(p)) ? 'prova' : 'administrativa';
}

// Pedido em 17/set/2026: além da categoria, tenta
// adivinhar o modelo de página específico por palavra-chave no
// nome. Cada regra é checada em ordem — a primeira que bater vence.
// Sem nenhuma bater, cai no fallback seguro (questoes pra prova,
// prazo_administrativo pra administrativa) — nunca trava a
// importação por não reconhecer um nome.
function detectarModeloPagina(nomeFase: string, categoria: 'prova' | 'administrativa'): ModeloPaginaImportacao {
  const n = nomeFase.toLowerCase();

  if (categoria === 'administrativa') {
    if (n.includes('convocação') || n.includes('convocacao') || n.includes('publicação') || n.includes('publicacao') || n.includes('resultado') || n.includes('edital') || n.includes('gabarito')) return 'convocacao_resultado';
    return 'prazo_administrativo';
  }

  // categoria === 'prova'
  if (n.includes('aptidão física') || n.includes('aptidao fisica') || n.includes(' taf') || n.startsWith('taf')) return 'taf';
  if (n.includes('psicológ') || n.includes('psicolog')) return 'psicologica';
  if (n.includes('exame médic') || n.includes('exame medic') || n.includes('clínic') || n.includes('clinic') || n.includes('odontológic') || n.includes('odontologic') || n.includes('saúde') || n.includes('saude')) return 'exames_medicos';
  if (n.includes('investigação social') || n.includes('investigacao social') || n.includes('certidão') || n.includes('certidao') || n.includes('antecedente') || n.includes('idoneidade')) return 'investigacao_social';
  if (n.includes('título') || n.includes('titulo') || n.includes('curricular')) return 'titulos';
  if (n.includes('curso de formação') || n.includes('curso de formacao') || n.includes('academia') || n.includes('cfap') || n.includes('cfo')) return 'curso_formacao';
  if (n.includes('heteroidentificação') || n.includes('heteroidentificacao') || n.includes('étnico') || n.includes('etnico')) return 'heteroidentificacao';
  if (n.includes('nomeação') || n.includes('nomeacao') || n.includes('posse') || n.includes('investidura')) return 'nomeacao_posse';
  if (n.includes('prova prática') || n.includes('prova pratica') || n.includes('desempenho técnico') || n.includes('desempenho tecnico')) return 'prova_pratica';
  if (n.includes('objetiva') && (n.includes('discursiva') || n.includes('redação') || n.includes('redacao'))) return 'objetiva_e_discursiva';
  if (n.includes('discursiva') || n.includes('redação') || n.includes('redacao')) return 'discursiva_temas';
  return 'questoes';
}

/** Faz o parse do cronograma de fases colado em Markdown — pedido por
 *  o dono em 17/set/2026: pega uma imagem do edital, converte pra MD
 *  numa IA externa, e importa aqui pra cadastrar todas as fases de
 *  uma vez, na ordem certa. Aceita linha numerada ("1. Prova
 *  Objetiva - 15/03/2026") ou com marcador ("- Prova Objetiva:
 *  15/03/2026"). Sem data reconhecida na linha, importa sem data
 *  (nunca inventa uma). Cada linha também recebe uma categoria
 *  sugerida (prova ou administrativa) por palavra-chave — sempre
 *  revisável na tela de prévia antes de confirmar, nunca decidida às
 *  escondidas. */
export function parseFasesDeMarkdown(markdown: string): FaseParaImportar[] {
  const linhas = markdown
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  const resultado: FaseParaImportar[] = [];
  let ordem = 1;

  for (const linha of linhas) {
    // Remove marcador de lista numerada ("1.", "2)") ou com bullet ("-", "*").
    const semMarcador = linha.replace(/^\d+[.)]\s*/, '').replace(/^[-*]\s*/, '').trim();
    if (!semMarcador) continue;

    // Procura uma data no formato DD/MM/AAAA ou AAAA-MM-DD na linha.
    const matchDataBr = semMarcador.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    const matchDataIso = semMarcador.match(/(\d{4})-(\d{2})-(\d{2})/);

    let dataFase: string | null = null;
    let nomeFase = semMarcador;

    if (matchDataBr) {
      const [, dia, mes, ano] = matchDataBr;
      dataFase = `${ano}-${mes}-${dia}`;
      nomeFase = semMarcador.replace(matchDataBr[0], '');
    } else if (matchDataIso) {
      dataFase = matchDataIso[0];
      nomeFase = semMarcador.replace(matchDataIso[0], '');
    }

    // Limpa separadores que ficaram sobrando (":", "-", "·") nas pontas.
    nomeFase = nomeFase.replace(/^[:\-–·\s]+|[:\-–·\s]+$/g, '').trim();
    if (!nomeFase) continue;

    const categoria = detectarCategoriaFase(nomeFase);
    resultado.push({ ordem: ordem++, tipo_fase: nomeFase, data_fase: dataFase, categoria, modelo_pagina: detectarModeloPagina(nomeFase, categoria) });
  }

  return resultado;
}

/** Importa o cronograma inteiro de uma vez, criando uma fase pra cada
 *  item na ordem em que apareceram no Markdown — essa ordem é o que
 *  vai determinar o cadeado (fase N só libera depois da N-1), mas só
 *  entre fases da categoria 'prova' — marcos administrativos nunca
 *  bloqueiam nada. */
export async function importarFasesDeMarkdown(cargoId: string, fasesParaImportar: FaseParaImportar[], onProgresso?: (processados: number, total: number) => void): Promise<Fase[]> {
  // Corrigido em 17/set/2026 — BUG REAL encontrado: a importação
  // sempre numerava a partir do 1, sem checar se o cargo já tinha
  // fase cadastrada antes (ex: uma "Prova Objetiva" com questões e
  // nota já lançados). Isso causava colisão de ordem — duas fases na
  // mesma posição. Agora soma o deslocamento certo: se já existem N
  // fases, a importação começa depois delas.
  const { data: existentes } = await supabase.from('estudo_fase').select('ordem').eq('cargo_id', cargoId).order('ordem', { ascending: false, nullsFirst: false }).limit(1);
  const deslocamento = existentes?.[0]?.ordem || 0;

  const criadas: Fase[] = [];
  for (let i = 0; i < fasesParaImportar.length; i++) {
    const f = fasesParaImportar[i];
    const criada = await createFase({ cargo_id: cargoId, tipo_fase: f.tipo_fase, data_fase: f.data_fase, ordem: f.ordem + deslocamento, situacao_usuario: 'aguardando', categoria: f.categoria, modelo_pagina: f.modelo_pagina });
    criadas.push(criada);
    onProgresso?.(i + 1, fasesParaImportar.length);
  }
  return criadas;
}

// ============================================
// LOCAIS DE PROVA & ALERTAS — 24/set/2026
// Padrão BUG_RLS_RETURNING: escrita sem .select(), releitura separada.
// ============================================

export async function getLocaisProva(faseIds: string[]): Promise<Record<string, LocalProva>> {
  if (faseIds.length === 0) return {};
  const { data, error } = await supabase.from('estudo_local_prova').select('*').in('fase_id', faseIds);
  if (error) {
    console.error('Error fetching locais de prova:', error);
    return {};
  }
  return Object.fromEntries(((data || []) as LocalProva[]).map((l) => [l.fase_id, l]));
}

export async function salvarLocalProva(faseId: string, input: SalvarLocalProvaInput): Promise<void> {
  const { error } = await supabase.from('estudo_local_prova').upsert([{ fase_id: faseId, ...input, updated_at: new Date().toISOString() }]);
  if (error) {
    console.error('Error salvando local de prova:', error);
    throw error;
  }
}

export async function getAlertasConcurso(concursoId: string): Promise<AlertaConcurso[]> {
  const { data, error } = await supabase.from('estudo_concurso_alerta').select('*').eq('concurso_id', concursoId).order('data_alerta', { ascending: false }).order('created_at', { ascending: false });
  if (error) {
    console.error('Error fetching alertas do concurso:', error);
    return [];
  }
  return data || [];
}

export async function createAlertaConcurso(input: CreateAlertaConcursoInput): Promise<void> {
  const { error } = await supabase.from('estudo_concurso_alerta').insert([{ id: crypto.randomUUID(), ...input }]);
  if (error) {
    console.error('Error creating alerta:', error);
    throw error;
  }
}

export async function updateAlertaConcurso(id: string, input: Partial<Omit<CreateAlertaConcursoInput, 'concurso_id'>> & { resolvido?: boolean }): Promise<void> {
  const { error } = await supabase.from('estudo_concurso_alerta').update(input).eq('id', id);
  if (error) {
    console.error('Error updating alerta:', error);
    throw error;
  }
}

export async function deleteAlertaConcurso(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_concurso_alerta').delete().eq('id', id);
  if (error) {
    console.error('Error deleting alerta:', error);
    return false;
  }
  return true;
}

// ============================================
// PLANO DE ESTUDOS + ACERVO — 25/set/2026
// Padrão BUG_RLS_RETURNING: grava sem .select(), relê separado.
// ============================================

export async function getPlanoAtivo(cargoId: string): Promise<{ plano: PlanoEstudo; materias: PlanoMateria[]; fases: PlanoFase[] } | null> {
  const { data: plano, error } = await supabase.from('estudo_plano').select('*').eq('cargo_id', cargoId).eq('ativo', true).maybeSingle();
  if (error) {
    console.error('Error fetching plano de estudos:', error);
    return null;
  }
  if (!plano) return null;
  const [{ data: materias }, { data: fases }] = await Promise.all([
    supabase.from('estudo_plano_materia').select('*').eq('plano_id', plano.id).order('ordem_ciclo', { ascending: true }),
    supabase.from('estudo_plano_fase').select('*').eq('plano_id', plano.id).order('ordem', { ascending: true }),
  ]);
  return { plano: plano as PlanoEstudo, materias: (materias || []) as PlanoMateria[], fases: (fases || []) as PlanoFase[] };
}

/** Salva o plano inteiro do assistente: cria (ou substitui) o plano
 *  ativo do cargo com as matérias e as fases. */
export async function salvarPlanoCompleto(
  cargoId: string,
  plano: Omit<PlanoEstudo, 'id' | 'cargo_id' | 'ativo' | 'created_at' | 'updated_at' | 'ponteiro_ciclo' | 'volta_atual'>,
  materias: Omit<PlanoMateria, 'id' | 'plano_id' | 'created_at'>[],
  fases: Omit<PlanoFase, 'id' | 'plano_id' | 'created_at'>[],
  planoExistenteId?: string | null,
): Promise<string> {
  const id = planoExistenteId || crypto.randomUUID();
  if (planoExistenteId) {
    const { error } = await supabase.from('estudo_plano').update({ ...plano, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    // Matérias: mantém as existentes (preserva "onde parei" e o histórico das sessões)
    const { data: atuais } = await supabase.from('estudo_plano_materia').select('id, nome').eq('plano_id', id);
    const porNome = new Map((atuais || []).map((m) => [m.nome, m.id]));
    for (const m of materias) {
      const existente = porNome.get(m.nome);
      if (existente) {
        const { error: e } = await supabase.from('estudo_plano_materia').update(m).eq('id', existente);
        if (e) throw e;
        porNome.delete(m.nome);
      } else {
        const { error: e } = await supabase.from('estudo_plano_materia').insert([{ ...m, id: crypto.randomUUID(), plano_id: id }]);
        if (e) throw e;
      }
    }
    const sobras = Array.from(porNome.values());
    if (sobras.length > 0) await supabase.from('estudo_plano_materia').delete().in('id', sobras);
    await supabase.from('estudo_plano_fase').delete().eq('plano_id', id);
  } else {
    const { error } = await supabase.from('estudo_plano').insert([{ ...plano, id, cargo_id: cargoId }]);
    if (error) throw error;
    if (materias.length > 0) {
      const { error: e } = await supabase.from('estudo_plano_materia').insert(materias.map((m) => ({ ...m, id: crypto.randomUUID(), plano_id: id })));
      if (e) throw e;
    }
  }
  if (fases.length > 0) {
    const { error: e } = await supabase.from('estudo_plano_fase').insert(fases.map((f) => ({ ...f, id: crypto.randomUUID(), plano_id: id })));
    if (e) throw e;
  }
  return id;
}

export async function getMateriais(filtro: { cargoId?: string; conteudoIds?: string[] }): Promise<MaterialEstudo[]> {
  let q = supabase.from('estudo_material').select('*').order('created_at', { ascending: false });
  if (filtro.cargoId) q = q.eq('cargo_id', filtro.cargoId);
  if (filtro.conteudoIds && filtro.conteudoIds.length > 0) q = q.in('conteudo_id', filtro.conteudoIds);
  const { data, error } = await q;
  if (error) {
    console.error('Error fetching acervo:', error);
    return [];
  }
  return (data || []) as MaterialEstudo[];
}

export async function createMaterial(input: CreateMaterialInput): Promise<void> {
  const { error } = await supabase.from('estudo_material').insert([{ id: crypto.randomUUID(), ...input }]);
  if (error) {
    console.error('Error creating material:', error);
    throw error;
  }
}

export async function updateMaterial(id: string, input: Partial<CreateMaterialInput>): Promise<void> {
  const { error } = await supabase.from('estudo_material').update(input).eq('id', id);
  if (error) {
    console.error('Error updating material:', error);
    throw error;
  }
}

export async function deleteMaterial(id: string): Promise<boolean> {
  const { error } = await supabase.from('estudo_material').delete().eq('id', id);
  if (error) {
    console.error('Error deleting material:', error);
    return false;
  }
  return true;
}

/** Questões previstas por matéria do conteúdo programático, a partir das
 *  regras de aprovação das fases (quando o edital foi cadastrado assim).
 *  Devolve também por nome da regra, para casar por texto.
 *  Regra que vale para VÁRIAS matérias (ex.: "Conhecimentos Específicos — 20
 *  questões" para 5 disciplinas) é um total do bloco: as questões são
 *  divididas igualmente entre elas (16/out/2026 — antes cada matéria recebia
 *  as 20) e `grupoPorMateria` guarda o nome e o total do bloco. */
export async function getQuestoesPrevistasPorMateria(
  faseIds: string[]
): Promise<{ porMateria: Record<string, number>; porNome: Record<string, number>; grupoPorMateria: Record<string, string> }> {
  const porMateria: Record<string, number> = {};
  const porNome: Record<string, number> = {};
  const grupoPorMateria: Record<string, string> = {};
  if (faseIds.length === 0) return { porMateria, porNome, grupoPorMateria };
  const { data: regras } = await supabase.from('estudo_fase_regra_aprovacao').select('id, nome, questoes_previstas').in('fase_id', faseIds);
  const comQuestoes = (regras || []).filter((r) => r.questoes_previstas != null);
  if (comQuestoes.length === 0) return { porMateria, porNome, grupoPorMateria };
  for (const r of comQuestoes) porNome[String(r.nome).trim().toLowerCase()] = Number(r.questoes_previstas);
  const { data: ligacoes } = await supabase.from('estudo_fase_regra_materia').select('regra_id, materia_id').in('regra_id', comQuestoes.map((r) => r.id));
  const qtdPorRegra: Record<string, number> = {};
  for (const l of ligacoes || []) qtdPorRegra[l.regra_id] = (qtdPorRegra[l.regra_id] || 0) + 1;
  for (const l of ligacoes || []) {
    const r = comQuestoes.find((x) => x.id === l.regra_id);
    if (!r) continue;
    const total = Number(r.questoes_previstas);
    const n = qtdPorRegra[l.regra_id] || 1;
    porMateria[l.materia_id] = n > 1 ? Math.round((total / n) * 10) / 10 : total;
    if (n > 1) grupoPorMateria[l.materia_id] = `${String(r.nome).trim()} · ${total}`;
  }
  return { porMateria, porNome, grupoPorMateria };
}

// ============================================
// SESSÕES DE ESTUDO (etapa 3 do Plano) — 25/set/2026
// ============================================

export async function getSessaoAtiva(planoId: string): Promise<SessaoEstudo | null> {
  const { data } = await supabase.from('estudo_sessao').select('*').eq('plano_id', planoId).eq('status', 'em_andamento').order('inicio', { ascending: false }).limit(1).maybeSingle();
  return (data as SessaoEstudo | null) || null;
}

export async function getSessoes(planoId: string, desdeISO: string): Promise<SessaoEstudo[]> {
  const { data, error } = await supabase.from('estudo_sessao').select('*').eq('plano_id', planoId).eq('status', 'concluida').gte('inicio', desdeISO).order('inicio', { ascending: false });
  if (error) {
    console.error('Error fetching sessões:', error);
    return [];
  }
  return (data || []) as SessaoEstudo[];
}

export async function iniciarSessao(input: Pick<SessaoEstudo, 'plano_id' | 'materia_id' | 'topico_id' | 'tipo' | 'volta' | 'bloco_indice'>): Promise<string> {
  const id = crypto.randomUUID();
  const { error } = await supabase.from('estudo_sessao').insert([{ ...input, id, status: 'em_andamento', inicio: new Date().toISOString() }]);
  if (error) throw error;
  return id;
}

export async function atualizarSessao(id: string, input: Partial<SessaoEstudo>): Promise<void> {
  const { error } = await supabase.from('estudo_sessao').update(input).eq('id', id);
  if (error) throw error;
}

export async function registrarSessaoManual(input: Partial<SessaoEstudo> & { plano_id: string }): Promise<string> {
  const id = crypto.randomUUID();
  const { error } = await supabase.from('estudo_sessao').insert([{ ...input, id, status: 'concluida' }]);
  if (error) throw error;
  return id;
}

export async function descartarSessao(id: string): Promise<void> {
  const { error } = await supabase.from('estudo_sessao').delete().eq('id', id);
  if (error) throw error;
}

export async function atualizarPlano(id: string, input: Partial<PlanoEstudo>): Promise<void> {
  const { error } = await supabase.from('estudo_plano').update({ ...input, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export async function atualizarPlanoMateria(id: string, input: Partial<PlanoMateria>): Promise<void> {
  const { error } = await supabase.from('estudo_plano_materia').update(input).eq('id', id);
  if (error) throw error;
}

/** Questões resolvidas no Banco de Questões pelo usuário, por tópico e dia. */
export async function getQuestoesResolvidas(desdeISO: string, ateISO: string): Promise<QuestoesResolvidasDia[]> {
  const { data, error } = await supabase.rpc('estudo_questoes_resolvidas', { p_desde: desdeISO, p_ate: ateISO });
  if (error) {
    console.error('Error fetching questões resolvidas:', error);
    return [];
  }
  return (data || []) as QuestoesResolvidasDia[];
}

// ============================================
// REVISÕES ESPAÇADAS — 25/set/2026
// ============================================

export async function getRevisoesPendentes(planoId: string, ateISO: string): Promise<RevisaoEstudo[]> {
  const { data, error } = await supabase.from('estudo_revisao').select('*').eq('plano_id', planoId).eq('feita', false).lte('data_prevista', ateISO).order('data_prevista', { ascending: true });
  if (error) {
    console.error('Error fetching revisões:', error);
    return [];
  }
  return (data || []) as RevisaoEstudo[];
}

/** Cria as revisões de uma sessão de estudo (24h, 7 e 30 dias, conforme
 *  o plano), sem passar da data da prova e sem duplicar a mesma revisão
 *  do mesmo tópico no mesmo dia. */
export async function gerarRevisoes(plano: { id: string; revisao_24h: boolean; revisao_7d: boolean; revisao_30d: boolean; data_prova: string | null }, sessao: { id: string; materia_id: string | null; topico_id: string | null; inicio: string }): Promise<number> {
  const base = new Date(sessao.inicio);
  const dia = (n: number) => { const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const alvos: { tipo: '24h' | '7d' | '30d'; data: string }[] = [];
  if (plano.revisao_24h) alvos.push({ tipo: '24h', data: dia(1) });
  if (plano.revisao_7d) alvos.push({ tipo: '7d', data: dia(7) });
  if (plano.revisao_30d) alvos.push({ tipo: '30d', data: dia(30) });
  const validos = alvos.filter((a) => !plano.data_prova || a.data < plano.data_prova);
  if (validos.length === 0 || !sessao.materia_id) return 0;
  let q = supabase.from('estudo_revisao').select('tipo, data_prevista').eq('plano_id', plano.id).eq('materia_id', sessao.materia_id).in('data_prevista', validos.map((v) => v.data));
  q = sessao.topico_id ? q.eq('topico_id', sessao.topico_id) : q.is('topico_id', null);
  const { data: existentes } = await q;
  const ja = new Set((existentes || []).map((e) => `${e.tipo}|${e.data_prevista}`));
  const novas = validos.filter((v) => !ja.has(`${v.tipo}|${v.data}`)).map((v) => ({ id: crypto.randomUUID(), plano_id: plano.id, materia_id: sessao.materia_id, topico_id: sessao.topico_id, sessao_id: sessao.id, tipo: v.tipo, data_prevista: v.data }));
  if (novas.length === 0) return 0;
  const { error } = await supabase.from('estudo_revisao').insert(novas);
  if (error) {
    console.error('Error gerando revisões:', error);
    return 0;
  }
  return novas.length;
}

export async function marcarRevisoesFeitas(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from('estudo_revisao').update({ feita: true, feita_em: new Date().toISOString() }).in('id', ids);
  if (error) throw error;
}

/**
 * Atalhos da página inicial do Estudo ("Continuar estudando", dez06):
 * cada cargo dos concursos pedidos, com a etapa de prova que tem mais
 * questões cadastradas (para o botão "Resolver prova") e a próxima data.
 */
export type AtalhoCargo = {
  cargoId: string;
  concursoId: string;
  nomeCargo: string;
  faseProvaId: string | null;
  faseProvaNome: string | null;
  totalQuestoes: number;
  proximaData: string | null;
};

export async function getAtalhosCargos(concursoIds: string[]): Promise<AtalhoCargo[]> {
  if (!concursoIds.length) return [];
  const { data, error } = await supabase
    .from('estudo_cargo')
    .select('id, nome_cargo, concurso_id, created_at, estudo_fase(id, tipo_fase, data_fase, estudo_questao(count))')
    .in('concurso_id', concursoIds)
    .order('created_at', { ascending: true });
  if (error) {
    console.error('Erro ao buscar atalhos dos cargos:', error);
    return [];
  }
  const hoje = new Date().toISOString().slice(0, 10);
  type FaseRow = { id: string; tipo_fase: string; data_fase: string | null; estudo_questao: { count: number }[] | null };
  return (data || []).map((c: any) => {
    const fases: FaseRow[] = c.estudo_fase || [];
    const comQuestoes = fases
      .map((f) => ({ ...f, n: f.estudo_questao?.[0]?.count ?? 0 }))
      .filter((f) => f.n > 0)
      .sort((a, b) => b.n - a.n);
    const futuras = fases.map((f) => f.data_fase).filter((d): d is string => !!d && d >= hoje).sort();
    return {
      cargoId: c.id,
      concursoId: c.concurso_id,
      nomeCargo: c.nome_cargo,
      faseProvaId: comQuestoes[0]?.id ?? null,
      faseProvaNome: comQuestoes[0]?.tipo_fase ?? null,
      totalQuestoes: comQuestoes.reduce((s, f) => s + f.n, 0),
      proximaData: futuras[0] ?? null,
    };
  });
}
