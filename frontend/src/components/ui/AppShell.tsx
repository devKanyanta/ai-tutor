import { WifiOff } from 'lucide-react';
import { Logo } from '../Logo';
import { UserMenu } from '../auth/UserMenu';

/** Header and page frame for the signed-in pages (everything except the lesson itself). */
export const AppShell: React.FC<{ children: React.ReactNode; width?: string }> = ({ children, width = 'max-w-5xl' }) => (
  <div className="min-h-dvh bg-paper">
    <a href="#main" className="skip-link">Skip to content</a>
    <header className="border-b border-ink-200 bg-surface print:hidden">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-8">
        <Logo />
        <UserMenu />
      </div>
    </header>
    <main id="main" className={`mx-auto ${width} px-4 py-10 sm:px-8 sm:py-14 print:max-w-none print:p-0`}>{children}</main>
  </div>
);

export const LoadError: React.FC<{ children: React.ReactNode; onRetry: () => void }> = ({ children, onRetry }) => (
  <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-mark-400/50 bg-mark-300/30 px-4 py-3 text-sm text-ink-800">
    <span className="flex items-center gap-2"><WifiOff className="h-4 w-4 shrink-0" /> {children}</span>
    <button onClick={onRetry} className="btn btn-ghost shrink-0 px-3 py-1.5 text-xs">Try again</button>
  </div>
);
