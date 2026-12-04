import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { PasswordChangeProvider } from '../auth/PasswordChange';
import { useServiceDown } from '../status/ServiceStatusContext';
import { ConfirmDialog } from './ConfirmDialog';
import { ServiceStatusNotice } from './ServiceStatusNotice';

/** The frame around every page: header and navigation. */
export function Layout() {
  const { user, sessionKnown, logout } = useAuth();
  const servicesDown = useServiceDown();
  // A page loaded during an outage cannot tell who is signed in. Until it can, it offers
  // neither "Log out" nor "Log in": either one would be a guess.
  const sessionPending = !user && !sessionKnown && servicesDown;
  const navigate = useNavigate();
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  /** Leaves whatever page is open for the home page, then asks. Nothing is sent yet. */
  function onLogoutClick() {
    navigate('/');
    setConfirmingLogout(true);
  }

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
                <button
                  type="button"
                  className="btn-link"
                  onClick={onLogoutClick}
                  disabled={servicesDown}
                >
                  Log out
                </button>
              </>
            ) : sessionPending ? null : (
              <>
                <NavLink to="/login">Log in</NavLink>
                <NavLink to="/register">Register</NavLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <ServiceStatusNotice />
      <main id="main" className="container">
        {/* Above the pages, because it asks its question after the form's page is left. */}
        <PasswordChangeProvider>
          <Outlet />
        </PasswordChangeProvider>
      </main>
      {/* An outage that starts while the question is open withdraws it: logging out cannot work. */}
      {confirmingLogout && !servicesDown && (
        <ConfirmDialog
          title="Log out?"
          confirmLabel="Log out"
          cancelLabel="Cancel"
          busy={loggingOut}
          onConfirm={() => void onConfirmLogout()}
          onCancel={() => setConfirmingLogout(false)}
        />
      )}
    </div>
  );
}
