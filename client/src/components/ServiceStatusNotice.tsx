import { useEffect, useState } from 'react';
import type { ServiceName } from '../api/health';
import { useServiceStatus } from '../status/ServiceStatusContext';
import { Modal } from './Modal';

/** What to call each service, and what its outage means for the visitor. */
const SERVICES: Record<ServiceName, { name: string; effect: string }> = {
  api: { name: 'API server', effect: 'nothing can be loaded or saved.' },
  database: { name: 'Database', effect: 'logging in, registering and saving changes do not work.' },
};

/**
 * Tells the visitor which back-end services are down. A modal dialog announces each outage;
 * once it is dismissed, a line under the header stays for as long as the outage lasts, so
 * the switched-off buttons are never a mystery. Renders nothing while everything is up.
 */
export function ServiceStatusNotice() {
  const { unavailable, check } = useServiceStatus();
  // The outages the visitor has already been told about and dismissed.
  const [acknowledged, setAcknowledged] = useState<ServiceName[]>([]);
  const [checking, setChecking] = useState(false);

  // Forget a dismissal once its service is back, so that its next outage is announced again.
  useEffect(() => {
    setAcknowledged((current) =>
      current.every((name) => unavailable.includes(name))
        ? current
        : current.filter((name) => unavailable.includes(name)),
    );
  }, [unavailable]);

  if (unavailable.length === 0) return null;

  // Open for any outage not yet dismissed, including one that starts during another.
  if (unavailable.every((name) => acknowledged.includes(name))) {
    return (
      <p className="service-banner" role="status">
        <span className="container">
          Unavailable: {unavailable.map((name) => SERVICES[name].name).join(', ')}. The buttons
          that need it are turned off.{' '}
          <button type="button" className="btn-link" onClick={() => setAcknowledged([])}>
            Details
          </button>
        </span>
      </p>
    );
  }

  async function checkNow() {
    setChecking(true);
    try {
      await check();
    } finally {
      setChecking(false);
    }
  }

  const dismiss = () => setAcknowledged(unavailable);
  const several = unavailable.length > 1;

  return (
    <Modal
      role="alertdialog"
      title={several ? 'Services unavailable' : 'Service unavailable'}
      onClose={dismiss}
      actions={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void checkNow()}
            disabled={checking}
          >
            {checking ? 'Checking…' : 'Check again'}
          </button>
          <button type="button" className="btn btn-primary" onClick={dismiss} data-autofocus>
            OK
          </button>
        </>
      }
    >
      <p>
        {several
          ? 'These parts of the system are not responding:'
          : 'This part of the system is not responding:'}
      </p>
      <ul className="service-list">
        {unavailable.map((name) => (
          <li key={name}>
            <strong>{SERVICES[name].name}</strong>
            {' — '}
            {SERVICES[name].effect}
          </li>
        ))}
      </ul>
      <p>
        The buttons that need it are turned off. This page keeps checking and turns them back on
        by itself.
      </p>
    </Modal>
  );
}
