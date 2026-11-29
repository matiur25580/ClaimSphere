# ClaimSphere

**Enterprise Insurance Policy & Claims Operations Platform**

ClaimSphere is a multi-tenant insurance operations platform built around policy registration, First Notice of Loss (FNOL), claims intake, evidence metadata review, claim lifecycle governance and finance-controlled settlement. It combines a React/TypeScript client, an Express/TypeScript API and MongoDB persistence in a modular-monolith workspace.

The project is designed around an important control: consequential claim outcomes remain with authorized human reviewers. The repository does not currently implement AI-generated fraud scores, automated coverage decisions or AI claim adjudication.

## Project status

The following milestones are merged into `main`:

1. **Enterprise foundation** — TypeScript workspaces, API/web applications, MongoDB connection, configuration, Docker Compose and CI.
2. **Authentication and multi-tenancy** — bcrypt credentials, access JWTs, rotating refresh sessions, organization memberships and server-side role checks.
3. **Policy registry and claims intake** — tenant-scoped policy records, FNOL, claims lifecycle, assignment, evidence metadata review, settlement and audit events.

The browser application includes registration/login, session restoration/logout and a live Claims Workspace that reads policy and claim data from the authenticated API. The wider executive dashboard layout still contains illustrative demo content; do not interpret its sample charts or activity as live operational data.

**Current pull request boundary:** PRs #4–#8 are open follow-up fixes and stacked changes. They are not part of `main` until merged. This README documents the current `main` implementation, not those pending changes.

## Who it serves

- **Policyholders** — review their own policy and claim records and submit a loss notice against their own in-force policy.
- **Claims managers and organization administrators** — register policies, assign adjusters and govern claim workflows.
- **Claims adjusters and fraud investigators** — review assigned/authorized claims, progress investigations and review evidence metadata.
- **Finance officers** — perform authorized claim decisions where permitted and record settlement after approval.
- **Auditors** — read tenant-scoped claim and event history.

## Core capabilities on `main`

### 1. Enterprise identity and organization tenancy

- User registration creates a user, organization, owner membership and refresh session.
- Login issues a short-lived access JWT and an HttpOnly refresh cookie.
- Passwords are hashed using bcrypt (default 12 rounds).
- Refresh tokens are opaque random values; only SHA-256 hashes are persisted.
- Refresh rotation invalidates the previous session; reuse of a revoked token revokes its token family.
- Each authenticated API request validates the active user, organization, membership and session against MongoDB.
- Organization scope and role are derived from the verified membership, not trusted from request-body organization IDs.
- Membership roles include `platform_admin`, `organization_admin`, `claims_manager`, `claims_adjuster`, `fraud_investigator`, `finance_officer`, `auditor`, `policyholder` and `repair_partner`.

### 2. Policy registry

- Organization admins and claims managers can register policies for active policyholder memberships in the same organization.
- Policy records include policy number, product line, insured item, coverage summary, coverage limit, deductible, currency and effective/expiry dates.
- Policy numbers are unique within an organization.
- A policy is active only when its effective window includes the current time; future-effective policies remain drafts until eligible for activation.
- Policyholders can list only their own policies; claims staff can list the organization portfolio.
- Policy and claim money values are stored as integer minor currency units to avoid floating-point currency arithmetic.

### 3. First Notice of Loss (FNOL) and claim intake

- Create a claim against an organization-owned policy that is active and covers the date of loss.
- Policyholders can report a loss only against their own policy.
- Future loss dates are rejected.
- The estimated loss must use the policy currency and cannot exceed the policy coverage limit.
- Claims receive a collision-resistant claim number and start in `submitted`.
- Claim lists support status/severity filters and bounded pagination.
- Policyholders are restricted to their own claims; claims staff access is tenant-scoped.

Supported loss types include collision, theft, property damage, water damage, fire, medical, travel disruption, liability and other.

### 4. Claim lifecycle and human review

The API validates transitions against a finite state map and role permissions:

```text
submitted → triage
triage → under_review | awaiting_documents | investigation
under_review → awaiting_documents | investigation | approved | rejected
awaiting_documents → under_review | investigation
investigation → under_review | approved | rejected
approved → settled
rejected → closed
settled → closed
```

