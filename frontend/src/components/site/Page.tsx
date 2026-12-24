import { SiteFooter, SiteHeader } from './SiteChrome';

/** Frame for the plain public pages. */
export const Page: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex min-h-dvh flex-col bg-paper text-ink-900">
    <a href="#main" className="skip-link">Skip to content</a>
    <SiteHeader />
    <main id="main" className="flex-1 px-5 py-14 sm:px-8 sm:py-20">{children}</main>
    <SiteFooter />
  </div>
);
