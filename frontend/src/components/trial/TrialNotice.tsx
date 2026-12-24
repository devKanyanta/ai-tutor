import { FlaskConical } from 'lucide-react';
import { Link } from '../../router';
import type { TrialStatus } from '../../types';

const minutes = (seconds: number) => Math.floor(seconds / 60);

/** Tells students this is a trial, what is left of today's allowance, and that the full version is coming. */
export const TrialNotice: React.FC<{ trial: TrialStatus | null }> = ({ trial }) => (
  <aside className="rounded-lg border border-mark-400/50 bg-mark-300/20 px-4 py-3 text-sm text-ink-800" aria-label="Free trial">
    <p className="flex items-center gap-2 font-semibold text-ink-900"><FlaskConical className="h-4 w-4" /> Free trial</p>
    <p className="mt-1 text-ink-700">
      {trial?.notice ?? 'You are using the free trial. We are still building Socratic, and we will email you when the full version is released.'}
    </p>
    {trial && (
      <p className="mt-2 text-xs text-ink-600">
        {trial.unlimited ? <strong>No daily limits on this account.</strong> : <>
          Left today: <strong>{trial.remaining.turns}</strong> of {trial.limits.daily_turns} tutor replies and{' '}
          <strong>{minutes(trial.remaining.voice_seconds)}</strong> of {trial.limits.daily_voice_minutes} voice minutes.
        </>}
        {' '}<Link to="/contact" className="font-medium underline underline-offset-2 hover:text-ink-900">Questions or feedback?</Link>
      </p>
    )}
  </aside>
);
