import { useCallback, useRef, useState } from 'react';
import { BookOpenText, Coffee, GraduationCap, LogOut, Menu, RotateCcw, Square, UserRound } from 'lucide-react';
import { Link } from '../../router';
import { useAuth } from '../auth/AuthContext';
import { useDismiss } from '../ui/useDismiss';

interface LessonMenuProps {
  tutorId: string;
  /** A lesson is under way, so it can be paused or ended. */
  canPause: boolean;
  canRestart: boolean;
  onBreak: () => void;
  onEnd: () => void;
  onRestart: () => void;
}

const ITEM = 'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-ink-800 hover:bg-ink-100 disabled:opacity-40 disabled:hover:bg-transparent';

/** Everything that isn't the lesson itself, in one place. */
export const LessonMenu: React.FC<LessonMenuProps> = ({ tutorId, canPause, canRestart, onBreak, onEnd, onRestart }) => {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);
  const act = (action: () => void) => () => { close(); action(); };

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Lesson menu" className="btn btn-ghost px-3 py-2 text-xs">
        <Menu className="h-4 w-4" /> <span className="hidden sm:inline">Menu</span>
      </button>
      {open && (
        <div className="anim-rise absolute right-0 top-full z-50 mt-2 w-60 rounded-lg border border-ink-200 bg-surface p-1.5 shadow-lg">
          <button onClick={act(onBreak)} disabled={!canPause} className={ITEM}><Coffee className="h-4 w-4 text-ink-500" /> Take a break</button>
          <button onClick={act(onEnd)} disabled={!canPause} className={ITEM}><Square className="h-4 w-4 text-ink-500" /> End for now</button>
          <button onClick={act(onRestart)} disabled={!canRestart} className={ITEM}><RotateCcw className="h-4 w-4 text-ink-500" /> Restart this lesson</button>
          <hr className="my-1.5 border-ink-200" />
          <Link to={`/notes?tutor=${encodeURIComponent(tutorId)}`} className={ITEM}><BookOpenText className="h-4 w-4 text-ink-500" /> Study notes</Link>
          <Link to="/learn" className={ITEM}><GraduationCap className="h-4 w-4 text-ink-500" /> Your tutors</Link>
          <hr className="my-1.5 border-ink-200" />
          <Link to="/account" className={ITEM}><UserRound className="h-4 w-4 shrink-0 text-ink-500" /> <span className="truncate">{user?.name ?? 'Account'}</span></Link>
          <button onClick={() => void signOut()} className={ITEM}><LogOut className="h-4 w-4 text-ink-500" /> Sign out</button>
        </div>
      )}
    </div>
  );
};
