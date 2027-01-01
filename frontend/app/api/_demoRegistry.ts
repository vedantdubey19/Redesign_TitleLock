import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import mockData from "../../src/data/land-registry-ui-mock-data.json";

type JsonRecord = Record<string, any>;

interface DemoState {
  users: JsonRecord[];
  parcels: JsonRecord[];
  transfers: JsonRecord[];
  successionCases: JsonRecord[];
  notifications: JsonRecord[];
  auditEvents: JsonRecord[];
  riskAssessments: JsonRecord[];
  sessions: Map<string, JsonRecord>;
  refreshTokens: Map<string, string>;
  otps: Map<string, { code: string; subject: string; purpose?: string; expiresAt: number }>;
}

const PHONE_DIRECTORY: Record<string, { userId: string; name: string; roles: string[] }> = {
  "2025550101": { userId: "USR-OWN-001", name: "Rajesh Kumar", roles: ["OWNER", "BUYER"] },
  "2025550102": { userId: "USR-OWN-002", name: "Sunita Kumar", roles: ["OWNER", "NOMINEE"] },
  "2025550103": { userId: "USR-BUY-001", name: "Ritu Bansal", roles: ["BUYER", "OWNER"] },
};

const PUBLIC_PARCEL_FIELDS = [
  "ulpin",
  "survey_number",
  "title_number",
  "locality",
  "district",
  "state",
  "registration_office",
  "area_sqm",
  "land_use",
  "title_status",
  "ownership_type",
  "centroid",
  "boundary",
] as const;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function enrichParcel(raw: JsonRecord): JsonRecord {
  const owners = Array.isArray(raw.owners) ? raw.owners : [];
  const history = Array.isArray(raw.history) ? raw.history : [];
  const policy = raw.ownership_policy || {};
  return {
    ...raw,
    frozen: raw.title_status === "FROZEN" || Boolean(raw.freeze),
    current_owner: owners[0]?.name || "Registered Owner",
    ownership_policy: {
      ...policy,
      required_approvals: policy.owner_approvals_required ?? owners.length ?? 1,
      total_owners: owners.length || 1,
    },
    transfer_history: history.map((h: JsonRecord) => ({
      date: h.date,
      from: h.from_owner,
      to: h.to_owner,
      doc_hash: h.document_hash || h.document_ref,
      type: h.type,
      verification: h.verification,
    })),
  };
}

const closedTransfers = ["COMMITTED", "COMPLETED", "EXPIRED", "REJECTED", "SETTLED"];

function eligibleParcels(state: DemoState) {
  const restricted = ["FROZEN", "DISPUTED", "SUCCESSION_PENDING", "CREDENTIAL_RECOVERY", "BOUNDARY_REVIEW"];
  const pending = new Set(state.transfers.filter(t => !closedTransfers.includes(t.status)).map(t => t.ulpin));
  return state.parcels.filter(parcel =>
    !pending.has(parcel.ulpin) && !restricted.includes(parcel.title_status) &&
    parcel.owners?.length && parcel.owners.every((owner: JsonRecord) =>
      owner.status === "ACTIVE" && owner.credential_status === "ACTIVE")
  );
}

function enrichTransfer(raw: JsonRecord, users: JsonRecord[]): JsonRecord {
  const findUserName = (uid: string | null) =>
    users.find((u) => u.id === uid)?.name || uid || "Registered Party";
  const sellers = (raw.seller_user_ids || []).map(findUserName);
  return {
    ...raw,
    transfer_id: raw.request_id,
    buyer: findUserName(raw.buyer_user_id),
    sellers,
    agreed_price_inr: raw.agreed_price_inr ?? raw.transaction_value_inr ?? 0,
    created_at: raw.created_at ?? raw.transaction_date ?? "2026-09-10",
    risk_score: typeof raw.risk?.score === "number" ? Math.round(raw.risk.score * 100) : 0,
  };
}

