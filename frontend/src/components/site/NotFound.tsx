import { Link } from '../../router';
import { Page } from './Page';

export const NotFound: React.FC = () => (
  <Page>
    <div className="mx-auto max-w-lg text-center">
      <h1 className="text-4xl">This page doesn’t exist</h1>
      <p className="mt-4 text-lg text-ink-600">The address may be mistyped, or the page may have moved.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/learn" className="btn btn-primary">Go to your tutors</Link>
        <Link to="/" className="btn btn-ghost">Home</Link>
      </div>
    </div>
  </Page>
);

export default NotFound;
