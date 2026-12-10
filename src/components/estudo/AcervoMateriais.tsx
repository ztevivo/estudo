'use client';

import { useCallback, useEffect, useState } from 'react';
import { getMateriais, createMaterial, updateMaterial, deleteMaterial } from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { formatDate } from '@/lib/utils/format';
import type { MaterialEstudo, TipoMaterial } from '@/types/estudo';

export const TIPO_MATERIAL: Record<TipoMaterial, { label: string; icone: string; cls: string }> = {
  pdf: { label: 'PDF', icone: 'picture_as_pdf', cls: 'bg-red-50 text-red-700' },
  videoaula: { label: 'Videoaula', icone: 'smart_display', cls: 'bg-sky-50 text-sky-700' },
  ia: { label: 'IA / NotebookLM', icone: 'auto_awesome', cls: 'bg-violet-50 text-violet-700' },
  link: { label: 'Link / site', icone: 'link', cls: 'bg-slate-50 text-slate-700' },
  imagem: { label: 'Foto / imagem', icone: 'image', cls: 'bg-amber-50 text-amber-700' },
  mapa_mental: { label: 'Mapa mental', icone: 'account_tree', cls: 'bg-emerald-50 text-emerald-700' },
  resumo: { label: 'Resumo', icone: 'description', cls: 'bg-teal-50 text-teal-700' },
  livro: { label: 'Livro / apostila', icone: 'menu_book', cls: 'bg-orange-50 text-orange-700' },
  outro: { label: 'Outro', icone: 'folder', cls: 'bg-stone-50 text-stone-600' },
};

const LIMITE_MB = 50;
const input = 'w-full bg-surface-container-low rounded-lg px-2.5 py-1.5 text-xs';

function tipoPorArquivo(arq: File): TipoMaterial {
  if (arq.type === 'application/pdf') return 'pdf';
  if (arq.type.startsWith('image/')) return 'imagem';
  return 'outro';
}

/** Acervo de materiais — pedido de o dono em 25/set/2026: o aluno
 *  guarda o que usa para estudar (PDF, videoaula, conversa com IA como o
 *  NotebookLM, fotos, mapas mentais, resumos, links) ligado à matéria,
 *  para ver, baixar e reaproveitar depois. Funciona para qualquer cargo. */