- Claim transitions create actor-attributed event records.
- Approval/rejection requires a reasoned decision note.
- A claim creator cannot approve or reject their own claim.
- Adjuster assignment is restricted to active tenant members with the claims-adjuster role.
- Closed, rejected and settled claims cannot be newly assigned through the assignment workflow.

### 5. Evidence metadata review

- Register evidence metadata with file name, allowed MIME type, declared size, SHA-256 checksum, category and opaque storage reference.
- Declared evidence size is limited to 25 MiB; checksum and storage-reference formats are validated.
- Evidence starts in `pending_review`; an authorized reviewer can accept or reject it.
- Rejection requires a reason.
- Evidence registration/review and its claim event are committed in the same MongoDB transaction.

**Important storage boundary:** the API records metadata only. There is no binary upload, private object-storage provider, malware scanner or evidence download endpoint in the current implementation. A production storage adapter must verify the actual object, checksum, MIME signature, authorization, malware scan, encryption and retention policy before accepting a storage reference.

### 6. Settlement and audit history

- Settlement is restricted to organization admins and finance officers.
- Only approved claims can be settled.
- Settlement amount is checked against the policy limit after deductible.
- Claim mutations and corresponding actor-attributed event records are committed together using MongoDB transactions.
- Claim events are modeled as immutable records and can be read with claim details.

Deploy the API against a MongoDB replica set (including a suitable managed replica-set deployment) because the claim workflow uses transactions. A tamper-evident external audit export and transactional outbox remain recommended production hardening.

## Illustrative dashboard gallery

The following 12 original SVG concepts illustrate insurance operations workflows and possible information hierarchy. **They are documentation mockups, not screenshots of a deployed application.** All claim numbers, organization names, counts, dates, policy references, statuses and financial values are synthetic examples. Some capabilities depicted are API concepts rather than existing frontend screens.

### 1. Claims operations overview

<p><img src="docs/readme-dashboard/01-claims-operations-overview.svg" alt="Illustrative ClaimSphere claims operations overview with synthetic metrics" width="100%"/></p>

### 2. Policy registry

<p><img src="docs/readme-dashboard/02-policy-registry.svg" alt="Illustrative tenant-scoped insurance policy registry" width="100%"/></p>

### 3. First Notice of Loss

<p><img src="docs/readme-dashboard/03-first-notice-of-loss.svg" alt="Illustrative First Notice of Loss intake workflow" width="100%"/></p>

### 4. Claim triage workbench

<p><img src="docs/readme-dashboard/04-claim-triage-workbench.svg" alt="Illustrative claim triage queue and severity overview" width="100%"/></p>

### 5. Claim lifecycle timeline

<p><img src="docs/readme-dashboard/05-claim-lifecycle-timeline.svg" alt="Illustrative claim lifecycle and event history" width="100%"/></p>

### 6. Adjuster assignment

<p><img src="docs/readme-dashboard/06-adjuster-assignment.svg" alt="Illustrative adjuster assignment and workload" width="100%"/></p>

### 7. Evidence review desk

<p><img src="docs/readme-dashboard/07-evidence-review-desk.svg" alt="Illustrative evidence metadata review desk" width="100%"/></p>

### 8. Coverage and policy validation

<p><img src="docs/readme-dashboard/08-coverage-and-policy-validation.svg" alt="Illustrative policy coverage and loss validation checks" width="100%"/></p>

### 9. Review and decision controls

<p><img src="docs/readme-dashboard/09-review-and-decision-controls.svg" alt="Illustrative independent claim review and decision controls" width="100%"/></p>

### 10. Settlement and finance

<p><img src="docs/readme-dashboard/10-settlement-and-finance.svg" alt="Illustrative finance settlement workflow" width="100%"/></p>

### 11. Tenant security and roles

<p><img src="docs/readme-dashboard/11-tenant-security-and-roles.svg" alt="Illustrative organization tenant security and role permissions" width="100%"/></p>

### 12. Audit governance and roadmap

<p><img src="docs/readme-dashboard/12-audit-governance-and-roadmap.svg" alt="Illustrative ClaimSphere audit governance and roadmap" width="100%"/></p>

## Architecture

