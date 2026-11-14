# TrillionAI Connect

**Private proprietary connector backend** for AppForge, TrillionAI Marketing and TrillionAI Manager. This repository will grow into a shared Node.js service and Flutter account-management interface, using our independently implemented connectors. Source reference archives remain in separate repositories.

## First engineering milestone (feature branch)

The first implementation is an **actual callable Node.js/TypeScript service** with:
- A bearer service-principal authentication boundary. Service identities and authorised tenants are configured server-side; callers cannot choose arbitrary tenant IDs.
- Strict action permissions and an independently versioned connector manifest.
- A **real, read-only GitHub adapter** using the official GitHub REST API with a pre-authorised connection token; returned data is validated and trimmed. It is not a mock adapter.
- Mocked provider responses in tests to exercise the real adapter without live GitHub credentials, paid services or a deployment.
- JSON body size limit, request timeouts, upstream failure reporting and no logging of token values.
- A local-only server bind, `127.0.0.1`, until a production gateway and identity integration are qualified.

**Scope boundaries:** No OAuth onboarding, secure persistent secrets vault, Flutter management UI, production gateway, distributed rate limiter, auditable PostgreSQL history, Stripe/Google connectors, customer-facing entitlements or deployed service yet. This must not be described as a finished cross-product integration platform.

## Setup on Linux (Node.js 22+)

1. `npm install --no-audit --no-fund`
2. Create a securely stored environment configuration matching `.env.example`. Never commit real credentials.
3. Generate a long random service bearer token, then its lowercase SHA-256 digest (e.g. `printf %s 'YOUR_RANDOM_TOKEN' | sha256sum`). Configure the **digest**, not the bearer secret, in `CONNECT_SERVICE_KEYS_JSON`; store the real bearer token only in authorised calling services.
4. Set a GitHub token in the environment variable named by the tenant's `GITHUB_CONNECTIONS_JSON` record. The connector uses this token only for an authenticated `GET /user/repos` request. Grant only the read permissions needed; do **not** use a personal owner token for customers.
5. `npm run check`, then `npm start` once configuration is supplied. Node does not auto-load `.env` by default; use an approved secret injection mechanism or shell environment export.

## API contract

- `GET /health`: basic liveness, not proof of provider connectivity.
- `GET /v1/connectors`: requires `connectors:read`.
- `POST /v1/actions/github.repositories.list`: requires `github:repos:read`, bearer principal and `Content-Type: application/json`. Body: `{"connectionId":"github-main"}`. Tenant derived from verified service identity.

Example expected response *shape* (not live sample): `{"repositories":[{"id":123,"fullName":"org/repository","private":true,"htmlUrl":"https://github.com/org/repository"}]}`.

## Security and commercial launch gates

The initial implementation uses static environment-injected service key digests and provider tokens, **not** production-grade dynamic customer onboarding. Before a public deployment:
- Verify callers via a managed gateway with mTLS or strongly scoped JWT issuance, rotation, revocation and audited service-to-service grants; use TrillionAI Identity where appropriate.
- Encrypt per-tenant GitHub App/OAuth credentials in a managed vault with refresh/revoke and durable storage; no raw credentials in agent prompts, Flutter binaries, logs or git.
- Add distributed rate limits, outbound egress allowlists, idempotency, queue/retry controls, webhook signature validation, metering and incident observability.
- Authenticate customer sessions in the backend; authorise every connection against the true customer tenant.
- Build Flutter account connections UI against user-session API endpoints (not private service tokens).
- Add production load/recovery and authorization tests, dependency lock file and security scanning, and confirm cost budget.
- Do not reconnect Fly.io, launch paid infrastructure or claim live customer functionality without explicit approval.

## Development status and tests

`npm run check` compiles the strict TypeScript code and runs Node's real HTTP integration tests with an in-process mock GitHub HTTP response. The CI workflow is configured on feature branches and pull requests. Passing the source review alone is not equivalent to CI passing. Until a green execution is observed, status remains **implementation committed; tests unverified**.