function ensureCitizenHasDemoParcels(state: DemoState, user: JsonRecord) {
  if (!user?.id) return;
  const alreadyOwns = state.parcels.some((p) =>
    (p.owners || []).some((o: JsonRecord) => o.user_id === user.id)
  );
  if (alreadyOwns) return;
  const showcaseIds = ["PAR-001", "PAR-002", "PAR-005", "PAR-008", "PAR-012"];
  for (const pid of showcaseIds) {
    const parcel = state.parcels.find((p) => p.id === pid);
    if (!parcel) continue;
    parcel.owners = [
      ...(parcel.owners || []),
      {
        user_id: user.id,
        name: user.name,
        share_percent: parcel.owners?.length ? 50 : 100,
        status: "ACTIVE",
        credential_status: parcel.title_status === "CREDENTIAL_RECOVERY" ? "RECOVERY_PENDING" : "ACTIVE",
      },
    ];
  }
}

function initState(): DemoState {
  const users = clone(mockData.users || []) as JsonRecord[];
  const parcels = (clone(mockData.parcels || []) as JsonRecord[]).map(enrichParcel);
  const transfers = (clone(mockData.transfer_requests || []) as JsonRecord[]).map((t) =>
    enrichTransfer(t, users)
  );
  return {
    users,
    parcels,
    transfers,
    successionCases: clone(mockData.succession_cases || []),
    notifications: (clone(mockData.notifications || []) as JsonRecord[]).map((n) => ({
      ...n,
      notification_id: n.id,
      event_type: n.type || n.title,
    })),
    auditEvents: (clone(mockData.audit_events || []) as JsonRecord[]).map((a) => ({
      ...a,
      event_id: a.id,
      detail: a.detail || { ulpin: a.ulpin, transfer_id: a.transfer_id, case_id: a.case_id },
    })),
    riskAssessments: clone(mockData.risk_assessments || []),
    sessions: new Map(),
    refreshTokens: new Map(),
    otps: new Map(),
  };
}

const g = globalThis as typeof globalThis & { __titlelockDemoStateV3?: DemoState };
function getState(): DemoState {
  if (!g.__titlelockDemoStateV3) {
    g.__titlelockDemoStateV3 = initState();
  }
  return g.__titlelockDemoStateV3;
}

export function safePublicRecord(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(
    PUBLIC_PARCEL_FIELDS.filter((key) => key in record).map((key) => [key, record[key]])
  );
}

export function getDemoSession(authHeader: string | null): JsonRecord | null {
  if (!authHeader) return null;
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  return getState().sessions.get(token) || null;
}

function issueOtp(key: string, subject: string, purpose?: string): { challenge_id: string; demo_code: string } {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const challenge_id = "chg_" + crypto.randomBytes(10).toString("hex");
  const entry = { code, subject, purpose, expiresAt: Date.now() + 5 * 60 * 1000 };
  const otps = getState().otps;
  otps.set(challenge_id, entry);
  otps.set(key, entry);
  return { challenge_id, demo_code: code };
}

function verifyOtp(key: string, code: string, challengeId?: string): { ok: true; subject: string } | { ok: false } {
  const otps = getState().otps;
  const lookupKey = challengeId ? String(challengeId).trim() : key;
  const entry = otps.get(lookupKey) || otps.get(key);
  if (!entry) return { ok: false };
  if (Date.now() > entry.expiresAt) {
    otps.delete(lookupKey);
    otps.delete(key);
    return { ok: false };
  }
  if (entry.code !== String(code || "").trim()) return { ok: false };
  otps.delete(lookupKey);
  otps.delete(key);
  return { ok: true, subject: entry.subject };
}

function createSession(user: JsonRecord, activeRole?: string): JsonRecord {
  const state = getState();
  const accessToken = "tl_" + crypto.randomBytes(20).toString("hex");
  const refreshToken = "tlr_" + crypto.randomBytes(20).toString("hex");
  const roles = Array.isArray(user.roles) && user.roles.length ? user.roles : ["OWNER"];
  const role = activeRole && roles.includes(activeRole) ? activeRole : roles[0];
  const username =
    user.username ||
    user.email?.split("@")[0] ||
    user.name?.toLowerCase().replace(/\s+/g, ".") ||
    user.id;
  const session: JsonRecord = {
    token: accessToken,
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: 600,
    id: user.id,
    user_id: user.id,
    username,
    name: user.name,
    email: user.email || `${username}@demo.local`,
    phone: user.phone || null,
    badge: user.badge || null,
    role,
    roles,
    active_role: role,
    organization: user.organization || "Public Registry",
    designation: user.designation || role,
  };
  session.user = {
    id: session.id,
    user_id: session.user_id,
    username: session.username,
    name: session.name,
    email: session.email,
    phone: session.phone,
    badge: session.badge,
    role: session.role,
    roles: session.roles,
    active_role: session.active_role,
    organization: session.organization,
    designation: session.designation,
  };
  state.sessions.set(accessToken, session);
  state.refreshTokens.set(refreshToken, accessToken);
  return session;
}

