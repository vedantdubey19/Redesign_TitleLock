ALTER TABLE sessions
    ADD COLUMN refresh_digest text UNIQUE,
    ADD COLUMN access_expires_at timestamptz;
