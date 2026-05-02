import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { config } from '../config.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { loginSchema, signupSchema } from '../validation.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const authRouter = Router();

authRouter.post(
  '/signup',
  asyncHandler(async (req, res) => {
    const data = signupSchema.parse(req.body);
    const isAdminInvite = Boolean(config.adminInviteCode && data.adminInviteCode === config.adminInviteCode);
    const user = await req.app.locals.store.createUser({
      name: data.name,
      email: data.email,
      passwordHash: await bcrypt.hash(data.password, 12),
      role: isAdminInvite ? 'ADMIN' : 'MEMBER'
    });

    res.status(201).json({ user, token: signToken(user) });
  })
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const data = loginSchema.parse(req.body);
    const user = await req.app.locals.store.getUserByEmail(data.email);

    if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) {
      throw new ApiError(401, 'Invalid email or password');
    }

    const { passwordHash, ...safeUser } = user;
    res.json({ user: safeUser, token: signToken(safeUser) });
  })
);

authRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  })
);
