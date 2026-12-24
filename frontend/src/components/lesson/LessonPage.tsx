import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coffee, Mic, MicOff, Send, AlertCircle, Loader2 } from 'lucide-react';
import { Logo } from '../Logo';
import { Link, useTitle } from '../../router';
import { LessonProgress } from './LessonProgress';
import { SlideDeck } from './SlideDeck';
import { VoiceOrb } from './VoiceOrb';
import { useVoiceLesson, type VoiceLessonEvent, type Pace } from './useVoiceLesson';
import { api, studentFetch } from '../../services/api';
import { CourseProgress } from './CourseProgress';
import { LessonMenu } from './LessonMenu';
import { LessonNotice } from './LessonNotice';
import { useConfirm } from '../ui/Dialog';
import { joinTurnContent, validateSpec } from '../viz/validate';
import { validateBoard, validateBoardItem } from '../board/validate';
import type { CourseLesson, LessonState, Message, Tutor } from '../../types';

const BREAK = 'Let’s take a break';
/** The tutor opens the lesson itself, so there are no topic suggestions to offer. */
const NO_STARTERS: { title: string; text: string }[] = [];

/** A lesson being opened, or any reply that begins with a clean board page: a new explanation, not more of the last one. */
const startsAnew = (m: Message) => !!m.opening || m.board?.[0]?.op === 'page';

/**
 * One board "explanation" = everything the tutor said between two student turns.
 * Interruptions and late transcript chunks create several tutor messages in a row; join them.
 */
const toTutorTurns = (list: Message[]): Message[] => {
  const turns: Message[] = [];
  let previousRole: Message['role'] | null = null;
  for (const m of list) {
    if (m.role === 'assistant' && (m.content || m.board?.length)) {
      const prev = turns[turns.length - 1];
      if (previousRole === 'assistant' && prev && !startsAnew(m)) {
        const plain = !!prev.plain && !!m.plain;
        // joinTurnContent re-numbers [[viz:N]] markers so they keep pointing at the right spec.
        const joined = joinTurnContent(prev, m, plain ? ' ' : '\n\n');
        turns[turns.length - 1] = {
          ...prev,
          id: m.id,
          plain,
          content: joined.content,
          visuals: joined.visuals,
          board: joined.board,
          cues: joined.cues,
          live: prev.live || m.live,
          sources: m.sources?.length ? m.sources : prev.sources,
          feedback: m.feedback ?? prev.feedback,
        };
      } else {
        turns.push({ ...m });
      }
    }
    previousRole = m.role;
  }
  return turns;
};

/** Voice transcription and interrupted turns arrive in fragments; show them as one utterance. */
const mergeConsecutive = (list: Message[]): Message[] => {
  const out: Message[] = [];
  for (const m of list) {
    const prev = out[out.length - 1];
    if (prev && prev.role === m.role && !startsAnew(m)) {
      const hasViz = (prev.visuals?.length ?? 0) > 0 || (m.visuals?.length ?? 0) > 0;
      const joined = joinTurnContent(prev, m, hasViz ? '\n\n' : ' ');
      out[out.length - 1] = { ...prev, id: m.id, content: joined.content.trimEnd(), visuals: joined.visuals, board: joined.board, cues: joined.cues, sources: m.sources?.length ? m.sources : prev.sources };
    } else {
      out.push({ ...m });
    }
  }
  return out;
};

