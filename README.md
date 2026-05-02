# Team Task Manager

A full-stack project and task tracking app with authentication, project membership, task assignment, status tracking, dashboard metrics, and Admin/Member role-based access control.

## Features

- Signup and login with JWT authentication.
- Users become `ADMIN` only when they enter the configured admin invite code; otherwise they become `MEMBER`.
- Admins can create projects, add members, create tasks, assign owners, set due dates, and delete tasks.
- Members can view projects they belong to and update the status of tasks assigned to them.
- Dashboard metrics cover project count, task count, status totals, overdue tasks, and open work assigned to the current user.
- PostgreSQL schema with relational constraints for Railway production deploys.
- Local in-memory mode with demo seed accounts when `DATABASE_URL` is not set.

## Tech Stack

- React + Vite
- Express REST API
- PostgreSQL via `pg` on Railway
- JWT auth, bcrypt password hashing, Zod validation

## Local Setup

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

Create an account from the signup tab. Enter the configured admin invite code only for accounts that should be Admins.

## Environment Variables

Copy `.env.example` to `.env` for local PostgreSQL or set these in Railway:

```bash
PORT=3000
JWT_SECRET=replace-with-a-long-random-secret
ADMIN_INVITE_CODE=replace-with-a-private-admin-invite-code
DATABASE_URL=postgresql://user:password@host:5432/team_task_manager
SEED_ADMIN_EMAIL=
SEED_ADMIN_PASSWORD=
SEED_MEMBER_EMAIL=
SEED_MEMBER_PASSWORD=
```

`DATABASE_URL` is optional locally. It should be set in Railway by attaching a PostgreSQL service.

## API Overview

- `POST /api/auth/signup`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/dashboard`
- `GET /api/projects`
- `POST /api/projects` Admin
- `GET /api/projects/:projectId`
- `POST /api/projects/:projectId/members` Admin
- `GET /api/tasks`
- `POST /api/tasks` Admin
- `PATCH /api/tasks/:taskId` Admin or assigned member
- `DELETE /api/tasks/:taskId` Admin
- `GET /api/users` Admin

## Railway Deployment

1. Push this repo to GitHub.
2. Create a new Railway project from the GitHub repo.
3. Add a Railway PostgreSQL database to the same project.
4. Set `JWT_SECRET`, `ADMIN_INVITE_CODE`, and optional seed account variables in the web service.
5. Confirm Railway exposes `DATABASE_URL` to the service.
6. Deploy. The app builds with `npm run build` and starts with `npm start`.

Health check:

```bash
curl https://your-railway-app.up.railway.app/api/health
```

## Submission Checklist

- Live URL: add the Railway URL after deploy.
- GitHub repo: add the public repository URL.
- README: included.
- Demo video: record login, Admin project/member/task creation, Member status update, and dashboard changes in 2-5 minutes.
