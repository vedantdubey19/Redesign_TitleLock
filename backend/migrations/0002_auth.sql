CREATE TABLE accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    phone text UNIQUE NOT NULL CHECK (phone ~ '^[0-9]{10}$'),
    username text UNIQUE NOT NULL,
    name text NOT NULL,
    role text NOT NULL CHECK (role IN ('CITIZEN','OWNER','BUYER','NOMINEE','REGISTRAR')),
    badge text UNIQUE,
    active boolean NOT NULL DEFAULT true,
    CHECK ((role = 'REGISTRAR') = (badge IS NOT NULL))
);

CREATE TABLE otp_challenges (
    id uuid PRIMARY KEY,
    purpose text NOT NULL CHECK (purpose IN ('signup','citizen','registrar')),
    identifier text NOT NULL,
    source text NOT NULL,
    account_id uuid REFERENCES accounts ON DELETE CASCADE,
    destination text,
    digest text NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    used boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_identifier ON otp_challenges(identifier, created_at);
CREATE INDEX otp_source ON otp_challenges(source, created_at);

CREATE TABLE sessions (
    digest text PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
    role text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_account ON sessions(account_id);
