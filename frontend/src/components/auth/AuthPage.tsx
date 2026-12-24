import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Link, useTitle } from '../../router';
import { api, messageOf } from '../../services/api';
import { ErrorNote, PasswordField, TextField } from '../ui/Fields';
import { AuthFrame } from './AuthFrame';
import { useAuth } from './AuthContext';

const LINK = 'font-semibold text-board-600 underline underline-offset-2 hover:text-board-800';
const KNOWN = 'ai_tutor_has_account';
const hasSignedInHere = () => { try { return localStorage.getItem(KNOWN) === '1'; } catch { return false; } };

/** Students must have an account before they can reach any tutor. */
export const AuthPage: React.FC = () => {
  const { accept } = useAuth();
  // The site's "Sign in" link says what it wants; otherwise go by whether this browser has signed in before.
  const [mode, setMode] = useState<'signin' | 'signup'>(() => (hasSignedInHere() || new URLSearchParams(window.location.search).has('signin') ? 'signin' : 'signup'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signup = mode === 'signup';
  useTitle(signup ? 'Create your account' : 'Sign in');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const session = signup ? await api.signup(name, email, password) : await api.login(email, password);
      try { localStorage.setItem(KNOWN, '1'); } catch { /* storage unavailable */ }
      accept(session);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <AuthFrame
      title={signup ? 'Create your account' : 'Welcome back'}
      intro={signup ? 'Try Socratic free: make a tutor from your own course notes. Your progress is saved to your account.' : 'Sign in to pick up your course where you left off.'}
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        {error && <ErrorNote>{error}</ErrorNote>}
        {signup && <TextField key="name" label="Your name" required maxLength={80} autoComplete="name" value={name} onChange={setName} autoFocus />}
        <TextField key={`email-${mode}`} label="Email" type="email" required maxLength={200} autoComplete="email" value={email} onChange={setEmail} autoFocus={!signup} />
        <PasswordField key={`password-${mode}`} label="Password" value={password} onChange={setPassword} isNew={signup} />
        {!signup && <p className="mt-2 text-right text-sm"><Link to="/forgot" className={LINK}>Forgot your password?</Link></p>}
        <button type="submit" disabled={busy} className="btn btn-primary w-full py-3">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Please wait" /> : signup ? 'Create account' : 'Sign in'}
        </button>
        {signup && (
          <p className="text-center text-xs text-ink-500">
            By creating an account you agree to the <Link to="/terms" className="underline hover:text-ink-900">terms</Link> and <Link to="/privacy" className="underline hover:text-ink-900">privacy policy</Link>.
          </p>
        )}
      </form>
      <p className="mt-5 text-center text-sm text-ink-600">
        {signup ? 'Already have an account?' : 'New here?'}{' '}
        <button type="button" onClick={() => { setMode(signup ? 'signin' : 'signup'); setError(''); }} className={LINK}>
          {signup ? 'Sign in' : 'Create an account'}
        </button>
      </p>
    </AuthFrame>
  );
};
