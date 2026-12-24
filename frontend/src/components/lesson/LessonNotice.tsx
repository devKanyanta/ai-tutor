import { AlertCircle, Check, Hourglass, Play, WifiOff } from 'lucide-react';
import { Link } from '../../router';
import type { CourseLesson, CourseState, LessonState } from '../../types';

interface LessonNoticeProps {
  tutorId: string;
  lesson: LessonState;
  busy: boolean;
  /** The lesson could not be opened at all. */
  unreachable: boolean;
  /** Today's allowance is used up: the server's explanation. */
  limit: string;
  /** The last reply failed: what happened. */
  failure: string;
  onReconnect: () => void;
  onRetry: () => void;
  onAsk: (text: string) => void;
  onNext: (lesson: CourseLesson) => void;
}

const nextUp = (course?: CourseState | null) => course?.lessons.find((l) => l.status !== 'completed' && l.id !== course.current_id);

const Bar: React.FC<{ icon: typeof Check; tone: 'calm' | 'warn'; children: React.ReactNode; actions?: React.ReactNode }> = ({ icon: Icon, tone, children, actions }) => (
  <div
    role={tone === 'warn' ? 'alert' : 'status'}
    className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2 text-sm sm:px-6 ${tone === 'warn' ? 'border-mark-400/50 bg-mark-300/30 text-ink-800' : 'border-board-200 bg-board-50 text-board-800'}`}
  >
    <span className="flex min-w-0 items-start gap-2"><Icon className="mt-0.5 h-4 w-4 shrink-0" /> <span>{children}</span></span>
    {actions && <span className="flex shrink-0 items-center gap-2">{actions}</span>}
  </div>
);

const SMALL = 'px-3 py-1.5 text-xs';

/** One line above the board for whatever needs the student's attention, most important first. */
export const LessonNotice: React.FC<LessonNoticeProps> = ({ tutorId, lesson, busy, unreachable, limit, failure, onReconnect, onRetry, onAsk, onNext }) => {
  const notes = <Link to={`/notes?tutor=${encodeURIComponent(tutorId)}`} className={`btn btn-ghost ${SMALL}`}>Study notes</Link>;
  if (unreachable) {
    return <Bar icon={WifiOff} tone="warn" actions={<button onClick={onReconnect} className={`btn btn-ghost ${SMALL}`}>Try again</button>}>We can’t reach your tutor right now.</Bar>;
  }
  if (limit) return <Bar icon={Hourglass} tone="warn" actions={notes}>{limit}</Bar>;
  if (failure) {
    return <Bar icon={AlertCircle} tone="warn" actions={<button onClick={onRetry} disabled={busy} className={`btn btn-primary ${SMALL}`}>Try again</button>}>{failure}</Bar>;
  }
  if (lesson.paused) {
    return (
      <Bar icon={Hourglass} tone="calm" actions={<button onClick={() => onAsk('I’m back, let’s continue')} disabled={busy} className={`btn btn-primary ${SMALL}`}><Play className="h-3.5 w-3.5" /> Resume lesson</button>}>
        {lesson.paused === 'break' ? 'You’re on a break. Say “I’m back” or press Resume when you’re ready.' : 'Lesson ended for now. Your place is saved, so you can pick up exactly here.'}
      </Bar>
    );
  }
  if (lesson.complete && !busy) {
    const next = nextUp(lesson.course);
    return (
      <Bar icon={Check} tone="calm" actions={<>{notes}{next && <button onClick={() => onNext(next)} className={`btn btn-primary ${SMALL}`}>Start next lesson</button>}</>}>
        {next ? <>Lesson complete. Next up: <strong className="font-semibold">{next.title}</strong></> : lesson.course ? 'You’ve completed every lesson in this course. Ask about anything you’d like to go over again.' : 'Lesson complete.'}
      </Bar>
    );
  }
  return null;
};
