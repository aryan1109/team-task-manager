import { Router } from 'express';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { statusOnlySchema, taskCreateSchema, taskUpdateSchema } from '../validation.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const tasksRouter = Router();

tasksRouter.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const tasks = await req.app.locals.store.listTasks(req.user, {
      projectId: req.query.projectId,
      assignedToMe: req.query.assignedTo === 'me'
    });
    res.json({ tasks });
  })
);

tasksRouter.post(
  '/',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const data = taskCreateSchema.parse(req.body);
    const task = await req.app.locals.store.createTask({
      ...data,
      createdBy: req.user.id
    });
    res.status(201).json({ task });
  })
);

tasksRouter.patch(
  '/:taskId',
  authenticate,
  asyncHandler(async (req, res) => {
    const task = await req.app.locals.store.getTaskById(Number(req.params.taskId));
    if (!task) {
      throw new ApiError(404, 'Task not found');
    }

    const project = await req.app.locals.store.getProjectForUser(task.projectId, req.user);
    if (!project) {
      throw new ApiError(404, 'Task not found');
    }

    if (req.user.role !== 'ADMIN') {
      if (task.assigneeId !== req.user.id) {
        throw new ApiError(403, 'Only the assignee can update this task');
      }
      const data = statusOnlySchema.parse(req.body);
      const updatedTask = await req.app.locals.store.updateTask(task.id, data);
      return res.json({ task: updatedTask });
    }

    const data = taskUpdateSchema.parse(req.body);
    const updatedTask = await req.app.locals.store.updateTask(task.id, data);
    return res.json({ task: updatedTask });
  })
);

tasksRouter.delete(
  '/:taskId',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const deleted = await req.app.locals.store.deleteTask(Number(req.params.taskId));
    if (!deleted) {
      throw new ApiError(404, 'Task not found');
    }
    res.status(204).send();
  })
);
