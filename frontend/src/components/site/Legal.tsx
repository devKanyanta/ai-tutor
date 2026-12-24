import { Link } from '../../router';
import { CONTACT } from './contact';
import { Page } from './Page';

const UPDATED = '24 December 2026';
const A = 'font-medium text-board-600 underline underline-offset-2 hover:text-board-800';

const Document: React.FC<{ title: string; intro: string; children: React.ReactNode }> = ({ title, intro, children }) => (
  <Page>
    <article className="mx-auto max-w-2xl leading-relaxed text-ink-700 [&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:text-ink-900 [&_li]:mt-2 [&_p+p]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:marker:text-ink-400">
      <h1 className="text-4xl text-ink-900 sm:text-5xl">{title}</h1>
      <p className="mt-4 text-lg text-ink-600">{intro}</p>
      <p className="mt-2 text-sm text-ink-500">Last updated {UPDATED}</p>
      {children}
    </article>
  </Page>
);

export const Privacy: React.FC = () => (
  <Document title="Privacy" intro="What Socratic keeps about you, why, who else sees it, and how to get it back or delete it.">
    <h2>What we keep</h2>
    <ul>
      <li><strong>Your account:</strong> name, email address and a scrambled (hashed) form of your password. We can’t read your password.</li>
      <li><strong>Your course files:</strong> the file you upload for each tutor and the text taken from it.</li>
      <li><strong>Your lessons:</strong> what you and the tutor said, what was drawn on the board, your progress, and your ratings and comments. Email addresses, phone numbers and ID-style numbers are removed from messages before they are saved.</li>
      <li><strong>Usage:</strong> how many tutor replies and voice minutes you use each day, for the trial limits.</li>
      <li><strong>Server logs:</strong> technical records of requests, including IP addresses, used to keep the service running and safe.</li>
    </ul>

    <h2>Voice lessons</h2>
    <p>Your microphone is on only while a voice lesson is running. Your speech is sent live to Google to be understood and answered. We save the written transcript with your lesson. We don’t save the recording.</p>

    <h2>Who else sees it</h2>
    <p>Socratic’s teaching is powered by Google’s Gemini service. To teach you, we send Google your course material, your messages and, in voice lessons, your speech. Google handles it under its own terms and, depending on the plan we use, may use it to improve its services. So please don’t upload anything confidential, or files with other people’s personal details.</p>
    <p>Tutors and lessons you create are visible to you. The people who run Socratic can see account details, usage and feedback, and can look at stored content when that is needed to fix a problem or handle abuse. We don’t sell your information and there is no advertising or tracking on this site.</p>

    <h2>On your device</h2>
    <p>We use your browser’s storage, not tracking cookies, to keep you signed in and to remember your voice pace.</p>

    <h2>How long we keep it</h2>
    <p>Until you delete it. Deleting a tutor removes its file, lessons and progress. Deleting your account removes everything linked to it. Copies may stay in backups and server logs for a short time after that.</p>

    <h2>Your choices</h2>
    <p>On <Link to="/account" className={A}>your account page</Link> you can correct your details, download your data and delete your account. For anything else about your information, write to <a href={`mailto:${CONTACT.email}`} className={A}>{CONTACT.email}</a>.</p>

    <h2>Children</h2>
    <p>If you are under 18, or under the age at which you can agree to this yourself where you live, ask a parent, guardian or teacher before you create an account.</p>

    <h2>Changes</h2>
    <p>If this policy changes, the new version and its date will be on this page.</p>
  </Document>
);

export const Terms: React.FC = () => (
  <Document title="Terms of use" intro="The short version: use Socratic to learn, only upload what you’re allowed to, and check anything important.">
    <h2>What Socratic is</h2>
    <p>Socratic is a study aid. It is in a free trial while we build the full version, so features, limits and availability can change, and the trial can end.</p>

    <h2>Your account</h2>
    <p>Give a real email address, keep your password to yourself, and use one account per person. You’re responsible for what happens on your account. If you think someone else is using it, change your password and tell us.</p>

    <h2>What you upload</h2>
    <p>Your files stay yours. You allow us to store and process them, including through Google’s Gemini service, for the sole purpose of teaching you. Only upload material you have the right to use this way, and nothing confidential or illegal.</p>

    <h2>Fair use</h2>
    <ul>
      <li>Don’t try to break, overload or get around the limits of the service.</li>
      <li>Don’t try to reach other people’s accounts, tutors or data.</li>
      <li>Don’t use it to harass anyone or to cheat where your school forbids this kind of help.</li>
    </ul>
    <p>We may suspend accounts that do.</p>

    <h2>It can be wrong</h2>
    <p>The tutor is an AI. It is told to teach only from your material, but it can still make mistakes, in words, in maths and in drawings. Check anything that matters against your course or a teacher. Socratic doesn’t replace teaching, and it isn’t professional advice.</p>

    <h2>Our responsibility</h2>
    <p>The trial is provided as it is, without guarantees that it will always be available or free of errors. As far as the law allows, we aren’t liable for losses that come from using it. Nothing here takes away rights you have by law.</p>

    <h2>Ending things</h2>
    <p>You can delete your account whenever you like from <Link to="/account" className={A}>your account page</Link>.</p>

    <h2>Contact</h2>
    <p>Questions about these terms or our <Link to="/privacy" className={A}>privacy policy</Link>? Write to <a href={`mailto:${CONTACT.email}`} className={A}>{CONTACT.email}</a>.</p>
  </Document>
);
