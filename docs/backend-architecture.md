# TitleLock backend proposal

Phase 1 approved for REDTIT-7. FastAPI owns business rules. Next.js may proxy requests. Existing frontend demo behavior remains until the relevant API replacements are approved. Use the Redesign TitleLock team in Linear. Before adding or changing a feature, document its data flow, API, failure cases and tests, obtain Shubham's approval, then implement and update Linear.

## First decision

Build one stateless FastAPI application under backend/ with a single PostgreSQL database. Keep business rules inside feature modules and share configuration, database connections and error handling. Add modules only as their features are approved.

```mermaid
flowchart LR
  Browser --> Next[Next.js /api]
  Next -->|TITLELOCK_API_URL| API[FastAPI]
  API --> Health[Health and readiness]
  Health -->|readiness only| DB[(PostgreSQL)]
  API -. future .-> Features[Identity, parcels, transfers]
  Features -.-> DB
  DB -. pending operations .-> Worker[Settlement worker]
  Worker -.-> Registry[Solidity registry]
```

## Phase 1 scope

- Create the app factory, environment settings, pooled psycopg connections, migration baseline and local setup instructions. Keep port 5000 compatible with the existing proxy.
- GET /api/health returns 200 when the process is live. GET /api/ready checks the database with a timeout and returns 503 on failure. Exclude secrets and exception details from responses.
- Test both endpoints with PostgreSQL available and unavailable, run migrations on an empty database and smoke-test direct API calls. Leave frontend files unchanged.

## Separate decisions for later features

The Next.js proxy currently calls handleDemoApi on network errors. Before connecting real workflows, explicitly gate demo data and test that outages cannot produce simulated successful writes. Review the dedicated properties route separately.

For REDTIT-3, coordinate the verification API with REDTIT-2 and REDTIT-8. Agree on the provider, mock boundaries, data retention and access rules before implementation. Keep Aadhaar and OTP data off-chain.

For transfers, propose saving a pending transfer and an outbox entry in one database transaction. A worker checks the operation ID and existing receipts before retrying. Confirm ownership changes only after matching a finalized registry event. Reconcile conflicting or uncertain results before further transfers. Decide signing authority, finality and contract reuse in a separate review.

Use TITLELOCK_Blockchain as a reference for FastAPI, PostgreSQL and Solidity interfaces. No legacy data import, chain deployment or feature migration is included in phase 1.