ClaimSphere uses a **modular-monolith** architecture. The browser is an untrusted client; authentication identifies the principal, and authorization separately verifies membership, role and resource access. Tenant scope is resolved from the authenticated membership.

```text
ClaimSphere/
├── apps/
│   ├── api/
│   │   └── src/
│   │       ├── config/          # Environment and database setup
│   │       ├── middleware/      # Authentication, errors, not-found
│   │       ├── models/          # User, organization, policy, claim, evidence, events
│   │       ├── routes/          # Auth, organization, policy and claims APIs
│   │       ├── security/        # Token helpers and tests
│   │       └── services/        # Sessions, claim rules and workflows
│   └── web/src/
│       ├── App.tsx              # Auth/session and dashboard shell
│       └── ClaimsWorkspace.tsx  # Live policy and claim API workspace
├── packages/shared/             # Shared contracts
├── docs/                        # Architecture, roadmap and domain documentation
├── .github/workflows/ci.yml     # GitHub Actions validation
├── docker-compose.yml            # Local MongoDB service
├── .env.example
└── package.json                  # npm workspaces
```

**Request flow:** React client → versioned Express API (`/api/v1`) → authentication/session verification → organization membership and role authorization → validated domain service → MongoDB.

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | React 18, TypeScript, Vite |
| Backend | Node.js 20.11+, Express 4, TypeScript |
| Database | MongoDB 7, Mongoose 8 |
| Validation | Zod |
| Authentication | bcryptjs, JSON Web Tokens, opaque refresh sessions |
| API security | Helmet, credentialed CORS allow-list, request body limits |
| Logging | Pino HTTP |
| Testing | Vitest, Supertest, MongoDB-backed integration tests |
| Workspace | npm workspaces, shared TypeScript package |
| Delivery | Docker Compose, GitHub Actions |

## Getting started

### Prerequisites

- Node.js 20.11 or later
- npm 10.2 or later
- Docker with Docker Compose
- A MongoDB instance (local Docker service is provided)

### 1. Clone the repository

```bash
git clone https://github.com/matiur25580/ClaimSphere.git
cd ClaimSphere
```

### 2. Configure environment

```bash
cp .env.example .env
```

For deployed environments, replace `JWT_ACCESS_SECRET` with a unique random secret of at least 32 characters. Never commit real credentials.

### 3. Start MongoDB and install dependencies

```bash
docker compose up -d mongodb
npm install
```

### 4. Start the API and web client

```bash
npm run dev
```

- Web client: `http://localhost:5173`
- API: `http://localhost:4000`
- API base path: `/api/v1`

## Environment variables

The root `.env.example` is the committed configuration reference.

| Variable | Purpose | Default |
| --- | --- | --- |
| `NODE_ENV` | Runtime mode | `development` |
| `API_PORT` | API port | `4000` |
| `WEB_ORIGIN` | Allowed credentialed web origin | `http://localhost:5173` |
| `MONGODB_URI` | MongoDB connection URI | Local ClaimSphere database |
| `LOG_LEVEL` | Pino log level | `info` |
| `JWT_ACCESS_SECRET` | Access-token signing secret | Development placeholder; replace |
| `ACCESS_TOKEN_TTL` | Access-token lifetime | `15m` |
| `REFRESH_TOKEN_TTL_DAYS` | Refresh session lifetime | `30` days |
| `BCRYPT_ROUNDS` | Password hashing work factor | `12` |

The frontend reads `VITE_API_URL` when provided and otherwise defaults to `http://localhost:4000/api/v1`. Vite-exposed variables are public; never place signing secrets or database credentials in browser configuration.

## API reference

All routes are under `/api/v1`.

