import { useCallback, useRef, useState } from 'react';
import { Check, ChevronDown, Circle, PlayCircle } from 'lucide-react';
import type { CourseLesson, CourseState } from '../../types';
import { useDismiss } from '../ui/useDismiss';

interface CourseProgressProps {
  course?: CourseState | null;
  onPick: (lesson: CourseLesson) => void;
  /** Why lessons can't be switched right now, if they can't. */
  locked?: string;
}

/** Where the student is in the tutor's course: "Lesson 3 of 8". Click for the outline, and pick any lesson from it. */
export const CourseProgress: React.FC<CourseProgressProps> = ({ course, onPick, locked }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);

  if (!course || course.total === 0) return null;
  const percent = course.percent;
  const currentLesson = course.lessons.find((l) => l.id === course.current_id);
  const lessonPercent = currentLesson?.percent ?? 0;
  const label = course.current_position
    ? `Lesson ${course.current_position} of ${course.total} · ${lessonPercent}%`
    : `${percent}% of course`;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-2 rounded-md border border-ink-200 px-2.5 py-1.5 text-xs font-medium text-ink-700 hover:bg-ink-50"
        title={`${percent}% of the course · ${course.completed} of ${course.total} lessons completed`}
      >
        <span className="whitespace-nowrap">{label}</span>
        <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-ink-100 sm:block" aria-hidden="true">
          <span className="block h-full rounded-full bg-board-600 transition-[width] duration-500" style={{ width: `${course.current_position ? lessonPercent : percent}%` }} />
        </span>
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open && (
        <div className="anim-rise absolute left-0 top-full z-30 mt-2 w-80 max-w-[calc(100vw-5rem)] rounded-lg border border-ink-200 bg-surface p-2 shadow-lg" role="dialog" aria-label="Course outline">
          <p className="px-2 pb-1.5 pt-1 text-xs font-semibold uppercase tracking-wide text-ink-500">{percent}% of the course · {course.completed} of {course.total} lessons completed</p>
          <div className="mx-2 mb-2 h-1.5 overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Course progress">
            <div className="h-full rounded-full bg-board-600 transition-[width] duration-500" style={{ width: `${percent}%` }} />
          </div>
          <ol className="max-h-72 overflow-y-auto">
            {course.lessons.map((l) => {
              const current = l.id === course.current_id;
              return (
                <li key={l.id} aria-current={current ? 'step' : undefined}>
                <button
                  onClick={() => { close(); onPick(l); }} disabled={!!locked || (current && l.status !== 'completed')}
                  className={`flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm ${current ? 'bg-board-50 font-semibold text-board-800' : 'text-ink-700 enabled:hover:bg-ink-100'}`}
                >
                  {l.status === 'completed' ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-board-600" aria-label="Completed" />
                    : current ? <PlayCircle className="mt-0.5 h-4 w-4 shrink-0 text-board-700" aria-label="In progress" />
                      : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-ink-300" aria-label="Not started" />}
                  <span className="min-w-0 flex-1">{l.position}. {l.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-ink-500">{l.percent ?? 0}%</span>
                </button>
                </li>
              );
            })}
          </ol>
          <p className="px-2 pb-1 pt-2 text-xs text-ink-500">{locked || 'Pick any lesson to start it.'}</p>
        </div>
      )}
    </div>
  );
};
