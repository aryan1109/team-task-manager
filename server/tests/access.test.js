import assert from 'node:assert/strict';
import test from 'node:test';

process.env.JWT_SECRET ||= 'test-only-jwt-secret';
process.env.ADMIN_INVITE_CODE ||= 'test-admin-invite';

const { createApp } = await import('../app.js');
const { MemoryStore } = await import('../db/memory.js');

async function startTestServer() {
  const app = await createApp({ store: new MemoryStore(), seed: false });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function request(path, { method = 'GET', body, token } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = response.status === 204 ? null : await response.json();
    return { response, data };
  }

  return { server, request };
}

test('admin and member permissions protect project task workflows', async (t) => {
  const { server, request } = await startTestServer();
  t.after(() => server.close());

  const adminSignup = await request('/api/auth/signup', {
    method: 'POST',
    body: {
      name: 'Admin User',
      email: 'admin@test.com',
      password: 'Admin123!',
      adminInviteCode: process.env.ADMIN_INVITE_CODE
    }
  });
  assert.equal(adminSignup.response.status, 201);
  assert.equal(adminSignup.data.user.role, 'ADMIN');

  const memberSignup = await request('/api/auth/signup', {
    method: 'POST',
    body: { name: 'Member User', email: 'member@test.com', password: 'Member123!' }
  });
  assert.equal(memberSignup.response.status, 201);
  assert.equal(memberSignup.data.user.role, 'MEMBER');

  const deniedTaskCreate = await request('/api/tasks', {
    method: 'POST',
    token: memberSignup.data.token,
    body: { projectId: 1, title: 'Should not work' }
  });
  assert.equal(deniedTaskCreate.response.status, 403);

  const projectCreate = await request('/api/projects', {
    method: 'POST',
    token: adminSignup.data.token,
    body: { name: 'Client Portal', description: 'Build the release board' }
  });
  assert.equal(projectCreate.response.status, 201);

  const hiddenProjects = await request('/api/projects', { token: memberSignup.data.token });
  assert.equal(hiddenProjects.data.projects.length, 0);

  const addMember = await request(`/api/projects/${projectCreate.data.project.id}/members`, {
    method: 'POST',
    token: adminSignup.data.token,
    body: { email: 'member@test.com', role: 'MEMBER' }
  });
  assert.equal(addMember.response.status, 201);

  const assignedTask = await request('/api/tasks', {
    method: 'POST',
    token: adminSignup.data.token,
    body: {
      projectId: projectCreate.data.project.id,
      title: 'Wire dashboard metrics',
      assigneeId: memberSignup.data.user.id,
      priority: 'HIGH',
      status: 'TODO'
    }
  });
  assert.equal(assignedTask.response.status, 201);

  const visibleProjects = await request('/api/projects', { token: memberSignup.data.token });
  assert.equal(visibleProjects.data.projects.length, 1);

  const statusUpdate = await request(`/api/tasks/${assignedTask.data.task.id}`, {
    method: 'PATCH',
    token: memberSignup.data.token,
    body: { status: 'DONE' }
  });
  assert.equal(statusUpdate.response.status, 200);
  assert.equal(statusUpdate.data.task.status, 'DONE');
});

test('signup only grants admin with the configured invite code', async (t) => {
  const { server, request } = await startTestServer();
  t.after(() => server.close());

  const firstUserWithoutInvite = await request('/api/auth/signup', {
    method: 'POST',
    body: { name: 'First User', email: 'first-user@test.com', password: 'Member123!' }
  });
  assert.equal(firstUserWithoutInvite.response.status, 201);
  assert.equal(firstUserWithoutInvite.data.user.role, 'MEMBER');

  const wrongInvite = await request('/api/auth/signup', {
    method: 'POST',
    body: {
      name: 'Wrong Invite',
      email: 'wrong-invite@test.com',
      password: 'Member123!',
      adminInviteCode: 'not-the-code'
    }
  });
  assert.equal(wrongInvite.response.status, 201);
  assert.equal(wrongInvite.data.user.role, 'MEMBER');

  const correctInvite = await request('/api/auth/signup', {
    method: 'POST',
    body: {
      name: 'Invited Admin',
      email: 'invited-admin@test.com',
      password: 'Admin123!',
      adminInviteCode: process.env.ADMIN_INVITE_CODE
    }
  });
  assert.equal(correctInvite.response.status, 201);
  assert.equal(correctInvite.data.user.role, 'ADMIN');
});

test('project members cannot update tasks assigned to someone else', async (t) => {
  const { server, request } = await startTestServer();
  t.after(() => server.close());

  const admin = await request('/api/auth/signup', {
    method: 'POST',
    body: {
      name: 'Admin',
      email: 'admin2@test.com',
      password: 'Admin123!',
      adminInviteCode: process.env.ADMIN_INVITE_CODE
    }
  });
  const firstMember = await request('/api/auth/signup', {
    method: 'POST',
    body: { name: 'First Member', email: 'first@test.com', password: 'Member123!' }
  });
  const secondMember = await request('/api/auth/signup', {
    method: 'POST',
    body: { name: 'Second Member', email: 'second@test.com', password: 'Member123!' }
  });

  const project = await request('/api/projects', {
    method: 'POST',
    token: admin.data.token,
    body: { name: 'Ops Board' }
  });

  await request(`/api/projects/${project.data.project.id}/members`, {
    method: 'POST',
    token: admin.data.token,
    body: { email: 'first@test.com', role: 'MEMBER' }
  });
  await request(`/api/projects/${project.data.project.id}/members`, {
    method: 'POST',
    token: admin.data.token,
    body: { email: 'second@test.com', role: 'MEMBER' }
  });

  const task = await request('/api/tasks', {
    method: 'POST',
    token: admin.data.token,
    body: {
      projectId: project.data.project.id,
      title: 'Prepare data export',
      assigneeId: firstMember.data.user.id
    }
  });

  const forbiddenUpdate = await request(`/api/tasks/${task.data.task.id}`, {
    method: 'PATCH',
    token: secondMember.data.token,
    body: { status: 'IN_PROGRESS' }
  });

  assert.equal(forbiddenUpdate.response.status, 403);
});
