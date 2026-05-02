import { ApiError } from '../utils/errors.js';

function publicUser(user) {
  if (!user) return null;
  const { passwordHash, ...safeUser } = user;
  return { ...safeUser };
}

function parseDateOnly(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function isOverdue(task) {
  if (!task.dueDate || task.status === 'DONE') return false;
  return task.dueDate < new Date().toISOString().slice(0, 10);
}

export class MemoryStore {
  constructor() {
    this.users = [];
    this.projects = [];
    this.projectMembers = [];
    this.tasks = [];
    this.nextUserId = 1;
    this.nextProjectId = 1;
    this.nextTaskId = 1;
  }

  async init() {}

  async countUsers() {
    return this.users.length;
  }

  async createUser({ name, email, passwordHash, role }) {
    if (this.users.some((user) => user.email === email)) {
      throw new ApiError(409, 'Email is already registered');
    }

    const user = {
      id: this.nextUserId++,
      name,
      email,
      passwordHash,
      role,
      createdAt: new Date().toISOString()
    };
    this.users.push(user);
    return publicUser(user);
  }

  async getUserByEmail(email) {
    return this.users.find((user) => user.email === email) || null;
  }

  async getUserById(id) {
    return publicUser(this.users.find((user) => user.id === Number(id)));
  }

  async listUsers() {
    return this.users
      .map(publicUser)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async createProject({ name, description, createdBy }) {
    const now = new Date().toISOString();
    const project = {
      id: this.nextProjectId++,
      name,
      description: description || null,
      createdBy,
      createdAt: now
    };
    this.projects.push(project);
    this.projectMembers.push({ projectId: project.id, userId: createdBy, role: 'ADMIN', createdAt: now });
    return this.hydrateProject(project);
  }

  hydrateProject(project) {
    const projectTasks = this.tasks.filter((task) => task.projectId === project.id);
    const creator = this.users.find((user) => user.id === project.createdBy);

    return {
      ...project,
      createdByName: creator?.name || 'Unknown',
      membersCount: this.projectMembers.filter((member) => member.projectId === project.id).length,
      tasksCount: projectTasks.length,
      openTasks: projectTasks.filter((task) => task.status !== 'DONE').length,
      overdueTasks: projectTasks.filter(isOverdue).length
    };
  }

  async listProjects(user) {
    const visibleProjects =
      user.role === 'ADMIN'
        ? this.projects
        : this.projects.filter((project) =>
            this.projectMembers.some((member) => member.projectId === project.id && member.userId === user.id)
          );

    return visibleProjects
      .map((project) => this.hydrateProject(project))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getProjectById(projectId) {
    const project = this.projects.find((item) => item.id === Number(projectId));
    return project ? this.hydrateProject(project) : null;
  }

  async getProjectForUser(projectId, user) {
    const project = await this.getProjectById(projectId);
    if (!project) return null;
    if (user.role === 'ADMIN') return project;

    const isMember = this.projectMembers.some(
      (member) => member.projectId === Number(projectId) && member.userId === user.id
    );
    return isMember ? project : null;
  }

  async listProjectMembers(projectId) {
    return this.projectMembers
      .filter((member) => member.projectId === Number(projectId))
      .map((member) => {
        const user = this.users.find((item) => item.id === member.userId);
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          projectRole: member.role,
          joinedAt: member.createdAt
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async addProjectMember({ projectId, email, role }) {
    const project = this.projects.find((item) => item.id === Number(projectId));
    if (!project) {
      throw new ApiError(404, 'Project not found');
    }

    const user = this.users.find((item) => item.email === email);
    if (!user) {
      throw new ApiError(404, 'No user found with that email');
    }

    const existing = this.projectMembers.find(
      (member) => member.projectId === Number(projectId) && member.userId === user.id
    );

    if (existing) {
      existing.role = role;
    } else {
      this.projectMembers.push({
        projectId: Number(projectId),
        userId: user.id,
        role,
        createdAt: new Date().toISOString()
      });
    }

    return this.listProjectMembers(projectId);
  }

  async isProjectMember(projectId, userId) {
    return this.projectMembers.some(
      (member) => member.projectId === Number(projectId) && member.userId === Number(userId)
    );
  }

  hydrateTask(task) {
    const project = this.projects.find((item) => item.id === task.projectId);
    const assignee = this.users.find((user) => user.id === task.assigneeId);
    const creator = this.users.find((user) => user.id === task.createdBy);

    return {
      ...task,
      projectName: project?.name || 'Unknown project',
      assigneeName: assignee?.name || null,
      creatorName: creator?.name || 'Unknown',
      overdue: isOverdue(task)
    };
  }

  async createTask({ projectId, title, description, status, priority, dueDate, assigneeId, createdBy }) {
    const project = this.projects.find((item) => item.id === Number(projectId));
    if (!project) {
      throw new ApiError(404, 'Project not found');
    }

    if (assigneeId && !(await this.isProjectMember(projectId, assigneeId))) {
      throw new ApiError(400, 'Assignee must be a project member');
    }

    const now = new Date().toISOString();
    const task = {
      id: this.nextTaskId++,
      projectId: Number(projectId),
      title,
      description: description || null,
      status,
      priority,
      dueDate: parseDateOnly(dueDate),
      assigneeId: assigneeId || null,
      createdBy,
      createdAt: now,
      updatedAt: now
    };

    this.tasks.push(task);
    return this.hydrateTask(task);
  }

  async listTasks(user, filters = {}) {
    const projectId = filters.projectId ? Number(filters.projectId) : null;
    const assignedToMe = filters.assignedToMe === true;
    const visibleProjectIds =
      user.role === 'ADMIN'
        ? new Set(this.projects.map((project) => project.id))
        : new Set(
            this.projectMembers.filter((member) => member.userId === user.id).map((member) => member.projectId)
          );

    return this.tasks
      .filter((task) => visibleProjectIds.has(task.projectId))
      .filter((task) => !projectId || task.projectId === projectId)
      .filter((task) => !assignedToMe || task.assigneeId === user.id)
      .map((task) => this.hydrateTask(task))
      .sort((a, b) => {
        if (a.status !== b.status) return a.status.localeCompare(b.status);
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }

  async getTaskById(taskId) {
    const task = this.tasks.find((item) => item.id === Number(taskId));
    return task ? this.hydrateTask(task) : null;
  }

  async updateTask(taskId, updates) {
    const task = this.tasks.find((item) => item.id === Number(taskId));
    if (!task) {
      throw new ApiError(404, 'Task not found');
    }

    if (updates.assigneeId && !(await this.isProjectMember(task.projectId, updates.assigneeId))) {
      throw new ApiError(400, 'Assignee must be a project member');
    }

    const normalized = {
      ...updates,
      dueDate: Object.hasOwn(updates, 'dueDate') ? parseDateOnly(updates.dueDate) : undefined
    };

    for (const [key, value] of Object.entries(normalized)) {
      if (value !== undefined) {
        task[key] = value;
      }
    }

    task.updatedAt = new Date().toISOString();
    return this.hydrateTask(task);
  }

  async deleteTask(taskId) {
    const before = this.tasks.length;
    this.tasks = this.tasks.filter((task) => task.id !== Number(taskId));
    return before !== this.tasks.length;
  }

  async dashboardStats(user) {
    const tasks = await this.listTasks(user);
    const projects = await this.listProjects(user);

    return {
      totalProjects: projects.length,
      totalTasks: tasks.length,
      todo: tasks.filter((task) => task.status === 'TODO').length,
      inProgress: tasks.filter((task) => task.status === 'IN_PROGRESS').length,
      done: tasks.filter((task) => task.status === 'DONE').length,
      overdue: tasks.filter((task) => task.overdue).length,
      assignedToMe: tasks.filter((task) => task.assigneeId === user.id && task.status !== 'DONE').length
    };
  }
}
