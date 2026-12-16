import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import { BrandMark, SunMoonIcon } from '../components/Icons';
import { useTheme } from '../theme';

export function Login() {
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touchedEmail, setTouchedEmail] = useState(false);
  const [touchedPassword, setTouchedPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const emailInvalid = touchedEmail && !email.trim().includes('@');
  const passwordInvalid = touchedPassword && password.length < 8;

  async function handleSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setTouchedEmail(true);
    setTouchedPassword(true);
    setError(null);

    if (!email.trim().includes('@') || password.length < 8) {
      return;
    }

    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate('/problems', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reach the backend server.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col justify-between p-4 sm:p-6">
      <header className="mx-auto w-full max-w-5xl flex items-center justify-between">
        <span className="inline-flex items-center gap-2 text-lg font-bold tracking-tight">
          <BrandMark />
          <span>SessionReplay</span>
        </span>
        <button
          type="button"
          onClick={toggleTheme}
          className="min-h-11 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer inline-flex items-center gap-1.5"
          style={{
            borderColor: 'var(--border-control)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--ink-primary)',
          }}
        >
          <SunMoonIcon dark={theme === 'dark'} />
          <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
        </button>
      </header>

      <main className="mx-auto w-full max-w-md my-8">
        <div
          className="border rounded-xl p-6 sm:p-8 space-y-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-stage)',
          }}
        >
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold m-0 tracking-tight">Sign in to console</h1>
            <p className="text-sm m-0" style={{ color: 'var(--ink-muted)' }}>
              Inspect session replays, 5-track timelines, DevTools telemetry, and UX friction.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="border rounded-md p-3 text-sm"
              style={{
                backgroundColor: 'var(--status-err-soft)',
                borderColor: 'var(--status-err)',
                color: 'var(--ink-primary)',
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="block text-sm font-medium">
                Email address <span aria-hidden="true">*</span>
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="you@domain.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                onBlur={() => setTouchedEmail(true)}
                aria-invalid={emailInvalid}
                aria-describedby={emailInvalid ? 'login-email-err' : undefined}
                className="w-full min-h-11 px-3 py-2"
              />
              {emailInvalid && (
                <p id="login-email-err" className="text-xs m-0" style={{ color: 'var(--status-err)' }}>
                  Enter a valid email address.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="block text-sm font-medium">
                  Password <span aria-hidden="true">*</span>
                </label>
                <button
                  type="button"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="min-h-11 px-2 text-xs font-medium bg-transparent border-0 cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  {showPassword ? 'Hide password' : 'Show password'}
                </button>
              </div>
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                onBlur={() => setTouchedPassword(true)}
                aria-invalid={passwordInvalid}
                aria-describedby={passwordInvalid ? 'login-password-err' : undefined}
                className="w-full min-h-11 px-3 py-2"
              />
              {passwordInvalid && (
                <p id="login-password-err" className="text-xs m-0" style={{ color: 'var(--status-err)' }}>
                  Password must be at least 8 characters.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-11 px-4 py-2 text-sm font-semibold rounded-md border-0 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              {submitting ? 'Signing in...' : 'Sign in to console'}
            </button>
          </form>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-5xl text-xs" style={{ color: 'var(--ink-muted)' }}>
        Self-hosted SessionReplay · Rolling 30-day retention active.
      </footer>
    </div>
  );
}