export const LessonPage: React.FC<{ tutorId: string }> = ({ tutorId }) => {
  const [tutor, setTutor] = useState<Tutor | null>(null);
  const [tutorMissing, setTutorMissing] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [initError, setInitError] = useState(false);
  const [booting, setBooting] = useState(true);
  const [lesson, setLesson] = useState<LessonState>({ lesson_stage: 'INIT', current_topic: '', student_turns: 0 });
  const [progress, setProgress] = useState(1);
  const [statusMessage, setStatusMessage] = useState('');
  const [banner, setBanner] = useState('');
  const [pace, setPaceState] = useState<Pace>(() => {
    try { const v = localStorage.getItem('ai_tutor_pace'); return v === 'normal' || v === 'slow' ? v : 'relaxed'; } catch { return 'relaxed'; }
  });
  const [speaker, setSpeaker] = useState<'none' | 'you' | 'tutor'>('none');
  /** Today's allowance is used up: the server's explanation. */
  const [limit, setLimit] = useState('');
  /** The last reply failed. Trying again sends the same request; the lesson has not moved on. */
  const [failure, setFailure] = useState<{ message: string; path: string; body: unknown; assistantId: string } | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const voiceSourcesRef = useRef<Message['sources']>([]);
  useTitle(tutor ? tutor.subject || tutor.name : undefined);
  const lastVoiceRole = useRef<'user' | 'assistant' | null>(null);

  const refreshLesson = useCallback(async (id: string) => {
    if (!id) return;
    try { setLesson(await api.getSessionState(id)); } catch { /* progress is optional */ }
  }, []);

  /** A reply that broke off is not saved on the server. Whatever the student does next, it must not stay on the board. */
  const abandoned = useRef('');
  const dropAbandoned = useCallback(() => {
    const id = abandoned.current;
    abandoned.current = '';
    if (id) setMessages((prev) => prev.filter((m) => m.id !== id));
  }, []);

  /** Stream one tutor reply from an SSE endpoint into the assistant message `assistantId`. */
  const streamReply = useCallback(async (path: string, body: unknown, assistantId: string) => {
    const patch = (fn: (m: Message) => Message) => setMessages((prev) => prev.map((m) => (m.id === assistantId ? fn(m) : m)));
    const discard = () => setMessages((prev) => prev.filter((m) => m.id !== assistantId || m.content || m.board?.length));
    const fail = (message: string) => { abandoned.current = assistantId; setFailure({ message, path, body, assistantId }); discard(); };
    let finished = false;
    setFailure(null);
    try {
      const response = await studentFetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (response.status === 429) {  // free-trial allowance used up: show the server's explanation instead of a generic error
        const info = await response.json().catch(() => null);
        setLimit(typeof info?.detail === 'string' ? info.detail : 'You have used today\u2019s free trial allowance. Please come back tomorrow.');
        discard();
        return;
      }
      if (!response.ok || !response.body) throw new Error('Stream request failed');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const payload = line.slice(6).trim();
          if (!payload) continue;
          try {
            const event = JSON.parse(payload);
            if (event.type === 'status') setStatusMessage(event.message || '');
            else if (event.type === 'lesson') setLesson(event.lesson);
            else if (event.type === 'sources') patch((m) => ({ ...m, sources: event.sources }));
            else if (event.type === 'token') { setStatusMessage(''); accumulated += event.content; patch((m) => ({ ...m, content: accumulated })); }
            else if (event.type === 'visualization') {
              const spec = validateSpec(event.spec);
              const index = typeof event.index === 'number' ? event.index : -1;
              if (spec && index >= 0) patch((m) => { const visuals = [...(m.visuals ?? [])]; visuals[index] = spec; return { ...m, visuals }; });
            }
            else if (event.type === 'board') {
              const item = validateBoardItem(event.item);
              if (item) patch((m) => ({ ...m, board: [...(m.board ?? []), item] }));
            }
            else if (event.type === 'error') { finished = true; fail(event.message || 'Your tutor couldn’t answer just now.'); }
            else if (event.type === 'done') { finished = true; patch((m) => ({ ...m, id: event.message_id || m.id })); }
          } catch (err) {
            console.error('SSE parse error:', err);
          }
        }
      }
      if (!finished) fail('The connection dropped before your tutor finished.');
      else if (!accumulated) discard();
    } catch (err) {
      console.error('Chat error:', err);
      fail('We couldn’t reach your tutor. Check your connection and try again.');
    }
  }, []);

  /** Ask for one tutor reply and add it to the lesson as it arrives. */
  const requestReply = useCallback(async (id: string, path: string, body: unknown, assistantId: string) => {
    dropAbandoned();
    lastVoiceRole.current = null;
    setMessages((prev) => [
      ...prev.filter((m) => m.id !== assistantId),   // a half-finished reply is replaced when trying again
      { id: assistantId, role: 'assistant', content: '', sources: [], created_at: new Date().toISOString(), live: true, opening: path === '/chat/open' },
    ]);
    setIsLoading(true);
    try {
      await streamReply(path, body, assistantId);
    } finally {
      setIsLoading(false);
      setStatusMessage('');
      void refreshLesson(id);
    }
  }, [streamReply, refreshLesson, dropAbandoned]);

  /**
   * The tutor speaks first: it starts (or resumes) the student's next lesson without asking for a topic, or
   * starts the lesson they picked. `restart` is for a lesson that was just cleared.
   */
  const openLesson = useCallback(
    (id: string, options: { lesson_id?: string; restart?: boolean } = {}) =>
      requestReply(id, '/chat/open', { session_id: id, ...options }, `a-open-${Date.now()}`),
    [requestReply],
  );

  const loadHistory = useCallback(async (id: string) => {
    const history = await api.getSessionHistory(id);
    const list = mergeConsecutive((history.messages ?? []).map((m: Message) => ({ ...m, board: validateBoard(m.board) })));
    setMessages(list);
    return list.length;
  }, []);

  const initStarted = useRef(false);
  const lastStage = useRef('INIT');
  const initSession = useCallback(async () => {
    setInitError(false);
    setBooting(true);
    try {
      const found = await api.getTutor(tutorId);
      if (!found) { setTutorMissing(true); return; }
      setTutor(found);
      const { session_id: id } = await api.createNewSession(tutorId);
      setSessionId(id);
      const [count, state] = await Promise.all([loadHistory(id), api.getSessionState(id)]);
      if (!state.unopened) lastStage.current = state.lesson_stage;   // carrying on is not news: no announcement
      setLesson(state);
      setBooting(false);
      // A lesson picked elsewhere (study notes) arrives in the address. Use it once, so reloading doesn't start it again.
      const address = new URL(window.location.href);
      const picked = address.searchParams.get('lesson') ?? '';
      if (picked) {
        address.searchParams.delete('lesson');
        window.history.replaceState({}, '', address.pathname + address.search);
      }
      const underWay = picked === state.course?.current_id && !state.complete;
      if (picked && !underWay) await openLesson(id, { lesson_id: picked });
      else if (count === 0 || state.unopened) await openLesson(id);
    } catch (err) {
      console.error('Session init error:', err);
      setInitError(true);
    } finally {
      setBooting(false);
    }
  }, [loadHistory, openLesson, tutorId]);

  useEffect(() => {
    if (initStarted.current) return;  // StrictMode runs effects twice; only open one session and one lesson
    initStarted.current = true;
    void initSession();
  }, [initSession]);

  const handleVoiceEvent = (event: VoiceLessonEvent) => {
    if (event.type === 'status') { setStatusMessage(event.message || ''); return; }
    if (event.type === 'lesson' && event.lesson) { setLesson(event.lesson); return; }
    if (event.type === 'assistant_text' || event.type === 'turn_complete') setStatusMessage('');
    if (event.type === 'turn_complete') setLesson((prev) => (prev.unopened ? { ...prev, unopened: false } : prev));
    if (event.type === 'transcript' && event.content?.trim()) {
      const text = event.content.trim();
      const continuing = lastVoiceRole.current === 'user';
      lastVoiceRole.current = 'user';
      voiceSourcesRef.current = [];
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (continuing && last?.role === 'user') {
          return prev.map((m, i) => (i === prev.length - 1 ? { ...m, id: event.message_id || m.id, content: `${m.content} ${text}` } : m));
        }
        return [...prev, { id: event.message_id || `voice-user-${Date.now()}`, role: 'user', content: text, created_at: new Date().toISOString() }];
      });
      return;
    }
    if (event.type === 'assistant_text' && event.content) {
      lastVoiceRole.current = 'assistant';
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === 'assistant' && last.id.startsWith('voice-assistant-')) {
          return prev.map((m, i) => (i === prev.length - 1 ? { ...m, content: m.content + event.content } : m));
        }
        return [...prev, { id: `voice-assistant-${Date.now()}`, role: 'assistant', content: event.content || '', sources: voiceSourcesRef.current || [], created_at: new Date().toISOString(), plain: true, live: true }];
      });
      return;
    }
    if (event.type === 'board') {
      const item = validateBoardItem(event.item);
      if (!item) return;
      lastVoiceRole.current = 'assistant';
      const cue = event.cue ?? null;
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === 'assistant' && last.id.startsWith('voice-assistant-')) {
          return prev.map((m, i) => (i === prev.length - 1 ? { ...m, board: [...(m.board ?? []), item], cues: [...(m.board ?? []).map((_, j) => m.cues?.[j] ?? null), cue] } : m));
        }
        return [...prev, { id: `voice-assistant-${Date.now()}`, role: 'assistant', content: '', sources: voiceSourcesRef.current || [], created_at: new Date().toISOString(), plain: true, live: true, board: [item], cues: [cue] }];
      });
      return;
    }
    if (event.type === 'sources' && event.sources) {
      voiceSourcesRef.current = event.sources;
      setMessages((prev) => {
        const i = prev.findLastIndex((m) => m.role === 'assistant');
        if (i < 0 || !prev[i].id.startsWith('voice-assistant-')) return prev;
        return prev.map((m, idx) => (idx === i ? { ...m, sources: event.sources } : m));
      });
      return;
    }
    if (event.type === 'turn_complete' && event.message_id) {
      voiceSourcesRef.current = [];
      setMessages((prev) => {
        const i = prev.findLastIndex((m) => m.role === 'assistant');
        return i < 0 ? prev : prev.map((m, idx) => (idx === i ? { ...m, id: event.message_id || m.id } : m));
      });
      void refreshLesson(sessionId);
    }
  };

  const voice = useVoiceLesson({ sessionId, onEvent: handleVoiceEvent, onActiveChange: (active) => { if (active) { dropAbandoned(); setFailure(null); } setIsVoiceActive(active); } });

  useEffect(() => {
    voice.setPace(pace);
    try { localStorage.setItem('ai_tutor_pace', pace); } catch { /* storage unavailable */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pace]);

  // Which side is talking right now, for the status line. Polls the audio levels a few times a second.
  useEffect(() => {
    if (voice.status !== 'listening') { setSpeaker('none'); return; }
    const timer = window.setInterval(() => {
      const { mic, tutor } = voice.levelsRef.current;
      const next = tutor > 0.05 && tutor >= mic ? 'tutor' : mic > 0.08 ? 'you' : 'none';
      setSpeaker((prev) => (prev === next ? prev : next));
    }, 150);
    return () => window.clearInterval(timer);
  }, [voice.status, voice.levelsRef]);

  // Reveal the tutor's spoken text in step with playback (see getSpeechProgress).
  useEffect(() => {
    if (!isVoiceActive) { setProgress(1); return; }
    const timer = window.setInterval(() => {
      const next = voice.getSpeechProgress();
      setProgress((prev) => (next >= 1 || Math.abs(prev - next) >= 0.01 ? next : prev));
    }, 120);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVoiceActive]);

  const handleFeedback = async (messageId: string, rating: 1 | -1, comment?: string) => {
    try {
      await api.submitFeedback(sessionId, messageId, rating, comment);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, feedback: rating } : m)));
    } catch (err) {
      console.error('Feedback error:', err);
    }
  };

  const ask = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || !sessionId || booting || isLoading) return;
    setInput('');

    // During a voice lesson, typed questions go through the same live session.
    if (isVoiceActive && voice.sendText(text)) return;
    if (isVoiceActive) return;

    const stamp = Date.now();
    setMessages((prev) => [...prev, { id: `u-${stamp}`, role: 'user', content: text, created_at: new Date().toISOString() }]);
    await requestReply(sessionId, '/chat/stream', { session_id: sessionId, message: text }, `a-${stamp}`);
  };

  const retry = () => { if (failure && !isLoading) void requestReply(sessionId, failure.path, failure.body, failure.assistantId); };

  const startNewTopic = async () => {
    if (!sessionId || isLoading) return;
    try {
      setLesson(await api.resetLesson(sessionId));
      setBanner('Free topic: ask about anything in this course');
    } catch (err) {
      console.error('Reset lesson error:', err);
    }
  };

  // Announce phase changes on the board for a few seconds.
  useEffect(() => {
    const stage = lesson.lesson_stage;
    if (stage === lastStage.current) return;
    const previous = lastStage.current;
    lastStage.current = stage;
    if (stage === 'INIT' || previous === 'INIT' && stage === 'WARMUP') {
      if (stage === 'WARMUP') setBanner(lesson.current_topic ? `Lesson plan ready: ${lesson.current_topic}` : '');
      return;
    }
    const label = stage === 'DONE' ? 'Lesson complete' : `Now: ${lesson.phases?.find((p) => p.id === stage)?.label ?? stage}`;
    setBanner(label);
  }, [lesson.lesson_stage, lesson.current_topic, lesson.phases]);

  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(''), 3800);
    return () => window.clearTimeout(timer);
  }, [banner]);

  const restartLesson = async () => {
    if (!sessionId || isVoiceActive || isLoading) return;
    const current = lesson.course?.current_id;
    if (!await confirm({ title: 'Restart this lesson?', body: 'It starts again from the beginning. Lessons you have already completed stay completed.', action: 'Restart lesson' })) return;
    try {
      await api.clearSession(sessionId);
      lastStage.current = 'INIT';
      await loadHistory(sessionId);
      await openLesson(sessionId, current ? { lesson_id: current } : { restart: true });
    } catch (err) {
      console.error('Restart lesson error:', err);
      setInitError(true);
    }
  };

  const pickLesson = async (picked: CourseLesson) => {
    if (!sessionId || isVoiceActive || isLoading) return;
    const current = lesson.course?.lessons.find((l) => l.id === lesson.course?.current_id);
    if (current && current.id !== picked.id && current.status !== 'completed' && (current.percent ?? 0) > 0) {
      const ok = await confirm({
        title: `Switch to lesson ${picked.position}?`,
        body: `You’re ${current.percent}% through “${current.title}”. If you leave it now, it starts from the beginning when you come back.`,
        action: 'Switch lesson',
      });
      if (!ok) return;
    }
    lastStage.current = 'INIT';
    await openLesson(sessionId, { lesson_id: picked.id });
  };

  const revealed = useMemo(() => {
    const m = messages[messages.length - 1];
    if (!isVoiceActive || !m || m.role !== 'assistant' || !m.plain || progress >= 1) return messages;
    const end = m.content.indexOf(' ', Math.floor(m.content.length * progress));
    const visible = end < 0 ? m.content : m.content.slice(0, end);
    return [...messages.slice(0, -1), { ...m, content: visible }];
  }, [messages, isVoiceActive, progress]);
  const tutorTurns = useMemo(() => toTutorTurns(revealed), [revealed]);
  const studentTurns = messages.filter((m) => m.role === 'user');
  const last = messages[messages.length - 1];
  const voiceStreaming = last?.role === "assistant" && (last.id.startsWith("voice-assistant-") || (isVoiceActive && !!last.plain && progress < 1));
  const streaming = isLoading || !!voiceStreaming;
  const thinking = (isLoading && last?.role === 'assistant' && !last.content) || (isVoiceActive && !!statusMessage);

  const orbMode = voice.status === 'listening' ? 'live' : voice.status === 'connecting' ? 'connecting' : 'idle';
  const statusLine =
    voice.status === 'connecting' ? 'Connecting…'
      : voice.status === 'listening' ? (speaker === 'tutor' ? 'Tutor is speaking' : speaker === 'you' ? 'Listening to you' : 'Listening — go ahead')
        : 'Voice lesson is off';

  const canPause = !!sessionId && !isLoading && !lesson.paused && !lesson.complete && lesson.lesson_stage !== 'INIT';

  const latestStudent = studentTurns[studentTurns.length - 1];
  const earlier = studentTurns.slice(0, -1).reverse();

  if (tutorMissing) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center bg-paper px-6 text-center">
        <p className="font-serif text-2xl font-semibold text-ink-900">That tutor isn’t available</p>
        <p className="mt-2 max-w-sm text-ink-600">It may have been deleted.</p>
        <Link to="/learn" className="btn btn-primary mt-6">Choose a tutor</Link>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-paper">
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-ink-200 bg-surface px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3 lg:gap-5">
          <Logo compact />
          <p className="hidden max-w-[14rem] truncate text-sm font-semibold text-ink-900 xl:block" title={tutor?.subject}>{tutor?.subject || tutor?.name}</p>
          <CourseProgress course={lesson.course} onPick={(l) => void pickLesson(l)} locked={isVoiceActive ? 'End the voice lesson to switch.' : isLoading ? 'Wait for your tutor to finish to switch.' : undefined} />
          <div className="hidden md:block">
            <LessonProgress lesson={lesson} busy={isLoading || isVoiceActive} onNewTopic={() => void startNewTopic()} />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button onClick={() => void ask(BREAK)} disabled={!canPause} className="btn btn-ghost hidden px-3 py-2 text-xs lg:inline-flex" title="Pause the lesson; say “I’m back” when you want to continue">
            <Coffee className="h-3.5 w-3.5" /> Take a break
          </button>
          <LessonMenu
            tutorId={tutorId} canPause={canPause} canRestart={!!sessionId && !isVoiceActive && !isLoading}
            onBreak={() => void ask(BREAK)} onEnd={() => void ask('I want to end the lesson')} onRestart={() => void restartLesson()}
          />
        </div>
      </header>
      <div className="border-b border-ink-200 bg-surface px-4 py-1.5 md:hidden"><LessonProgress lesson={lesson} busy={isLoading || isVoiceActive} onNewTopic={() => void startNewTopic()} /></div>

      <LessonNotice
        tutorId={tutorId} lesson={lesson} busy={streaming} unreachable={initError} limit={limit} failure={failure?.message ?? ''}
        onReconnect={() => void initSession()} onRetry={retry} onAsk={(t) => void ask(t)}
        onNext={(l) => void (isVoiceActive ? ask('Yes, let’s start the next lesson') : pickLesson(l))}
      />
      {confirmDialog}

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-1">
        {/* Board (tutor) */}
        <div className="relative min-h-0">
          {banner && (
            <div key={banner} role="status" className="anim-rise pointer-events-none absolute left-1/2 top-6 z-20 max-w-[calc(100%-3rem)] -translate-x-1/2 truncate rounded-full border border-white/20 bg-board-950/90 px-4 py-1.5 text-xs font-medium text-mark-300 shadow-lg sm:top-9">
              {banner}
            </div>
          )}
          {booting ? <div className="skeleton h-full" aria-hidden="true" /> : (
            <SlideDeck
              turns={tutorTurns}
              streaming={streaming}
              thinking={thinking}
              thinkingLabel={statusMessage || undefined}
              followLive={isVoiceActive}
              speaking={isVoiceActive && progress < 1}
              cueState={voice.getCueState}
              starters={NO_STARTERS}
              checkpoint={(!lesson.unopened && lesson.awaiting_confirmation) || undefined}
              disabled={!sessionId || booting || !!limit || (isVoiceActive && voice.status !== 'listening')}
              onAsk={(t) => void ask(t)}
              onFeedback={(id, rating, comment) => void handleFeedback(id, rating, comment)}
            />
          )}
        </div>

        {/* Student panel */}
        <aside className="flex min-h-0 flex-col border-t border-ink-200 bg-surface lg:border-l lg:border-t-0" aria-label="Your voice">
          <div className="grid grid-cols-[6rem_1fr] items-center gap-4 p-4 short:grid-cols-[3.5rem_1fr] short:gap-3 short:px-3 short:py-2 lg:flex lg:flex-col lg:gap-0 lg:px-6 lg:pb-2 lg:pt-8">
            <VoiceOrb levelsRef={voice.levelsRef} mode={orbMode} className="aspect-square w-24 short:w-14 lg:w-64" />
            <div className="min-w-0 lg:mt-4 lg:w-full lg:text-center">
              <p className="text-sm font-semibold text-ink-900" role="status" aria-live="polite">{statusLine}</p>
              <div className="mt-2 short:mt-1 short:flex short:gap-2 lg:mt-3">
                {voice.status === 'listening' && speaker === 'tutor' && (
                  <button onClick={voice.interrupt} className="btn btn-ghost mb-2 px-4 py-2 text-sm short:mb-0 short:px-3 short:py-1 lg:w-full" title="Stop the tutor and speak">
                    Interrupt
                  </button>
                )}
                {voice.status === 'listening' || voice.status === 'connecting' ? (
                  <button onClick={voice.stop} disabled={voice.status === 'connecting'} className="btn btn-danger px-4 py-2 text-sm short:px-3 short:py-1 lg:w-full">
                    {voice.status === 'connecting' ? <Loader2 className="h-4 w-4 animate-spin" /> : <MicOff className="h-4 w-4" />} End voice lesson
                  </button>
                ) : (
                  <button onClick={voice.start} disabled={!sessionId || booting || isLoading || !!limit} className="btn btn-primary px-4 py-2 text-sm short:px-3 short:py-1 lg:w-full">
                    <Mic className="h-4 w-4" /> Start voice lesson
                  </button>
                )}
              </div>
              <div className="mt-3 short:mt-1.5 lg:mt-4" role="radiogroup" aria-label="Tutor speaking pace">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400 short:hidden lg:text-center">Voice pace</p>
                <div className="inline-flex overflow-hidden rounded-lg border border-ink-300 lg:flex">
                  {([['normal', 'Normal'], ['relaxed', 'Relaxed'], ['slow', 'Slow']] as const).map(([id, label]) => (
                    <button
                      key={id}
                      role="radio"
                      aria-checked={pace === id}
                      onClick={() => setPaceState(id)}
                      className={`flex-1 px-3 py-1.5 text-xs font-medium short:py-1 transition-colors ${pace === id ? 'bg-board-800 text-[#f5efe4]' : 'bg-white text-ink-600 hover:bg-ink-100'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {voice.status === 'error' && voice.error && (
                <p role="alert" className="mt-2 flex items-start gap-1.5 text-left text-xs text-clay-700"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {voice.error}</p>
              )}
            </div>
          </div>

          {/* What the student said */}
          <div className="scroll-soft hidden min-h-0 flex-1 overflow-y-auto border-t border-ink-100 px-6 py-4 lg:block">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">You said</p>
            {latestStudent ? (
              <p key={latestStudent.id} className="anim-fade-in border-l-2 border-clay-500 pl-3 font-serif text-lg leading-snug text-ink-900">{latestStudent.content}</p>
            ) : (
              <p className="text-sm text-ink-400">Your words appear here as you speak or type.</p>
            )}
            {earlier.length > 0 && (
              <ul className="mt-5 space-y-2 border-t border-ink-100 pt-3">
                {earlier.slice(0, 8).map((m) => (
                  <li key={m.id} className="line-clamp-2 text-xs text-ink-500">{m.content}</li>
                ))}
              </ul>
            )}
          </div>
          {/* Compact transcript for phones */}
          <p className="line-clamp-2 border-t border-ink-100 px-4 py-2 text-sm text-ink-700 short:line-clamp-1 short:py-1 lg:hidden">
            {latestStudent ? <><span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-clay-500">You</span>{latestStudent.content}</> : <span className="text-ink-400">Your words appear here as you speak or type.</span>}
          </p>

          {/* Type instead */}
          <form onSubmit={(e) => { e.preventDefault(); void ask(); }} className="flex items-center gap-2 border-t border-ink-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] short:py-2 lg:p-4">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={4000}
              disabled={!!limit}
              aria-label="Type a question"
              placeholder={limit ? 'Your allowance starts again at midnight UTC' : isVoiceActive ? 'Or type to your tutor…' : 'Or type a question…'}
              className="min-w-0 flex-1 rounded-lg border border-ink-300 bg-white px-3 py-2.5 text-sm placeholder-ink-400 focus:border-board-500 focus:outline-none focus:ring-2 focus:ring-board-500/20"
            />
            <button type="submit" disabled={!input.trim() || booting || isLoading} className="btn btn-primary px-3 py-2.5" aria-label="Send">
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
};

export default LessonPage;