### Authentication and organizations

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/auth/register` | Create user, organization, owner membership and session |
| POST | `/auth/login` | Authenticate and establish session |
| POST | `/auth/refresh` | Rotate refresh cookie and issue access token |
| POST | `/auth/logout` | Revoke current refresh-token family |
| GET | `/auth/me` | Read authenticated principal and organization |
| GET | `/organizations` | List active organization memberships |
| POST | `/organizations` | Create organization (authorized role required) |

### Policies and claims

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/policies` | List tenant policies; policyholders see their own |
| POST | `/policies` | Create policy for an active tenant policyholder |
| POST | `/policies/:policyId/activate` | Activate an eligible draft policy |
| GET | `/claims` | Filtered, paginated claims list |
| POST | `/claims` | Submit FNOL against a covered policy |
| GET | `/claims/:claimId` | Claim, evidence metadata and event history |
| POST | `/claims/:claimId/transition` | Apply an allowed claim status transition |
| POST | `/claims/:claimId/assign` | Assign an active tenant adjuster |
| POST | `/claims/:claimId/evidence` | Register evidence metadata |
| PATCH | `/claims/:claimId/evidence/:evidenceId/review` | Accept/reject evidence metadata |
| POST | `/claims/:claimId/settle` | Record authorized settlement |

The exact request schemas, role rules, lifecycle details and evidence boundary are documented in [Policy registry, FNOL and claims intake](docs/policy-and-claims-intake.md).

## Security and production boundaries

Implemented safeguards include:

- bcrypt password hashing and short-lived signed access tokens.
- Hashed refresh-token persistence, token rotation and token-family reuse revocation.
- HttpOnly refresh cookies and production Secure-cookie behavior.
- Helmet, configured CORS origin, JSON/form request-size limits and structured HTTP logging.
- Active user, organization, membership and session verification on authenticated requests.
- Tenant-scoped policy, claim, evidence and event queries.
- Role-based endpoint authorization and ownership checks for policyholders.
- Zod request validation and Mongoose schema constraints/indexes.
- MongoDB transactions for claim mutations and corresponding event writes.
- Separation of claim creation from approval/rejection decisions.

Before real insurance use, the project needs jurisdiction-specific compliance and privacy review, external security assessment, production secret management, HTTPS, shared rate-limit storage for multi-instance deployments, backup/restore and incident-response runbooks, monitoring, and operational controls. A MongoDB replica set is required for transactional workflows.

**Not implemented:** binary evidence upload/storage/download, malware scanning, policyholder invitation/onboarding, email verification, password reset, MFA, fraud scoring, AI document extraction, automated claim adjudication, external insurer integrations, payment rails and production deployment automation. AI is not currently used to decide coverage, fraud or settlement.

## Tests and CI

Run from the repository root:

```bash
npm run typecheck
npm run test
npm run build
```

The GitHub Actions workflow provisions MongoDB 7 and runs:

1. Dependency installation
2. Workspace type-check
3. Unit and integration tests
4. Production dependency audit (`npm audit --omit=dev --audit-level=high`)
5. Workspace build

The CI workflow is configured to run for pushes and pull requests targeting `main` and `feat/**`. A configured workflow does not prove that an individual commit passed; inspect the Actions run for the exact commit.

## Roadmap

Potential next engineering domains, subject to design, validation and acceptance tests:

- Organization invitations and membership administration.
- Policy endorsements, renewals and customer lifecycle.
- Evidence upload adapter, private object storage, malware scanning and authorized retrieval.
- Adjuster inspection scheduling, estimates and findings.
- Workflow routing, approvals, escalation and SLA clocks.
- Explainable fraud indicators and investigation case management with human review.
- Settlement reconciliation, payment integrations and recovery.
- Realtime notifications and operational analytics.
- AI-assisted document extraction with source traceability and human verification.
- External audit export, transactional outbox, concurrency and cross-tenant test hardening.

These are future directions, not claims of delivered functionality. See [docs/ROADMAP.md](docs/ROADMAP.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Engineering documentation

- [Architecture overview](docs/ARCHITECTURE.md)
- [Policy registry, FNOL and claims intake](docs/policy-and-claims-intake.md)
- [Development roadmap](docs/ROADMAP.md)
- [API application bootstrap](apps/api/src/app.ts)
- [CI workflow](.github/workflows/ci.yml)
- [Environment example](.env.example)

## Contributing

Use focused branches and preserve the milestone dependency order. Add tests for both success and failure paths, especially tenant isolation, authorization, lifecycle transitions, independent review and concurrent writes. Update domain documentation when behavior changes. Never commit real policyholder information, evidence documents, credentials or production data.

## License

No formal open-source license is declared in the repository. Treat the project as source-available for portfolio and demonstration purposes unless and until an explicit license is added.
