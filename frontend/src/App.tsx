import { lazy, Suspense } from 'react';
import { Link, useQueryParam, useRoute, useRouteTitle, type Route } from './router';
import { Landing } from './components/site/Landing';
import { AuthPage } from './components/auth/AuthPage';
import { ForgotPage, ResetPage } from './components/auth/PasswordPages';
import { useAuth } from './components/auth/AuthContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

// The landing page and sign-in load at once; everything else is fetched when it is first opened.
const Contact = lazy(() => import('./components/site/Contact'));
const Privacy = lazy(() => import('./components/site/Legal').then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import('./components/site/Legal').then((m) => ({ default: m.Terms })));
const NotFound = lazy(() => import('./components/site/NotFound'));
const Studio = lazy(() => import('./components/admin/Studio'));
const TutorPicker = lazy(() => import('./components/tutors/TutorPicker'));
const LessonPage = lazy(() => import('./components/lesson/LessonPage'));
const NotesPage = lazy(() => import('./components/notes/NotesPage'));
const AccountPage = lazy(() => import('./components/account/AccountPage'));

const Blank: React.FC = () => <div className="min-h-dvh bg-paper" aria-hidden="true" />;

/** Student pages need an account: sign in first, then carry on to the page that was asked for. */
const SignedIn: React.FC<{ children: (userId: string) => React.ReactNode }> = ({ children }) => {
  const { user, unreachable, retry } = useAuth();
  if (unreachable) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 text-center">
        <h1 className="text-2xl text-ink-900">We can’t reach Socratic</h1>
        <p className="mt-2 max-w-sm text-ink-600">Check your connection and try again. You’re still signed in and your progress is saved.</p>
        <div className="mt-6 flex gap-3">
          <button onClick={retry} className="btn btn-primary">Try again</button>
          <Link to="/" className="btn btn-ghost">Home</Link>
        </div>
      </main>
    );
  }
  if (user === undefined) return <Blank />;
  if (user === null) return <AuthPage />;
  return children(user.id);
};

const Learn: React.FC = () => {
  const tutorId = useQueryParam('tutor');
  return <SignedIn>{(userId) => (tutorId ? <LessonPage key={`${userId}:${tutorId}`} tutorId={tutorId} /> : <TutorPicker />)}</SignedIn>;
};

const VIEWS: Record<Route, () => React.ReactNode> = {
  '/': () => <Landing />,
  '/learn': () => <Learn />,
  '/notes': () => <SignedIn>{(userId) => <NotesPage key={userId} />}</SignedIn>,
  '/account': () => <SignedIn>{(userId) => <AccountPage key={userId} />}</SignedIn>,
  '/forgot': () => <ForgotPage />,
  '/reset': () => <ResetPage />,
  '/studio': () => <Studio />,
  '/contact': () => <Contact />,
  '/privacy': () => <Privacy />,
  '/terms': () => <Terms />,
};

export function App() {
  const route = useRoute();
  useRouteTitle(route);
  return (
    <ErrorBoundary key={route}>
      <Suspense fallback={<Blank />}>
        <div className="anim-fade-in">{route ? VIEWS[route]() : <NotFound />}</div>
      </Suspense>
    </ErrorBoundary>
  );
}

export default App;
