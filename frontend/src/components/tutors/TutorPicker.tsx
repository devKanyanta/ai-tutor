import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, BookOpen, BookOpenText, GraduationCap, Plus, Trash2 } from 'lucide-react';
import { Link, navigate, PAGES, useTitle } from '../../router';
import { api, messageOf } from '../../services/api';
import { useAuth } from '../auth/AuthContext';
import { CreateTutor } from '../trial/CreateTutor';
import { TrialNotice } from '../trial/TrialNotice';
import { AppShell, LoadError } from '../ui/AppShell';
import { useConfirm } from '../ui/Dialog';
import type { Tutor, TrialStatus } from '../../types';

/** The student's first step: choose which specialised tutor to learn with. */
export const TutorPicker: React.FC = () => {
  const { user } = useAuth();
  const [tutors, setTutors] = useState<Tutor[] | null>(null);
  const [trial, setTrial] = useState<TrialStatus | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirm, confirmDialog] = useConfirm();
  useTitle(PAGES['/learn']);

  const load = useCallback(async () => {
    setError(false);
    try {
      const data = await api.getTutors();
      setTutors(data.tutors);
      setTrial(data.trial);
    } catch { setError(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const remove = async (tutor: Tutor) => {
    const name = tutor.subject || tutor.name;
    if (!await confirm({ title: `Delete your ${name} tutor?`, body: 'Its course file, your lessons and your notes will be deleted for good.', action: 'Delete tutor', danger: true })) return;
    try {
      await api.deleteTrialTutor(tutor.id);
      setNotice('');
      await load();
    } catch (err) {
      setNotice(messageOf(err, 'Could not delete the tutor.'));
    }
  };

  const mine = tutors?.filter((t) => t.owned).length ?? 0;
  const atLimit = !!trial && mine >= trial.limits.max_tutors;

  return (
    <AppShell>
        {confirmDialog}
        <h1 className="text-3xl text-ink-900 sm:text-4xl">{user ? `Welcome, ${user.name.split(' ')[0]}.` : 'Welcome.'} What are you learning today?</h1>
        <p className="mt-2 max-w-2xl text-ink-600">
          Make a tutor from your own course notes, or carry on with one you already have. Each tutor teaches one course, and your lesson starts right where you left off.
        </p>
        <div className="mt-6 max-w-2xl"><TrialNotice trial={trial} /></div>
        {notice && <p role="alert" className="mt-4 max-w-2xl rounded-md bg-clay-50 px-3 py-2 text-sm text-clay-700">{notice}</p>}

        {!creating && (
          <div className="mt-6">
            <button onClick={() => setCreating(true)} disabled={atLimit || !tutors} className="btn btn-primary">
              <Plus className="h-4 w-4" /> Create a tutor from my notes
            </button>
            {atLimit && trial && <p className="mt-2 text-xs text-ink-500">The trial allows {trial.limits.max_tutors} tutors. Delete one to make another.</p>}
          </div>
        )}
        {creating && (
          <CreateTutor
            trial={trial}
            onCancel={() => setCreating(false)}
            onCreated={(id) => { setCreating(false); navigate(`/learn?tutor=${encodeURIComponent(id)}`); }}
          />
        )}

        {error && <div className="mt-8"><LoadError onRetry={() => void load()}>We can’t load your tutors right now.</LoadError></div>}

        {!tutors && !error && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
            {[0, 1, 2].map((i) => <div key={i} className="skeleton h-44 rounded-lg" />)}
          </div>
        )}

        {tutors && tutors.length === 0 && (
          <div className="card mt-8 flex flex-col items-center px-6 py-14 text-center">
            <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-lg bg-ink-50 text-ink-400"><GraduationCap className="h-7 w-7" /></span>
            <p className="font-serif text-lg font-semibold text-ink-900">No tutors yet</p>
            <p className="mt-1 max-w-sm text-sm text-ink-500">Upload one course file and your tutor will start teaching it, lesson by lesson.</p>
          </div>
        )}

        {tutors && tutors.length > 0 && (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tutors.map((tutor, i) => {
              const ready = tutor.ready_documents > 0 && tutor.lesson_count > 0;
              const finished = tutor.lesson_count > 0 && tutor.completed_lessons >= tutor.lesson_count;
              const percent = tutor.progress_percent;
              const started = tutor.completed_lessons > 0 || percent > 0;
              const title = tutor.subject || tutor.name;
              const main = (
                <>
                  <span className="flex h-11 w-11 items-center justify-center rounded-md bg-board-800 text-lg font-bold text-[#f5efe4]" aria-hidden="true">
                    {title.trim().charAt(0).toUpperCase() || 'T'}
                  </span>
                  <h2 className="mt-4 break-words text-xl text-ink-900">{title}</h2>
                  {tutor.subject && <p className="mt-0.5 text-sm font-medium text-board-600">with {tutor.name}</p>}
                  {tutor.description && <p className="mt-2 line-clamp-3 text-sm text-ink-600">{tutor.description}</p>}
                  <div className="mt-auto pt-5">
                    {ready && (
                      <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Course progress">
                        <div className="h-full rounded-full bg-board-600" style={{ width: `${percent}%` }} />
                      </div>
                    )}
                    <p className="flex items-center gap-1.5 text-xs font-medium text-ink-500">
                      <BookOpen className="h-3.5 w-3.5" />
                      {ready ? `${percent}% complete · ${tutor.completed_lessons} of ${tutor.lesson_count} lessons done` : 'No lessons yet: its material is still being prepared'}
                    </p>
                    {ready && <p className="mt-3 flex items-center gap-1 text-sm font-semibold text-board-700">{finished ? 'Review the course' : started ? 'Continue learning' : 'Start learning'} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></p>}
                  </div>
                </>
              );
              return (
                <li key={tutor.id} style={{ animationDelay: `${i * 60}ms` }} className="card anim-fade-up flex flex-col transition-shadow hover:shadow-md">
                  {ready ? (
                    <Link to={`/learn?tutor=${encodeURIComponent(tutor.id)}`} className="group flex flex-1 flex-col p-5">{main}</Link>
                  ) : (
                    <div className="flex flex-1 flex-col p-5 opacity-70">{main}</div>
                  )}
                  {(started || tutor.owned) && (
                    <div className="flex items-center justify-between border-t border-ink-100 px-3 py-1.5 text-xs font-medium">
                      {started ? <Link to={`/notes?tutor=${encodeURIComponent(tutor.id)}`} className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-ink-600 hover:bg-ink-100 hover:text-ink-900"><BookOpenText className="h-3.5 w-3.5" /> Study notes</Link> : <span />}
                      {tutor.owned && <button onClick={() => void remove(tutor)} className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-ink-500 hover:bg-clay-50 hover:text-clay-700" aria-label={`Delete your ${title} tutor`}><Trash2 className="h-3.5 w-3.5" /> Delete</button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
    </AppShell>
  );
};

export default TutorPicker;
