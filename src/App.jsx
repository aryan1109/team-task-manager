import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Eye,
  EyeOff,
  FolderKanban,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  Trash2,
  UserPlus,
  UserRound,
  Users
} from 'lucide-react';
import { apiRequest, clearStoredToken, getStoredToken, storeToken } from './api.js';

const emptyLoginForm = { email: '', password: '' };
const emptySignupForm = { name: '', email: '', password: '', confirmPassword: '', adminInviteCode: '' };
const emptyProjectForm = { name: '', description: '' };
const emptyMemberForm = { projectId: '', email: '', role: 'MEMBER' };
const emptyTaskForm = {
  projectId: '',
  title: '',
  description: '',
  assigneeId: '',
  priority: 'MEDIUM',
  status: 'TODO',
  dueDate: ''
};

const statusLabels = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  DONE: 'Done'
};

const priorityLabels = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High'
};

function formatDate(date) {
  if (!date) return 'No date';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(`${date}T00:00:00`));
}

function App() {
  const [token, setToken] = useState(getStoredToken());
  const [user, setUser] = useState(null);
  const [stats, setStats] = useState(null);
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [projectMembers, setProjectMembers] = useState([]);
  const [activeAdminTab, setActiveAdminTab] = useState('task');
  const [projectForm, setProjectForm] = useState(emptyProjectForm);
  const [memberForm, setMemberForm] = useState(emptyMemberForm);
  const [taskForm, setTaskForm] = useState(emptyTaskForm);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(Boolean(token));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const isAdmin = user?.role === 'ADMIN';

  async function request(path, options = {}) {
    return apiRequest(path, { ...options, token });
  }

  async function loadWorkspace(nextToken = token, nextUser = user) {
    if (!nextToken) return;
    setLoading(true);
    setError('');
    try {
      const [statsData, projectsData, tasksData, usersData] = await Promise.all([
        apiRequest('/api/dashboard', { token: nextToken }),
        apiRequest('/api/projects', { token: nextToken }),
        apiRequest('/api/tasks', { token: nextToken }),
        nextUser?.role === 'ADMIN'
          ? apiRequest('/api/users', { token: nextToken })
          : Promise.resolve({ users: [] })
      ]);

      setStats(statsData.stats);
      setProjects(projectsData.projects);
      setTasks(tasksData.tasks);
      setUsers(usersData.users);

      const firstProjectId = selectedProjectId || projectsData.projects[0]?.id || '';
      if (firstProjectId) {
        setSelectedProjectId(String(firstProjectId));
        setMemberForm((current) => ({ ...current, projectId: String(firstProjectId) }));
        setTaskForm((current) => ({ ...current, projectId: String(firstProjectId) }));
        await loadProjectMembers(firstProjectId, nextToken);
      } else {
        setProjectMembers([]);
      }
    } catch (loadError) {
      if (loadError.status === 401) {
        handleLogout();
      } else {
        setError(loadError.message);
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadProjectMembers(projectId, nextToken = token) {
    if (!projectId) {
      setProjectMembers([]);
      return;
    }
    const data = await apiRequest(`/api/projects/${projectId}`, { token: nextToken });
    setProjectMembers(data.members);
  }

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    let mounted = true;
    setLoading(true);
    apiRequest('/api/auth/me', { token })
      .then(({ user: nextUser }) => {
        if (!mounted) return;
        setUser(nextUser);
        return loadWorkspace(token, nextUser);
      })
      .catch(() => {
        if (!mounted) return;
        handleLogout();
      })
      .finally(() => mounted && setLoading(false));

    return () => {
      mounted = false;
    };
  }, [token]);

  const filteredTasks = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return tasks.filter((task) => {
      const matchesStatus = statusFilter === 'ALL' || task.status === statusFilter;
      const matchesSearch =
        !normalizedQuery ||
        task.title.toLowerCase().includes(normalizedQuery) ||
        task.projectName.toLowerCase().includes(normalizedQuery) ||
        (task.assigneeName || '').toLowerCase().includes(normalizedQuery);
      return matchesStatus && matchesSearch;
    });
  }, [query, statusFilter, tasks]);

  const taskColumns = useMemo(
    () => ({
      TODO: filteredTasks.filter((task) => task.status === 'TODO'),
      IN_PROGRESS: filteredTasks.filter((task) => task.status === 'IN_PROGRESS'),
      DONE: filteredTasks.filter((task) => task.status === 'DONE')
    }),
    [filteredTasks]
  );

  async function handleAuth(mode, form) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await apiRequest(`/api/auth/${mode}`, {
        method: 'POST',
        body: form
      });
      storeToken(data.token);
      setUser(data.user);
      setToken(data.token);
      setNotice(mode === 'signup' ? 'Account created' : 'Signed in');
      await loadWorkspace(data.token, data.user);
    } catch (authError) {
      setError(authError.message);
    } finally {
      setBusy(false);
    }
  }

  function handleLogout() {
    clearStoredToken();
    setToken('');
    setUser(null);
    setStats(null);
    setProjects([]);
    setTasks([]);
    setUsers([]);
    setProjectMembers([]);
    setSelectedProjectId('');
  }

  async function handleCreateProject(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await request('/api/projects', { method: 'POST', body: projectForm });
      setNotice('Project created');
      setProjectForm(emptyProjectForm);
      setSelectedProjectId(String(data.project.id));
      await loadWorkspace();
    } catch (formError) {
      setError(formError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMember(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/api/projects/${memberForm.projectId}/members`, {
        method: 'POST',
        body: { email: memberForm.email, role: memberForm.role }
      });
      setNotice('Member added');
      setMemberForm((current) => ({ ...current, email: '', role: 'MEMBER' }));
      await loadWorkspace();
    } catch (formError) {
      setError(formError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTask(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request('/api/tasks', {
        method: 'POST',
        body: {
          ...taskForm,
          projectId: Number(taskForm.projectId),
          assigneeId: taskForm.assigneeId ? Number(taskForm.assigneeId) : null
        }
      });
      setNotice('Task created');
      setTaskForm((current) => ({
        ...emptyTaskForm,
        projectId: current.projectId
      }));
      await loadWorkspace();
    } catch (formError) {
      setError(formError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleProjectChange(projectId) {
    setSelectedProjectId(projectId);
    setMemberForm((current) => ({ ...current, projectId }));
    setTaskForm((current) => ({ ...current, projectId, assigneeId: '' }));
    try {
      await loadProjectMembers(projectId);
    } catch (projectError) {
      setError(projectError.message);
    }
  }

  async function handleStatusChange(task, status) {
    setError('');
    setNotice('');
    try {
      await request(`/api/tasks/${task.id}`, { method: 'PATCH', body: { status } });
      setNotice('Task updated');
      await loadWorkspace();
    } catch (taskError) {
      setError(taskError.message);
    }
  }

  async function handleDeleteTask(taskId) {
    setError('');
    setNotice('');
    try {
      await request(`/api/tasks/${taskId}`, { method: 'DELETE' });
      setNotice('Task deleted');
      await loadWorkspace();
    } catch (taskError) {
      setError(taskError.message);
    }
  }

  if (token && loading && !user) {
    return (
      <main className="auth-layout">
        <section className="auth-panel">
          <div className="auth-brand">
            <FolderKanban aria-hidden="true" />
            <div>
              <h1>Team Task Manager</h1>
              <p>Loading workspace</p>
            </div>
          </div>
        </section>
      </main>
    );
  }

  if (!token || !user) {
    return <AuthScreen busy={busy} error={error} onErrorReset={() => setError('')} onSubmit={handleAuth} />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-mark">
          <FolderKanban aria-hidden="true" />
        </div>
        <div>
          <h1>Team Task Manager</h1>
          <p>{user.name}</p>
        </div>
        <div className="topbar-actions">
          <span className={`role-badge ${user.role === 'ADMIN' ? 'admin' : 'member'}`}>
            {user.role === 'ADMIN' ? <Shield aria-hidden="true" /> : <Users aria-hidden="true" />}
            {user.role}
          </span>
          <button className="icon-button" type="button" title="Refresh" onClick={() => loadWorkspace()} disabled={loading}>
            <RefreshCw aria-hidden="true" />
          </button>
          <button className="icon-button" type="button" title="Log out" onClick={handleLogout}>
            <LogOut aria-hidden="true" />
          </button>
        </div>
      </header>

      <main>
        {(error || notice) && (
          <div className={`toast ${error ? 'error' : 'success'}`} role="status">
            {error || notice}
          </div>
        )}

        <section className="metric-grid" aria-label="Dashboard metrics">
          <Metric icon={FolderKanban} label="Projects" value={stats?.totalProjects ?? 0} tone="teal" />
          <Metric icon={ClipboardList} label="Tasks" value={stats?.totalTasks ?? 0} tone="ink" />
          <Metric icon={CalendarDays} label="To do" value={stats?.todo ?? 0} tone="amber" />
          <Metric icon={RefreshCw} label="In progress" value={stats?.inProgress ?? 0} tone="blue" />
          <Metric icon={CheckCircle2} label="Done" value={stats?.done ?? 0} tone="green" />
          <Metric icon={Shield} label="Overdue" value={stats?.overdue ?? 0} tone="red" />
        </section>

        <section className="workspace-grid">
          <div className="main-panel">
            <div className="panel-heading">
              <div>
                <h2>Tasks</h2>
                <p>{stats?.assignedToMe ?? 0} open assigned to you</p>
              </div>
              <div className="task-tools">
                <label className="search-box">
                  <Search aria-hidden="true" />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search tasks"
                    aria-label="Search tasks"
                  />
                </label>
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter status">
                  <option value="ALL">All</option>
                  <option value="TODO">To do</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="DONE">Done</option>
                </select>
              </div>
            </div>

            <div className="task-board">
              {Object.entries(statusLabels).map(([status, label]) => (
                <section className="task-column" key={status} aria-label={label}>
                  <div className="column-title">
                    <span>{label}</span>
                    <strong>{taskColumns[status].length}</strong>
                  </div>
                  <div className="task-list">
                    {taskColumns[status].map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        canEdit={isAdmin || task.assigneeId === user.id}
                        canDelete={isAdmin}
                        onStatusChange={handleStatusChange}
                        onDelete={handleDeleteTask}
                      />
                    ))}
                    {taskColumns[status].length === 0 && <div className="empty-slot">No tasks</div>}
                  </div>
                </section>
              ))}
            </div>
          </div>

          <aside className="side-panel">
            <div className="panel-heading compact">
              <div>
                <h2>Projects</h2>
                <p>{projects.length} active</p>
              </div>
            </div>
            <div className="project-list">
              {projects.map((project) => (
                <button
                  type="button"
                  className={`project-row ${String(project.id) === String(selectedProjectId) ? 'active' : ''}`}
                  key={project.id}
                  onClick={() => handleProjectChange(String(project.id))}
                >
                  <span>
                    <strong>{project.name}</strong>
                    <small>{project.membersCount} members</small>
                  </span>
                  <em>{project.openTasks}</em>
                </button>
              ))}
              {projects.length === 0 && <div className="empty-slot">No projects</div>}
            </div>

            {isAdmin && (
              <div className="admin-tools">
                <div className="segmented" role="tablist" aria-label="Admin tools">
                  <button
                    type="button"
                    className={activeAdminTab === 'task' ? 'active' : ''}
                    onClick={() => setActiveAdminTab('task')}
                  >
                    Task
                  </button>
                  <button
                    type="button"
                    className={activeAdminTab === 'project' ? 'active' : ''}
                    onClick={() => setActiveAdminTab('project')}
                  >
                    Project
                  </button>
                  <button
                    type="button"
                    className={activeAdminTab === 'member' ? 'active' : ''}
                    onClick={() => setActiveAdminTab('member')}
                  >
                    Member
                  </button>
                </div>

                {activeAdminTab === 'task' && (
                  <TaskForm
                    busy={busy}
                    form={taskForm}
                    projects={projects}
                    members={projectMembers}
                    onChange={setTaskForm}
                    onProjectChange={handleProjectChange}
                    onSubmit={handleCreateTask}
                  />
                )}
                {activeAdminTab === 'project' && (
                  <ProjectForm busy={busy} form={projectForm} onChange={setProjectForm} onSubmit={handleCreateProject} />
                )}
                {activeAdminTab === 'member' && (
                  <MemberForm
                    busy={busy}
                    form={memberForm}
                    projects={projects}
                    users={users}
                    members={projectMembers}
                    onChange={setMemberForm}
                    onProjectChange={handleProjectChange}
                    onSubmit={handleAddMember}
                  />
                )}
              </div>
            )}
          </aside>
        </section>
      </main>
    </div>
  );
}

function AuthScreen({ busy, error, onErrorReset, onSubmit }) {
  const [mode, setMode] = useState('login');
  const [loginForm, setLoginForm] = useState(emptyLoginForm);
  const [signupForm, setSignupForm] = useState(emptySignupForm);
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState('');

  const isSignup = mode === 'signup';
  const activeForm = isSignup ? signupForm : loginForm;
  const visibleError = localError || error;

  function update(field, value) {
    setLocalError('');
    onErrorReset();
    if (isSignup) {
      setSignupForm((current) => ({ ...current, [field]: value }));
    } else {
      setLoginForm((current) => ({ ...current, [field]: value }));
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setShowPassword(false);
    setLocalError('');
    onErrorReset();
  }

  function submit(event) {
    event.preventDefault();
    const email = activeForm.email.trim().toLowerCase();

    if (isSignup && signupForm.password !== signupForm.confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    const payload = isSignup
      ? {
          name: signupForm.name.trim(),
          email,
          password: signupForm.password,
          adminInviteCode: signupForm.adminInviteCode.trim() || undefined
        }
      : {
          email,
          password: loginForm.password
        };

    onSubmit(mode, payload);
  }

  return (
    <main className="auth-layout">
      <section className="auth-panel">
        <div className="auth-brand">
          <FolderKanban aria-hidden="true" />
          <div>
            <h1>Team Task Manager</h1>
            <p>{isSignup ? 'Create your workspace account' : 'Sign in to your workspace'}</p>
          </div>
        </div>

        <div className="segmented wide">
          <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => switchMode('login')}>
            Sign in
          </button>
          <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => switchMode('signup')}>
            Create account
          </button>
        </div>

        <form className="stack-form auth-form" onSubmit={submit} autoComplete="on">
          {isSignup && (
            <label>
              Name
              <span className="input-shell">
                <UserRound aria-hidden="true" />
                <input
                  name="name"
                  type="text"
                  value={signupForm.name}
                  onChange={(event) => update('name', event.target.value)}
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                />
              </span>
            </label>
          )}
          <label>
            Email
            <span className="input-shell">
              <Mail aria-hidden="true" />
              <input
                name={isSignup ? 'email' : 'username'}
                type="email"
                value={activeForm.email}
                onChange={(event) => update('email', event.target.value)}
                required
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete={isSignup ? 'email' : 'username'}
              />
            </span>
          </label>
          <label>
            Password
            <span className="input-shell">
              <Lock aria-hidden="true" />
              <input
                name={isSignup ? 'new-password' : 'password'}
                type={showPassword ? 'text' : 'password'}
                value={activeForm.password}
                onChange={(event) => update('password', event.target.value)}
                required
                minLength={8}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
              />
              <button
                className="inline-icon-button"
                type="button"
                title={showPassword ? 'Hide password' : 'Show password'}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button>
            </span>
          </label>
          {isSignup && (
            <label>
              Confirm password
              <span className="input-shell">
                <Lock aria-hidden="true" />
                <input
                  name="confirm-password"
                  type="password"
                  value={signupForm.confirmPassword}
                  onChange={(event) => update('confirmPassword', event.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </span>
            </label>
          )}
          {isSignup && (
            <label>
              Admin invite code
              <span className="input-shell">
                <Lock aria-hidden="true" />
                <input
                  name="admin-invite-code"
                  type="password"
                  value={signupForm.adminInviteCode}
                  onChange={(event) => update('adminInviteCode', event.target.value)}
                  maxLength={120}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </span>
            </label>
          )}
          {visibleError && (
            <div className="form-error" role="alert">
              {visibleError}
            </div>
          )}
          <button className="primary-button" type="submit" disabled={busy}>
            {isSignup ? <Plus aria-hidden="true" /> : <LogIn aria-hidden="true" />}
            {busy ? 'Working...' : isSignup ? 'Create account' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  );
}

function Metric({ icon: Icon, label, value, tone }) {
  return (
    <div className={`metric ${tone}`}>
      <Icon aria-hidden="true" />
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function TaskCard({ task, canEdit, canDelete, onStatusChange, onDelete }) {
  return (
    <article className={`task-card priority-${task.priority.toLowerCase()} ${task.overdue ? 'overdue' : ''}`}>
      <div className="task-card-top">
        <span className={`status-chip ${task.status.toLowerCase()}`}>{statusLabels[task.status]}</span>
        <span className={`priority-chip ${task.priority.toLowerCase()}`}>{priorityLabels[task.priority]}</span>
      </div>
      <h3>{task.title}</h3>
      {task.description && <p>{task.description}</p>}
      <dl className="task-meta">
        <div>
          <dt>Project</dt>
          <dd>{task.projectName}</dd>
        </div>
        <div>
          <dt>Owner</dt>
          <dd>{task.assigneeName || 'Unassigned'}</dd>
        </div>
        <div>
          <dt>Due</dt>
          <dd className={task.overdue ? 'danger-text' : ''}>{formatDate(task.dueDate)}</dd>
        </div>
      </dl>
      <div className="task-actions">
        <select
          value={task.status}
          onChange={(event) => onStatusChange(task, event.target.value)}
          disabled={!canEdit}
          aria-label={`Update ${task.title} status`}
        >
          <option value="TODO">To do</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="DONE">Done</option>
        </select>
        {canDelete && (
          <button className="icon-button danger" type="button" title="Delete task" onClick={() => onDelete(task.id)}>
            <Trash2 aria-hidden="true" />
          </button>
        )}
      </div>
    </article>
  );
}

function ProjectForm({ busy, form, onChange, onSubmit }) {
  return (
    <form className="stack-form" onSubmit={onSubmit}>
      <label>
        Name
        <input value={form.name} onChange={(event) => onChange({ ...form, name: event.target.value })} required />
      </label>
      <label>
        Description
        <textarea
          value={form.description}
          onChange={(event) => onChange({ ...form, description: event.target.value })}
          rows="3"
        />
      </label>
      <button className="primary-button" type="submit" disabled={busy}>
        <Plus aria-hidden="true" />
        Create project
      </button>
    </form>
  );
}

function MemberForm({ busy, form, projects, users, members, onChange, onProjectChange, onSubmit }) {
  const memberEmails = new Set(members.map((member) => member.email));

  return (
    <form className="stack-form" onSubmit={onSubmit}>
      <label>
        Project
        <select
          value={form.projectId}
          onChange={(event) => {
            onProjectChange(event.target.value);
            onChange({ ...form, projectId: event.target.value });
          }}
          required
        >
          <option value="">Select project</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        User
        <select value={form.email} onChange={(event) => onChange({ ...form, email: event.target.value })} required>
          <option value="">Select user</option>
          {users.map((item) => (
            <option key={item.id} value={item.email}>
              {item.name} ({item.email}){memberEmails.has(item.email) ? ' - added' : ''}
            </option>
          ))}
        </select>
      </label>
      <label>
        Project role
        <select value={form.role} onChange={(event) => onChange({ ...form, role: event.target.value })}>
          <option value="MEMBER">Member</option>
          <option value="ADMIN">Admin</option>
        </select>
      </label>
      <button className="primary-button" type="submit" disabled={busy || !form.projectId || !form.email}>
        <UserPlus aria-hidden="true" />
        Add member
      </button>
    </form>
  );
}

function TaskForm({ busy, form, projects, members, onChange, onProjectChange, onSubmit }) {
  return (
    <form className="stack-form" onSubmit={onSubmit}>
      <label>
        Project
        <select
          value={form.projectId}
          onChange={(event) => {
            onProjectChange(event.target.value);
            onChange({ ...form, projectId: event.target.value, assigneeId: '' });
          }}
          required
        >
          <option value="">Select project</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Title
        <input value={form.title} onChange={(event) => onChange({ ...form, title: event.target.value })} required />
      </label>
      <label>
        Description
        <textarea
          value={form.description}
          onChange={(event) => onChange({ ...form, description: event.target.value })}
          rows="3"
        />
      </label>
      <div className="form-row">
        <label>
          Assignee
          <select value={form.assigneeId} onChange={(event) => onChange({ ...form, assigneeId: event.target.value })}>
            <option value="">Unassigned</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select value={form.priority} onChange={(event) => onChange({ ...form, priority: event.target.value })}>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>
          Status
          <select value={form.status} onChange={(event) => onChange({ ...form, status: event.target.value })}>
            <option value="TODO">To do</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="DONE">Done</option>
          </select>
        </label>
        <label>
          Due date
          <input type="date" value={form.dueDate} onChange={(event) => onChange({ ...form, dueDate: event.target.value })} />
        </label>
      </div>
      <button className="primary-button" type="submit" disabled={busy || !form.projectId}>
        <Save aria-hidden="true" />
        Save task
      </button>
    </form>
  );
}

export default App;
