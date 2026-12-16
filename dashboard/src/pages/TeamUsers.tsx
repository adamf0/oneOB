import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, formatRelativeTime, type Role, type UserView } from '../api';
import { useAuth } from '../auth';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/States';

export function TeamUsers() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'admin';

  const [users, setUsers] = useState<UserView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const createDialogRef = useRef<HTMLDialogElement | null>(null);
  const dialogTitleId = useId();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('developer');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<UserView | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listUsers();
      setUsers(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to fetch team users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  function openCreateDialog() {
    setName('');
    setEmail('');
    setPassword('');
    setRole('developer');
    setFormError(null);
    createDialogRef.current?.showModal();
  }

  async function handleCreateUser(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setFormError(null);
    if (name.trim().length < 2 || !email.includes('@') || password.length < 8) {
      setFormError('Enter a name (2+ chars), valid email, and password (8+ chars).');
      return;
    }

    setSaving(true);
    try {
      const created = await api.createUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      });
      setUsers((prev) => [...prev, created]);
      setStatusMessage(`Added ${created.name} (${created.role}).`);
      createDialogRef.current?.close();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to create user.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRoleChange(target: UserView, nextRole: Role) {
    setBusyId(target.id);
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await api.updateUser(target.id, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setStatusMessage(`Updated ${updated.name} role to ${updated.role}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update role.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleActive(target: UserView) {
    setBusyId(target.id);
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await api.updateUser(target.id, { is_active: !target.is_active });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setStatusMessage(
        updated.is_active ? `Reactivated ${updated.name}.` : `Deactivated ${updated.name}.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to change status.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setError(null);
    try {
      await api.deleteUser(deleteTarget.id);
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      setStatusMessage(`Removed ${deleteTarget.name}.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete user.');
      setDeleteTarget(null);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold m-0 tracking-tight">Team and roles</h1>
          <p className="text-sm m-0 mt-0.5" style={{ color: 'var(--ink-muted)' }}>
            Admins manage accounts and projects. Developers manage API keys and recordings. Viewers inspect replays read-only.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreateDialog}
            className="min-h-11 px-4 py-2 text-sm font-semibold rounded-md border-0 cursor-pointer self-start sm:self-auto"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-ink)',
            }}
          >
            Add team member
          </button>
        )}
      </div>

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="border rounded-md p-3 text-sm font-medium"
          style={{
            backgroundColor: 'var(--status-ok-soft)',
            borderColor: 'var(--status-ok)',
            color: 'var(--ink-primary)',
          }}
        >
          {statusMessage}
        </div>
      )}

      {loading && <LoadingState label="Loading team directory..." />}
      {!loading && error && (
        <ErrorState title="Team request failed" message={error} onRetry={loadUsers} />
      )}
      {!loading && !error && users.length === 0 && (
        <EmptyState title="No team accounts" reason="No user records exist yet." />
      )}

      {!loading && !error && users.length > 0 && (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="team-table-caption"
          className="workbench-table-wrap"
        >
          <table className="workbench-table">
            <caption id="team-table-caption" className="sr-only">
              Team members and role assignments
            </caption>
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col">Added</th>
                {isAdmin && <th scope="col">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {users.map((member) => {
                const isSelf = member.id === currentUser?.id;
                const rowBusy = busyId === member.id;
                return (
                  <tr key={member.id}>
                    <th scope="row" data-label="Member" className="font-normal">
                      <div className="space-y-0.5 text-right sm:text-left">
                        <div className="text-sm font-semibold">
                          {member.name} {isSelf ? '(You)' : ''}
                        </div>
                        <div className="text-xs font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                          {member.email}
                        </div>
                      </div>
                    </th>
                    <td data-label="Role">
                      {isAdmin ? (
                        <select
                          aria-label={`Role for ${member.name}`}
                          value={member.role}
                          disabled={rowBusy}
                          onChange={(e) => handleRoleChange(member, e.target.value as Role)}
                          className="min-h-11 sm:min-h-9 px-2.5 py-1 text-sm"
                        >
                          <option value="admin">Admin</option>
                          <option value="developer">Developer</option>
                          <option value="viewer">Viewer</option>
                        </select>
                      ) : (
                        <span className="font-mono-data text-xs uppercase">{member.role}</span>
                      )}
                    </td>
                    <td data-label="Status">
                      <span
                        className="inline-block px-2.5 py-0.5 text-xs font-semibold border rounded-full"
                        style={{
                          backgroundColor: member.is_active
                            ? 'var(--status-ok-soft)'
                            : 'var(--bg-subtle)',
                          borderColor: member.is_active
                            ? 'var(--status-ok)'
                            : 'var(--border-control)',
                          color: member.is_active ? 'var(--status-ok)' : 'var(--ink-muted)',
                        }}
                      >
                        {member.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td data-label="Added" className="text-xs whitespace-nowrap" style={{ color: 'var(--ink-muted)' }}>
                      {formatRelativeTime(member.created_at)}
                    </td>
                    {isAdmin && (
                      <td data-label="Actions" className="whitespace-nowrap">
                        <div className="flex flex-wrap justify-end sm:justify-start gap-2">
                          <button
                            type="button"
                            disabled={rowBusy || isSelf}
                            onClick={() => handleToggleActive(member)}
                            className="min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer disabled:opacity-50"
                            style={{
                              borderColor: 'var(--border-control)',
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--ink-primary)',
                            }}
                          >
                            {member.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => setDeleteTarget(member)}
                              className="min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer disabled:opacity-50"
                              style={{
                                borderColor: 'var(--status-err)',
                                backgroundColor: 'var(--status-err-soft)',
                                color: 'var(--status-err)',
                              }}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <dialog ref={createDialogRef} className="app-dialog" aria-labelledby={dialogTitleId}>
        <form onSubmit={handleCreateUser} className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 id={dialogTitleId} className="text-lg font-bold m-0">
              Add team member
            </h1>
            <button
              type="button"
              onClick={() => createDialogRef.current?.close()}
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
            <label htmlFor="u-name" className="block text-sm font-medium">
              Full name <span aria-hidden="true">*</span>
            </label>
            <input
              id="u-name"
              type="text"
              required
              autoFocus
              autoComplete="name"
              placeholder="Your Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-11 px-3 py-2"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="u-email" className="block text-sm font-medium">
              Email address <span aria-hidden="true">*</span>
            </label>
            <input
              id="u-email"
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="member@domain.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-11 px-3 py-2"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="u-pass" className="block text-sm font-medium">
              Temporary password (8+ characters) <span aria-hidden="true">*</span>
            </label>
            <input
              id="u-pass"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-11 px-3 py-2"
            />
          </div>

          <fieldset className="border-0 p-0 m-0 space-y-2">
            <legend className="text-sm font-medium">Role</legend>
            <div className="flex flex-wrap gap-4">
              {(['admin', 'developer', 'viewer'] as Role[]).map((r) => (
                <label key={r} className="inline-flex items-center gap-2 text-sm cursor-pointer min-h-11">
                  <input
                    type="radio"
                    name="role"
                    value={r}
                    checked={role === r}
                    onChange={() => setRole(r)}
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                  <span className="capitalize">{r}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => createDialogRef.current?.close()}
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
              {saving ? 'Creating...' : 'Create account'}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove team member?"
        description={
          deleteTarget
            ? `Removing ${deleteTarget.name} (${deleteTarget.email}) revokes console access immediately.`
            : ''
        }
        confirmLabel="Remove account"
        busy={busyId !== null}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
