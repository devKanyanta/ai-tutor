import { useCallback, useEffect, useState } from 'react';
import { Copy, Download, KeyRound, Search, ThumbsDown, ThumbsUp } from 'lucide-react';
import { api, messageOf, UNAUTHORIZED } from '../../services/api';
import type { FeedbackRow, StudentRow } from '../../types';
import { LoadError } from '../ui/AppShell';
import { Dialog } from '../ui/Dialog';
import { saveFile } from '../ui/saveFile';

interface PanelProps { token: string; onUnauthorized: () => void }

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never');

/** A one-time link the operator sends to a student who forgot their password. */
const ResetLink: React.FC<{ student: StudentRow; link: string; hours: number; onClose: () => void }> = ({ student, link, hours, onClose }) => {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog title={`Reset link for ${student.name}`} onClose={onClose}>
      <p className="text-sm leading-relaxed text-ink-600">
        Anyone with this link can take over the account, so make sure the person asking is really {student.name} and send it to <strong>{student.email}</strong>. It works once, for {hours} hours.
      </p>
      <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Reset link" className="mt-4 w-full rounded-lg border border-ink-300 bg-white px-3 py-2.5 font-mono text-xs" />
      <button
        className="btn btn-primary mt-4 w-full"
        onClick={() => { navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => setCopied(false)); }}
      >
        <Copy className="h-4 w-4" /> {copied ? 'Copied' : 'Copy link'}
      </button>
    </Dialog>
  );
};

export const StudentsPanel: React.FC<PanelProps> = ({ token, onUnauthorized }) => {
  const [search, setSearch] = useState('');
  const [data, setData] = useState<{ total: number; students: StudentRow[] } | null>(null);
  const [error, setError] = useState('');
  const [reset, setReset] = useState<{ student: StudentRow; link: string; hours: number } | null>(null);

  const failed = useCallback((err: unknown) => {
    if (err instanceof Error && err.message === UNAUTHORIZED) onUnauthorized();
    else setError(messageOf(err));
  }, [onUnauthorized]);

  const load = useCallback(async (query: string) => {
    setError('');
    try { setData(await api.getStudents(token, query, 0)); } catch (err) { failed(err); }
  }, [token, failed]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(search), search ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [search, load]);

  const more = async () => {
    if (!data) return;
    try {
      const next = await api.getStudents(token, search, data.students.length);
      setData({ total: next.total, students: [...data.students, ...next.students] });
    } catch (err) { failed(err); }
  };
  const makeLink = async (student: StudentRow) => {
    try {
      const { path, hours } = await api.createResetLink(token, student.id);
      setReset({ student, link: window.location.origin + path, hours });
    } catch (err) { failed(err); }
  };
  const download = async () => {
    try { saveFile('socratic-students.csv', await api.downloadStudents(token)); } catch (err) { failed(err); }
  };

  return (
    <section aria-label="Students">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl text-ink-900">Students</h1>
          <p className="mt-1 text-ink-600">{data ? `${data.total} ${data.total === 1 ? 'person' : 'people'}${search ? ' found' : ' signed up'}` : 'Loading…'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="relative block">
            <span className="sr-only">Search by name or email</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or email" className="w-56 rounded-lg border border-ink-300 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-board-500 focus:outline-none focus:ring-2 focus:ring-board-500/20" />
          </label>
          <button onClick={() => void download()} className="btn btn-ghost"><Download className="h-4 w-4" /> Spreadsheet</button>
        </div>
      </div>
      {error && <div className="mb-4"><LoadError onRetry={() => void load(search)}>{error}</LoadError></div>}
      {data && data.students.length === 0 && <p className="card px-6 py-10 text-center text-sm text-ink-500">{search ? 'Nobody matches that search.' : 'Nobody has signed up yet.'}</p>}
      {data && data.students.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[46rem] text-left text-sm">
            <thead className="text-xs text-ink-500">
              <tr className="border-b border-ink-200">
                {['Student', 'Joined', 'Last lesson', 'Tutors', 'Lessons done', 'Replies', 'Voice min'].map((h, i) => <th key={h} scope="col" className={`px-4 py-3 font-semibold ${i > 2 ? 'text-right' : ''}`}>{h}</th>)}
                <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {data.students.map((s) => (
                <tr key={s.id}>
                  <td className="max-w-[16rem] px-4 py-3"><p className="truncate font-semibold text-ink-900">{s.name}</p><p className="truncate text-xs text-ink-500">{s.email}</p></td>
                  <td className="whitespace-nowrap px-4 py-3 text-ink-600">{day(s.created_at)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-ink-600">{day(s.last_active)}</td>
                  {[s.tutors, s.lessons_completed, s.replies, s.voice_minutes].map((n, i) => <td key={i} className="px-4 py-3 text-right tabular-nums text-ink-800">{n}</td>)}
                  <td className="px-4 py-3 text-right"><button onClick={() => void makeLink(s)} className="btn btn-ghost whitespace-nowrap px-2.5 py-1.5 text-xs" aria-label={`Make a password reset link for ${s.name}`}><KeyRound className="h-3.5 w-3.5" /> Reset link</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.students.length < data.total && <button onClick={() => void more()} className="btn btn-ghost mt-4">Show more</button>}
      {reset && <ResetLink {...reset} onClose={() => setReset(null)} />}
    </section>
  );
};

export const FeedbackPanel: React.FC<PanelProps> = ({ token, onUnauthorized }) => {
  const [rows, setRows] = useState<FeedbackRow[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try { setRows(await api.getFeedback(token)); } catch (err) {
      if (err instanceof Error && err.message === UNAUTHORIZED) onUnauthorized();
      else setError(messageOf(err));
    }
  }, [token, onUnauthorized]);
  useEffect(() => { void load(); }, [load]);

  return (
    <section aria-label="Feedback">
      <h1 className="text-3xl text-ink-900">Feedback</h1>
      <p className="mb-5 mt-1 text-ink-600">What students thought of the tutor’s replies, newest first.</p>
      {error && <LoadError onRetry={() => void load()}>{error}</LoadError>}
      {rows?.length === 0 && <p className="card px-6 py-10 text-center text-sm text-ink-500">No ratings yet. Students can rate each reply with a thumbs up or down.</p>}
      <ul className="space-y-3">
        {rows?.map((f) => (
          <li key={f.id} className="card flex gap-4 p-4">
            {f.rating === 1 ? <ThumbsUp className="mt-0.5 h-5 w-5 shrink-0 text-board-600" aria-label="Helpful" /> : <ThumbsDown className="mt-0.5 h-5 w-5 shrink-0 text-clay-500" aria-label="Unclear" />}
            <div className="min-w-0">
              {f.comment && <p className="mb-1 font-medium text-ink-900">{f.comment}</p>}
              <p className="line-clamp-2 text-sm text-ink-600">{f.excerpt || 'The reply is no longer stored.'}</p>
              <p className="mt-1.5 text-xs text-ink-500">{f.tutor} · {day(f.created_at)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};
