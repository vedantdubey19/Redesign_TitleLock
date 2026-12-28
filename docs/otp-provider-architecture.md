# SMS OTP providers

FastAPI selects the OTP provider from configuration. The browser keeps the current challenge endpoints and six-digit form. VerifyNow sends Indian SMS and checks the submitted code using the verification ID it issued. The local mock remains available for isolated development.

PostgreSQL binds each verification ID to the existing challenge, recipient and purpose. FastAPI keeps the send limits, expiry, attempt limits and transaction that consumes a successful challenge and creates an account or session. Switching providers invalidates outstanding challenges. SMS and verification failures cannot grant access or trigger mock delivery.

This adds real delivery for citizen signup and login. Registrar OTP stays available in mock mode until a separate live registrar authentication design is approved. Aadhaar verification remains independent.
