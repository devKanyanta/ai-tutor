import { LogOut, UserRound } from 'lucide-react';
import { Link } from '../../router';
import { useAuth } from './AuthContext';

const ITEM = 'flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900';

export const UserMenu: React.FC = () => {
  const { user, signOut } = useAuth();
  if (!user) return null;
  return (
    <nav aria-label="Account" className="flex min-w-0 items-center gap-1">
      <Link to="/account" className={`${ITEM} min-w-0`} title={`Signed in as ${user.email}`}>
        <UserRound className="h-4 w-4 shrink-0" /> <span className="max-w-[10rem] truncate">{user.name}</span>
      </Link>
      <button onClick={() => void signOut()} className={ITEM} aria-label="Sign out" title="Sign out">
        <LogOut className="h-4 w-4 shrink-0" /> <span className="hidden sm:inline">Sign out</span>
      </button>
    </nav>
  );
};
