# School portal architecture

The repository contains a React/Vite frontend and an Express backend. Both have
their own dependencies and scripts; the root package supplies convenience
commands. Preserve the public route contracts and role checks when changing a
feature.

## Frontend

- `frontend/src/pages` contains portal and public pages. The attendance feature
  currently lives in `frontend/src/attendance`, with role-specific pages and
  shared components.
- `frontend/src/components` contains shared shell and ERP UI components.
- `frontend/src/services/api.js` is the shared Axios client. API endpoints and
  authorization remain server-enforced; UI visibility is not an access check.
- `frontend/src/hooks` and `queryClient.mjs` manage server-state queries and
  invalidation through React Query. `context` owns authentication and theme
  state; local component state is appropriate for transient UI controls.
- `frontend/src/config` resolves frontend configuration. Browser-exposed Vite
  variables are public and must never contain secrets.

## Backend

- `backend/src/server.js` sets up middleware, health checks, database guards,
  caching and error handling. Route registration is centralized in
  `backend/src/routes/registerApiRoutes.js`; its ordering and injected public
  cache and admission limiter are intentional.
- `routes` define endpoints and middleware; `controllers` handle HTTP requests;
  `services` contain shared domain operations; `models` define persistence;
  `config` handles environment and database integration.
- MongoDB is required when configured. Local file emulation is for non-production
  use when no MongoDB URI is configured; it must not replace an unavailable
  configured database silently.
- Environment variables belong in local deployment configuration, not source
  files. Never commit credentials, tokens, database exports or real student data.

## Safe verification

Run `npm run frontend:build` at the repository root for the frontend build.
For backend integration checks, use `npm --prefix backend run test:isolated-mongo
-- --all`. This uses a temporary in-memory MongoDB instance; tests must not be
pointed at production or staging databases. Attendance browser checks use
`npm --prefix frontend run test:attendance-browser` and isolated fixtures.
Pure attendance utility checks can be run with `npm --prefix frontend run
test:attendance-unit`.

## Refactoring boundaries

This codebase still has feature logic in some page components, mixed naming and
legacy scripts. Move one domain at a time, preserving imports, API response
shapes, authorization, audit records and existing tests. Remove a file only
after checking runtime imports, scripts and deployment references; historical
reports or operational scripts should not be assumed unused. Add targeted
behavior tests before changing calculations, database writes or permissions.

## Audit and next phases

- The repository already has domain directories, a shared API client, React
  Query, auth/theme contexts, environment configuration and shared ERP controls.
  Avoid introducing a second state library or API client without a specific need.
- Some attendance pages still combine data fetching, filtering and rendering.
  Extract domain selectors and API operations incrementally, with tests for
  session scoping, totals and permissions.
- Review the remaining frontend and backend domains individually for repeated
  logic and inconsistent error handling. Route and model contracts need coverage
  before moving or deleting code; a project-wide dead-code removal has not yet
  been performed.
- Document each domain's data flow and configuration as it is verified. Do not
  interpret this overview as proof that every endpoint or UI error path has been
  audited.
