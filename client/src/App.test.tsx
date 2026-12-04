import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { alice, mockApi, renderApp } from './test/helpers';

afterEach(() => vi.useRealTimers());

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

  /** The dialog that asks for the current password before a name or email change. */
  const findPrompt = () => screen.findByRole('dialog', { name: 'Enter your current password' });

  /** Types the password into the prompt and confirms. */
  async function confirmWith(user: ReturnType<typeof userEvent.setup>, password: string) {
    const prompt = await findPrompt();
    await user.type(within(prompt).getByLabelText('Current password'), password);
    await user.click(within(prompt).getByRole('button', { name: 'Save changes' }));
  }

  it('keeps Save changes off, and says why, while the name is empty or the email is wrong', async () => {
    const fetchMock = mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');
    const user = userEvent.setup();
    const name = await screen.findByLabelText('Name');
    const email = screen.getByLabelText('Email');
    const save = screen.getByRole('button', { name: 'Save changes' });

    // As saved, both fields are right and nothing is said.
    expect(name).toBeValid();
    expect(email).toBeValid();

    await user.clear(name);
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription('This field is required.');
    expect(save).toBeDisabled();
    await user.type(name, 'Alicia');
    expect(name).toBeValid();
    expect(save).toBeEnabled();

    await user.clear(email);
    expect(email).toHaveAccessibleDescription('This field is required.');
    expect(save).toBeDisabled();
    await user.type(email, 'alicia@example');
    expect(email).toHaveAccessibleDescription('Enter a valid email address.');
    expect(save).toBeDisabled();

    // Enter does not get round the button.
    await user.type(email, '{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));

    await user.type(email, '.test');
    expect(email).toBeValid();
    expect(save).toBeEnabled();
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
    await confirmWith(user, 'correct-horse-battery');

    expect(await screen.findByRole('status')).toHaveTextContent('Your changes were saved.');
    expect(save).toBeDisabled();
  });

  it('has no password field of its own, and links to the change-password page', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');
    const user = userEvent.setup();

    const link = await screen.findByRole('link', { name: 'Change password' });
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();

    await user.click(link);

    expect(await screen.findByRole('heading', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toBeInTheDocument();
  });

  it('asks for the current password before a new name is sent', async () => {
    let submitted: unknown;
    const fetchMock = mockApi({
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

    // The prompt is up, typing goes straight into it, and nothing has been sent.
    const prompt = await findPrompt();
    const password = within(prompt).getByLabelText('Current password');
    expect(password).toHaveFocus();
    expect(prompt).toHaveTextContent('Your current password is needed to save these changes.');
    expect(prompt).not.toHaveTextContent('Your other devices will be signed out.');
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));

    // Confirming with nothing typed sends nothing either.
    await user.click(within(prompt).getByRole('button', { name: 'Save changes' }));
    expect(password).toHaveAccessibleDescription(/This field is required\./);
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));

    // Enter in the field confirms.
    await user.type(password, 'correct-horse-battery{Enter}');

    expect(await screen.findByRole('status')).toHaveTextContent('Your changes were saved.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(submitted).toEqual({ displayName: 'Alicia', currentPassword: 'correct-horse-battery' });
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
    await user.click(save);

    expect(await findPrompt()).toHaveTextContent('Your other devices will be signed out.');
    await confirmWith(user, 'correct-horse-battery');

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your changes were saved. Other devices were signed out.',
    );
    expect(submitted).toEqual({
      displayName: alice.displayName,
      email: 'alice.new@example.test',
      currentPassword: 'correct-horse-battery',
    });
    expect(save).toBeDisabled();
  });

  it('sends nothing when the prompt is cancelled, and keeps what was typed', async () => {
    const signedIn = { status: 200, body: { user: alice } };
    const fetchMock = mockApi({ 'GET /api/me': signedIn, 'PATCH /api/me': signedIn });
    renderApp('/profile');
    const user = userEvent.setup();

    const name = await screen.findByLabelText('Name');
    const save = screen.getByRole('button', { name: 'Save changes' });
    await user.clear(name);
    await user.type(name, 'Alicia');

    await user.click(save);
    await user.click(within(await findPrompt()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Escape answers no as well, and a password typed before it is not kept for next time.
    await user.click(save);
    await user.type(within(await findPrompt()).getByLabelText('Current password'), 'half-typed');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(save);
    expect(within(await findPrompt()).getByLabelText('Current password')).toHaveValue('');

    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
    expect(name).toHaveValue('Alicia');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('says a wrong password in the prompt, and keeps the prompt open', async () => {
    mockApi({
      'GET /api/me': { status: 200, body: { user: alice } },
      'PATCH /api/me': { status: 403, body: { error: { code: 'wrong_current_password' } } },
    });
    renderApp('/profile');
    const user = userEvent.setup();

    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Alicia');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await confirmWith(user, 'not-the-password');

    const prompt = await findPrompt();
    expect(await within(prompt).findByText('That is not your current password.')).toBeInTheDocument();
    expect(within(prompt).getByLabelText('Current password')).toBeInvalid();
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
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await confirmWith(user, 'correct-horse-battery');

    // This one is about the form, so the prompt closes and the message is next to the field.
    expect(await screen.findByText('An account with that email already exists.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(email).toBeInvalid();
    // That email stays wrong, so it cannot be sent again; a different one can.
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();
    await user.type(email, 'x');
    expect(screen.queryByText('An account with that email already exists.')).not.toBeInTheDocument();
    expect(email).toBeValid();
    expect(save).toBeEnabled();
  });
});

describe('change password', () => {
  const signedIn = { status: 200, body: { user: alice } };
  /** The question asked before the change, or the announcement after it. */
  const findDialog = (name: string) => screen.findByRole('dialog', { name });

  /** Fills in both fields, ready to press Change password. */
  async function fillIn(user: ReturnType<typeof userEvent.setup>) {
    const current = await screen.findByLabelText('Current password');
    const next = screen.getByLabelText('New password');
    const again = screen.getByLabelText('Confirm new password');
    await user.type(current, 'correct-horse-battery');
    await user.type(next, 'a-brand-new-password');
    await user.type(again, 'a-brand-new-password');
    return { current, next, again, submit: screen.getByRole('button', { name: 'Change password' }) };
  }

  it('sends a signed-out visitor to the login page', async () => {
    mockApi();
    renderApp('/profile/password');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('keeps Change password off until every field is filled in correctly', async () => {
    mockApi({ 'GET /api/me': signedIn });
    renderApp('/profile/password');
    const user = userEvent.setup();

    const current = await screen.findByLabelText('Current password');
    const next = screen.getByLabelText('New password');
    const again = screen.getByLabelText('Confirm new password');
    const submit = screen.getByRole('button', { name: 'Change password' });
    expect(submit).toBeDisabled();

    // One field at a time: two right ones are not enough.
    await user.type(current, 'correct-horse-battery');
    expect(submit).toBeDisabled();
    await user.type(next, 'a-brand-new-password');
    expect(submit).toBeDisabled();
    await user.type(again, 'a-brand-new-passwor');
    expect(submit).toBeDisabled();

    // All three right. The hint is optional, so it may stay empty.
    await user.type(again, 'd');
    expect(screen.getByLabelText('New password hint (optional)')).toHaveValue('');
    expect(submit).toBeEnabled();

    // Any field going wrong or empty again turns it back off.
    await user.type(next, '!');
    expect(submit).toBeDisabled();
    await user.type(next, '{Backspace}');
    expect(submit).toBeEnabled();
    await user.clear(current);
    expect(submit).toBeDisabled();
  });

  it('says under each field that is empty or wrong what the matter is, as it is typed', async () => {
    mockApi({ 'GET /api/me': signedIn });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const current = await screen.findByLabelText('Current password');
    const next = screen.getByLabelText('New password');
    const hint = screen.getByLabelText('New password hint (optional)');
    const again = screen.getByLabelText('Confirm new password');
    const REQUIRED = /This field is required\./;

    // Nothing typed yet: the three required fields say so. The optional hint does not.
    for (const field of [current, next, again]) {
      expect(field).toBeInvalid();
      expect(field).toHaveAccessibleDescription(REQUIRED);
    }
    expect(hint).toBeValid();
    expect(hint).not.toHaveAccessibleDescription(REQUIRED);

    await user.type(current, 'correct-horse-battery');
    expect(current).toBeValid();
    expect(current).not.toHaveAccessibleDescription(REQUIRED);

    await user.type(next, 'short');
    expect(next).toHaveAccessibleDescription(/Use at least 8 characters\./);
    await user.type(next, '-no-longer');
    expect(next).toBeValid();

    await user.type(again, 'short');
    expect(again).toHaveAccessibleDescription('The passwords do not match.');
    await user.type(again, '-no-longer');
    expect(again).toBeValid();

    await user.type(hint, 'it is short-no-longer');
    expect(hint).toHaveAccessibleDescription(/The hint must not contain the password\./);
    await user.clear(hint);
    expect(hint).toBeValid();

    expect(screen.queryByText('This field is required.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change password' })).toBeEnabled();
  });

  it('shows what is wrong with the fields and asks nothing, by the button or the Enter key', async () => {
    const fetchMock = mockApi({ 'GET /api/me': signedIn });
    renderApp('/profile/password');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('New password'), 'short');
    expect(screen.getByRole('button', { name: 'Change password' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    await user.type(screen.getByLabelText('New password'), '{Enter}');

    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription(
      /This field is required\./,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
  });

  it('goes to the home page, asks there, and sends nothing until the answer is yes', async () => {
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
    const { submit } = await fillIn(user);

    await user.click(submit);

    // The question is asked over the home page; the form has been left.
    const question = await findDialog('Change your password?');
    expect(question).toHaveTextContent('Every other device signed in to this account will be signed out.');
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Change password' })).not.toBeInTheDocument();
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

    // Still on the home page, signed in, with nothing left open.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Profile' })).toBeInTheDocument();

    // The form starts empty on the next visit.
    await user.click(screen.getByRole('link', { name: 'Profile' }));
    await user.click(await screen.findByRole('link', { name: 'Change password' }));
    expect(await screen.findByLabelText('Current password')).toHaveValue('');
    expect(screen.getByLabelText('New password')).toHaveValue('');
    expect(screen.getByLabelText('Confirm new password')).toHaveValue('');
    expect(screen.getByRole('link', { name: 'Back to profile' })).toHaveAttribute('href', '/profile');
  });

  it('asks for the current password, the new one with its hint under it, then the new one again', async () => {
    mockApi({ 'GET /api/me': signedIn });
    renderApp('/profile/password');

    await screen.findByRole('heading', { name: 'Change password' });
    const labels = Array.from(document.querySelectorAll('form label')).map((label) => label.textContent);
    expect(labels).toEqual([
      'Current password',
      'New password',
      'New password hint (optional)',
      'Confirm new password',
    ]);
  });

  it('refuses a confirmation that does not match, and asks nothing', async () => {
    const fetchMock = mockApi({ 'GET /api/me': signedIn, 'PATCH /api/me': signedIn });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { again, submit } = await fillIn(user);

    await user.type(again, '-with-a-slip');
    expect(submit).toBeDisabled();
    await user.click(submit);

    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument();
    expect(again).toBeInvalid();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));

    // Put right, the question is asked as usual.
    await user.clear(again);
    await user.type(again, 'a-brand-new-password');
    await user.click(submit);
    expect(await findDialog('Change your password?')).toBeInTheDocument();
  });

  it('changes nothing when the question is cancelled, and stays on the home page', async () => {
    const fetchMock = mockApi({ 'GET /api/me': signedIn, 'PATCH /api/me': signedIn });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { submit } = await fillIn(user);

    await user.click(submit);
    await user.click(within(await findDialog('Change your password?')).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();

    // The form was left, so a second try starts from empty fields. Escape answers no as well.
    await user.click(screen.getByRole('link', { name: 'Profile' }));
    await user.click(await screen.findByRole('link', { name: 'Change password' }));
    expect(await screen.findByLabelText('Current password')).toHaveValue('');
    const again = await fillIn(user);
    await user.click(again.submit);
    await findDialog('Change your password?');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
  });

  it('says on the home page that a wrong current password changed nothing', async () => {
    mockApi({
      'GET /api/me': signedIn,
      'PATCH /api/me': { status: 403, body: { error: { code: 'wrong_current_password' } } },
    });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { submit } = await fillIn(user);

    await user.click(submit);
    await user.click(
      within(await findDialog('Change your password?')).getByRole('button', { name: 'Change password' }),
    );

    // The reason is given in a dialog over the home page, not back on the form.
    const refusal = await findDialog('Password not changed');
    expect(refusal).toHaveTextContent('That is not your current password.');
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Change password' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Change your password?' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Password changed' })).not.toBeInTheDocument();

    await user.click(within(refusal).getByRole('button', { name: 'OK' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();

    // Nothing typed is kept: the form is empty, with no message, on the next visit.
    await user.click(screen.getByRole('link', { name: 'Profile' }));
    await user.click(await screen.findByRole('link', { name: 'Change password' }));
    expect(await screen.findByLabelText('Current password')).toHaveValue('');
    expect(screen.getByLabelText('New password')).toHaveValue('');
    expect(screen.queryByText('That is not your current password.')).not.toBeInTheDocument();
  });

  it('says on the home page when the change fails for any other cause', async () => {
    mockApi({
      'GET /api/me': signedIn,
      'PATCH /api/me': { status: 500, body: { error: { code: 'internal_error' } } },
    });
    renderApp('/profile/password');
    const user = userEvent.setup();
    const { submit } = await fillIn(user);

    await user.click(submit);
    await user.click(
      within(await findDialog('Change your password?')).getByRole('button', { name: 'Change password' }),
    );

    expect(await findDialog('Password not changed')).toHaveTextContent('Something went wrong. Try again.');
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
  });
});

describe('log out', () => {
  function signedIn(extra: Parameters<typeof mockApi>[0] = {}) {
    return mockApi({ 'GET /api/me': { status: 200, body: { user: alice } }, ...extra });
  }

  it('goes to the home page, then asks for confirmation before doing anything', async () => {
    const fetchMock = signedIn();
    renderApp('/profile');
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Your profile' });

    await user.click(screen.getByRole('button', { name: 'Log out' }));

    // The question is asked over the home page, with the user still signed in.
    const dialog = screen.getByRole('dialog', { name: 'Log out?' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your profile' })).not.toBeInTheDocument();
    expect(screen.getByText(`Welcome back, ${alice.displayName}.`)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    // The title is the whole question: no sentence under it.
    expect(dialog.querySelector('p')).toBeNull();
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

  it('stays on the home page from the click to the end, and leaves nothing of the user there', async () => {
    let homeShownWhenServerWasAsked: boolean | undefined;
    signedIn({
      'POST /api/auth/logout': () => {
        homeShownWhenServerWasAsked = screen.queryByRole('heading', { name: 'Welcome' }) !== null;
        return { status: 204 };
      },
    });
    renderApp('/profile');
    const user = userEvent.setup();
    const logOut = await screen.findByRole('button', { name: 'Log out' });

    // Record every state the screen passes through, so a brief wrong frame cannot hide.
    const frames: { home: boolean; signedIn: boolean; login: boolean }[] = [];
    const observer = new MutationObserver(() => {
      frames.push({
        home: screen.queryByRole('heading', { name: 'Welcome' }) !== null,
        signedIn: screen.queryByRole('link', { name: 'Profile' }) !== null,
        login: screen.queryByRole('heading', { name: 'Log in' }) !== null,
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    await user.click(logOut);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Log out' }));
    await screen.findByRole('link', { name: 'Log in' });
    observer.disconnect();

    // Order: home is shown, the question is answered, the server ends the session, and the
    // user is cleared. No other page shows on the way, the login page included.
    expect(homeShownWhenServerWasAsked).toBe(true);
    expect(frames.filter((frame) => !frame.home || frame.login)).toEqual([]);
    expect(frames.at(-1)).toEqual({ home: true, signedIn: false, login: false });
    expect(screen.queryByText(alice.displayName, { exact: false })).not.toBeInTheDocument();
    expect(screen.queryByText(alice.email, { exact: false })).not.toBeInTheDocument();
  });

  it('stays signed in, on the home page, when cancelled', async () => {
    const fetchMock = signedIn();
    renderApp('/profile');
    const user = userEvent.setup();

    const logOut = await screen.findByRole('button', { name: 'Log out' });
    await user.click(logOut);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Profile' })).toBeInTheDocument();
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
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Profile' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/logout', expect.anything());
  });
});

describe('password fields', () => {
  it('hides what is typed until the eye button is pressed, and hides it again on a second press', async () => {
    const fetchMock = mockApi();
    renderApp('/login');
    const user = userEvent.setup();

    const password = await screen.findByLabelText('Password');
    await user.type(password, 'correct-horse-battery');
    expect(password).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Show: Password' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(password).toHaveValue('correct-horse-battery');

    await user.click(screen.getByRole('button', { name: 'Hide: Password' }));
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveValue('correct-horse-battery');

    // It is not a submit button, and only the password field has one.
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/login', expect.anything());
    expect(screen.getAllByRole('button', { name: /^(Show|Hide): / })).toHaveLength(1);
  });

  it('is an icon at the right of the field, after the input', async () => {
    mockApi();
    renderApp('/login');

    const password = await screen.findByLabelText('Password');
    const toggle = screen.getByRole('button', { name: 'Show: Password' });
    expect(toggle.querySelector('svg')).not.toBeNull();
    expect(toggle).toHaveTextContent('');
    expect(toggle).toHaveAttribute('aria-controls', password.id);
    // The buttons sit in a group right after the input; on this page the eye is the only one.
    expect(password.nextElementSibling).toContainElement(toggle);
    expect(within(password.parentElement!).getAllByRole('button')).toEqual([toggle]);
  });

  it('gives each field on the change-password page its own button', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile/password');
    const user = userEvent.setup();

    const current = await screen.findByLabelText('Current password');
    const next = screen.getByLabelText('New password');
    const again = screen.getByLabelText('Confirm new password');

    await user.click(screen.getByRole('button', { name: 'Show: New password' }));

    expect(next).toHaveAttribute('type', 'text');
    expect(current).toHaveAttribute('type', 'password');
    expect(again).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Show: Current password' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show: Confirm new password' })).toBeInTheDocument();
  });

  it('is in the profile password prompt too, where focus still starts in the field', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: { user: alice } } });
    renderApp('/profile');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Name'), 'x');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    const prompt = await screen.findByRole('dialog');
    const password = within(prompt).getByLabelText('Current password');
    expect(password).toHaveFocus();
    await user.click(within(prompt).getByRole('button', { name: 'Show: Current password' }));
    expect(password).toHaveAttribute('type', 'text');
  });
});

describe('password hint', () => {
  const signedIn = (passwordHint: string | null) => ({
    status: 200,
    body: { user: { ...alice, passwordHint } },
  });

  /** Fills in the register form's required fields. */
  async function fillInRegistration(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText('Name'), alice.displayName);
    await user.type(screen.getByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery');
  }

  it('is optional at registration: left empty, none is sent', async () => {
    let submitted: unknown;
    mockApi({
      'POST /api/auth/register': (body) => {
        submitted = body;
        return { status: 201, body: { user: alice } };
      },
    });
    renderApp('/register');
    const user = userEvent.setup();
    await fillInRegistration(user);
    expect(screen.getByLabelText('Password hint (optional)')).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(submitted).toEqual({
      displayName: alice.displayName,
      email: alice.email,
      password: 'correct-horse-battery',
    });
  });

  it('is sent with a new account when one is typed', async () => {
    let submitted: unknown;
    mockApi({
      'POST /api/auth/register': (body) => {
        submitted = body;
        return { status: 201, body: { user: { ...alice, passwordHint: 'the comic about passwords' } } };
      },
    });
    renderApp('/register');
    const user = userEvent.setup();
    await fillInRegistration(user);

    await user.type(screen.getByLabelText('Password hint (optional)'), '  the comic about passwords ');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(submitted).toMatchObject({ passwordHint: 'the comic about passwords' });
  });

  it('is refused before anything is sent when it contains the password', async () => {
    const fetchMock = mockApi();
    renderApp('/register');
    const user = userEvent.setup();
    await fillInRegistration(user);

    const hint = screen.getByLabelText('Password hint (optional)');
    await user.type(hint, 'it is Correct-Horse-Battery');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('The hint must not contain the password.')).toBeInTheDocument();
    expect(hint).toBeInvalid();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/register', expect.anything());
  });

  it('goes along with a new password, and is left out when the field is empty', async () => {
    const submitted: unknown[] = [];
    mockApi({
      'GET /api/me': signedIn(null),
      'PATCH /api/me': (body) => {
        submitted.push(body);
        return signedIn('what the shop sign said');
      },
    });
    renderApp('/profile/password');
    const user = userEvent.setup();

    async function change(hint: string) {
      await user.type(await screen.findByLabelText('Current password'), 'correct-horse-battery');
      await user.type(screen.getByLabelText('New password'), 'a-brand-new-password');
      await user.type(screen.getByLabelText('Confirm new password'), 'a-brand-new-password');
      if (hint) await user.type(screen.getByLabelText('New password hint (optional)'), hint);
      await user.click(screen.getByRole('button', { name: 'Change password' }));
      const question = await screen.findByRole('dialog', { name: 'Change your password?' });
      await user.click(within(question).getByRole('button', { name: 'Change password' }));
      const done = await screen.findByRole('dialog', { name: 'Password changed' });
      await user.click(within(done).getByRole('button', { name: 'OK' }));
    }

    await change('what the shop sign said');
    await user.click(screen.getByRole('link', { name: 'Profile' }));
    await user.click(await screen.findByRole('link', { name: 'Change password' }));
    await change('');

    expect(submitted).toEqual([
      {
        displayName: alice.displayName,
        newPassword: 'a-brand-new-password',
        passwordHint: 'what the shop sign said',
        currentPassword: 'correct-horse-battery',
      },
      {
        displayName: alice.displayName,
        newPassword: 'a-brand-new-password',
        currentPassword: 'correct-horse-battery',
      },
    ]);
  });

  it('refuses a new hint that contains the new password, and asks nothing', async () => {
    const fetchMock = mockApi({ 'GET /api/me': signedIn(null) });
    renderApp('/profile/password');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Current password'), 'correct-horse-battery');
    await user.type(screen.getByLabelText('New password'), 'a-brand-new-password');
    await user.type(screen.getByLabelText('Confirm new password'), 'a-brand-new-password');
    await user.type(screen.getByLabelText('New password hint (optional)'), 'a-brand-new-password');
    expect(screen.getByRole('button', { name: 'Change password' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(screen.getByText('The hint must not contain the password.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'PATCH' }));
  });

  it('shows the saved hint for two seconds when the ? on the current password is pressed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockApi({ 'GET /api/me': signedIn('the comic about passwords') });
    renderApp('/profile/password');

    const current = await screen.findByLabelText('Current password');
    expect(screen.queryByText('Hint: the comic about passwords')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Password hint: Current password' }));

    expect(screen.getByRole('status')).toHaveTextContent('Hint: the comic about passwords');
    // It is a reminder, not something typed for the user.
    expect(current).toHaveValue('');

    act(() => vi.advanceTimersByTime(1900));
    expect(screen.getByRole('status')).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(100));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText('Hint: the comic about passwords')).not.toBeInTheDocument();
  });

  it('starts the two seconds over when the ? is pressed again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockApi({ 'GET /api/me': signedIn('the comic about passwords') });
    renderApp('/profile/password');
    await screen.findByLabelText('Current password');
    const ask = screen.getByRole('button', { name: 'Password hint: Current password' });

    fireEvent.click(ask);
    act(() => vi.advanceTimersByTime(1500));
    fireEvent.click(ask);
    act(() => vi.advanceTimersByTime(1500));

    expect(screen.getByRole('status')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('has no ? when no hint was saved: the eye is the only button', async () => {
    mockApi({ 'GET /api/me': signedIn(null) });
    renderApp('/profile/password');

    const current = await screen.findByLabelText('Current password');
    expect(screen.queryByRole('button', { name: /^Password hint: / })).not.toBeInTheDocument();
    expect(
      within(current.parentElement!)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Show: Current password']);
  });

  it('has no ? in the profile password prompt either when no hint was saved', async () => {
    mockApi({ 'GET /api/me': signedIn(null) });
    renderApp('/profile');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Name'), 'x');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    const prompt = await screen.findByRole('dialog');
    expect(within(prompt).getByRole('button', { name: 'Show: Current password' })).toBeInTheDocument();
    expect(within(prompt).queryByRole('button', { name: /^Password hint: / })).not.toBeInTheDocument();
  });

  it('puts the ? to the left of the eye, on the current password only', async () => {
    mockApi({ 'GET /api/me': signedIn('the comic about passwords') });
    renderApp('/profile/password');

    const current = await screen.findByLabelText('Current password');
    const buttons = within(current.parentElement!).getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Password hint: Current password',
      'Show: Current password',
    ]);
    expect(buttons[0]).toHaveTextContent('?');
    // The new password has no saved hint to show.
    expect(screen.getAllByRole('button', { name: /^Password hint: / })).toHaveLength(1);
  });

  it('is in the profile password prompt too', async () => {
    mockApi({ 'GET /api/me': signedIn('the comic about passwords') });
    renderApp('/profile');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Name'), 'x');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    const prompt = await screen.findByRole('dialog');
    await user.click(within(prompt).getByRole('button', { name: 'Password hint: Current password' }));

    expect(within(prompt).getByRole('status')).toHaveTextContent('Hint: the comic about passwords');
  });

});

describe('password hint on the login page', () => {
  const HINT = 'the comic about passwords';
  const ASK = { name: 'Password hint: Password' };
  // Longer than the pause the page waits after the last keystroke before it asks.
  const SOON = { timeout: 3000 };

  /** A server where only Alice's email has a hint. */
  function withHintFor(email: string, extra: Parameters<typeof mockApi>[0] = {}) {
    return mockApi({
      'POST /api/auth/password-hint': (body) => ({
        status: 200,
        body: { passwordHint: (body as { email: string }).email === email ? HINT : null },
      }),
      ...extra,
    });
  }

  function lookups(fetchMock: ReturnType<typeof mockApi>) {
    return fetchMock.mock.calls.filter(([url]) => url === '/api/auth/password-hint');
  }

  it('has no ? before an email is typed, and does not ask about half an email', async () => {
    const fetchMock = withHintFor(alice.email);
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'alice@exam');
    await new Promise((resolve) => setTimeout(resolve, 700));

    expect(lookups(fetchMock)).toHaveLength(0);
    expect(screen.queryByRole('button', ASK)).not.toBeInTheDocument();
  });

  it('shows the ? once the email typed has a hint, left of the eye, and the hint when pressed', async () => {
    withHintFor(alice.email);
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), alice.email);
    const ask = await screen.findByRole('button', ASK, SOON);

    expect(
      within(screen.getByLabelText('Password').parentElement!)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Password hint: Password', 'Show: Password']);
    expect(screen.queryByText(`Hint: ${HINT}`)).not.toBeInTheDocument();
    await user.click(ask);
    expect(screen.getByRole('status')).toHaveTextContent(`Hint: ${HINT}`);
  });

  it('takes the hint away again two seconds after the ? is pressed', async () => {
    withHintFor(alice.email);
    renderApp('/login');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), alice.email);
    const ask = await screen.findByRole('button', ASK, SOON);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(ask);
    act(() => vi.advanceTimersByTime(1900));
    expect(screen.getByRole('status')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(100));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('asks once the typing stops, with the email trimmed and lower-cased, in the body', async () => {
    const fetchMock = withHintFor(alice.email);
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), ` ${alice.email.toUpperCase()}`);
    await screen.findByRole('button', ASK, SOON);

    expect(lookups(fetchMock)).toHaveLength(1);
    const [url, init] = lookups(fetchMock)[0]!;
    expect(url).toBe('/api/auth/password-hint');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({ email: alice.email });
  });

  it('has no ? for an email with no hint: the eye is the only button', async () => {
    const fetchMock = withHintFor('someone-else@example.test');
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), alice.email);
    await waitFor(() => expect(lookups(fetchMock)).toHaveLength(1), SOON);

    expect(screen.queryByRole('button', ASK)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show: Password' })).toBeInTheDocument();
  });

  it('takes the ? away as soon as the email changes, and brings it back for the right one', async () => {
    withHintFor(alice.email);
    renderApp('/login');
    const user = userEvent.setup();
    const email = await screen.findByLabelText('Email');
    await user.type(email, alice.email);
    await user.click(await screen.findByRole('button', ASK, SOON));

    await user.type(email, 'x');

    expect(screen.queryByRole('button', ASK)).not.toBeInTheDocument();
    expect(screen.queryByText(`Hint: ${HINT}`)).not.toBeInTheDocument();

    await user.type(email, '{Backspace}');
    expect(await screen.findByRole('button', ASK, SOON)).toBeInTheDocument();
  });

  it('still logs in when the lookup gets no usable answer', async () => {
    const fetchMock = mockApi({
      'POST /api/auth/password-hint': { status: 429, body: { error: { code: 'rate_limited' } } },
      'POST /api/auth/login': { status: 200, body: { user: alice } },
    });
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), alice.email);
    await waitFor(() => expect(lookups(fetchMock)).toHaveLength(1), SOON);
    expect(screen.queryByRole('button', ASK)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
  });
});
