import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { alice, health, mockApi, renderApp } from './test/helpers';

/** A request that never got an answer, as when the server behind /api cannot be reached. */
const noAnswer = () => {
  throw new TypeError('Failed to fetch');
};
const serverError = { status: 500, body: { error: { code: 'internal_error' } } };
const signedIn = { status: 200, body: { user: alice } };

/** The outage dialog, once it is on screen. */
const findDialog = () => screen.findByRole('alertdialog');
/** The names of the services the dialog lists. */
const listedServices = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole('listitem')
    .map((item) => within(item).getByRole('strong').textContent);

/** Fills in the login form correctly, so that only an outage can keep its button off. */
async function fillInLogin() {
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: alice.email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct-horse-battery' } });
}

afterEach(() => vi.useRealTimers());

describe('when every service is up', () => {
  it('shows no dialog and leaves the buttons on', async () => {
    const fetchMock = mockApi();
    renderApp('/login');
    await fillInLogin();

    expect(await screen.findByRole('button', { name: 'Log in' })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.anything());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('the outage dialog', () => {
  it('names the database when the database is down', async () => {
    mockApi({ 'GET /api/health': health('database'), 'GET /api/me': serverError });
    renderApp('/login');

    const dialog = await findDialog();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('Service unavailable');
    expect(listedServices(dialog)).toEqual(['Database']);
  });

  it('names the API server when the health check gets no answer', async () => {
    mockApi({ 'GET /api/health': noAnswer, 'GET /api/me': noAnswer });
    renderApp('/login');

    expect(listedServices(await findDialog())).toEqual(['API server']);
  });

  it('names the API server when a proxy answers in its place', async () => {
    // What a proxy sends while the API is stopped: an error status with no report in it.
    const badGateway = { status: 502 };
    mockApi({ 'GET /api/health': badGateway, 'GET /api/me': badGateway });
    renderApp('/login');

    expect(listedServices(await findDialog())).toEqual(['API server']);
  });

  it('leaves a notice under the header once it is dismissed', async () => {
    mockApi({ 'GET /api/health': health('database'), 'GET /api/me': serverError });
    renderApp('/login');
    const user = userEvent.setup();

    await user.click(within(await findDialog()).getByRole('button', { name: 'OK' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Unavailable: Database.');

    // The notice can bring the dialog back.
    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(listedServices(await findDialog())).toEqual(['Database']);
  });

  it('closes on Escape', async () => {
    mockApi({ 'GET /api/health': health('database'), 'GET /api/me': serverError });
    renderApp('/login');
    const user = userEvent.setup();
    await findDialog();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Unavailable: Database.');
  });
});

describe('the buttons during an outage', () => {
  async function dismissDialog() {
    fireEvent.click(within(await findDialog()).getByRole('button', { name: 'OK' }));
  }

  it('turns off Log in when the database is down', async () => {
    mockApi({ 'GET /api/health': health('database'), 'GET /api/me': serverError });
    renderApp('/login');
    await dismissDialog();
    // Filled in correctly, so the outage is the only thing keeping the button off.
    await fillInLogin();

    expect(screen.getByRole('button', { name: 'Log in' })).toBeDisabled();
  });

  it('turns off Create account when the API server is down', async () => {
    mockApi({ 'GET /api/health': noAnswer, 'GET /api/me': noAnswer });
    renderApp('/register');
    await dismissDialog();

    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled();
  });

  it('turns off Change password when the database is down', async () => {
    let databaseUp = false;
    mockApi({
      'GET /api/health': () => (databaseUp ? health() : health('database')),
      // The API still says who is signed in; only the health check reports the database.
      'GET /api/me': signedIn,
    });
    renderApp('/profile/password');
    await dismissDialog();

    // Filled in correctly, so the outage is the only thing keeping the button off.
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'correct-horse-battery' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-brand-new-password' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'a-brand-new-password' } });
    const submit = screen.getByRole('button', { name: 'Change password' });
    expect(submit).toBeDisabled();

    databaseUp = true;
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    fireEvent.click(within(await findDialog()).getByRole('button', { name: 'Check again' }));
    await vi.waitFor(() => expect(submit).toBeEnabled());
  });

  it('withdraws the change-password question when an outage starts while it is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let databaseUp = true;
    const fetchMock = mockApi({
      'GET /api/me': signedIn,
      'GET /api/health': () => (databaseUp ? health() : health('database')),
    });
    renderApp('/profile/password');

    fireEvent.change(await screen.findByLabelText('Current password'), { target: { value: 'correct-horse-battery' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-brand-new-password' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'a-brand-new-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByRole('dialog', { name: 'Change your password?' })).toBeInTheDocument();

    // The database stops. The next routine check finds it, and the question goes away.
    databaseUp = false;
    await act(() => vi.advanceTimersByTimeAsync(30_000));

    expect(listedServices(await findDialog())).toEqual(['Database']);
    expect(screen.queryByRole('dialog', { name: 'Change your password?' })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
  });

  it('withdraws the profile password prompt when an outage starts while it is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let databaseUp = true;
    const fetchMock = mockApi({
      'GET /api/me': signedIn,
      'GET /api/health': () => (databaseUp ? health() : health('database')),
    });
    renderApp('/profile');

    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Alice Changed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('dialog', { name: 'Enter your current password' })).toBeInTheDocument();

    // The database stops. The next routine check finds it, and the prompt goes away.
    databaseUp = false;
    await act(() => vi.advanceTimersByTimeAsync(30_000));

    expect(listedServices(await findDialog())).toEqual(['Database']);
    expect(screen.queryByRole('dialog', { name: 'Enter your current password' })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
  });

  it('turns off Save changes and Log out when an outage starts, and back on when it ends', async () => {
    let databaseUp = true;
    mockApi({
      'GET /api/me': signedIn,
      'GET /api/health': () => (databaseUp ? health() : health('database')),
      'PATCH /api/me': () => (databaseUp ? signedIn : serverError),
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Alice Changed');
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeEnabled();

    // The database stops. The failed save is what tells the page to look.
    databaseUp = false;
    await user.click(save);
    const prompt = await screen.findByRole('dialog', { name: 'Enter your current password' });
    await user.type(within(prompt).getByLabelText('Current password'), 'correct-horse-battery');
    await user.click(within(prompt).getByRole('button', { name: 'Save changes' }));

    const dialog = await findDialog();
    expect(listedServices(dialog)).toEqual(['Database']);
    await user.click(within(dialog).getByRole('button', { name: 'OK' }));
    expect(save).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeDisabled();
    // What was typed is still there.
    expect(name).toHaveValue('Alice Changed');

    // The database is back, and the visitor asks the page to look again.
    databaseUp = true;
    await user.click(screen.getByRole('button', { name: 'Details' }));
    await user.click(within(await findDialog()).getByRole('button', { name: 'Check again' }));

    await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(save).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeEnabled();
  });
});

describe('a page loaded during an outage', () => {
  it('waits on the profile instead of treating the visitor as logged out', async () => {
    let databaseUp = false;
    mockApi({
      'GET /api/me': () => (databaseUp ? signedIn : serverError),
      'GET /api/health': () => (databaseUp ? health() : health('database')),
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const dialog = await findDialog();
    expect(screen.getByText('Waiting for the server…')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Log in' })).not.toBeInTheDocument();
    // The header does not claim the visitor is logged out either.
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();

    // Once the database is back, the same session shows the profile.
    databaseUp = true;
    await user.click(within(dialog).getByRole('button', { name: 'Check again' }));

    expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue(alice.displayName);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('still sends a visitor with no session to the login page afterwards', async () => {
    let databaseUp = false;
    mockApi({
      'GET /api/me': () =>
        databaseUp ? { status: 401, body: { error: { code: 'unauthenticated' } } } : serverError,
      'GET /api/health': () => (databaseUp ? health() : health('database')),
    });
    renderApp('/profile');
    const user = userEvent.setup();
    const dialog = await findDialog();

    databaseUp = true;
    await user.click(within(dialog).getByRole('button', { name: 'Check again' }));

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    await fillInLogin();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });
});

describe('checking by itself', () => {
  it('notices an outage, a second one, and their end without the visitor doing anything', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let state: 'up' | 'database down' | 'api down' = 'up';
    mockApi({
      'GET /api/health': () => {
        if (state === 'api down') throw new TypeError('Failed to fetch');
        return state === 'up' ? health() : health('database');
      },
    });
    renderApp('/login');
    const submit = await screen.findByRole('button', { name: 'Log in' });
    await fillInLogin();
    expect(submit).toBeEnabled();

    // The database stops. The next routine check, at most 30 seconds later, finds it.
    state = 'database down';
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    const dialog = await findDialog();
    expect(listedServices(dialog)).toEqual(['Database']);
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
    expect(submit).toBeDisabled();

    // Then the API server stops. During an outage the checks come every 5 seconds, and a
    // service that was not in the dismissed dialog brings the dialog back.
    state = 'api down';
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(listedServices(await findDialog())).toEqual(['API server']);

    // Everything is back.
    state = 'up';
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(submit).toBeEnabled();
  });
});
