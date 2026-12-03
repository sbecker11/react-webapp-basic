import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from './ConfirmDialog';

/** The frame around every page: header and navigation. */
export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function onConfirmLogout() {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/');
    } finally {
      setLoggingOut(false);
      setConfirmingLogout(false);
    }
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand">
            React Webapp Basic
          </Link>
          <nav aria-label="Main" className="nav-links">
            <NavLink to="/" end>
              Home
            </NavLink>
            {user ? (
              <>
                <NavLink to="/profile">Profile</NavLink>
                <button type="button" className="btn-link" onClick={() => setConfirmingLogout(true)}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login">Log in</NavLink>
                <NavLink to="/register">Register</NavLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id="main" className="container">
        <Outlet />
      </main>
      {confirmingLogout && (
        <ConfirmDialog
          title="Log out?"
          confirmLabel="Log out"
          cancelLabel="Cancel"
          busy={loggingOut}
          onConfirm={() => void onConfirmLogout()}
          onCancel={() => setConfirmingLogout(false)}
        >
          You will need to log in again to see your profile.
        </ConfirmDialog>
      )}
    </div>
  );
}
