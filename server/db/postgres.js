import pg from 'pg';
import { ApiError } from '../utils/errors.js';

const { Pool } = pg;

function rowUser(row, includePassword = false) {
  if (!row) return null;
  const user = {
    id: Number(row.id),
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at?.toISOString?.() || row.created_at
  };

  if (includePassword) {
    user.passwordHash = row.password_hash;
  }

  return user;
}

function dateOnly(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function rowProject(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    description: row.description,
    createdBy: Number(row.created_by),
    createdByName: row.created_by_name || 'Unknown',
    membersCount: Number(row.members_count || 0),
    tasksCount: Number(row.tasks_count || 0),
    openTasks: Number(row.open_tasks || 0),
    overdueTasks: Number(row.overdue_tasks || 0),
    createdAt: row.created_at?.toISOString?.() || row.created_at
  };
}

function rowTask(row) {
  if (!row) return null;
  const dueDate = dateOnly(row.due_date);
  const status = row.status;
  const today = new Date().toISOString().slice(0, 10);

  return {
    id: Number(row.id),
    projectId: Number(row.project_id),
    projectName: row.project_name || 'Unknown project',
    title: row.title,
    description: row.description,
    status,
    priority: row.priority,
    dueDate,
    assigneeId: row.assignee_id === null ? null : Number(row.assignee_id),
    assigneeName: row.assignee_name || null,
    createdBy: Number(row.created_by),
    creatorName: row.creator_name || 'Unknown',
    overdue: Boolean(dueDate && dueDate < today && status !== 'DONE'),
    createdAt: row.created_at?.toISOString?.() || row.created_at,
    updatedAt: row.updated_at?.toISOString?.() || row.updated_at
  };
}

