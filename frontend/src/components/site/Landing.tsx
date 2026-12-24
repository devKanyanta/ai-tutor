import { useState } from 'react';
import { ArrowRight, Mic, BookOpenCheck, BookOpenText, Presentation, ShieldCheck, FileUp, Plus, Minus } from 'lucide-react';
import { Link } from '../../router';
import { SiteHeader, SiteFooter } from './SiteChrome';
import { DemoLesson } from './DemoLesson';
import { useReveal } from './useReveal';

const FAQ = [
  ['Will it just give students the answers?', 'No. The tutor explains an idea in small steps, then asks the student to predict, explain or apply it. If a student says they are stuck, it teaches directly instead of quizzing them.'],
  ['Is it really free?', 'During the trial, yes. It has daily limits on tutor replies and voice time, and a small cap on tutors and file size. We are still building Socratic: the final version will be released later, and everyone who tried it will be told by email.'],
  ['Where do the answers come from?', 'Only from the document you upload. Every explanation shows the file and section it was drawn from. If a question is outside your materials, the tutor says so and steers back to the course.'],
  ['What can I upload?', 'One file per tutor: PDF (scans too), Word (.docx), plain text, Markdown, CSV, or a clear photo of a page. A tutor teaches a single course, so a Chemistry tutor never answers from your History notes. Want another subject? Make another tutor.'],
  ['Do I need an account?', 'Yes, a free one, so your tutors, notes and progress are saved and follow you across devices. Email addresses, phone numbers and ID-style numbers are removed from chats before saving, and you can download or delete everything from your account page.'],
  ['Can I revise from it later?', 'Yes. Every lesson collects its key ideas, practice tasks and boards into study notes that you can read, print or save as a PDF.'],
  ['How does the voice lesson work?', 'Press start and talk. The tutor answers out loud, writes and draws on the board as it speaks, and you can interrupt at any time. It needs a microphone. You can always type instead.'],
];

const Section: React.FC<{ id?: string; className?: string; children: React.ReactNode }> = ({ id, className = '', children }) => (
  <section id={id} className={`scroll-mt-20 px-5 py-20 sm:px-8 sm:py-28 ${className}`}>
    <div className="mx-auto max-w-6xl">{children}</div>
  </section>
);

