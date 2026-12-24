import { useEffect, useLayoutEffect, useState } from 'react';

/** Every page of the app and its browser-tab title. */
export const PAGES = {
  '/': 'Socratic: a tutor that teaches from your course',
  '/learn': 'Your tutors',
  '/notes': 'Study notes',
  '/account': 'Your account',
  '/forgot': 'Forgotten password',
  '/reset': 'Choose a new password',
  '/studio': 'Instructor studio',
  '/contact': 'Contact',
  '/privacy': 'Privacy',
  '/terms': 'Terms of use',
} as const;

export type Route = keyof typeof PAGES;

/** The page for the current address, or null when there is none (a "not found" page). */
const currentRoute = (): Route | null => {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  return path in PAGES ? (path as Route) : null;
};

const currentUrl = () => window.location.pathname + window.location.search;

/** A route, optionally with a query string such as "/learn?tutor=abc". */
export type Destination = Route | `${Route}?${string}` | `${Route}#${string}`;

export function navigate(to: Destination) {
  if (to === currentUrl()) return;
  window.history.pushState({}, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0 });
}

export function useRoute(): Route | null {
  const [route, setRoute] = useState<Route | null>(currentRoute);
  useEffect(() => {
    const onPop = () => setRoute(currentRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return route;
}

const tabTitle = (title: string) => (title.includes('Socratic') ? title : `${title} · Socratic`);

/** Names the browser tab. Pages that know something better than their route's title pass it here. */
export function useTitle(title: string | undefined) {
  useEffect(() => {
    if (title) document.title = tabTitle(title);
  }, [title]);
}

/** The route's own title. Set before the page's effects run, so a page that calls useTitle has the last word. */
export function useRouteTitle(route: Route | null) {
  useLayoutEffect(() => { document.title = tabTitle(route ? PAGES[route] : 'Page not found'); }, [route]);
}

/** One query-string parameter of the current URL, kept in sync with navigation. */
export function useQueryParam(name: string): string {
  const read = () => new URLSearchParams(window.location.search).get(name) ?? '';
  const [value, setValue] = useState(read);
  useEffect(() => {
    const onPop = () => setValue(read());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  return value;
}

/** A real <a> (open in new tab, copy link) that navigates without a page reload. */
export const Link: React.FC<React.AnchorHTMLAttributes<HTMLAnchorElement> & { to: Destination }> = ({ to, onClick, children, ...rest }) => (
  <a
    href={to}
    onClick={(e) => {
      onClick?.(e);
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || rest.target === '_blank') return;
      e.preventDefault();
      navigate(to);
    }}
    {...rest}
  >
    {children}
  </a>
);