export class PostgresStore {
  constructor(databaseUrl) {
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes('railway') || databaseUrl.includes('render') ? { rejectUnauthorized: false } : false
    });
  }

  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN', 'MEMBER')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS projects (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        description TEXT,
        created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS project_members (
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN', 'MEMBER')) DEFAULT 'MEMBER',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (project_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title VARCHAR(140) NOT NULL,
        description TEXT,
        status VARCHAR(20) NOT NULL CHECK (status IN ('TODO', 'IN_PROGRESS', 'DONE')) DEFAULT 'TODO',
        priority VARCHAR(20) NOT NULL CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')) DEFAULT 'MEDIUM',
        due_date DATE,
        assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_project_members_user ON project_members(user_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
    `);
  }

  async countUsers() {
    const result = await this.pool.query('SELECT COUNT(*)::int AS count FROM users');
    return Number(result.rows[0].count);
  }

  async createUser({ name, email, passwordHash, role }) {
    try {
      const result = await this.pool.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, email, role, created_at`,
        [name, email, passwordHash, role]
      );
      return rowUser(result.rows[0]);
    } catch (error) {
      if (error.code === '23505') {
        throw new ApiError(409, 'Email is already registered');
      }
      throw error;
    }
  }

  async getUserByEmail(email) {
    const result = await this.pool.query(
      'SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = $1',
      [email]
    );
    return rowUser(result.rows[0], true);
  }

  async getUserById(id) {
    const result = await this.pool.query('SELECT id, name, email, role, created_at FROM users WHERE id = $1', [id]);
    return rowUser(result.rows[0]);
  }

  async listUsers() {
    const result = await this.pool.query('SELECT id, name, email, role, created_at FROM users ORDER BY name ASC');
    return result.rows.map((row) => rowUser(row));
  }

  async createProject({ name, description, createdBy }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const projectResult = await client.query(
        `INSERT INTO projects (name, description, created_by)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [name, description || null, createdBy]
      );
      const projectId = projectResult.rows[0].id;
      await client.query(
        `INSERT INTO project_members (project_id, user_id, role)
         VALUES ($1, $2, 'ADMIN')
         ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
        [projectId, createdBy]
      );
      await client.query('COMMIT');
      return this.getProjectById(projectId);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  projectSelect(whereClause) {
    return `
      SELECT
        p.*,
        creator.name AS created_by_name,
        (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id)::int AS members_count,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id)::int AS tasks_count,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status <> 'DONE')::int AS open_tasks,
        (
          SELECT COUNT(*)
          FROM tasks t
          WHERE t.project_id = p.id AND t.status <> 'DONE' AND t.due_date < CURRENT_DATE
        )::int AS overdue_tasks
      FROM projects p
      JOIN users creator ON creator.id = p.created_by
      ${whereClause}
    `;
  }

  async listProjects(user) {
    const result = await this.pool.query(
      `${this.projectSelect(`
        WHERE ($1 = 'ADMIN' OR EXISTS (
          SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = $2
        ))
      `)}
      ORDER BY p.created_at DESC`,
      [user.role, user.id]
    );
    return result.rows.map(rowProject);
  }

  async getProjectById(projectId) {
    const result = await this.pool.query(`${this.projectSelect('WHERE p.id = $1')}`, [projectId]);
    return rowProject(result.rows[0]);
  }

  async getProjectForUser(projectId, user) {
    const result = await this.pool.query(
      `${this.projectSelect(`
        WHERE p.id = $1
        AND ($2 = 'ADMIN' OR EXISTS (
          SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = $3
        ))
      `)}`,
      [projectId, user.role, user.id]
    );
    return rowProject(result.rows[0]);
  }

  async listProjectMembers(projectId) {
    const result = await this.pool.query(
      `SELECT u.id, u.name, u.email, u.role, pm.role AS project_role, pm.created_at AS joined_at
       FROM project_members pm
       JOIN users u ON u.id = pm.user_id
       WHERE pm.project_id = $1
       ORDER BY u.name ASC`,
      [projectId]
    );

    return result.rows.map((row) => ({
      id: Number(row.id),
      name: row.name,
      email: row.email,
      role: row.role,
      projectRole: row.project_role,
      joinedAt: row.joined_at?.toISOString?.() || row.joined_at
    }));
  }

  async addProjectMember({ projectId, email, role }) {
    const user = await this.getUserByEmail(email);
    if (!user) {
      throw new ApiError(404, 'No user found with that email');
    }

    const project = await this.getProjectById(projectId);
    if (!project) {
      throw new ApiError(404, 'Project not found');
    }

    await this.pool.query(
      `INSERT INTO project_members (project_id, user_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [projectId, user.id, role]
    );

    return this.listProjectMembers(projectId);
  }

  async isProjectMember(projectId, userId) {
    const result = await this.pool.query(
      'SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2 LIMIT 1',
      [projectId, userId]
    );
    return result.rowCount > 0;
  }

  async createTask({ projectId, title, description, status, priority, dueDate, assigneeId, createdBy }) {
    const project = await this.getProjectById(projectId);
    if (!project) {
      throw new ApiError(404, 'Project not found');
    }

    if (assigneeId && !(await this.isProjectMember(projectId, assigneeId))) {
      throw new ApiError(400, 'Assignee must be a project member');
    }

    const result = await this.pool.query(
      `INSERT INTO tasks (project_id, title, description, status, priority, due_date, assignee_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [projectId, title, description || null, status, priority, dueDate || null, assigneeId || null, createdBy]
    );
    return this.getTaskById(result.rows[0].id);
  }

  taskSelect(whereClause) {
    return `
      SELECT
        t.*,
        p.name AS project_name,
        assignee.name AS assignee_name,
        creator.name AS creator_name
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN users creator ON creator.id = t.created_by
      LEFT JOIN users assignee ON assignee.id = t.assignee_id
      ${whereClause}
    `;
  }

  async listTasks(user, filters = {}) {
    const values = [user.role, user.id];
    const clauses = [
      `($1 = 'ADMIN' OR EXISTS (
        SELECT 1 FROM project_members pm WHERE pm.project_id = t.project_id AND pm.user_id = $2
      ))`
    ];

    if (filters.projectId) {
      values.push(Number(filters.projectId));
      clauses.push(`t.project_id = $${values.length}`);
    }

    if (filters.assignedToMe === true) {
      values.push(user.id);
      clauses.push(`t.assignee_id = $${values.length}`);
    }

    const result = await this.pool.query(
      `${this.taskSelect(`WHERE ${clauses.join(' AND ')}`)}
       ORDER BY t.status ASC, t.due_date ASC NULLS LAST, t.created_at DESC`,
      values
    );
    return result.rows.map(rowTask);
  }

  async getTaskById(taskId) {
    const result = await this.pool.query(`${this.taskSelect('WHERE t.id = $1')}`, [taskId]);
    return rowTask(result.rows[0]);
  }

  async updateTask(taskId, updates) {
    const task = await this.getTaskById(taskId);
    if (!task) {
      throw new ApiError(404, 'Task not found');
    }

    if (updates.assigneeId && !(await this.isProjectMember(task.projectId, updates.assigneeId))) {
      throw new ApiError(400, 'Assignee must be a project member');
    }

    const fields = [];
    const values = [];
    const columnMap = {
      title: 'title',
      description: 'description',
      assigneeId: 'assignee_id',
      status: 'status',
      priority: 'priority',
      dueDate: 'due_date'
    };

    for (const [key, value] of Object.entries(updates)) {
      if (!Object.hasOwn(columnMap, key)) continue;
      values.push(value === '' ? null : value);
      fields.push(`${columnMap[key]} = $${values.length}`);
    }

    if (fields.length === 0) {
      return task;
    }

    values.push(taskId);
    await this.pool.query(
      `UPDATE tasks
       SET ${fields.join(', ')}, updated_at = NOW()
       WHERE id = $${values.length}`,
      values
    );
    return this.getTaskById(taskId);
  }

  async deleteTask(taskId) {
    const result = await this.pool.query('DELETE FROM tasks WHERE id = $1', [taskId]);
    return result.rowCount > 0;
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
