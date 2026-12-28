ALTER TABLE otp_challenges
    ADD COLUMN provider text NOT NULL DEFAULT 'mock',
    ADD COLUMN provider_ref text,
    ADD COLUMN expires_at timestamptz;

CREATE UNIQUE INDEX otp_provider_ref ON otp_challenges(provider, provider_ref)
    WHERE provider_ref IS NOT NULL;
