import { Link } from '../router';

/** The Socratic logo. `compact` shrinks to the symbol where there is little room, as in a lesson. */
export const Logo: React.FC<{ compact?: boolean }> = ({ compact }) => (
  <Link to="/" className="inline-flex shrink-0 items-center" aria-label="Socratic home">
    {compact && <img src="/brand/icon.png" alt="" className="h-8 w-8 2xl:hidden" />}
    <img src="/brand/lockup.png" alt="Socratic" width={126} height={36} className={`h-9 w-auto ${compact ? 'hidden 2xl:block' : ''}`} />
  </Link>
);
