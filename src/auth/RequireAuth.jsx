import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './auth';

/* Wraps the private pages. Draws none of them until it is certain who is signed in. */
export default function RequireAuth() {
  const { loading, user, hadUser } = useAuth();
  const { pathname, search } = useLocation();

  if (loading)
    return (
      <p className="mx-auto mt-40 text-[15px] text-white" role="status">
        Loading…
      </p>
    );
  /* After signing in you return to the page you asked for. Not after a logout: the next person may be someone else. */
  if (!user) return <Navigate to="/signin" replace state={hadUser ? null : { from: pathname + search }} />;
  /* the key starts the pages afresh if another tab signs in as someone else */
  return <Outlet key={user.id} />;
}
