import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Printer } from 'lucide-react';
import { Link, useQueryParam, useTitle } from '../../router';
import { api } from '../../services/api';
import type { LessonNotes, Tutor } from '../../types';
import { validateBoard } from '../board/validate';
import { AppShell, LoadError } from '../ui/AppShell';
import { NotesText } from './NotesText';

const StaticBoard = lazy(() => import('../board/StaticBoard'));

const LessonCard: React.FC<{ lesson: LessonNotes; tutorId: string }> = ({ lesson, tutorId }) => {
  const done = lesson.status === 'completed';
  const hasBoard = lesson.messages.some((m) => m.board?.length);
  return (
    <article id={`lesson-${lesson.id}`} className="scroll-mt-6 border-t border-ink-200 py-10 print:py-6">
      <p className="text-sm font-medium text-ink-500">
        Lesson {lesson.position}
        {done ? <span className="ml-2 inline-flex items-center gap-1 text-board-600"><Check className="h-3.5 w-3.5" /> Completed</span> : <span className="ml-2">{lesson.percent ?? 0}% done</span>}
      </p>
      <h2 className="mt-1 text-2xl text-ink-900">{lesson.topic || lesson.title}</h2>
      {lesson.objective && <p className="mt-2 max-w-2xl text-ink-600">{lesson.objective}</p>}

      {lesson.points.length > 0 && (
        <>
          <h3 className="mb-3 mt-7 text-base text-ink-900">Key ideas</h3>
          <ol className="max-w-2xl list-decimal space-y-2.5 pl-5 leading-relaxed text-ink-800 marker:text-ink-400">
            {lesson.points.map((p, i) => <li key={i} className="pl-1"><NotesText>{p}</NotesText></li>)}
          </ol>
        </>
      )}
      {hasBoard && (
        <>
          <h3 className="mb-3 mt-7 text-base text-ink-900">On the board</h3>
          <Suspense fallback={<div className="skeleton h-64 rounded-lg" aria-hidden="true" />}><StaticBoard messages={lesson.messages} /></Suspense>
        </>
      )}
      {lesson.practice.length > 0 && (
        <>
          <h3 className="mb-3 mt-7 text-base text-ink-900">Try these again</h3>
          <ul className="max-w-2xl list-disc space-y-2 pl-5 leading-relaxed text-ink-800 marker:text-ink-400">{lesson.practice.map((p, i) => <li key={i} className="pl-1"><NotesText>{p}</NotesText></li>)}</ul>
        </>
      )}
      {lesson.takeaways.length > 0 && (
        <>
          <h3 className="mb-3 mt-7 text-base text-ink-900">Remember</h3>
          <ul className="max-w-2xl list-disc space-y-2 pl-5 leading-relaxed text-ink-800 marker:text-ink-400">{lesson.takeaways.map((t, i) => <li key={i} className="pl-1"><NotesText>{t}</NotesText></li>)}</ul>
        </>
      )}
      {lesson.points.length === 0 && !hasBoard && <p className="mt-5 text-sm text-ink-500">Notes appear here as your tutor covers each idea.</p>}
      <Link to={`/learn?tutor=${encodeURIComponent(tutorId)}&lesson=${encodeURIComponent(lesson.id)}`} className="mt-7 inline-flex items-center gap-1.5 text-sm font-semibold text-board-600 hover:text-board-800 print:hidden">
        {done ? 'Go over this lesson again' : 'Continue learning'} <ArrowRight className="h-4 w-4" />
      </Link>
    </article>
  );
};

/** Everything a tutor has taught this student so far, to revise from or print. */
export const NotesPage: React.FC = () => {
  const tutorId = useQueryParam('tutor');
  const [data, setData] = useState<{ tutor: Tutor; lessons: LessonNotes[] } | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const name = data ? data.tutor.subject || data.tutor.name : '';
  useTitle(name ? `${name} notes` : undefined);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const found = await api.getNotes(tutorId);
      setData(found && { ...found, lessons: found.lessons.map((l) => ({ ...l, messages: l.messages.map((m) => ({ ...m, board: validateBoard(m.board) })) })) });
    } catch { setFailed(true); }
  }, [tutorId]);
  useEffect(() => { void load(); }, [load]);

  return (
    <AppShell width="max-w-4xl">
      <Link to="/learn" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-board-600 hover:text-board-800 print:hidden"><ArrowLeft className="h-4 w-4" /> Your tutors</Link>
      {failed && <LoadError onRetry={() => void load()}>We can’t load your notes right now.</LoadError>}
      {data === undefined && !failed && <div className="space-y-4" aria-hidden="true"><div className="skeleton h-10 w-72 rounded" /><div className="skeleton h-64 rounded-lg" /></div>}
      {data === null && (
        <>
          <h1 className="text-3xl text-ink-900">These notes aren’t available</h1>
          <p className="mt-2 text-ink-600">The tutor may have been deleted.</p>
        </>
      )}
      {data && (
        <>
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl text-ink-900 sm:text-4xl">{name} notes</h1>
              <p className="mt-2 max-w-xl text-ink-600">What your tutor has covered so far, lesson by lesson.</p>
            </div>
            {data.lessons.length > 0 && <button onClick={() => window.print()} className="btn btn-ghost print:hidden"><Printer className="h-4 w-4" /> Print or save as PDF</button>}
          </div>
          {data.lessons.length === 0 ? (
            <div className="card px-6 py-12 text-center">
              <p className="text-lg font-semibold text-ink-900">No notes yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-ink-500">Start the first lesson and its key ideas and boards will collect here.</p>
              <Link to={`/learn?tutor=${encodeURIComponent(tutorId)}`} className="btn btn-primary mt-5">Start learning</Link>
            </div>
          ) : data.lessons.map((l) => <LessonCard key={l.id} lesson={l} tutorId={tutorId} />)}
        </>
      )}
    </AppShell>
  );
};

export default NotesPage;
