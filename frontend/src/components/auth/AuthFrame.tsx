import { Logo } from '../Logo';

/** The centred card used by sign-in, sign-up and the password pages. */
export const AuthFrame: React.FC<{ title: string; intro: string; children: React.ReactNode }> = ({ title, intro, children }) => (
  <div className="flex min-h-dvh flex-col bg-paper">
    <header className="border-b border-ink-200 bg-surface">
      <div className="mx-auto flex h-14 max-w-5xl items-center px-4 sm:px-8"><Logo /></div>
    </header>
    <main className="flex flex-1 items-start justify-center px-4 py-12 sm:items-center">
      <div className="card anim-rise w-full max-w-sm p-7">
        <h1 className="text-2xl text-ink-900">{title}</h1>
        <p className="mb-5 mt-1 text-sm text-ink-500">{intro}</p>
        {children}
      </div>
    </main>
  </div>
);
