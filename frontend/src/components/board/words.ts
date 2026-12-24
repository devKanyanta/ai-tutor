import { stripMarkers } from '../viz/validate';

/** The tutor's words, split into paragraphs that remember where they sat in the reply. */
export interface Segment { text: string; start: number; end: number }

/** Paragraphs of a markdown reply. Code fences and display maths stay whole. */
export function toSegments(content: string): Segment[] {
  const out: Segment[] = [];
  let start = -1, end = 0, offset = 0, fenced = false, maths = false;
  const flush = () => {
    if (start >= 0) {
      const text = stripMarkers(content.slice(start, end));
      if (text) out.push({ text, start, end });
    }
    start = -1;
  };
  for (const line of content.split('\n')) {
    if (line.trim().startsWith('```')) fenced = !fenced;
    if (!fenced && (line.match(/\$\$/g) ?? []).length % 2 === 1) maths = !maths;
    if (!line.trim() && !fenced && !maths) flush();
    else {
      if (start < 0) start = offset;
      end = offset + line.length;
    }
    offset += line.length + 1;
  }
  flush();
  return out;
}

/** Spoken transcripts have no paragraphs, so group them a couple of sentences at a time. */
export function toSpokenSegments(content: string): Segment[] {
  const out: Segment[] = [];
  const sentence = /[^.!?]+(?:[.!?]+["”’)]*\s*|$)/g;
  for (const match of content.matchAll(sentence)) {
    const start = match.index, end = start + match[0].length;
    const prev = out[out.length - 1];
    if (prev && end - prev.start <= 220) { prev.text = content.slice(prev.start, end).trim(); prev.end = end; }
    else if (match[0].trim()) out.push({ text: match[0].trim(), start, end });
  }
  return out;
}

/** The segment an item belongs to: board items come right before the words that explain them. */
export function segmentAt(segments: Segment[], at: number): number {
  const i = segments.findIndex((s) => s.end > at);
  return i < 0 ? segments.length - 1 : i;
}
