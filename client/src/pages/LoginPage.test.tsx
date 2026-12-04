import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { alice, mockApi, renderApp } from '../test/helpers';

describe('login page', () => {
  it('explains what is wrong before calling the server, by the button or the Enter key', async () => {
    const fetchMock = mockApi();
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'not-an-email');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await user.type(screen.getByLabelText('Email'), '{Enter}');

    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('This field is required.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/login', expect.anything());
  });

  it('keeps Log in off, with the reason under each field, until both are filled in correctly', async () => {
    mockApi();
    renderApp('/login');
    const user = userEvent.setup();
    const email = await screen.findByLabelText('Email');
    const password = screen.getByLabelText('Password');
    const submit = screen.getByRole('button', { name: 'Log in' });

    // Nothing typed yet: both fields say they are required.
    expect(submit).toBeDisabled();
    for (const field of [email, password]) {
      expect(field).toBeInvalid();
      expect(field).toHaveAccessibleDescription('This field is required.');
    }

    await user.type(email, 'alice@example');
    expect(email).toHaveAccessibleDescription('Enter a valid email address.');
    await user.type(email, '.test');
    expect(email).toBeValid();
    // The email alone is not enough.
    expect(submit).toBeDisabled();

    // A password the user already has may be any length: one character will do.
    await user.type(password, 'p');
    expect(password).toBeValid();
    expect(screen.queryByText('This field is required.')).not.toBeInTheDocument();
    expect(submit).toBeEnabled();

    await user.clear(password);
    expect(password).toHaveAccessibleDescription('This field is required.');
    expect(submit).toBeDisabled();
  });

  it('shows a readable message for a server error code', async () => {
    mockApi({
      'POST /api/auth/login': { status: 401, body: { error: { code: 'invalid_credentials' } } },
    });
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That email and password do not match.',
    );
  });

  it('signs in and lands on the profile', async () => {
    let submitted: unknown;
    mockApi({
      'POST /api/auth/login': (body) => {
        submitted = body;
        return { status: 200, body: { user: alice } };
      },
    });
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue(alice.email);
    expect(submitted).toEqual({ email: alice.email, password: 'correct-horse-battery' });
  });
});
