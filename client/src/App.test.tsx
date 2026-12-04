import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { alice, mockApi, renderApp } from './test/helpers';

describe('routing', () => {
  it('sends a signed-out visitor from the profile to the login page', async () => {
    mockApi();
    renderApp('/profile');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('shows the profile to a visitor who already has a session', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');

    expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue(alice.displayName);
  });

  it('shows a not-found page for an unknown address', async () => {
    mockApi();
    renderApp('/no-such-page');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});

describe('registration', () => {
  it('rejects a short password before calling the server', async () => {
    const fetchMock = mockApi();
    renderApp('/register');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Name'), alice.displayName);
    await user.type(screen.getByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/register', expect.anything());
  });

  it('creates the account and lands on the home page', async () => {
    let submitted: unknown;
    mockApi({
      'POST /api/auth/register': (body) => {
        submitted = body;
        return { status: 201, body: { user: alice } };
      },
    });
    renderApp('/register');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Name'), alice.displayName);
    await user.type(screen.getByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText(`Welcome back, ${alice.displayName}.`)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your profile' })).not.toBeInTheDocument();
    expect(submitted).toEqual({
      displayName: alice.displayName,
      email: alice.email,
      password: 'correct-horse-battery',
    });
  });

  it('says so when the email is already registered', async () => {
    mockApi({
      'POST /api/auth/register': { status: 409, body: { error: { code: 'email_taken' } } },
    });
    renderApp('/register');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Name'), alice.displayName);
    await user.type(screen.getByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with that email already exists.',
    );
  });
});

describe('profile', () => {
  it('offers no theme setting: the app is dark only', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');

    await screen.findByRole('heading', { name: 'Your profile' });
    expect(screen.queryByText(/theme/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Appearance' })).not.toBeInTheDocument();
  });

  it('keeps Save changes off while there is nothing unsaved', async () => {
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': { status: 200, body: { user: { ...alice, displayName: 'Alicia' } } },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const name = await screen.findByLabelText('Name');
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();

    await user.type(name, 'x');
    expect(save).toBeEnabled();

    // Back to the saved name: nothing to save again.
    await user.type(name, '{Backspace}');
    expect(save).toBeDisabled();

    await user.clear(name);
    await user.type(name, 'Alicia');
    await user.click(save);

    expect(await screen.findByRole('status')).toHaveTextContent('Your changes were saved.');
    expect(save).toBeDisabled();
  });

  it('links to the change-password page and has no password field of its own', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');
    const user = userEvent.setup();

    const link = await screen.findByRole('link', { name: 'Change password' });
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();

    await user.click(link);

    expect(await screen.findByRole('heading', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toBeInTheDocument();
  });

  it('changes the email', async () => {
    let submitted: unknown;
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': (body) => {
        submitted = body;
        return { status: 200, body: { user: { ...alice, email: 'alice.new@example.test' } } };
      },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const email = await screen.findByLabelText('Email');
    expect(email).toHaveValue(alice.email);
    const save = screen.getByRole('button', { name: 'Save changes' });

    // Same address in capitals is the same address: nothing to save.
    await user.clear(email);
    await user.type(email, alice.email.toUpperCase());
    expect(save).toBeDisabled();

    await user.clear(email);
    await user.type(email, 'alice.new@example.test');
    await user.type(screen.getByLabelText('Current password'), 'correct-horse-battery');
    await user.click(save);

    expect(await screen.findByRole('status')).toHaveTextContent('Your changes were saved.');
    expect(submitted).toEqual({
      displayName: alice.displayName,
      email: 'alice.new@example.test',
      currentPassword: 'correct-horse-battery',
    });
    expect(save).toBeDisabled();
  });

  it('asks for the current password before calling the server', async () => {
    const fetchMock = mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');
    const user = userEvent.setup();

    const email = await screen.findByLabelText('Email');
    await user.clear(email);
    await user.type(email, 'alice.new@example.test');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription(
      /This field is required\./,
    );
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
  });

  it('says so next to the field when the current password is wrong', async () => {
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': { status: 403, body: { error: { code: 'wrong_current_password' } } },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const email = await screen.findByLabelText('Email');
    const current = screen.getByLabelText('Current password');
    await user.clear(email);
    await user.type(email, 'alice.new@example.test');
    await user.type(current, 'not-the-password');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('That is not your current password.')).toBeInTheDocument();
    expect(current).toBeInvalid();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('says so next to the email when it belongs to another account', async () => {
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': { status: 409, body: { error: { code: 'email_taken' } } },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const email = await screen.findByLabelText('Email');
    await user.clear(email);
    await user.type(email, 'bob@example.test');
    await user.type(screen.getByLabelText('Current password'), 'correct-horse-battery');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('An account with that email already exists.')).toBeInTheDocument();
    expect(email).toBeInvalid();
  });

  it('saves a new name and confirms it', async () => {
    let submitted: unknown;
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': (body) => {
        submitted = body;
        return { status: 200, body: { user: { ...alice, displayName: 'Alicia' } } };
      },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Alicia');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Your changes were saved.');
    expect(submitted).toEqual({ displayName: 'Alicia' });
  });
});

describe('change password', () => {
  const signedIn = { status: 200, body: { user: alice } };
  /** The question asked before the change, or the announcement after it. */
  const findDialog = (name: string) => screen.findByRole('dialog', { name });

  /** Fills in both fields, ready to press Change password. */
  async function fillIn(user: ReturnType<typeof userEvent.setup>) {
    const next = await screen.findByLabelText('New password');
    const current = screen.getByLabelText('Current password');
    await user.type(next, 'a-brand-new-password');
    await user.type(current, 'correct-horse-battery');
    return { next, current, submit: screen.getByRole('button', { name: 'Change password' }) };
  }

  it('sends a signed-out visitor to the login page', async () => {
    mockApi();
    renderApp('/profile/password');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('shows what is wrong with the fields and asks nothing', async () => {
    const fetchMock = mockApi({ 'GET /api/me': signedIn });
    renderApp('/profile/password');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('New password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription(
      /This field is required\./,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
  });

  it('asks first, and sends nothing until the answer is yes', async () => {
    let submitted: unknown;
    const fetchMock = mockApi({
      'GET /api/me': signedIn,
      'PATCH /api/me': (body) => {
        submitted = body;
        return signedIn;
      },
    });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { next, current, submit } = await fillIn(user);

    await user.click(submit);

    const question = await findDialog('Change your password?');
    expect(question).toHaveTextContent('Every other device signed in to this account will be signed out.');
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));

    await user.click(within(question).getByRole('button', { name: 'Change password' }));

    // The saved name goes along unchanged, because the server's profile update always takes it.
    const announcement = await findDialog('Password changed');
    expect(submitted).toEqual({
      displayName: alice.displayName,
      newPassword: 'a-brand-new-password',
      currentPassword: 'correct-horse-battery',
    });
    expect(announcement).toHaveTextContent('Your password was changed. Other devices were signed out.');
    expect(screen.queryByRole('dialog', { name: 'Change your password?' })).not.toBeInTheDocument();

    await user.click(within(announcement).getByRole('button', { name: 'OK' }));

    // Still on the page, with the fields emptied and the message left behind.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Your password was changed.');
    expect(next).toHaveValue('');
    expect(current).toHaveValue('');
    expect(screen.getByRole('link', { name: 'Back to profile' })).toHaveAttribute('href', '/profile');
  });

  it('changes nothing when the question is cancelled, and keeps what was typed', async () => {
    const fetchMock = mockApi({ 'GET /api/me': signedIn, 'PATCH /api/me': signedIn });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { next, current, submit } = await fillIn(user);

    await user.click(submit);
    await user.click(within(await findDialog('Change your password?')).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Escape answers no as well.
    await user.click(submit);
    await findDialog('Change your password?');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
    expect(next).toHaveValue('a-brand-new-password');
    expect(current).toHaveValue('correct-horse-battery');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('says so next to the field when the current password is wrong', async () => {
    mockApi({
      'GET /api/me': signedIn,
      'PATCH /api/me': { status: 403, body: { error: { code: 'wrong_current_password' } } },
    });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { next, current, submit } = await fillIn(user);

    await user.click(submit);
    await user.click(
      within(await findDialog('Change your password?')).getByRole('button', { name: 'Change password' }),
    );

    expect(await screen.findByText('That is not your current password.')).toBeInTheDocument();
    expect(current).toBeInvalid();
    // No question left open, no announcement, and nothing typed is lost.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(next).toHaveValue('a-brand-new-password');
  });
});

describe('log out', () => {
  function signedIn(extra: Parameters<typeof mockApi>[0] = {}) {
    return mockApi({ 'GET /api/me': { status: 200, body: { user: alice } }, ...extra });
  }

  it('asks for confirmation before doing anything', async () => {
    const fetchMock = signedIn();
    renderApp('/profile');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log out' }));

    const dialog = screen.getByRole('dialog', { name: 'Log out?' });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/logout', expect.anything());
  });

  it('logs out and goes to the home page when confirmed', async () => {
    const fetchMock = signedIn({ 'POST /api/auth/logout': { status: 204 } });
    renderApp('/profile');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('clears the signed-in user before the home page appears', async () => {
    // Record every state the screen passes through, so a brief wrong frame cannot hide.
    const frames: { home: boolean; signedIn: boolean }[] = [];
    const observer = new MutationObserver(() => {
      frames.push({
        home: screen.queryByRole('heading', { name: 'Welcome' }) !== null,
        signedIn: screen.queryByRole('link', { name: 'Profile' }) !== null,
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    let homeShownWhenServerWasAsked: boolean | undefined;
    signedIn({
      'POST /api/auth/logout': () => {
        homeShownWhenServerWasAsked = screen.queryByRole('heading', { name: 'Welcome' }) !== null;
        return { status: 204 };
      },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Log out' }));
    await screen.findByRole('heading', { name: 'Welcome' });
    observer.disconnect();

    // Order: the server ends the session, the user is cleared, and only then is home shown.
    expect(homeShownWhenServerWasAsked).toBe(false);
    expect(frames.filter((frame) => frame.home && frame.signedIn)).toEqual([]);
    expect(frames.at(-1)).toEqual({ home: true, signedIn: false });
    expect(screen.queryByText(alice.displayName, { exact: false })).not.toBeInTheDocument();
    expect(screen.queryByText(alice.email, { exact: false })).not.toBeInTheDocument();
  });

  it('stays signed in on the same page when cancelled', async () => {
    const fetchMock = signedIn();
    renderApp('/profile');
    const user = userEvent.setup();

    const logOut = await screen.findByRole('button', { name: 'Log out' });
    await user.click(logOut);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(logOut).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/logout', expect.anything());
  });

  it('closes on Escape without logging out', async () => {
    const fetchMock = signedIn();
    renderApp('/profile');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/logout', expect.anything());
  });
});