export const Landing: React.FC = () => {
  useReveal();
  const [open, setOpen] = useState<number | null>(0);

  return (
    <div className="bg-paper text-ink-900">
      <a href="#top" className="skip-link">Skip to content</a>

      <SiteHeader />

      <main id="top">
        {/* Hero */}
        <section className="px-5 pb-20 pt-14 sm:px-8 sm:pb-28 sm:pt-20">
          <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-[1fr_1.05fr]">
            <div>
              <p className="anim-fade-up mb-5 text-sm font-semibold text-board-600">A study tutor for your own course</p>
              <h1 className="anim-fade-up text-[2.6rem] font-semibold leading-[1.05] text-ink-900 sm:text-6xl" style={{ animationDelay: '60ms' }}>
                Learn from your course, one idea at a time.
              </h1>
              <p className="anim-fade-up mt-6 max-w-lg text-lg leading-relaxed text-ink-600" style={{ animationDelay: '140ms' }}>
                Upload your course notes and Socratic teaches them to you, out loud or in writing. It draws on a board while it explains, and asks you questions as it goes.
              </p>
              <div className="anim-fade-up mt-9 flex flex-wrap items-center gap-3" style={{ animationDelay: '220ms' }}>
                <Link to="/learn" className="btn btn-primary px-6 py-3.5 text-base">Try it free <ArrowRight className="h-4 w-4" /></Link>
              </div>
              <p className="anim-fade-up mt-5 max-w-md text-sm text-ink-500" style={{ animationDelay: '300ms' }}>
                Free trial with daily limits. We’re still building it; the full version is coming and we’ll email you when it’s out.
              </p>
            </div>
            <div className="anim-fade-up" style={{ animationDelay: '200ms' }}><DemoLesson /></div>
          </div>
        </section>

        {/* Principles */}
        <section className="border-y border-ink-200 bg-surface px-5 py-16 sm:px-8">
          <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-3">
            {[
              [BookOpenCheck, 'Grounded in your materials', 'Answers come from the files you upload, with the source shown. Off-topic questions are politely steered back to the course.'],
              [Presentation, 'Draws while it explains', 'The tutor writes, sketches diagrams, plots graphs and works through maths on a board, stroke by stroke, then asks you a question.'],
              [Mic, 'Speak or type', 'Have a real spoken lesson and interrupt whenever you like, or type when you can’t talk. Both follow the same lesson and save your place.'],
            ].map(([Icon, title, text], i) => {
              const I = Icon as typeof Mic;
              return (
                <div key={title as string} className="reveal" style={{ ['--d' as string]: `${i * 90}ms` }}>
                  <I className="mb-4 h-6 w-6 text-board-600" strokeWidth={1.75} />
                  <h3 className="text-xl text-ink-900">{title as string}</h3>
                  <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-600">{text as string}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* How it works */}
        <Section id="how">
          <div className="reveal max-w-2xl">
            <p className="mb-3 text-sm font-semibold text-board-600">How a lesson runs</p>
            <h2 className="text-4xl text-ink-900 sm:text-5xl">A short path from question to understanding.</h2>
          </div>
          <ol className="mt-14 grid gap-px overflow-hidden rounded-xl border border-ink-200 bg-ink-200 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['01', 'Warm-up', 'The tutor opens with a real situation or a question to get you thinking, and outlines what you will cover.'],
              ['02', 'Learn', 'One idea at a time, explained in plain language and drawn on the board, with examples from your own material.'],
              ['03', 'Practice', 'You get one small problem or scenario to work through and receive specific feedback.'],
              ['04', 'Recap', 'The main points once more, then on to the next lesson. Everything is saved in your study notes.'],
            ].map(([n, t, d], i) => (
              <li key={n} className="reveal bg-surface p-7" style={{ ['--d' as string]: `${i * 80}ms` }}>
                <p className="font-serif text-3xl font-semibold text-board-400">{n}</p>
                <h3 className="mt-6 text-xl text-ink-900">{t}</h3>
                <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-600">{d}</p>
              </li>
            ))}
          </ol>
        </Section>

        {/* Free trial */}
        <Section id="trial" className="bg-board-900 text-[#f5efe4] on-dark">
          <div className="grid items-center gap-14 lg:grid-cols-2">
            <div className="reveal">
              <p className="mb-3 text-sm font-semibold text-mark-300">Free trial</p>
              <h2 className="text-4xl text-white sm:text-5xl">Your notes, your tutor.</h2>
              <p className="mt-5 max-w-md text-lg leading-relaxed text-[#c3cbdb]">
                Upload one course file and start learning it right away. No prompts to write, nothing to configure.
              </p>
              <ul className="mt-8 space-y-5">
                {[
                  [FileUp, 'One file per tutor', 'PDF, Word, text, or a photo of a page. Each tutor teaches a single course, so subjects never get mixed.'],
                  [ShieldCheck, 'Stays on topic', 'The tutor declines to go beyond your material and resists attempts to change its role.'],
                  [BookOpenText, 'Notes to revise from', 'Key ideas and boards from every lesson are kept for you, and your place is saved on every device.'],
                ].map(([Icon, t, d]) => {
                  const I = Icon as typeof FileUp;
                  return (
                    <li key={t as string} className="flex gap-4">
                      <I className="mt-0.5 h-5 w-5 shrink-0 text-mark-300" strokeWidth={1.75} />
                      <p className="text-[0.95rem] leading-relaxed text-[#c3cbdb]"><span className="font-semibold text-white">{t as string}. </span>{d as string}</p>
                    </li>
                  );
                })}
              </ul>
              <Link to="/learn" className="btn mt-10 bg-[#f5efe4] px-6 py-3 text-board-900 hover:bg-white">Create my tutor <ArrowRight className="h-4 w-4" /></Link>
            </div>

            <div className="reveal rounded-xl border border-white/15 bg-board-950/60 p-5" style={{ ['--d' as string]: '120ms' }} role="img" aria-label="Example tutors, each with a single course file">
              <p className="mb-4 text-xs uppercase tracking-[0.14em] text-[#c3cbdb]">Example tutors</p>
              {[
                ['Biology 101 – Lecture notes.pdf', 'PDF', 'Ready'],
                ['Intro to Economics.docx', 'DOCX', 'Ready'],
                ['Spanish vocabulary.csv', 'CSV', 'Reading'],
              ].map(([name, type, status]) => (
                <div key={name} className="flex items-center gap-3 border-t border-white/10 py-3 first:border-t-0">
                  <span className="w-11 rounded bg-white/10 py-1 text-center text-[10px] font-semibold tracking-wider text-[#d5dbe7]">{type}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-white">{name}</span>
                  <span className={`text-xs font-medium ${status === 'Ready' ? 'text-board-300' : 'text-mark-300'}`}>{status}</span>
                </div>
              ))}
            </div>
          </div>
        </Section>

        {/* FAQ */}
        <Section id="faq">
          <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
            <div className="reveal">
              <p className="mb-3 text-sm font-semibold text-board-600">Questions</p>
              <h2 className="text-4xl text-ink-900 sm:text-5xl">Good things to know.</h2>
            </div>
            <div className="reveal divide-y divide-ink-200 border-y border-ink-200">
              {FAQ.map(([q, a], i) => (
                <div key={q}>
                  <h3 >
                    <button
                      onClick={() => setOpen(open === i ? null : i)}
                      aria-expanded={open === i}
                      aria-controls={`faq-${i}`}
                      className="flex w-full items-center justify-between gap-6 py-5 text-left text-base font-semibold text-ink-900 hover:text-board-600"
                    >
                      {q}
                      {open === i ? <Minus className="h-4 w-4 shrink-0" /> : <Plus className="h-4 w-4 shrink-0" />}
                    </button>
                  </h3>
                  <div id={`faq-${i}`} role="region" className={`grid transition-all duration-300 ease-out ${open === i ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                    <div className="overflow-hidden"><p className="pb-5 pr-8 leading-relaxed text-ink-600">{a}</p></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Section>

        {/* CTA */}
        <section className="px-5 pb-24 sm:px-8">
          <div className="reveal mx-auto max-w-6xl rounded-2xl bg-board-800 px-8 py-14 text-center on-dark sm:py-20">
            <h2 className="mx-auto max-w-2xl text-3xl text-white sm:text-5xl">Ready to learn it properly?</h2>
            <p className="mx-auto mt-4 max-w-lg text-[#c3cbdb]">Try it free with your own notes. It takes a minute to set up.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link to="/learn" className="btn bg-[#f5efe4] px-6 py-3.5 text-base text-board-900 hover:bg-white">Try it free <ArrowRight className="h-4 w-4" /></Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
};
