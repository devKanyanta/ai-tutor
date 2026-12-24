import { useEffect, useRef, useState } from 'react';
import { FileUp, Loader2, X } from 'lucide-react';
import { api, messageOf } from '../../services/api';
import type { TrialStatus } from '../../types';
import { ErrorNote, TextField } from '../ui/Fields';
import { ACCEPT } from '../ui/fileTypes';

/** What to say while the file is being read. Scans and photos take longest, because each page is transcribed. */
const STAGES: [number, string][] = [[0, 'Reading your file…'], [8, 'Planning the lessons…'], [25, 'Still working. Scanned pages take a minute or two…']];

const readable = (file: File) => ACCEPT.split(',').some((ext) => file.name.toLowerCase().endsWith(ext));

/** Make your own tutor from ONE course file. Different subjects get different tutors so material never mixes. */
export const CreateTutor: React.FC<{ trial: TrialStatus | null; onCreated: (tutorId: string) => void; onCancel: () => void }> = ({ trial, onCreated, onCancel }) => {
  const [subject, setSubject] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(STAGES[0][1]);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const maxMb = trial?.limits.max_upload_mb ?? 5;
  const problem = !file ? ''
    : file.size > maxMb * 1024 * 1024 ? `That file is over the ${maxMb} MB trial limit. Try one chapter at a time.`
      : !readable(file) ? 'That file type isn’t supported. Use PDF, Word (.docx), TXT, Markdown, CSV or a photo.' : '';

  useEffect(() => {
    if (!busy) return;
    const timers = STAGES.map(([seconds, text]) => window.setTimeout(() => setStage(text), seconds * 1000));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [busy]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || problem || busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await api.createTrialTutor(subject.trim(), file);
      onCreated(created.id);
    } catch (err) {
      setError(messageOf(err, 'Could not create your tutor.'));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="card anim-rise mt-8 max-w-xl p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl text-ink-900">Create your Socratic tutor</h2>
          <p className="mt-1 text-sm text-ink-600">
            Upload <strong>one</strong> course file. Your tutor teaches only from it, one lesson at a time. For another subject, make another tutor.
          </p>
        </div>
        <button type="button" onClick={onCancel} disabled={busy} className="rounded-md p-1.5 text-ink-500 hover:bg-ink-100" aria-label="Cancel"><X className="h-4 w-4" /></button>
      </div>

      <TextField label="Subject" value={subject} onChange={setSubject} required maxLength={120} placeholder="e.g. Cell biology" disabled={busy} />

      <p className="mb-1.5 mt-4 text-sm font-semibold text-ink-800" id="material-label">Course material</p>
      <input ref={input} type="file" accept={ACCEPT} disabled={busy} className="peer sr-only" id="trial-file" aria-labelledby="material-label" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <label
        htmlFor="trial-file"
        onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy && e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]); }}
        className={`flex items-center gap-3 rounded-lg border border-dashed px-4 py-5 text-sm text-ink-700 peer-focus-visible:outline-2 peer-focus-visible:outline-board-500 ${busy ? '' : 'cursor-pointer hover:border-board-600'} ${dragging ? 'border-board-600 bg-board-50' : 'border-ink-300 bg-ink-50'}`}
      >
        <FileUp className="h-5 w-5 shrink-0 text-board-600" />
        <span className="min-w-0 truncate">{file ? file.name : 'Choose a file or drop it here'}</span>
      </label>
      <p className={`mt-1.5 text-xs ${problem ? 'text-clay-700' : 'text-ink-500'}`} role={problem ? 'alert' : undefined}>
        {problem || `PDF, Word, TXT, Markdown, CSV or a photo of a page, up to ${maxMb} MB. Scanned PDFs work too.`}
      </p>

      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!subject.trim() || !file || !!problem || busy} className="btn btn-primary">
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Building your tutor</> : 'Create tutor'}
        </button>
        {busy ? <p role="status" className="text-sm text-ink-600">{stage}</p> : <button type="button" onClick={onCancel} className="btn btn-ghost">Cancel</button>}
      </div>
    </form>
  );
};