export function AcervoMateriais({ cargoId, materias }: { cargoId: string; materias: { id: string; nome: string }[] }) {
  const [itens, setItens] = useState<MaterialEstudo[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState('todas');
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<MaterialEstudo | null>(null);

  const carregar = useCallback(async () => {
    setItens(await getMateriais({ cargoId }));
    setLoading(false);
  }, [cargoId]);
  useEffect(() => { carregar(); }, [carregar]);

  const visiveis = filtro === 'todas' ? itens : filtro === 'sem' ? itens.filter((i) => !i.conteudo_id) : itens.filter((i) => i.conteudo_id === filtro);
  const nomeMateria = (id: string | null) => materias.find((m) => m.id === id)?.nome;

  return (
    <section className="bg-white rounded-3xl p-6 sm:p-7 border border-[#F0EDF2] shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#2F2130] flex items-center gap-2"><span className="material-symbols-outlined text-[#5E4359]">inventory_2</span> Acervo de materiais</h2>
          <p className="text-xs text-on-surface-variant">PDFs, videoaulas, conversas com IA, fotos, mapas mentais e resumos — para ver e baixar quando precisar.</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={filtro} onChange={(e) => setFiltro(e.target.value)} className="px-3 py-1.5 rounded-full bg-surface-container-low text-xs font-semibold max-w-[200px]">
            <option value="todas">Todas as matérias ({itens.length})</option>
            {materias.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            <option value="sem">Sem matéria</option>
          </select>
          {!aberto && <button type="button" onClick={() => { setEditando(null); setAberto(true); }} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold"><span className="material-symbols-outlined text-sm">add</span> Adicionar</button>}
        </div>
      </div>

      {aberto && <FormMaterial key={editando?.id || 'novo'} cargoId={cargoId} materias={materias} inicial={editando} onCancelar={() => { setAberto(false); setEditando(null); }} onSalvo={async () => { setAberto(false); setEditando(null); await carregar(); }} />}

      {loading ? <div className="h-16 bg-surface-container-low rounded-2xl animate-pulse" /> : visiveis.length === 0 ? (
        <p className="text-xs text-on-surface-variant text-center py-4">Nada aqui ainda. Suba um PDF, cole o link de uma videoaula ou de uma conversa no NotebookLM, ou guarde a foto de um mapa mental.</p>
      ) : (
        <ul className="divide-y divide-[#F5F2F7]">
          {visiveis.map((m) => {
            const t = TIPO_MATERIAL[m.tipo];
            const link = m.arquivo_url || m.url_externa;
            return (
              <li key={m.id} className="py-2.5 flex items-start gap-3">
                {m.tipo === 'imagem' || m.tipo === 'mapa_mental' ? (
                  m.arquivo_url ? <img src={m.arquivo_url} alt={m.titulo} className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[#F0EDF2]" /> : <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${t.cls}`}><span className="material-symbols-outlined">{t.icone}</span></span>
                ) : <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${t.cls}`}><span className="material-symbols-outlined">{t.icone}</span></span>}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-on-surface truncate">{m.titulo}</p>
                  <p className="text-[11px] text-outline">{t.label}{nomeMateria(m.conteudo_id) ? ` · ${nomeMateria(m.conteudo_id)}` : ''} · {formatDate(m.created_at.slice(0, 10))}{m.arquivo_tamanho ? ` · ${(m.arquivo_tamanho / 1024 / 1024).toFixed(1)} MB` : ''}</p>
                  {m.descricao && <p className="text-xs text-on-surface-variant line-clamp-2">{m.descricao}</p>}
                </div>
                <div className="flex items-center shrink-0">
                  {link && <a href={link} target="_blank" rel="noreferrer" title="Abrir" className="w-7 h-7 rounded-full text-outline hover:text-primary hover:bg-surface-container flex items-center justify-center"><span className="material-symbols-outlined text-base">open_in_new</span></a>}
                  {m.arquivo_url && <a href={m.arquivo_url} download={m.arquivo_nome || true} title="Baixar" className="w-7 h-7 rounded-full text-outline hover:text-primary hover:bg-surface-container flex items-center justify-center"><span className="material-symbols-outlined text-base">download</span></a>}
                  <button type="button" title="Editar" onClick={() => { setEditando(m); setAberto(true); }} className="w-7 h-7 rounded-full text-outline hover:text-primary hover:bg-surface-container flex items-center justify-center"><span className="material-symbols-outlined text-base">edit</span></button>
                  <button type="button" title="Excluir" onClick={async () => { if (confirm(`Excluir "${m.titulo}" do acervo?`)) { await deleteMaterial(m.id); carregar(); } }} className="w-7 h-7 rounded-full text-outline hover:text-error hover:bg-surface-container flex items-center justify-center"><span className="material-symbols-outlined text-base">delete</span></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function FormMaterial({ cargoId, materias, inicial, onCancelar, onSalvo }: { cargoId: string; materias: { id: string; nome: string }[]; inicial: MaterialEstudo | null; onCancelar: () => void; onSalvo: () => void }) {
  const [tipo, setTipo] = useState<TipoMaterial>(inicial?.tipo || 'pdf');
  const [titulo, setTitulo] = useState(inicial?.titulo || '');
  const [conteudoId, setConteudoId] = useState(inicial?.conteudo_id || '');
  const [url, setUrl] = useState(inicial?.url_externa || '');
  const [descricao, setDescricao] = useState(inicial?.descricao || '');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (!titulo.trim()) return;
    if (arquivo && arquivo.size > LIMITE_MB * 1024 * 1024) { alert(`O arquivo passa de ${LIMITE_MB} MB.`); return; }
    setSalvando(true);
    try {
      const dadosArquivo = arquivo ? { arquivo_url: await uploadEstudoArquivo(arquivo, 'acervo'), arquivo_nome: arquivo.name, arquivo_mime: arquivo.type || null, arquivo_tamanho: arquivo.size } : {};
      const dados = { cargo_id: cargoId, conteudo_id: conteudoId || null, tipo, titulo: titulo.trim(), descricao: descricao.trim() || null, url_externa: url.trim() || null, ...dadosArquivo };
      if (inicial) await updateMaterial(inicial.id, dados);
      else await createMaterial({ arquivo_url: null, arquivo_nome: null, arquivo_mime: null, arquivo_tamanho: null, ...dados });
      onSalvo();
    } catch (err) {
      console.error('Erro salvando material:', err);
      alert('Não deu pra salvar agora.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="bg-surface-container-low/60 rounded-2xl p-3 space-y-2 border border-[#F0EDF2]">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoMaterial)} className={input}>
          {(Object.keys(TIPO_MATERIAL) as TipoMaterial[]).map((t) => <option key={t} value={t}>{TIPO_MATERIAL[t].label}</option>)}
        </select>
        <select value={conteudoId} onChange={(e) => setConteudoId(e.target.value)} className={`${input} sm:col-span-2`}>
          <option value="">Sem matéria específica</option>
          {materias.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
        </select>
      </div>
      <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título (ex.: Resumo de crimes contra o patrimônio)" className={input} autoFocus />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="flex items-center gap-2 text-xs font-semibold text-secondary cursor-pointer bg-white rounded-lg px-2.5 py-1.5 border border-dashed border-[#D2C2C7]">
          <span className="material-symbols-outlined text-sm">upload_file</span>
          <span className="truncate">{arquivo ? arquivo.name : inicial?.arquivo_nome ? `Trocar: ${inicial.arquivo_nome}` : 'Enviar arquivo (PDF, foto, doc…)'}</span>
          <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0] || null; setArquivo(f); if (f && !titulo) setTitulo(f.name.replace(/\.[^.]+$/, '')); if (f) setTipo(tipoPorArquivo(f)); }} />
        </label>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="ou um link (videoaula, NotebookLM, site…)" className={input} />
      </div>
      <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={2} placeholder="Anotação (opcional)" className={`${input} resize-none`} />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className="px-3 py-1 rounded-full text-xs font-bold text-on-surface-variant hover:bg-surface-container">Cancelar</button>
        <button type="button" onClick={salvar} disabled={salvando || !titulo.trim()} className="px-3 py-1 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-50">{salvando ? 'Salvando...' : inicial ? 'Salvar' : 'Adicionar'}</button>
      </div>
    </div>
  );
}
