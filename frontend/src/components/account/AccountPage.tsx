import { useEffect, useState } from 'react';
import { ArrowLeft, Download, Loader2, LogOut, Trash2 } from 'lucide-react';
import { Link, navigate } from '../../router';
import { api, messageOf } from '../../services/api';
import type { AuthUser, TrialStatus } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { AppShell } from '../ui/AppShell';
import { Dialog } from '../ui/Dialog';
import { DoneNote, ErrorNote, PasswordField, TextField } from '../ui/Fields';
import { saveFile } from '../ui/saveFile';

const Section: React.FC<{ title: string; intro?: string; children: React.ReactNode }> = ({ title, intro, children }) => (
  <section className="grid gap-x-10 gap-y-4 border-t border-ink-200 py-8 sm:grid-cols-[14rem_minmax(0,1fr)]">
    <div>
      <h2 className="text-lg text-ink-900">{title}</h2>
      {intro && <p className="mt-1 text-sm text-ink-500">{intro}</p>}
    </div>
    <div className="max-w-md space-y-4">{children}</div>
  </section>
);

/** Runs one action at a time and keeps what to tell the student about it. */
function useAction() {
  const [state, setState] = useState<{ busy: boolean; error: string; done: string }>({ busy: false, error: '', done: '' });
  const run = async (action: () => Promise<string>) => {
    setState({ busy: true, error: '', done: '' });
    try { setState({ busy: false, error: '', done: await action() }); } catch (err) { setState({ busy: false, error: messageOf(err), done: '' }); }
  };
  const notes = <>{state.error && <ErrorNote>{state.error}</ErrorNote>}{state.done && <DoneNote>{state.done}</DoneNote>}</>;
  return { ...state, run, notes };
}

const ProfileForm: React.FC<{ user: AuthUser }> = ({ user }) => {
  const { updateUser } = useAuth();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState('');
  const { busy, run, notes } = useAction();
  const emailChanged = email.trim().toLowerCase() !== user.email;
  const changed = emailChanged || name.trim() !== user.name;

  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        const saved = await api.updateProfile(name, email, password);
        updateUser(saved);
        setName(saved.name);
        setEmail(saved.email);
        setPassword('');
        return 'Your details are saved.';
      });
    }}>
      {notes}
      <TextField label="Name" required maxLength={80} autoComplete="name" value={name} onChange={setName} hint="Your tutor uses your first name." />
      <TextField label="Email" type="email" required maxLength={200} autoComplete="email" value={email} onChange={setEmail} />
      {emailChanged && <PasswordField label="Current password" value={password} onChange={setPassword} hint="Needed to change your email." />}
      <button type="submit" disabled={!changed || busy} className="btn btn-primary">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Save details</button>
    </form>
  );
};

const PasswordForm: React.FC = () => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { busy, run, notes } = useAction();
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        await api.changePassword(current, next);
        setCurrent('');
        setNext('');
        return 'Your password is changed. Other devices have been signed out.';
      });
    }}>
      {notes}
      <PasswordField label="Current password" value={current} onChange={setCurrent} />
      <PasswordField label="New password" value={next} onChange={setNext} isNew />
      <button type="submit" disabled={!current || next.length < 8 || busy} className="btn btn-primary">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Change password</button>
    </form>
  );
};

const DeleteDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { forget } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.deleteAccount(password);
      navigate('/');
      forget();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };
  return (
    <Dialog title="Delete your account?" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <p className="text-sm leading-relaxed text-ink-600">Your tutors, course files, lessons, notes and progress will be deleted for good. This can’t be undone.</p>
        {error && <ErrorNote>{error}</ErrorNote>}
        <PasswordField label="Your password" value={password} onChange={setPassword} autoFocus />
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn btn-ghost">Keep my account</button>
          <button type="submit" disabled={!password || busy} className="btn btn-danger">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Delete account</button>
        </div>
      </form>
    </Dialog>
  );
};

const Meter: React.FC<{ label: string; used: number; of?: number }> = ({ label, used, of }) => (
  <div>
    <p className="flex justify-between text-sm"><span className="font-medium text-ink-800">{label}</span><span className="tabular-nums text-ink-500">{of === undefined ? used : `${used} of ${of}`}</span></p>
    {of !== undefined && <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={of}>
      <div className="h-full rounded-full bg-board-600" style={{ width: `${of ? Math.min(100, (used / of) * 100) : 0}%` }} />
    </div>}
  </div>
);

export const AccountPage: React.FC = () => {
  const { user } = useAuth();
  const [trial, setTrial] = useState<TrialStatus | null>(null);
  const [deleting, setDeleting] = useState(false);
  const devices = useAction();
  const data = useAction();
  useEffect(() => { api.getTutors().then((r) => setTrial(r.trial)).catch(() => { /* the rest of the page works without it */ }); }, []);
  if (!user) return null;

  return (
    <AppShell width="max-w-4xl">
      <Link to="/learn" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-board-600 hover:text-board-800"><ArrowLeft className="h-4 w-4" /> Your tutors</Link>
      <h1 className="mb-8 text-3xl text-ink-900 sm:text-4xl">Your account</h1>

      <Section title="Your details"><ProfileForm user={user} /></Section>

      {trial && (
        <Section title="Free trial" intro={trial.unlimited ? 'This account has no trial limits. Today’s use is still counted, from midnight UTC.' : 'Daily amounts start again at midnight UTC.'}>
          <Meter label="Tutor replies today" used={trial.usage.turns} of={trial.unlimited ? undefined : trial.limits.daily_turns} />
          <Meter label="Voice minutes today" used={Math.ceil(trial.usage.voice_seconds / 60)} of={trial.unlimited ? undefined : trial.limits.daily_voice_minutes} />
          <Meter label="Tutors" used={trial.usage.tutors} of={trial.unlimited ? undefined : trial.limits.max_tutors} />
        </Section>
      )}

      <Section title="Password"><PasswordForm /></Section>

      <Section title="Other devices" intro="Used a shared computer, or lost a phone?">
        {devices.notes}
        <button disabled={devices.busy} className="btn btn-ghost" onClick={() => void devices.run(async () => {
          const count = await api.signOutOthers();
          return count ? `Signed out ${count} other ${count === 1 ? 'device' : 'devices'}.` : 'You weren’t signed in anywhere else.';
        })}><LogOut className="h-4 w-4" /> Sign out everywhere else</button>
      </Section>

      <Section title="Your data" intro="See the privacy policy for what we keep and why.">
        {data.notes}
        <button disabled={data.busy} className="btn btn-ghost" onClick={() => void data.run(async () => {
          saveFile('socratic-my-data.json', new Blob([JSON.stringify(await api.exportMyData(), null, 2)], { type: 'application/json' }));
          return 'Your data has been downloaded.';
        })}><Download className="h-4 w-4" /> Download my data</button>
      </Section>

      <Section title="Delete account" intro="Removes everything, for good.">
        <button onClick={() => setDeleting(true)} className="btn btn-danger"><Trash2 className="h-4 w-4" /> Delete my account</button>
      </Section>
      {deleting && <DeleteDialog onClose={() => setDeleting(false)} />}
    </AppShell>
  );
};

export default AccountPage;
