import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

export const dashboardRouter = Router();

dashboardRouter.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const stats = await req.app.locals.store.dashboardStats(req.user);
    res.json({ stats });
  })
);
