import React, { useCallback, useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { filterCatalog, isListed, loadCatalog, materialFromApi, sortCatalog } from '../data/catalog.js';
import MaterialSection from './MaterialSection.jsx';
import PublishMaterialModal from './PublishMaterialModal.jsx';
import EditMaterialModal from './EditMaterialModal.jsx';
import ManageCatalogModal, { canManageCatalog } from './ManageCatalogModal.jsx';
import MaterialDetailModal from './MaterialDetailModal.jsx';
import ModerationModal from './ModerationModal.jsx';
import NotificationBell from './NotificationBell.jsx';

const formats = [{ id: 0, label: 'Todos' }, { id: 1, label: 'PDF' }, { id: 2, label: 'Word' }, { id: 3, label: 'Vídeos' }, { id: 4, label: 'Outros' }];
const profiles = { ALUNO: 'Aluno', PROFESSOR: 'Professor', ADMIN: 'Administrador' };

export default function CatalogPage({ client, user, onSignedOut }) {
  const [catalog, setCatalog] = useState({ materials: [], disciplines: [], professors: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [view, setView] = useState('all');
  const [format, setFormat] = useState(0);
  const [discipline, setDiscipline] = useState('Todas');
  const [professor, setProfessor] = useState('todos');
  const [search, setSearch] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [managing, setManaging] = useState(false);
  const [tags, setTags] = useState([]);
  const [tagsVersion, setTagsVersion] = useState(0);
  const [tag, setTag] = useState('todas');
  // IDs devolvidos por GET /api/postagens?tagId=...; null = sem filtro de tag.
  const [tagMatches, setTagMatches] = useState(null);
  const [order, setOrder] = useState('recentes');
  const [opened, setOpened] = useState(null);
  const [moderating, setModerating] = useState(false);
  // Texto da versão anterior ao usar "Arquivar e publicar nova versão".
  const [republishing, setRepublishing] = useState(null);
  const [bellKey, setBellKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    loadCatalog(client, controller.signal).then(data => {
      if (!controller.signal.aborted) setCatalog(data);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
      else setError(failure.message);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [client, refresh, onSignedOut]);

  // Tags para o filtro; uma falha aqui não bloqueia o acervo.
  useEffect(() => {
    const controller = new AbortController();
    client.tags({ signal: controller.signal })
      .then(items => setTags(items.map(item => ({ id: item.id, label: item.nome })).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))))
      .catch(failure => {
        if (controller.signal.aborted) return;
        if (failure.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
        else setTags([]);
      });
    return () => controller.abort();
  }, [client, tagsVersion, onSignedOut]);

  // O filtro por tag é feito pelo backend.
  useEffect(() => {
    if (tag === 'todas') { setTagMatches(null); return undefined; }
    const controller = new AbortController();
    setTagMatches(undefined);
    client.posts({ signal: controller.signal }, { tagId: tag }).then(posts => {
      if (!controller.signal.aborted) setTagMatches(new Set(posts.map(post => post.id)));
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
      else { setActionError(failure.message); setTag('todas'); }
    });
    return () => controller.abort();
  }, [client, tag, refresh, onSignedOut]);

  async function logout() {
    if (leaving) return;
    setLeaving(true);
    setActionError('');
    try { await client.logout(); onSignedOut('Você saiu da sua conta.'); }
    catch (failure) {
      if (failure.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
      else { setActionError('Não foi possível sair. Tente novamente.'); setLeaving(false); }
    }
  }

  function published(post) {
    setPublishing(false);
    setRepublishing(null);
    setNotice(`“${post.titulo}” foi publicado no acervo.`);
    setView('all');
    clearFilters();
    setRefresh(value => value + 1);
  }

  function saved(post) {
    const updated = materialFromApi(post);
    setEditing(null);
    setCatalog(current => ({ ...current, materials: current.materials.map(item => item.id === updated.id ? updated : item) }));
    setNotice(`“${updated.title}” foi atualizado.`);
  }

  // Chamado pelo MaterialCard; outros erros voltam para o card mostrar.
  async function deleteMaterial(material) {
    try { await client.deletePost(material.id); }
    catch (failure) {
      if (failure.status === 401) { onSignedOut('Sua sessão expirou. Entre novamente.'); return; }
      throw failure;
    }
    setCatalog(current => ({ ...current, materials: current.materials.filter(item => item.id !== material.id) }));
    setNotice(`“${material.title}” foi excluído do acervo.`);
  }

  // Mantém o card em dia com o que o detalhe carregou (média, votos, comentários, status).
  const updateMaterial = useCallback((id, fields) => {
    setCatalog(current => ({ ...current, materials: current.materials.map(item => item.id === id ? { ...item, ...fields } : item) }));
  }, []);

  // D7: material denunciado não é excluído, é arquivado; "nova versão" abre o envio com o texto antigo.
  async function archiveMaterial(material, republish) {
    let post;
    try { post = await client.archivePost(material.id); }
    catch (failure) {
      if (failure.status === 401) { onSignedOut('Sua sessão expirou. Entre novamente.'); return; }
      throw failure;
    }
    updateMaterial(material.id, materialFromApi(post));
    setNotice(`“${material.title}” foi arquivado.${republish ? ' Revise os dados e envie a nova versão.' : ''}`);
    if (republish) { setRepublishing({ title: material.title, description: material.description }); setPublishing(true); }
  }

  function openPost(id) {
    setNotice('');
    setBellKey(value => value + 1);
    setOpened(catalog.materials.find(item => item.id === id) || { id, title: 'Material', authorId: null, tags: [], attachments: [] });
  }

  function catalogChanged(kind) {
    if (kind === 'tag') setTagsVersion(value => value + 1);
    if (kind === 'discipline') setRefresh(value => value + 1);
  }

  const clearFilters = () => { setFormat(0); setDiscipline('Todas'); setProfessor('todos'); setSearch(''); setTag('todas'); };
  const changeView = next => { setView(next); clearFilters(); };
  const tagLoading = tagMatches === undefined;
  const listed = view === 'mine' ? catalog.materials : catalog.materials.filter(material => isListed(material, user));
  const visible = sortCatalog(filterCatalog(tagMatches ? listed.filter(item => tagMatches.has(item.id)) : tagLoading ? [] : listed, { format, discipline, professor, search, ownerId: view === 'mine' ? user.id : null }), order);
  const suspendedMine = catalog.materials.filter(item => item.authorId === user.id && item.status === 'SUSPENSA');
  const disciplines = [{ id: 'Todas', label: 'Todas as disciplinas' }, ...catalog.disciplines];
  const initials = user.nome.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('');

  return <div className="app-shell bg-background font-body-md text-on-surface antialiased min-h-screen">
    <header className="fixed top-0 left-0 right-0 h-16 bg-surface-container-lowest/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.35)] z-50">
      <div className="h-16 w-full px-gutter flex items-center justify-between gap-space-lg">
        <div className="flex items-center gap-space-sm w-64 shrink-0"><span className="brand-mark" aria-hidden="true">&lt;/&gt;</span><span>COMUNICODE</span><span className="rounded-full bg-secondary-container text-on-secondary-container px-2 py-1">ACADÊMICO</span></div>
        <div className="flex-1 max-w-2xl"><div className="relative flex items-center">
          <Icon name="search" className="absolute left-space-md text-outline" />
          <input value={search} onChange={event => setSearch(event.target.value)} className="w-full h-10 pl-11 pr-4 bg-surface-container-low rounded-lg text-body-sm" aria-label="Pesquisar materiais" placeholder="Pesquisar por títulos, autores, disciplinas…" type="search" />
        </div></div>
        <div className="flex items-center gap-space-md shrink-0">
          <NotificationBell client={client} onOpenPost={openPost} onSignedOut={onSignedOut} refreshKey={bellKey} />
          <span className="author-avatar" title={`${user.nome} • ${profiles[user.perfil] || user.perfil}`} aria-label={`Conta de ${user.nome}`}>{initials}</span>
          <button onClick={logout} disabled={leaving} className="card-action bg-surface-container-highest" aria-label="Sair da conta"><Icon name="logout" /><span>{leaving ? 'Saindo…' : 'Sair'}</span></button>
        </div>
      </div>
    </header>
    <aside className="fixed left-0 top-16 bottom-0 w-64 bg-surface-container-low z-40 flex flex-col justify-between py-space-md shadow-[1px_0_12px_rgba(0,0,0,0.3)]">
      <div className="flex-1 flex flex-col gap-space-lg px-space-md">
        <p className="font-label-sm text-outline uppercase tracking-wider px-space-sm">Repositório</p>
        <nav className="flex flex-col gap-space-xs" aria-label="Navegação principal">
          {[{ id: 'all', icon: 'explore', label: 'Explorar acervo' }, { id: 'mine', icon: 'folder_shared', label: 'Meus materiais' }].map(item => <a key={item.id} href="#acervo" onClick={() => changeView(item.id)} aria-label={item.label} aria-current={view === item.id ? 'page' : undefined} className={`flex items-center gap-space-md px-space-md py-space-sm rounded-lg ${view === item.id ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant hover:bg-surface-container-high'}`}><Icon name={item.icon} /><span>{item.label}</span></a>)}
        </nav>
      </div>
      <div className="px-space-lg"><p className="text-body-sm text-outline">{user.nome}<br />{profiles[user.perfil]}</p></div>
    </aside>
    <div className="pl-64">
      <main className="relative min-h-screen w-full px-gutter-lg py-space-xl">
        <section className="mb-space-xl mt-space-lg">
          <div className="rounded-2xl bg-gradient-to-br from-surface-container-high via-surface-container to-surface-container-lowest p-space-xl shadow-xl">
            <p className="text-primary text-label-md uppercase tracking-wider">Comunidade acadêmica</p>
            <h1 className="font-display-lg text-display-lg mt-space-md tracking-tight">Olá, {user.nome.split(' ')[0]}! Vamos aprender algo novo?</h1>
            <p className="text-on-surface-variant mt-space-md">Explore os materiais compartilhados pela comunidade.</p>
            <div className="flex flex-wrap gap-space-md mt-space-lg">
              <a href="#acervo" onClick={() => changeView('all')} className="card-action bg-primary-container text-on-primary-container px-space-lg">Explorar acervo</a>
              <button onClick={() => { setNotice(''); setRepublishing(null); setPublishing(true); }} disabled={loading || Boolean(error)} className="card-action bg-surface-container-highest"><Icon name="upload_file" /><span>Enviar material</span></button>
              {canManageCatalog(user) && <button onClick={() => { setNotice(''); setManaging(true); }} disabled={loading || Boolean(error)} className="card-action bg-surface-container-highest"><Icon name="library_add" /><span>Cadastros</span></button>}
              {user.perfil === 'ADMIN' && <button onClick={() => { setNotice(''); setModerating(true); }} disabled={loading || Boolean(error)} className="card-action bg-surface-container-highest"><Icon name="shield" /><span>Moderação</span></button>}
            </div>
          </div>
        </section>
        {actionError && <p role="alert" className="upload-notice">{actionError}</p>}
        {notice && <p role="status" className="upload-notice">{notice}</p>}
        {suspendedMine.length > 0 && <div className="suspension-banner"><Icon name="flag" /><p>
          {suspendedMine.length === 1 ? `Seu material “${suspendedMine[0].title}” foi suspenso` : `${suspendedMine.length} materiais seus foram suspensos`} porque mais de 70% de quem viu denunciou.
          Enquanto houver material suspenso você não consegue publicar: abra “Meus materiais” e arquive-o (ou use “Arquivar e publicar nova versão”).</p></div>}
        <section id="acervo" className="mb-space-xl" aria-label="Filtros do acervo">
          <div className="rounded-xl bg-surface-container-low p-space-lg flex flex-col gap-space-md">
            <div className="catalog-filters">
              <label className="upload-field">Professor<select value={professor} onChange={event => setProfessor(event.target.value)}><option value="todos">Todos os professores</option>{catalog.professors.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label className="upload-field">Disciplina<select value={discipline} onChange={event => setDiscipline(event.target.value)}>{disciplines.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <label className="upload-field">Tag<select value={tag} onChange={event => setTag(event.target.value)}><option value="todas">Todas as tags</option>{tags.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <label className="upload-field">Ordenar por<select value={order} onChange={event => setOrder(event.target.value)}><option value="recentes">Mais recentes</option><option value="relevancia">Relevância (avaliações)</option></select></label>
              <div className="flex flex-wrap items-end gap-space-xs" role="group" aria-label="Formato do arquivo">
                {formats.map(item => <button key={item.id} onClick={() => setFormat(item.id)} aria-pressed={format === item.id} className={`format-toggle-btn card-action ${format === item.id ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-highest'}`}>{item.label}</button>)}
              </div>
            </div>
            <div className="flex items-center justify-between flex-wrap gap-space-md">
              <span role="status" aria-live="polite" className="text-primary text-body-sm">{loading || tagLoading ? 'Carregando materiais…' : error ? 'Acervo indisponível' : `${visible.length} ${visible.length === 1 ? 'material encontrado' : 'materiais encontrados'}`}</span>
              <div className="flex gap-space-md"><button className="text-body-sm text-primary" onClick={clearFilters}>Limpar filtros</button><button className="text-body-sm text-primary" disabled={loading} onClick={() => setRefresh(value => value + 1)}>Atualizar acervo</button></div>
            </div>
          </div>
        </section>
        {error && <div className="upload-notice"><p role="alert">{error}</p><button className="card-action bg-primary-container text-on-primary-container mt-space-md" onClick={() => setRefresh(value => value + 1)}>Tentar novamente</button></div>}
        {!loading && !tagLoading && !error && <>
          <MaterialSection id="materiais" title={view === 'mine' ? 'Meus materiais' : 'Acervo da comunidade'} description={view === 'mine' ? 'Materiais vinculados à sua conta, inclusive arquivados e suspensos' : order === 'relevancia' ? 'Mais bem avaliados primeiro (média bayesiana + selo de verificado)' : 'Mais recentes primeiro'} icon="auto_stories" items={visible}
            user={user} onEdit={material => { setNotice(''); setEditing(material); }} onDelete={deleteMaterial} onArchive={archiveMaterial}
            onOpen={material => { setNotice(''); setOpened(material); }}
            onModerate={user.perfil === 'ADMIN' ? () => { setNotice(''); setModerating(true); } : undefined} />
          {visible.length === 0 && <div className="empty-results rounded-xl bg-surface-container-low p-space-xl text-center">
            <Icon name="search_off" className="text-primary text-3xl" />
            <h2 className="font-headline-sm text-headline-sm mt-space-sm">{catalog.materials.length === 0 ? 'O acervo ainda está vazio' : 'Nenhum material encontrado'}</h2>
            <p className="text-on-surface-variant text-body-sm mt-space-sm">{catalog.materials.length === 0 ? 'Os materiais cadastrados aparecerão aqui.' : 'Tente outra disciplina, professor, tag ou termo de pesquisa.'}</p>
            <button onClick={clearFilters} className="card-action bg-primary-container text-on-primary-container mt-space-md mx-auto">Limpar filtros</button>
          </div>}
        </>}
      </main>
    </div>
    {publishing && <PublishMaterialModal client={client} disciplines={catalog.disciplines} onSignedOut={onSignedOut} initial={republishing}
      onClose={() => { setPublishing(false); setRepublishing(null); }} onPublished={published} />}
    {opened && <MaterialDetailModal key={opened.id} client={client} material={opened} user={user} onSignedOut={onSignedOut}
      onUpdate={updateMaterial} onClose={() => { setOpened(null); setBellKey(value => value + 1); }} />}
    {moderating && <ModerationModal client={client} onSignedOut={onSignedOut}
      onClose={() => setModerating(false)} onChanged={() => setRefresh(value => value + 1)} />}
    {editing && <EditMaterialModal client={client} material={editing} onSignedOut={onSignedOut}
      onClose={() => setEditing(null)} onSaved={saved} />}
    {managing && <ManageCatalogModal client={client} user={user} disciplines={catalog.disciplines} onSignedOut={onSignedOut}
      onClose={() => setManaging(false)} onChanged={catalogChanged} />}
  </div>;
}
