import { Router } from 'express';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

export const usersRouter = Router();

usersRouter.get(
  '/',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const users = await req.app.locals.store.listUsers();
    res.json({ users });
  })
);
