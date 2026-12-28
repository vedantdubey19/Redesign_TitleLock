# Phase 2 | Authentication and identity

Approved for local demo implementation under REDTIT-7. REDTIT-8 covers the UI. REDTIT-3 is a separate provider decision.

## 2A | Existing accounts only

```mermaid
sequenceDiagram
    participant UI as Browser via Next.js
    participant API as FastAPI auth
    participant DB as PostgreSQL
    participant SMS as Delivery adapter
    UI->>API: Request OTP by phone or badge
    API->>DB: Enforce limits and resolve enrolled destination
    API->>SMS: Deliver to registered contact if eligible
    API-->>UI: Generic accepted response
    UI->>API: Submit identifier and code
    API->>DB: Lock challenge, validate and consume, create session
    API-->>UI: Access token, rotating refresh token and public user fields
    UI->>API: GET /api/auth/me
    API->>DB: Check active session, account and role
    API-->>UI: Current identity
```

Propose a single auth module with routes, schemas, service, SQL repository and a delivery interface. Use synthetic fixtures and a test delivery adapter first. Disable delivery outside test or explicit local mode until a provider is approved. No live registrar rollout until stronger authentication is agreed.

| Route under /api/auth | Request | Result |
| --- | --- | --- |
| POST /citizen/otp/request | phone | 202 challenge_id |
| POST /registrar/otp/request | badge | 202 challenge_id |
| POST /citizen/otp/verify | phone, challenge_id, code | 200 user and tokens |
| POST /registrar/otp/verify | badge, challenge_id, code | 200 user and tokens |
| GET /me | access token | 200 id, username, name, role |
| POST /logout | access token | 204 revoke and clear |
| POST /refresh | refresh token | 200 new access and refresh tokens |

Route signup challenges exclusively to the signup endpoint. Never accept a caller-selected role or identifier alone as proof. New accounts receive CITIZEN. Preserve OWNER, BUYER, NOMINEE and REGISTRAR labels from enrolled accounts. Deny other roles until explicitly supported.

## Storage and failure handling

- accounts hold UUID, username, display name, role, active status, enrolled phone and optional unique registrar badge. Enforce unique citizen phone. Registrar delivery uses the stored destination only.
- otp_challenges bind a keyed code digest to account, purpose, role and challenge ID. Proposed limits are five minutes, five attempts, 60 seconds between sends and rolling limits per identifier and IP. Invalidate earlier codes on resend. Commit failed attempts. Consume and create the session atomically.
- sessions hold hashes of opaque access and refresh tokens, account ID and timestamps. Access tokens last 10 minutes. Refresh rotates both tokens and extends activity up to 30 minutes idle and eight hours absolute. Every protected API call validates the access token, current account and role.
- Use generic errors for invalid credentials (401), insufficient permissions (403), throttling (429) and service outages (503). Avoid account disclosure through request responses. Keep secrets, codes and identifiers out of logs and chain records.

## Frontend cutover and tests

AuthContext keeps both tokens in memory. Next.js forwards the Authorization header. A full reload requires OTP sign-in. Refresh requests are limited to visible tabs with recent user activity. OTP requests, OTP verification, signup and health checks are session bootstrap exceptions. The refresh endpoint requires the refresh token. Network errors return 503 and cannot trigger demo authentication. Do not mix demo identities with real data.

Test expiry, replay, simultaneous verification, resend, role confusion, disabled users, throttling, logout, rejected origins and unavailable dependencies. Test bearer forwarding and outages through Next.js before enabling the integration.

## 2B | Citizen signup

Approved demo default for REDTIT-3. Use the phone number and OTP for verification. The signup form also accepts a display name. The optional Aadhaar field stays local to the form, and FastAPI rejects Aadhaar data. Label success as phone verified. Leave Aadhaar linkage unchecked. This is separate from login and grants no ownership or official privileges.

1. POST /api/auth/citizen/otp/request with phone and purpose signup. Normalize the number and apply limits before invoking a separate OTP delivery adapter. Return a generic 202 with an opaque challenge ID. Never return the code.
2. POST /api/auth/signup with challenge_id, code and optional full_name. Resolve the phone from the server-side challenge. Check purpose, expiry, attempt count and single use. In one transaction consume the challenge and create a unique citizen account. Prevent duplicate signup races. Create the session in the same transaction. Return 201 with tokens and take the user to the citizen workspace.
3. Test login-code rejection, changed phone, replay, expiry, concurrent signup, SMS failure and absence of Aadhaar data. Coordinate the current form change with REDTIT-2.

### Future required linkage mode

Select the mode on the server. With consent, check the exact Aadhaar and phone pair before generating any signup OTP. On mismatch stop registration. On timeout or ambiguous results stop and offer retry. Never downgrade a failed check to phone-only. Bind a successful result to the same normalized phone and signup challenge. Invalidate it on number change. Only then send an OTP through a separate provider. Keep Aadhaar out of logs, storage and blockchain.

Before enabling a sandbox, test synthetic pairs with the same Aadhaar and two distinct numbers. Only the matching pair may trigger OTP delivery. Keep simulated results separate from live verification.

[Perfios](https://perfios.ai/aadhaar-verification-api/) offers free test credits but its public description does not establish exact phone matching. [Surepass](https://surepass.io/aadhaar-phone-link-check-api/) describes a linkage check but free access for that endpoint remains unconfirmed.
