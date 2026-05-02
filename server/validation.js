import { z } from 'zod';

const requiredText = (label, max = 120) =>
  z.string().trim().min(2, `${label} must be at least 2 characters`).max(max, `${label} is too long`);

const optionalText = (max = 500) =>
  z.preprocess((value) => (value === '' ? null : value), z.string().trim().max(max).nullable()).optional();

const nullableDate = z.preprocess(
  (value) => (value === '' ? null : value),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format').nullable()
).optional();

const optionalInviteCode = z
  .preprocess((value) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed || undefined;
  }, z.string().max(120).optional())
  .optional();

export const signupSchema = z.object({
  name: requiredText('Name', 100),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  adminInviteCode: optionalInviteCode
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required')
});

export const projectSchema = z.object({
  name: requiredText('Project name', 100),
  description: optionalText(700)
});

export const memberSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  role: z.enum(['ADMIN', 'MEMBER']).default('MEMBER')
});

export const taskStatusSchema = z.enum(['TODO', 'IN_PROGRESS', 'DONE']);
export const taskPrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);

export const taskCreateSchema = z.object({
  projectId: z.coerce.number().int().positive(),
  title: requiredText('Task title', 140),
  description: optionalText(900),
  assigneeId: z.preprocess(
    (value) => (value === '' || value === undefined ? null : value),
    z.coerce.number().int().positive().nullable().optional()
  ),
  status: taskStatusSchema.default('TODO'),
  priority: taskPrioritySchema.default('MEDIUM'),
  dueDate: nullableDate
});

export const taskUpdateSchema = z
  .object({
    title: requiredText('Task title', 140).optional(),
    description: optionalText(900),
    assigneeId: z.preprocess(
      (value) => (value === '' || value === undefined ? undefined : value),
      z.coerce.number().int().positive().nullable().optional()
    ),
    status: taskStatusSchema.optional(),
    priority: taskPrioritySchema.optional(),
    dueDate: nullableDate
  })
  .refine((value) => Object.keys(value).length > 0, 'At least one task field is required');

export const statusOnlySchema = z.object({
  status: taskStatusSchema
});
