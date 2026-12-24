import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Link, navigate, useQueryParam } from '../../router';
import { api, messageOf } from '../../services/api';
import { CONTACT, whatsappLink } from '../site/contact';
import { DoneNote, ErrorNote, PasswordField, TextField } from '../ui/Fields';
import { AuthFrame } from './AuthFrame';
import { useAuth } from './AuthContext';

const BackToSignIn: React.FC = () => (
  <p className="mt-5 text-center text-sm"><Link to="/learn" className="font-semibold text-board-600 underline underline-offset-2 hover:text-board-800">Back to sign in</Link></p>
);

/** Ask for a reset link. Without outgoing email on the server, it explains how to get a link from a person. */
export const ForgotPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<'emailed' | 'ask' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { setResult((await api.forgotPassword(email)).emailed ? 'emailed' : 'ask'); } catch (err) { setError(messageOf(err)); }
    setBusy(false);
  };

  const request = `Hi, I forgot my Socratic password. My account email is ${email.trim()}. Could you send me a reset link?`;
  return (
    <AuthFrame title="Forgotten password" intro="Enter the email you signed up with and we’ll help you choose a new password.">
      {result === 'emailed' ? (
        <DoneNote>If there is an account for {email.trim()}, a link is on its way. It works for one hour. Check your spam folder if you don’t see it.</DoneNote>
      ) : result === 'ask' ? (
        <div className="space-y-4 text-sm text-ink-700">
          <p>We send reset links by hand for now. Message us from the email or phone we can recognise you by, and we’ll reply with a link that works for 24 hours.</p>
          <a href={whatsappLink(request)} target="_blank" rel="noreferrer" className="btn btn-primary w-full">Ask on WhatsApp</a>
          <a href={`mailto:${CONTACT.email}?subject=${encodeURIComponent('Password reset')}&body=${encodeURIComponent(request)}`} className="btn btn-ghost w-full">Ask by email</a>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          {error && <ErrorNote>{error}</ErrorNote>}
          <TextField label="Email" type="email" required maxLength={200} autoComplete="email" value={email} onChange={setEmail} autoFocus />
          <button type="submit" disabled={busy} className="btn btn-primary w-full py-3">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Please wait" /> : 'Continue'}
          </button>
        </form>
      )}
      <BackToSignIn />
    </AuthFrame>
  );
};

/** Opened from a reset link: choose a new password, then go straight to your tutors. */
export const ResetPage: React.FC = () => {
  const { accept } = useAuth();
  const token = useQueryParam('token');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      accept(await api.resetPassword(token, password));
      navigate('/learn');
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <AuthFrame title="Choose a new password" intro="You’ll be signed in here and signed out on your other devices.">
      {token ? (
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          {error && <ErrorNote>{error}</ErrorNote>}
          <PasswordField label="New password" value={password} onChange={setPassword} isNew autoFocus />
          <button type="submit" disabled={busy} className="btn btn-primary w-full py-3">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Please wait" /> : 'Save and sign in'}
          </button>
          <p className="text-center text-sm text-ink-600">Link not working? <Link to="/forgot" className="font-semibold text-board-600 underline underline-offset-2">Ask for a new one</Link></p>
        </form>
      ) : (
        <ErrorNote>This link is incomplete. Copy the whole link from your message, or <Link to="/forgot" className="underline">ask for a new one</Link>.</ErrorNote>
      )}
    </AuthFrame>
  );
};