async function readJsonBody(request: NextRequest): Promise<JsonRecord> {
  try {
    const text = await request.text();
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

export async function handleDemoApi(
  request: NextRequest,
  subPath: string[]
): Promise<NextResponse> {
  const state = getState();
  const method = request.method.toUpperCase();
  const path = "/" + subPath.map((s) => decodeURIComponent(s)).join("/");
  const authHeader = request.headers.get("authorization");
  const session = getDemoSession(authHeader);

  // --- AUTH ---
  if (path === "/auth/citizen/otp/request" && method === "POST") {
    const body = await readJsonBody(request);
    const phone = String(body.phone || "").replace(/[^0-9]/g, "");
    if (!/^\d{10}$/.test(phone)) {
      return NextResponse.json({ error: "Enter a valid 10-digit phone number." }, { status: 400 });
    }
    const { challenge_id, demo_code } = issueOtp(`citizen:${phone}`, phone, body.purpose);
    return NextResponse.json({ challenge_id, demo_code, phone, expires_in: 300 });
  }

  if (path === "/auth/citizen/otp/verify" && method === "POST") {
    const body = await readJsonBody(request);
    const rawPhone = String(body.phone || "").replace(/[^0-9]/g, "");
    const code = String(body.code || "").trim();
    const challengeId = body.challenge_id ? String(body.challenge_id) : undefined;
    const verified = verifyOtp(`citizen:${rawPhone}`, code, challengeId);
    if (!verified.ok) {
      return NextResponse.json({ error: "Invalid or expired OTP code." }, { status: 401 });
    }
    const phone = rawPhone || verified.subject;

    let user = state.users.find((u) => u.phone === phone);
    if (!user) {
      const mapped = PHONE_DIRECTORY[phone];
      if (mapped) {
        const base = state.users.find((u) => u.id === mapped.userId);
        user = {
          ...(base || {}),
          id: mapped.userId,
          name: mapped.name,
          roles: mapped.roles,
          phone,
          email: base?.email || `${mapped.name.toLowerCase().replace(/\s+/g, ".")}@demo.local`,
        };
      } else {
        user = {
          id: `USR-CIT-${phone.slice(-4)}`,
          name: `Citizen ${phone.slice(-4)}`,
          phone,
          email: `citizen.${phone.slice(-4)}@demo.local`,
          roles: ["OWNER", "BUYER"],
          identity_status: "VERIFIED",
          account_status: "ACTIVE",
        };
        state.users.push(user);
      }
    }
    ensureCitizenHasDemoParcels(state, user);
    return NextResponse.json(createSession(user, user.roles?.[0] || "OWNER"));
  }

  if (path === "/auth/signup" && method === "POST") {
    const body = await readJsonBody(request);
    const challengeId = body.challenge_id ? String(body.challenge_id) : undefined;
    const rawPhone = String(body.phone || "").replace(/[^0-9]/g, "");
    const code = String(body.code || "").trim();
    const fullName = String(body.full_name || "").trim();
    const verified = verifyOtp(`citizen:${rawPhone}`, code, challengeId);
    if (!verified.ok) {
      return NextResponse.json({ error: "Invalid or expired OTP code." }, { status: 401 });
    }
    const phone = rawPhone || verified.subject;
    if (!fullName || !/^\d{10}$/.test(phone)) {
      return NextResponse.json({ error: "Valid name and 10-digit phone are required." }, { status: 400 });
    }
    let user = state.users.find((u) => u.phone === phone);
    if (user) {
      user.name = fullName;
    } else {
      user = {
        id: `USR-CIT-${phone.slice(-4)}`,
        name: fullName,
        phone,
        aadhaar_last4: String(body.aadhaar_number || "").slice(-4),
        email: `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@demo.local`,
        roles: ["OWNER", "BUYER"],
        identity_status: "VERIFIED",
        account_status: "ACTIVE",
      };
      state.users.push(user);
    }
    ensureCitizenHasDemoParcels(state, user);
    return NextResponse.json(createSession(user, user.roles?.[0] || "OWNER"), { status: 201 });
  }

  if (path === "/auth/registrar/otp/request" && method === "POST") {
    const body = await readJsonBody(request);
    const badge = String(body.badge || "").trim();
    if (!badge) {
      return NextResponse.json({ error: "Registrar badge is required." }, { status: 400 });
    }
    const { challenge_id, demo_code } = issueOtp(`registrar:${badge.toLowerCase()}`, badge);
    return NextResponse.json({ challenge_id, demo_code, badge, expires_in: 300 });
  }

  if (path === "/auth/registrar/otp/verify" && method === "POST") {
    const body = await readJsonBody(request);
    const rawBadge = String(body.badge || "").trim();
    const code = String(body.code || "").trim();
    const challengeId = body.challenge_id ? String(body.challenge_id) : undefined;
    const verified = verifyOtp(`registrar:${rawBadge.toLowerCase()}`, code, challengeId);
    if (!verified.ok) {
      return NextResponse.json({ error: "Invalid or expired OTP code." }, { status: 401 });
    }
    const badge = rawBadge || verified.subject;
    const user =
      state.users.find(
        (u) =>
          u.badge?.toLowerCase() === badge.toLowerCase() ||
          (u.roles || []).includes("REGISTRAR")
      ) || {
        id: "USR-REG-001",
        name: "Priya Sharma",
        badge,
        email: "priya.registrar@demo.local",
        roles: ["REGISTRAR"],
      };
    return NextResponse.json(createSession({ ...user, badge }, "REGISTRAR"));
  }

  if (path === "/auth/refresh" && method === "POST") {
    const token = (authHeader || "").replace(/^Bearer\s+/i, "").trim();
    const prevAccess = state.refreshTokens.get(token);
    const oldSession = prevAccess ? state.sessions.get(prevAccess) : null;
    if (!oldSession) return NextResponse.json({ error: "Invalid or expired refresh token" }, { status: 401 });
    state.refreshTokens.delete(token);
    if (prevAccess) state.sessions.delete(prevAccess);
    const refreshed = createSession(oldSession.user || oldSession, oldSession.role);
    return NextResponse.json({
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token,
      expires_in: refreshed.expires_in,
    });
  }

  if (path === "/auth/login" && method === "POST") {
    const body = await readJsonBody(request);
    const username = String(body.username || "").trim().toLowerCase();
    const role = String(body.role || "").trim().toUpperCase();
    const found =
      state.users.find((u) => {
        const prefix = u.email?.split("@")[0]?.toLowerCase();
        const slug = u.name?.toLowerCase().replace(/\s+/g, ".");
        const matchesName =
          u.id?.toLowerCase() === username ||
          u.email?.toLowerCase() === username ||
          prefix === username ||
          slug === username ||
          u.name?.toLowerCase() === username ||
          u.badge?.toLowerCase() === username ||
          (username === "auditor1" && (u.roles || []).includes("AUDITOR"));
        return matchesName && (!role || (u.roles || []).includes(role));
      }) ||
      (role ? state.users.find((u) => (u.roles || []).includes(role)) : state.users.find((u) => u.id === "USR-OWN-001"));

    if (!found) {
      return NextResponse.json({ error: "Account not found." }, { status: 401 });
    }
    return NextResponse.json(createSession(found, role || undefined));
  }

  if (path === "/auth/me" && method === "GET") {
    if (!session) return NextResponse.json({ error: "Invalid or expired session" }, { status: 401 });
    ensureCitizenHasDemoParcels(state, session);
    return NextResponse.json(session);
  }

  if (path === "/auth/logout" && method === "POST") {
    if (authHeader) {
      state.sessions.delete(authHeader.replace(/^Bearer\s+/i, "").trim());
    }
    return NextResponse.json({ ok: true });
  }

  // --- PROPERTIES & PARCELS ---
  if (path === "/properties" && method === "GET") {
    const payload = session ? state.parcels : state.parcels.map(safePublicRecord);
    return NextResponse.json(payload);
  }

  if (path === "/properties" && method === "POST") {
    const body = await readJsonBody(request);
    const ulpin = String(body.ulpin || `UP-NOI-${Date.now().toString().slice(-4)}-NEW`).trim();
    const area = Number(body.area_sqm || 1200);
    const ownerName = String(body.owner_name || session?.name || "Registered Owner").trim();
    const created = enrichParcel({
      id: `PAR-${state.parcels.length + 1}`,
      ulpin,
      survey_number: body.survey_number || `SN-${state.parcels.length + 100}`,
      title_number: `T-${new Date().getFullYear()}-${state.parcels.length + 1}`,
      locality: body.locality || "Sector 18",
      district: body.district || "Gautam Budh Nagar",
      state: body.state || "Uttar Pradesh",
      registration_office: body.registration_office || "Sub-Registrar Noida-II",
      area_sqm: area,
      land_use: body.land_use || "RESIDENTIAL",
      title_status: "VERIFIED",
      title_health_score: 95,
      risk_status: "LOW_RISK",
      ownership_type: "SINGLE",
      owners: [{ user_id: session?.id || "USR-OWN-001", name: ownerName, share_percent: 100, status: "ACTIVE", credential_status: "ACTIVE" }],
      nominees: [],
      encumbrances: [],
      boundary: body.boundary || [
        [77.503, 28.472],
        [77.504, 28.472],
        [77.504, 28.471],
        [77.503, 28.471],
      ],
      centroid: body.centroid || { lat: 28.4715, lng: 77.5035 },
      history: [
        {
          event_id: `EVT-${Date.now()}`,
          date: new Date().toISOString().slice(0, 10),
          type: "REGISTRATION",
          from_owner: "Registry",
          to_owner: ownerName,
          area_sqm: area,
          document_ref: `REG-${Date.now().toString().slice(-5)}`,
          document_hash: "0x" + crypto.randomBytes(8).toString("hex"),
          verification: "BLOCKCHAIN_ANCHORED",
        },
      ],
    });
    state.parcels.unshift(created);
    return NextResponse.json(created, { status: 201 });
  }

  if (path.startsWith("/properties/") && method === "GET") {
    const ulpin = path.slice("/properties/".length);
    const parcel = state.parcels.find((p) => p.ulpin?.toLowerCase() === ulpin.toLowerCase());
    if (!parcel) return NextResponse.json({ error: "Parcel not found" }, { status: 404 });
    return NextResponse.json(session ? parcel : safePublicRecord(parcel));
  }

  if (path.startsWith("/properties/") && path.endsWith("/mint-certificate") && method === "POST") {
    const ulpin = path.slice("/properties/".length, -"/mint-certificate".length);
    return NextResponse.json({
      ulpin,
      certificate_id: `CERT-${Date.now().toString().slice(-6)}`,
      tx_hash: "0x" + crypto.randomBytes(16).toString("hex"),
      status: "MINTED",
    });
  }

  const parcelMatch = path.match(/^\/parcels\/([^/]+)\/(timeline|ownership-graph|integrity|insights)$/);
  if (parcelMatch && method === "GET") {
    const [, ulpin, sub] = parcelMatch;
    const parcel = state.parcels.find((p) => p.ulpin?.toLowerCase() === ulpin.toLowerCase());
    if (!parcel) return NextResponse.json({ error: "Parcel not found" }, { status: 404 });
    if (sub === "timeline") {
      const q = (request.nextUrl.searchParams.get("q") || "").toLowerCase();
      const events = (parcel.history || []).filter(
        (h: JsonRecord) =>
          !q ||
          JSON.stringify(h).toLowerCase().includes(q)
      );
      return NextResponse.json({ ulpin: parcel.ulpin, events, history_gap: parcel.history_gap || null });
    }
    if (sub === "ownership-graph") {
      const nodes = [
        { id: parcel.ulpin, type: "PARCEL", label: parcel.ulpin },
        ...(parcel.owners || []).map((o: JsonRecord) => ({ id: o.user_id || o.name, type: "OWNER", label: o.name, share_percent: o.share_percent })),
        ...(parcel.nominees || []).map((n: JsonRecord) => ({ id: n.user_id || n.name, type: "NOMINEE", label: n.name })),
      ];
      const edges = [
        ...(parcel.owners || []).map((o: JsonRecord) => ({ from: o.user_id || o.name, to: parcel.ulpin, label: `OWNS ${o.share_percent}%` })),
        ...(parcel.nominees || []).map((n: JsonRecord) => ({ from: n.user_id || n.name, to: parcel.ulpin, label: `NOMINEE (${n.status})` })),
      ];
      return NextResponse.json({ ulpin: parcel.ulpin, nodes, edges, child_parcels: parcel.child_parcels || [] });
    }
    if (sub === "integrity") {
      return NextResponse.json({
        ulpin: parcel.ulpin,
        title_health_score: parcel.title_health_score ?? 92,
        risk_status: parcel.risk_status || "LOW_RISK",
        hash_valid: true,
        checks: [
          { name: "Chain of Title Continuity", passed: !parcel.history_gap },
          { name: "Boundary Overlap Check", passed: !(parcel.overlap_findings?.length) },
          { name: "Judicial Freeze Check", passed: !parcel.frozen },
        ],
      });
    }
    if (sub === "insights") {
      const assessment = state.riskAssessments.find((r) => r.ulpin === parcel.ulpin) || null;
      return NextResponse.json({ ulpin: parcel.ulpin, assessment, title_health_score: parcel.title_health_score ?? 92 });
    }
  }

  if (path.startsWith("/verification/") && method === "GET") {
    const ulpin = path.slice("/verification/".length);
    const parcel = state.parcels.find((p) => p.ulpin?.toLowerCase() === ulpin.toLowerCase());
    if (!parcel) return NextResponse.json({ error: "Parcel not found" }, { status: 404 });
    return NextResponse.json({
      ulpin: parcel.ulpin,
      verification_id: `VER-${parcel.id || "001"}`,
      blockchain_record: parcel.frozen ? "FROZEN_ON_CHAIN" : "ANCHORED_ON_CHAIN",
      mst_verification: "MERKLE_PROOF_VALID",
      title_status: parcel.title_status,
      verified_at: new Date().toISOString(),
    });
  }

  // --- TRANSFERS ---
  if ((path === "/v2/transfers" || path === "/transfers") && method === "GET") {
    const statusesParam = request.nextUrl.searchParams.get("statuses");
    const allowedStatuses = statusesParam ? statusesParam.split(",").map((s) => s.trim()) : null;
    const list = allowedStatuses
      ? state.transfers.filter((t) => allowedStatuses.includes(t.status))
      : state.transfers;
    return NextResponse.json(list);
  }

  if ((path === "/v2/transfers" || path === "/transfers") && method === "POST") {
    const body = await readJsonBody(request);
    const id = `TR-${new Date().getFullYear()}-${String(state.transfers.length + 1).padStart(3, "0")}`;
    if ("buyer_aadhaar" in body) {
      if (session?.role !== "REGISTRAR") {
        return NextResponse.json({ error: "Registrar access required" }, { status: 403 });
      }
      const parcel = eligibleParcels(state).find(p => p.ulpin === body.parcel_id);
      if (!parcel) return NextResponse.json({ error: "Parcel is no longer eligible" }, { status: 409 });
      const buyer = "USR-BUY-001";
      if (body.buyer_aadhaar !== "000000000002" || parcel.owners.some((o: JsonRecord) => o.user_id === buyer)) {
        return NextResponse.json({ error: "Enter a registered demo buyer distinct from the owners" }, { status: 422 });
      }
      if (!Number.isSafeInteger(body.agreed_price_inr) || body.agreed_price_inr < 1 || body.agreed_price_inr > 999999999999) {
        return NextResponse.json({ error: "Invalid sale value" }, { status: 422 });
      }
      const sellers = parcel.owners.map((o: JsonRecord) => o.user_id);
      const created = enrichTransfer({
        request_id: id, type: "NORMAL_SALE", ulpin: parcel.ulpin,
        seller_user_ids: sellers, buyer_user_id: buyer,
        claimed_area_sqm: parcel.area_sqm, agreed_price_inr: body.agreed_price_inr,
        transaction_date: new Date().toISOString().slice(0, 10),
        status: "PENDING_OWNER_CONSENT", risk: { flags: [] },
        authorization: {
          required_owner_approvals: sellers.length,
          owner_approvals: sellers.map((user_id: string) => ({ user_id, status: "PENDING" })),
          registrar_status: "PENDING", buyer_status: "PENDING",
        },
      }, state.users);
      state.transfers.unshift(created);
      return NextResponse.json(created, { status: 201 });
    }
    const ulpin = body.parcel_id || body.ulpin || state.parcels[0]?.ulpin;
    const created = enrichTransfer(
      {
        request_id: id,
        type: "NORMAL_SALE",
        ulpin,
        seller_user_ids: [session?.id || "USR-OWN-001"],
        buyer_user_id: body.buyer || body.buyer_user_id || "USR-BUY-001",
        claimed_area_sqm: Number(body.claimed_area_sqm || 1200),
        transaction_value_inr: Number(body.transaction_value_inr || 8500000),
        transaction_date: new Date().toISOString().slice(0, 10),
        status: "AWAITING_REGISTRAR",
        risk: { assessment_id: `ASM-${id}`, status: "AUTO_APPROVED", score: 0.05, flags: [] },
        authorization: {
          required_owner_approvals: 1,
          owner_approvals: [{ user_id: session?.id || "USR-OWN-001", status: "APPROVED" }],
          registrar_status: "PENDING",
          buyer_status: "ACCEPTED",
        },
      },
      state.users
    );
    state.transfers.unshift(created);
    return NextResponse.json(created, { status: 201 });
  }

  const trMatch = path.match(/^\/v2\/transfers\/([^/]+)(?:\/(approve|reject|submit|approval-challenge))?$/);
  if (trMatch) {
    const [, trId, action] = trMatch;
    if (trId === "approve-signature" && method === "POST") {
      return NextResponse.json({ ok: true, status: "SIGNATURE_VERIFIED" });
    }
    const transfer = state.transfers.find((t) => t.request_id === trId || t.transfer_id === trId);
    if (!transfer) return NextResponse.json({ error: "Transfer not found" }, { status: 404 });

    if (!action && method === "GET") return NextResponse.json(transfer);
    if (action === "approval-challenge" && method === "POST") {
      return NextResponse.json({
        challenge: `TitleLock approval ${transfer.request_id} (${Date.now()})`,
        nonce: crypto.randomBytes(8).toString("hex"),
      });
    }
    if (action === "reject" && method === "POST") {
      if (session?.role !== "REGISTRAR") {
        return NextResponse.json({ error: "Registrar access required" }, { status: 403 });
      }
      if (closedTransfers.includes(transfer.status)) {
        return NextResponse.json({ error: "Petition already closed" }, { status: 409 });
      }
      transfer.authorization.registrar_status = "REJECTED";
      transfer.status = "REJECTED";
      return NextResponse.json(transfer);
    }
    if (action === "approve" && method === "POST") {
      if (session?.role === "REGISTRAR" && transfer.status === "PENDING_OWNER_CONSENT") {
        return NextResponse.json({ error: "All required owners must consent first" }, { status: 409 });
      }
      transfer.authorization = { ...(transfer.authorization || {}), registrar_status: "APPROVED" };
      transfer.status = "READY_TO_COMMIT";
      return NextResponse.json(transfer);
    }
    if (action === "submit" && method === "POST") {
      if (transfer.status !== "READY_TO_COMMIT") {
        return NextResponse.json({ error: "Complete all approvals before settling this transfer" }, { status: 409 });
      }
      transfer.status = "COMPLETED";
      transfer.blockchain = {
        status: "CONFIRMED",
        tx_hash: "0x" + crypto.randomBytes(16).toString("hex"),
        block_number: 18942050,
        timestamp: new Date().toISOString(),
      };
      return NextResponse.json({ transfer });
    }
  }

  if (path === "/v2/tokens/sell/generate" && method === "POST") {
    const body = await readJsonBody(request);
    return NextResponse.json({
      token: "SELL-" + crypto.randomBytes(12).toString("hex").toUpperCase(),
      ulpin: body.ulpin,
      scope: body.scope || "FULL_CONVEYANCE",
      expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    });
  }

  // --- WORKSPACES / NOTIFICATIONS / AUDIT / SUCCESSION / REPORTS / CHAIN / STATS ---
  if (path === "/notifications" && method === "GET") {
    return NextResponse.json(state.notifications);
  }

  if ((path === "/audit" || path === "/audit/search") && method === "GET") {
    return NextResponse.json(state.auditEvents);
  }

  if (path === "/workspaces/registrar/eligible-parcels" && method === "GET") {
    if (session?.role !== "REGISTRAR") {
      return NextResponse.json({ error: "Registrar access required" }, { status: 403 });
    }
    return NextResponse.json(eligibleParcels(state));
  }
  if (path === "/workspaces/registrar" && method === "GET") {
    return NextResponse.json({
      pending_transfers: state.transfers.filter((t) => !closedTransfers.includes(t.status)),
      pending_successions: state.successionCases.filter((s) => s.status !== "COMPLETED"),
      frozen_parcels: state.parcels.filter((p) => p.frozen),
    });
  }

  if (path === "/workspaces/nominee" && method === "GET") {
    return NextResponse.json({
      parcels: state.parcels.filter((p) => (p.nominees || []).length > 0),
      succession_cases: state.successionCases,
    });
  }

  if (path.startsWith("/reports/parcel/") && method === "GET") {
    const ulpin = path.slice("/reports/parcel/".length);
    const parcel = state.parcels.find((p) => p.ulpin?.toLowerCase() === ulpin.toLowerCase()) || state.parcels[0];
    return NextResponse.json({
      ulpin: parcel?.ulpin || ulpin,
      generated_at: new Date().toISOString(),
      title_status: parcel?.title_status || "VERIFIED",
      title_health_score: parcel?.title_health_score ?? 94,
      encumbrances: parcel?.encumbrances || [],
      clear_for_mortgage: !parcel?.frozen && (parcel?.encumbrances || []).length === 0,
    });
  }

  if (path === "/succession" && method === "GET") {
    return NextResponse.json(state.successionCases);
  }

  const sucMatch = path.match(/^\/succession\/([^/]+)\/(verify|activate)$/);
  if (sucMatch && method === "POST") {
    const [, caseId, action] = sucMatch;
    const sc = state.successionCases.find((c) => c.case_id === caseId);
    if (!sc) return NextResponse.json({ error: "Succession case not found" }, { status: 404 });
    if (action === "verify") {
      sc.steps = { ...(sc.steps || {}), legal_heir_verified: true, registrar_approved: true };
    } else {
      sc.steps = { ...(sc.steps || {}), successor_activated: true };
      sc.status = "COMPLETED";
    }
    return NextResponse.json(sc);
  }

  if (path === "/chain/all" && method === "GET") {
    const events = state.auditEvents.map((e, idx) => ({
      tx_hash: e.detail?.tx_hash || "0x" + crypto.createHash("sha256").update(String(e.id)).digest("hex").slice(0, 24),
      block_number: 18942000 + idx,
      ulpin: e.ulpin,
      action: e.action,
      timestamp: e.timestamp,
      status: "CONFIRMED",
    }));
    return NextResponse.json(events);
  }

  if (path === "/ops/blockchain-health" && method === "GET") {
    return NextResponse.json({ status: "HEALTHY", mode: "DEMO_REGISTRY", block_height: 18942050 });
  }

  if (path === "/stats" && method === "GET") {
    return NextResponse.json({
      parcels: state.parcels.length,
      transfers: state.transfers.length,
      audit_events: state.auditEvents.length,
      frozen_parcels: state.parcels.filter((p) => p.frozen).length,
    });
  }

  if (path === "/wallets/challenge" && method === "POST") {
    return NextResponse.json({ challenge: "Sign TitleLock credential check", nonce: crypto.randomBytes(8).toString("hex") });
  }

  if (path === "/wallets/verify" && method === "POST") {
    return NextResponse.json({ verified: true });
  }

  return NextResponse.json({ error: `Endpoint not found: ${path}` }, { status: 404 });
}
