import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export function HomePage() {
  const { user } = useAuth();

  return (
    <section className="hero">
      <h1>Welcome</h1>
      <p className="lead">
        {user
          ? `Welcome back, ${user.displayName}.`
          : 'A small starting point: accounts, sign-in and profiles.'}
      </p>
      <div className="actions">
        {user ? (
          <Link className="btn btn-primary" to="/profile">
            Go to your profile
          </Link>
        ) : (
          <>
            <Link className="btn btn-primary" to="/register">
              Create an account
            </Link>
            <Link className="btn btn-secondary" to="/login">
              I already have an account
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
