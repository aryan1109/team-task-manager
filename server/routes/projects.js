import { Router } from 'express';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { memberSchema, projectSchema } from '../validation.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const projectsRouter = Router();

projectsRouter.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const projects = await req.app.locals.store.listProjects(req.user);
    res.json({ projects });
  })
);

projectsRouter.post(
  '/',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const data = projectSchema.parse(req.body);
    const project = await req.app.locals.store.createProject({
      ...data,
      createdBy: req.user.id
    });
    res.status(201).json({ project });
  })
);

projectsRouter.get(
  '/:projectId',
  authenticate,
  asyncHandler(async (req, res) => {
    const project = await req.app.locals.store.getProjectForUser(Number(req.params.projectId), req.user);
    if (!project) {
      throw new ApiError(404, 'Project not found');
    }

    const [members, tasks] = await Promise.all([
      req.app.locals.store.listProjectMembers(project.id),
      req.app.locals.store.listTasks(req.user, { projectId: project.id })
    ]);

    res.json({ project, members, tasks });
  })
);

projectsRouter.post(
  '/:projectId/members',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const data = memberSchema.parse(req.body);
    const project = await req.app.locals.store.getProjectById(Number(req.params.projectId));
    if (!project) {
      throw new ApiError(404, 'Project not found');
    }

    const members = await req.app.locals.store.addProjectMember({
      projectId: project.id,
      email: data.email,
      role: data.role
    });
    res.status(201).json({ members });
  })
);
