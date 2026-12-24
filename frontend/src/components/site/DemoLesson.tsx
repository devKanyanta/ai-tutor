import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { VoiceOrb } from '../lesson/VoiceOrb';
import type { VoiceLevels } from '../lesson/useVoiceLesson';
import type { BoardItem } from '../board/types';
import type { Entry } from '../board/pages';

const DemoBoard = lazy(() => import('../board/DemoBoard'));

interface Scene { who: 'tutor' | 'you'; words: string; seconds: number; draws: BoardItem[] }

const SCENES: Scene[] = [
  {
    who: 'tutor', seconds: 5.5, words: 'Plants don’t eat soil. So where does a tree’s mass actually come from?',
    draws: [
      { id: 't', op: 'write', style: 'title', text: 'Where does a tree get its mass?', color: 'yellow' },
      { id: 'tree', op: 'icon', name: 'tree-pine', x: 55, y: 62, size: 40, label: '', color: 'green' },
    ],
  },
  {
    who: 'tutor', seconds: 8.5, words: 'Mostly from the air. It takes in carbon dioxide, and uses sunlight to turn it into sugar.',
    draws: [
      { id: 'sun', op: 'icon', name: 'sun', x: 16, y: 16, size: 20, label: '', color: 'yellow' },
      { id: 'light', op: 'draw', shape: 'arrow', points: [[27, 27], [41, 44]], label: 'light', color: 'yellow', fill: false, dashed: false },
      { id: 'co2', op: 'draw', shape: 'arrow', points: [[92, 30], [70, 50]], label: 'CO₂', color: 'blue', fill: false, dashed: false },
      { id: 'n1', op: 'write', style: 'bullet', text: 'carbon comes from the air', color: 'white' },
      { id: 'n2', op: 'write', style: 'bullet', text: 'light powers the change', color: 'white' },
    ],
  },
  {
    who: 'tutor', seconds: 6.5, words: 'Here it is as an equation. What do you think happens to the oxygen?',
    draws: [{ id: 'eq', op: 'math', latex: '\\text{CO}_2 + \\text{H}_2\\text{O} \\rightarrow \\text{sugar} + \\text{O}_2', color: 'white' }],
  },
  { who: 'you', seconds: 3.5, words: 'Does the plant breathe it out?', draws: [] },
  {
    who: 'tutor', seconds: 6, words: 'Exactly. It leaves through the leaves, and that’s the oxygen you’re breathing now.',
    draws: [
      { id: 'o2', op: 'draw', shape: 'arrow', points: [[72, 66], [94, 72]], label: 'O₂', color: 'pink', fill: false, dashed: false },
      { id: 'm', op: 'mark', kind: 'underline', target: 'eq', color: 'orange' },
    ],
  },
];

/** A short scripted lesson for the landing page (no network, no mic). It plays once and stays on the finished board. */
export const DemoLesson: React.FC = () => {
  const levels = useRef<VoiceLevels>({ mic: 0, tutor: 0 });
  const [step, setStep] = useState(0);
  const over = step >= SCENES.length;
  const scene = SCENES[Math.min(step, SCENES.length - 1)];
  const question = step >= 3 ? SCENES[3].words : '';

  useEffect(() => {
    if (over) { levels.current = { mic: 0, tutor: 0 }; return; }
    const pulse = window.setInterval(() => {
      const v = 0.25 + Math.random() * 0.6;
      levels.current = scene.who === 'tutor' ? { mic: 0, tutor: v } : { mic: v, tutor: 0 };
    }, 110);
    const next = window.setTimeout(() => setStep((s) => s + 1), scene.seconds * 1000);
    return () => { window.clearInterval(pulse); window.clearTimeout(next); };
  }, [scene, over]);

  const entries = useMemo<Entry[]>(
    () => SCENES.slice(0, step + 1).flatMap((s, turn) => s.draws.map((item) => ({ item, turn, live: true }))),
    [step],
  );

  return (
    <div
      className="overflow-hidden rounded-xl border border-ink-300 bg-surface shadow-[0_24px_60px_-24px_rgba(17,34,64,0.45)]" role="img"
      aria-label="Example lesson: the tutor explains where a tree’s mass comes from while drawing a tree, the sun and the equation on a board, and the student answers a question"
    >
      <div className="on-dark bg-board-900 p-3 text-[#f5efe4] sm:p-4">
        <div className="aspect-[1600/820]"><Suspense fallback={null}><DemoBoard entries={entries} /></Suspense></div>
      </div>
      <div className="flex items-center gap-4 p-4 sm:gap-5 sm:p-5">
        <VoiceOrb levelsRef={levels} mode={over ? 'idle' : 'live'} className="aspect-square w-20 shrink-0 sm:w-24" />
        <div className="min-h-[7.25rem] min-w-0 flex-1 sm:min-h-[6.5rem]">
          <p className="text-xs font-semibold text-ink-500">{scene.who === 'tutor' ? 'Tutor' : 'You'}</p>
          <p key={step} className={`anim-fade-in mt-1 leading-snug ${scene.who === 'tutor' ? 'text-ink-900' : 'border-l-2 border-clay-500 pl-2.5 text-ink-900'}`}>{scene.words}</p>
          {scene.who === 'tutor' && question && <p className="mt-2 text-sm text-ink-500">You asked: {question}</p>}
        </div>
      </div>
    </div>
  );
};
