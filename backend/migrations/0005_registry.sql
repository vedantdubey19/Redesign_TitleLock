CREATE TABLE registry_parcels (
    ulpin text PRIMARY KEY,
    record jsonb NOT NULL
);

CREATE TABLE registry_transfers (
    id text PRIMARY KEY,
    ulpin text NOT NULL REFERENCES registry_parcels,
    record jsonb NOT NULL
);
CREATE INDEX registry_transfers_parcel ON registry_transfers(ulpin);

CREATE TABLE registry_successions (
    id text PRIMARY KEY,
    ulpin text NOT NULL REFERENCES registry_parcels,
    record jsonb NOT NULL
);

CREATE TABLE registry_audit (
    id text PRIMARY KEY,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    record jsonb NOT NULL
);

CREATE TABLE registry_notifications (
    id text PRIMARY KEY,
    recipient text NOT NULL,
    record jsonb NOT NULL
);
CREATE INDEX registry_notifications_recipient ON registry_notifications(recipient);

CREATE TABLE registry_sell_tokens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    digest text UNIQUE NOT NULL,
    owner_id uuid NOT NULL REFERENCES accounts,
    transfer_id text NOT NULL REFERENCES registry_transfers,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
    revoked boolean NOT NULL DEFAULT false,
    consumed boolean NOT NULL DEFAULT false
);
