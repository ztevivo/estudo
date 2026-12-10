import type { DiaSemana, PlanoMateria, SessaoEstudo, QuestoesResolvidasDia, ConteudoItem, PlanoEstudo } from '@/types/estudo';

/** Cálculos do Plano de Estudos (25/set/2026). Tudo que é número
 *  derivado (voltas, fases, semana, carga) sai daqui — nunca é digitado,
 *  para não repetir as contas erradas dos modelos do Stitch. Genérico:
 *  não sabe nada de edital específico. */

export const DIAS: DiaSemana[] = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
export const DIA_LABEL: Record<DiaSemana, string> = { seg: 'Segunda', ter: 'Terça', qua: 'Quarta', qui: 'Quinta', sex: 'Sexta', sab: 'Sábado', dom: 'Domingo' };

/** Fator da dificuldade pessoal (1 = fácil, 5 = difícil). */
export const FATOR_DIFICULDADE: Record<number, number> = { 1: 0.6, 2: 0.8, 3: 1, 4: 1.25, 5: 1.5 };

export const MINIMO_MINUTOS = 30;

export function formatarMinutos(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

export function minutosSemana(porDia: Record<DiaSemana, number>): number {
  return DIAS.reduce((a, d) => a + (porDia[d] || 0), 0);
}

type MateriaCalculo = Pick<PlanoMateria, 'questoes_prova' | 'pontos_prova' | 'dificuldade' | 'tipo' | 'minutos_ajustado' | 'minutos_por_volta'>;

/** Peso de uma matéria: questões (ou pontos) na prova × fator de
 *  dificuldade. A discursiva, sem "questões", usa os pontos convertidos
 *  para a escala média de questões das objetivas. */
export function pesoMateria(m: MateriaCalculo, mediaQuestoes: number): number {
  const base = m.questoes_prova && m.questoes_prova > 0
    ? Number(m.questoes_prova)
    : m.tipo === 'discursiva' ? Math.max(mediaQuestoes * 1.5, 4) : Math.max(mediaQuestoes * 0.5, 1);
  return base * (FATOR_DIFICULDADE[m.dificuldade] ?? 1);
}

/** Distribui os minutos de UMA VOLTA do ciclo entre as matérias, pelo
 *  peso, arredondando de 15 em 15 min e garantindo o mínimo para toda
 *  matéria (vários editais eliminam quem zera uma disciplina). Matérias
 *  com minutos ajustados à mão são respeitadas. */
export function distribuirVolta<T extends MateriaCalculo>(materias: T[], minutosVolta: number): number[] {
  const objetivas = materias.filter((m) => m.questoes_prova && m.questoes_prova > 0);
  const mediaQuestoes = objetivas.length > 0 ? objetivas.reduce((a, m) => a + Number(m.questoes_prova), 0) / objetivas.length : 5;
  const fixos = materias.reduce((a, m) => a + (m.minutos_ajustado ? m.minutos_por_volta : 0), 0);
  const livres = materias.filter((m) => !m.minutos_ajustado);
  const pesos = livres.map((m) => pesoMateria(m, mediaQuestoes));
  const somaPesos = pesos.reduce((a, p) => a + p, 0) || 1;
  const disponivel = Math.max(minutosVolta - fixos, livres.length * MINIMO_MINUTOS);
  let i = 0;
  return materias.map((m) => {
    if (m.minutos_ajustado) return m.minutos_por_volta;
    const bruto = (disponivel * pesos[i++]) / somaPesos;
    return Math.max(MINIMO_MINUTOS, Math.round(bruto / 15) * 15);
  });
}

/** Meta de questões por bloco: ~12 questões por hora de estudo da
 *  matéria (só objetivas). */
export function metaQuestoesBloco(minutos: number, tipo: PlanoMateria['tipo']): number | null {
  if (tipo !== 'objetiva') return null;
  return Math.max(5, Math.round((minutos / 60) * 12));
}

export function diasEntre(inicioISO: string, fimISO: string): number {
  const [a1, m1, d1] = inicioISO.split('-').map(Number);
  const [a2, m2, d2] = fimISO.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}

export function somarDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

export type FaseSugerida = { nome: string; data_inicio: string; data_fim: string; foco: string; meta_acertos_pct: number | null };

/** Fases sugeridas entre hoje e a véspera da prova. Proporção: base 37%,
 *  aprofundamento 35%, revisão 18%, reta final 10% (mínimo 7 dias);
 *  a soma sempre fecha exatamente nos dias disponíveis. */
export function sugerirFases(inicioISO: string, provaISO: string): FaseSugerida[] {
  const total = diasEntre(inicioISO, provaISO); // do início até a véspera
  if (total < 8) return [{ nome: 'Reta final', data_inicio: inicioISO, data_fim: somarDias(provaISO, -1), foco: 'Sem conteúdo novo: revisão, simulados e questões da banca.', meta_acertos_pct: null }];
  const reta = Math.max(7, Math.round(total * 0.1));
  const revisao = Math.round(total * 0.18);
  const aprof = Math.round(total * 0.35);
  const base = total - reta - revisao - aprof;
  const blocos: [string, number, string, number | null][] = [
    ['Base', base, 'Ver a teoria de todos os tópicos e começar as questões.', 60],
    ['Aprofundamento', aprof, 'Fechar lacunas dos tópicos difíceis e subir o índice de acertos.', 70],
    ['Revisão', revisao, 'Revisões espaçadas, caderno de erros e resumos.', 75],
    ['Reta final', reta, 'Sem conteúdo novo: revisão, simulados e questões da banca.', 80],
  ];
  const fases: FaseSugerida[] = [];
  let cursor = inicioISO;
  for (const [nome, dias, foco, meta] of blocos) {
    const fim = somarDias(cursor, dias - 1);
    fases.push({ nome, data_inicio: cursor, data_fim: fim, foco, meta_acertos_pct: meta });
    cursor = somarDias(fim, 1);
  }
  return fases;
}

/** Quantas voltas completas do ciclo cabem até a prova. */
export function voltasAteProva(minutosPorDia: Record<DiaSemana, number>, minutosVolta: number, inicioISO: string, provaISO: string): number {
  if (minutosVolta <= 0) return 0;
  const dias = Math.max(diasEntre(inicioISO, provaISO), 0);
  const minutosTotais = (minutosSemana(minutosPorDia) / 7) * dias;
  return Math.floor(minutosTotais / minutosVolta);
}

/** Aviso de carga: até 5h por dia é sustentável para quem trabalha. */
export function avaliarCarga(minutosPorDia: Record<DiaSemana, number>): { nivel: 'ok' | 'alta' | 'baixa'; texto: string } {
  const max = Math.max(...DIAS.map((d) => minutosPorDia[d] || 0));
  const semana = minutosSemana(minutosPorDia);
  if (semana === 0) return { nivel: 'baixa', texto: 'Defina pelo menos um dia de estudo.' };
  if (max > 300) return { nivel: 'alta', texto: 'Algum dia passa de 5h: cuidado com o cansaço acumulado.' };
  if (semana < 300) return { nivel: 'baixa', texto: 'Menos de 5h por semana: o edital pode não ser coberto até a prova.' };
  return { nivel: 'ok', texto: 'Carga sustentável.' };
}

/** Semana ISO do ano (a da tela 1 do Stitch estava errada). */
export function semanaISO(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number);
  const data = new Date(Date.UTC(a, m - 1, d));
  const dia = data.getUTCDay() || 7;
  data.setUTCDate(data.getUTCDate() + 4 - dia);
  const inicioAno = new Date(Date.UTC(data.getUTCFullYear(), 0, 1));
  return Math.ceil(((data.getTime() - inicioAno.getTime()) / 86400000 + 1) / 7);
}

