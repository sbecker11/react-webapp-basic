import { Router } from 'express';
import type { Config } from '../config.js';
import type { AuthService } from '../services/auth.js';
import { clearSessionCookie, readSessionToken, setSessionCookie } from './session.js';
import { loginSchema, parse, registerSchema } from './validation.js';

export function authRoutes(auth: AuthService, config: Pick<Config, 'cookieSecure'>): Router {
  const router = Router();
  const secure = config.cookieSecure;

  router.post('/register', async (req, res) => {
    const { user, session } = await auth.register(parse(registerSchema, req.body));
    setSessionCookie(res, session, secure);
    res.status(201).json({ user });
  });

  router.post('/login', async (req, res) => {
    const { user, session } = await auth.login(parse(loginSchema, req.body));
    setSessionCookie(res, session, secure);
    res.json({ user });
  });

  router.post('/logout', async (req, res) => {
    const token = readSessionToken(req);
    if (token) await auth.logout(token);
    clearSessionCookie(res, secure);
    res.status(204).end();
  });

  return router;
}
