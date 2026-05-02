import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { MemoryStore } from './memory.js';
import { PostgresStore } from './postgres.js';

export function createStore() {
  if (config.databaseUrl) {
    return new PostgresStore(config.databaseUrl);
  }
  return new MemoryStore();
}

export async function seedStore(store) {
  const usersCount = await store.countUsers();
  if (usersCount > 0 || !config.seedAdminEmail || !config.seedAdminPassword) {
    return;
  }

  const admin = await store.createUser({
    name: 'Admin Lead',
    email: config.seedAdminEmail.toLowerCase(),
    passwordHash: await bcrypt.hash(config.seedAdminPassword, 12),
    role: 'ADMIN'
  });

  const member =
    config.seedMemberEmail && config.seedMemberPassword
      ? await store.createUser({
          name: 'Team Member',
          email: config.seedMemberEmail.toLowerCase(),
          passwordHash: await bcrypt.hash(config.seedMemberPassword, 12),
          role: 'MEMBER'
        })
      : null;

  const project = await store.createProject({
    name: 'Website Launch',
    description: 'Coordinate launch tasks across content, engineering, and QA.',
    createdBy: admin.id
  });

  if (member) {
    await store.addProjectMember({ projectId: project.id, email: member.email, role: 'MEMBER' });
  }

  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const nextWeek = new Date(today);
  nextWeek.setDate(today.getDate() + 7);

  await store.createTask({
    projectId: project.id,
    title: 'Finalize homepage QA',
    description: 'Check responsive layout, auth redirects, and dashboard counts.',
    status: 'IN_PROGRESS',
    priority: 'HIGH',
    dueDate: tomorrow.toISOString().slice(0, 10),
    assigneeId: member?.id || null,
    createdBy: admin.id
  });

  await store.createTask({
    projectId: project.id,
    title: 'Publish release checklist',
    description: 'Document deployment steps and rollback owners.',
    status: 'TODO',
    priority: 'MEDIUM',
    dueDate: nextWeek.toISOString().slice(0, 10),
    assigneeId: admin.id,
    createdBy: admin.id
  });
}
