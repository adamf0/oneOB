import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, formatRelativeTime, type ProjectView } from '../api';
import { useAuth } from '../auth';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/States';
import { FRAMEWORK_GUIDES, getFrameworkGuide, type FrameworkId } from '../integrationSnippets';

export function Projects() {
  const { user } = useAuth();
  const canWrite = user?.role === 'admin' || user?.role === 'developer';
  const isAdmin = user?.role === 'admin';

  const [projects, setProjects] = useState<ProjectView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [snippetTab, setSnippetTab] = useState<Record<string, FrameworkId>>({});

  const formDialogRef = useRef<HTMLDialogElement | null>(null);
  const formTitleId = useId();
  const [editing, setEditing] = useState<ProjectView | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [originsInput, setOriginsInput] = useState('http://localhost:5173');
  const [retentionInput, setRetentionInput] = useState('30');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [rotateTarget, setRotateTarget] = useState<ProjectView | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectView | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listProjects();
      setProjects(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load projects.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  function openCreateDialog() {
    setEditing(null);
    setNameInput('');
    setOriginsInput(`${window.location.origin}\nhttp://localhost:3000`);
    setRetentionInput('30');
    setFormError(null);
    formDialogRef.current?.showModal();
  }

  function openEditDialog(project: ProjectView) {
    setEditing(project);
    setNameInput(project.name);
    setOriginsInput(project.allowed_origins.join('\n'));
    setRetentionInput(String(project.retention_days));
    setFormError(null);
    formDialogRef.current?.showModal();
  }

  function closeFormDialog() {
    formDialogRef.current?.close();
  }

  async function handleSaveProject(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setFormError(null);

    const parsedOrigins = originsInput
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const retention = Number.parseInt(retentionInput, 10);

    if (nameInput.trim().length < 2) {
      setFormError('Project name must be at least 2 characters.');
      return;
    }
    if (parsedOrigins.length === 0) {
      setFormError('Provide at least one allowed origin.');
      return;
    }
    if (Number.isNaN(retention) || retention < 1 || retention > 30) {
      setFormError('Retention days must be between 1 and 30.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        const updated = await api.updateProject(editing.id, {
          name: nameInput.trim(),
          allowed_origins: parsedOrigins,
          retention_days: retention,
        });
        setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      } else {
        const created = await api.createProject({
          name: nameInput.trim(),
          allowed_origins: parsedOrigins,
          retention_days: retention,
        });
        setProjects((prev) => [created, ...prev]);
      }
      closeFormDialog();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save project.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmRotate() {
    if (!rotateTarget) return;
    setActionBusy(true);
    try {
      const res = await api.rotateProjectKey(rotateTarget.id);
      setProjects((prev) =>
        prev.map((p) => (p.id === res.id ? { ...p, api_key: res.api_key } : p)),
      );
      setRotateTarget(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to rotate key.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setActionBusy(true);
    try {
      await api.deleteProject(deleteTarget.id);
      setProjects((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete project.');
    } finally {
      setActionBusy(false);
    }
  }

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      setError('Clipboard access was denied by the browser.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold m-0 tracking-tight">Projects and API keys</h1>
          <p className="text-sm m-0 mt-0.5" style={{ color: 'var(--ink-muted)' }}>
            Manage multi-tenant applications, per-project CORS origin allowlists, and drop-in SDK snippets.
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={openCreateDialog}
            className="min-h-11 px-4 py-2 text-sm font-semibold rounded-md border-0 cursor-pointer self-start sm:self-auto"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-ink)',
            }}
          >
            Create project
          </button>
        )}
      </div>

      {loading && <LoadingState label="Loading projects..." />}
      {!loading && error && (
        <ErrorState title="Could not load projects" message={error} onRetry={loadProjects} />
      )}
      {!loading && !error && projects.length === 0 && (
        <EmptyState
          title="No projects registered"
          reason="Create a project to generate a pk_live_ key and authorize your application origins."
          action={
            canWrite ? (
              <button
                type="button"
                onClick={openCreateDialog}
                className="min-h-11 px-4 py-2 text-sm font-semibold rounded-md border-0 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-ink)',
                }}
              >
                Create first project
              </button>
            ) : undefined
          }
        />
      )}

      {!loading && !error && projects.length > 0 && (
        <div className="space-y-4">
          {projects.map((project) => {
            const activeFramework = snippetTab[project.id] ?? 'html';
            const guide = getFrameworkGuide(activeFramework);
            const code = guide.quickCode({ apiKey: project.api_key, origin: window.location.origin });
            return (
              <section
                key={project.id}
                aria-labelledby={`proj-${project.id}`}
                className="border rounded-lg p-5 space-y-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <h2 id={`proj-${project.id}`} className="text-lg font-bold m-0">
                      {project.name}
                    </h2>
                    <p className="text-xs m-0 font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                      {project.session_count} {project.session_count === 1 ? 'session' : 'sessions'} · {project.retention_days}-day rolling retention · created {formatRelativeTime(project.created_at)}
                    </p>
                  </div>

                  {canWrite && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openEditDialog(project)}
                        className="min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer"
                        style={{
                          borderColor: 'var(--border-control)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--ink-primary)',
                        }}
                      >
                        Edit origins
                      </button>
                      <button
                        type="button"
                        onClick={() => setRotateTarget(project)}
                        className="min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer"
                        style={{
                          borderColor: 'var(--border-control)',
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--ink-primary)',
                        }}
                      >
                        Rotate key
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(project)}
                          className="min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer"
                          style={{
                            borderColor: 'var(--status-err)',
                            backgroundColor: 'var(--status-err-soft)',
                            color: 'var(--status-err)',
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div
                    className="border rounded-md p-4 space-y-3"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
                        Project API Key
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(`key-${project.id}`, project.api_key)}
                        className="min-h-11 sm:min-h-8 px-3 py-1 text-xs font-medium border rounded-md cursor-pointer"
                        style={{
                          borderColor: 'var(--border-control)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--ink-primary)',
                        }}
                      >
                        {copiedId === `key-${project.id}` ? 'Copied key' : 'Copy key'}
                      </button>
                    </div>
                    <code className="block font-mono-data text-xs break-all">
                      {project.api_key}
                    </code>

                    <div className="pt-2.5 border-t space-y-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="block text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
                        Allowed CORS Origins
                      </span>
                      <ul className="list-none p-0 m-0 flex flex-wrap gap-1.5">
                        {project.allowed_origins.map((orig) => (
                          <li
                            key={orig}
                            className="font-mono-data text-xs px-2.5 py-0.5 border rounded-full"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            {orig}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div
                    className="border rounded-md p-4 space-y-3 min-w-0"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex flex-wrap gap-1" role="group" aria-label={`Framework snippet for ${project.name}`}>
                      {FRAMEWORK_GUIDES.map((fw) => {
                        const active = activeFramework === fw.id;
                        return (
                          <button
                            key={fw.id}
                            type="button"
                            onClick={() => setSnippetTab((s) => ({ ...s, [project.id]: fw.id }))}
                            aria-pressed={active}
                            className="min-h-9 sm:min-h-8 px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer"
                            style={{
                              backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                              borderColor: active ? 'var(--accent)' : 'var(--border-control)',
                              color: active ? 'var(--accent-ink)' : 'var(--ink-primary)',
                            }}
                          >
                            {fw.label}
                          </button>
                        );
                      })}
                    </div>

                    <div
                      className="border rounded-md overflow-hidden min-w-0"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <div
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
                      >
                        <span className="text-[11px] font-mono-data truncate" style={{ color: 'var(--ink-muted)' }}>
                          {guide.filePath} · {guide.mode}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(`snip-${project.id}`, code)}
                          className="min-h-9 sm:min-h-7 px-2.5 py-0.5 text-xs font-medium border rounded-md cursor-pointer shrink-0"
                          style={{
                            borderColor: 'var(--border-control)',
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--ink-primary)',
                          }}
                        >
                          {copiedId === `snip-${project.id}` ? 'Copied snippet' : 'Copy snippet'}
                        </button>
                      </div>
                      <pre
                        className="m-0 p-3 font-mono-data text-xs overflow-x-auto max-h-64"
                        style={{ backgroundColor: 'var(--bg-surface)' }}
                      >
                        <code>{code}</code>
                      </pre>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
                      <span>
                        Each session gets a UUID v4 sent via <code className="font-mono-data">X-Session-Replay-Id</code> on same-origin requests.
                      </span>
                      <Link
                        to={`/docs?project=${encodeURIComponent(project.id)}&fw=${encodeURIComponent(activeFramework)}`}
                        className="font-semibold no-underline whitespace-nowrap"
                        style={{ color: 'var(--accent)' }}
                      >
                        Full install &amp; docs -&gt;
                      </Link>
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <dialog ref={formDialogRef} className="app-dialog" aria-labelledby={formTitleId}>
        <form onSubmit={handleSaveProject} className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 id={formTitleId} className="text-lg font-bold m-0">
              {editing ? `Edit ${editing.name}` : 'Create project'}
            </h1>
            <button
              type="button"
              onClick={closeFormDialog}
              className="min-h-11 px-3 py-1 text-xs font-medium border rounded-md cursor-pointer"
              style={{
                borderColor: 'var(--border-control)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
              }}
            >
              Close
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="border rounded-md p-3 text-sm"
              style={{
                backgroundColor: 'var(--status-err-soft)',
                borderColor: 'var(--status-err)',
              }}
            >
              {formError}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="project-name" className="block text-sm font-medium">
              Project name <span aria-hidden="true">*</span>
            </label>
            <input
              id="project-name"
              name="name"
              type="text"
              required
              autoFocus
              placeholder="Checkout Web App"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full min-h-11 px-3 py-2"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="project-origins" className="block text-sm font-medium">
              Allowed origins (one per line) <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="project-origins"
              name="allowed_origins"
              rows={3}
              required
              spellCheck={false}
              placeholder="https://app.domain.com&#10;https://*.staging.domain.com"
              value={originsInput}
              onChange={(e) => setOriginsInput(e.target.value)}
              className="w-full p-3 font-mono-data text-sm"
            />
            <p className="text-xs m-0" style={{ color: 'var(--ink-muted)' }}>
              Exact origins (https://app.domain.com), wildcard subdomains (https://*.domain.com), or * for local development.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="project-retention" className="block text-sm font-medium">
              Retention window (1 to 30 days)
            </label>
            <input
              id="project-retention"
              name="retention_days"
              type="text"
              inputMode="numeric"
              pattern="\d+"
              value={retentionInput}
              onChange={(e) => setRetentionInput(e.target.value)}
              className="w-full min-h-11 px-3 py-2 font-mono-data"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={closeFormDialog}
              className="min-h-11 px-4 py-2 text-sm font-medium border rounded-md cursor-pointer"
              style={{
                borderColor: 'var(--border-control)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 px-4 py-2 text-sm font-semibold rounded-md border-0 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Create project'}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={rotateTarget !== null}
        title="Rotate project API key?"
        description={
          rotateTarget
            ? `Rotating the key for ${rotateTarget.name} invalidates the existing pk_live_ key immediately.`
            : ''
        }
        confirmLabel="Rotate API key"
        busy={actionBusy}
        onConfirm={handleConfirmRotate}
        onClose={() => setRotateTarget(null)}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete project and recordings?"
        description={
          deleteTarget
            ? `Deleting ${deleteTarget.name} permanently removes all ${deleteTarget.session_count} recorded sessions and compressed Zstd blobs.`
            : ''
        }
        confirmLabel="Delete project"
        busy={actionBusy}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