// ============================================
// Desempenho (etapa 3) — 25/set/2026
// ============================================

/** Segundos líquidos de uma sessão (desconta pausas; conta a pausa em curso). */
export function segundosDecorridos(s: Pick<SessaoEstudo, 'inicio' | 'pausado_em' | 'segundos_pausados' | 'fim'>, agora = Date.now()): number {
  const fim = s.fim ? new Date(s.fim).getTime() : agora;
  const pausaAtual = s.pausado_em && !s.fim ? agora - new Date(s.pausado_em).getTime() : 0;
  return Math.max(0, Math.floor((fim - new Date(s.inicio).getTime() - pausaAtual) / 1000) - (s.segundos_pausados || 0));
}

export function formatarCronometro(seg: number): string {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

/** Tópico → matéria do plano (inclui subtópicos em qualquer nível). */
export function mapaTopicoMateria(conteudo: ConteudoItem[], materias: { id: string; conteudo_id: string | null }[]): Map<string, string> {
  const mapa = new Map<string, string>();
  const filhos = new Map<string, string[]>();
  for (const c of conteudo) if (c.parent_id) filhos.set(c.parent_id, [...(filhos.get(c.parent_id) || []), c.id]);
  for (const m of materias) {
    if (!m.conteudo_id) continue;
    const pilha = [m.conteudo_id];
    while (pilha.length) {
      const id = pilha.pop()!;
      mapa.set(id, m.id);
      pilha.push(...(filhos.get(id) || []));
    }
  }
  return mapa;
}

export function diaLocal(isoOuDate: string | Date): string {
  const d = typeof isoOuDate === 'string' ? new Date(isoOuDate) : isoOuDate;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const DIA_POR_INDICE: DiaSemana[] = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];

export type ResumoMateria = { minutos: number; minutosVolta: number; questoes: number; acertos: number; ultimoDia: string | null };

/** Soma o que foi feito: minutos das sessões e questões (Banco + fora do
 *  sistema), por matéria e por dia. Questões do Banco feitas DURANTE uma
 *  sessão não são contadas duas vezes (a sessão guarda a contagem do
 *  Banco só como referência; a fonte é a tabela de respostas). */
export function resumirDesempenho(
  plano: PlanoEstudo,
  sessoes: SessaoEstudo[],
  banco: QuestoesResolvidasDia[],
  topicoMateria: Map<string, string>,
) {
  const porMateria = new Map<string, ResumoMateria>();
  const porDia = new Map<string, { minutos: number; questoes: number; acertos: number }>();
  const pega = (id: string) => porMateria.get(id) || { minutos: 0, minutosVolta: 0, questoes: 0, acertos: 0, ultimoDia: null };
  const dia = (d: string) => porDia.get(d) || { minutos: 0, questoes: 0, acertos: 0 };

  for (const s of sessoes) {
    const d = diaLocal(s.inicio);
    const min = s.minutos || 0;
    const dd = dia(d);
    dd.minutos += min;
    dd.questoes += s.questoes_fora || 0;
    dd.acertos += s.acertos_fora || 0;
    porDia.set(d, dd);
    if (s.materia_id) {
      const r = pega(s.materia_id);
      r.minutos += min;
      if (s.volta === plano.volta_atual) r.minutosVolta += min;
      r.questoes += s.questoes_fora || 0;
      r.acertos += s.acertos_fora || 0;
      if (!r.ultimoDia || d > r.ultimoDia) r.ultimoDia = d;
      porMateria.set(s.materia_id, r);
    }
  }
  for (const b of banco) {
    const dd = dia(b.dia);
    dd.questoes += b.total;
    dd.acertos += b.acertos;
    porDia.set(b.dia, dd);
    const materiaId = topicoMateria.get(b.topico_id);
    if (materiaId) {
      const r = pega(materiaId);
      r.questoes += b.total;
      r.acertos += b.acertos;
      if (!r.ultimoDia || b.dia > r.ultimoDia) r.ultimoDia = b.dia;
      porMateria.set(materiaId, r);
    }
  }
  return { porMateria, porDia };
}

// ============================================
// Grade semanal e cronograma por datas — 25/set/2026
// ============================================

export type BlocoGrade = { materiaId: string; minutos: number };

/** Monta a GRADE SEMANAL fixa: cada matéria é dividida em blocos do
 *  tamanho padrão, intercalados (para alternar matérias) e distribuídos
 *  nos dias conforme as horas de cada dia. Determinística: o mesmo
 *  plano gera sempre a mesma grade. */
export function montarGradeSemanal(plano: Pick<PlanoEstudo, 'minutos_por_dia' | 'bloco_minutos'>, materias: Pick<PlanoMateria, 'id' | 'minutos_por_volta'>[]): Record<DiaSemana, BlocoGrade[]> {
  const grade = Object.fromEntries(DIAS.map((d) => [d, [] as BlocoGrade[]])) as Record<DiaSemana, BlocoGrade[]>;
  const filas = materias.map((m) => {
    // Divide em partes iguais (múltiplos de 15 min) perto do bloco padrão
    const n = Math.max(1, Math.round(m.minutos_por_volta / plano.bloco_minutos));
    const base = Math.floor(m.minutos_por_volta / n / 15) * 15 || 15;
    const blocos: number[] = Array(n).fill(base);
    blocos[n - 1] += m.minutos_por_volta - base * n;
    return { id: m.id, blocos };
  });
  const sequencia: BlocoGrade[] = [];
  for (let rodada = 0; filas.some((f) => f.blocos.length > rodada); rodada++) {
    for (const f of filas) if (f.blocos[rodada]) sequencia.push({ materiaId: f.id, minutos: f.blocos[rodada] });
  }
  if (sequencia.length === 0) return grade;
  // Fila de blocos restantes (repõe a sequência quando acaba). Encaixe:
  // 1º um bloco que caiba inteiro; se nenhum couber, divide o próximo
  // (só se sobrar ≥ 30 min); sobra menor que 30 min vai para o último
  // bloco do dia — evita pedaços de 15 min espalhados.
  let fila = sequencia.map((b) => ({ ...b }));
  const repor = () => { if (fila.length === 0) fila = sequencia.map((b) => ({ ...b })); };
  const colocar = (d: DiaSemana, materiaId: string, minutos: number) => {
    const ultimo = grade[d][grade[d].length - 1];
    if (ultimo && ultimo.materiaId === materiaId) ultimo.minutos += minutos;
    else grade[d].push({ materiaId, minutos });
  };
  for (const d of DIAS) {
    let capacidade = plano.minutos_por_dia[d] || 0;
    let guarda = 0;
    while (capacidade >= 15 && guarda++ < 60) {
      repor();
      const idx = fila.findIndex((b) => b.minutos <= capacidade && b.materiaId !== grade[d][grade[d].length - 1]?.materiaId);
      const idxQualquer = idx >= 0 ? idx : fila.findIndex((b) => b.minutos <= capacidade);
      if (idxQualquer >= 0) {
        const [b] = fila.splice(idxQualquer, 1);
        colocar(d, b.materiaId, b.minutos);
        capacidade -= b.minutos;
      } else if (capacidade >= 30) {
        const b = fila[0];
        colocar(d, b.materiaId, capacidade);
        b.minutos -= capacidade;
        if (b.minutos < 30) fila.shift(); // sobra pequena não vira pedaço solto
        capacidade = 0;
      } else {
        const ultimo = grade[d][grade[d].length - 1];
        if (ultimo) ultimo.minutos += capacidade;
        capacidade = 0;
      }
    }
  }
  return grade;
}

export type ItemCronograma = { data: string; materiaId: string; topicoId: string; topicoTexto: string };

/** Monta o CRONOGRAMA POR DATAS: todos os tópicos das matérias,
 *  intercalados pelo peso da matéria, distribuídos nos dias de estudo do
 *  início do plano até o fim da fase de aprofundamento (as fases de
 *  revisão e reta final ficam para revisar). */
export function montarCronograma(
  plano: Pick<PlanoEstudo, 'minutos_por_dia' | 'data_inicio' | 'data_prova'>,
  materias: Pick<PlanoMateria, 'id' | 'conteudo_id' | 'minutos_por_volta'>[],
  conteudo: ConteudoItem[],
  fimConteudoISO: string | null,
): ItemCronograma[] {
  const fim = fimConteudoISO || (plano.data_prova ? somarDias(plano.data_prova, -1) : null);
  if (!fim) return [];
  const diasEstudo: string[] = [];
  for (let d = plano.data_inicio; d <= fim; d = somarDias(d, 1)) {
    const [a, m, dd] = d.split('-').map(Number);
    if ((plano.minutos_por_dia[DIA_POR_INDICE[new Date(a, m - 1, dd).getDay()]] || 0) > 0) diasEstudo.push(d);
  }
  if (diasEstudo.length === 0) return [];
  const filhos = (id: string) => conteudo.filter((c) => c.parent_id === id).sort((x, y) => x.ordem - y.ordem);
  const folhas = (id: string): ConteudoItem[] => {
    const f = filhos(id);
    return f.length === 0 ? [] : f.flatMap((c) => (filhos(c.id).length ? folhas(c.id) : [c]));
  };
  const filas = materias.filter((m) => m.conteudo_id).map((m) => ({ id: m.id, peso: m.minutos_por_volta, topicos: folhas(m.conteudo_id!) })).filter((f) => f.topicos.length > 0);
  // Intercala pelo peso: quem tem mais tempo no ciclo aparece mais vezes
  const sequencia: { materiaId: string; t: ConteudoItem }[] = [];
  const usados = filas.map(() => 0);
  const total = filas.reduce((a, f) => a + f.topicos.length, 0);
  while (sequencia.length < total) {
    let melhor = -1;
    let menorRazao = Infinity;
    filas.forEach((f, k) => {
      if (usados[k] >= f.topicos.length) return;
      const razao = (usados[k] + 1) / (f.topicos.length || 1) / (f.peso || 1) * 1000;
      if (razao < menorRazao) { menorRazao = razao; melhor = k; }
    });
    if (melhor < 0) break;
    sequencia.push({ materiaId: filas[melhor].id, t: filas[melhor].topicos[usados[melhor]++] });
  }
  const porDia = Math.max(1, Math.ceil(sequencia.length / diasEstudo.length));
  return sequencia.map((s, k) => ({ data: diasEstudo[Math.min(Math.floor(k / porDia), diasEstudo.length - 1)], materiaId: s.materiaId, topicoId: s.t.id, topicoTexto: s.t.texto }));
}
