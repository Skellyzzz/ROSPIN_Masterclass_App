### Authentication integration

Apply the database migration with `alembic upgrade head` before deploying this backend.
Register, login, and change-password return `{user, token, refresh_token, token_type}`;
`token_type` is `bearer`. Existing response fields are unchanged. Send `token` as
`Authorization: Bearer <token>`.

`POST /api/auth/refresh` accepts `{ "refresh_token": "..." }` and returns the same
authentication response. Each refresh credential is single-use; replace it with the
returned value immediately and serialize refresh attempts. A failed or repeated token
returns 401. All rotations retain the original eight-hour absolute deadline.

`POST /api/auth/logout` accepts `{ "refresh_token": "..." }` and returns 204, including
for an unknown or already-used token. It revokes that session's access and refresh
credentials. Send the latest refresh credential; an older, rotated credential cannot
revoke the session. Password changes revoke all prior sessions.

Pre-deployment access tokens remain valid until their existing expiry or a password
change, but have no refresh credential and cannot be individually logged out. New
sessions require the migration. Refresh tokens are bearer secrets: use TLS, protect
them from disclosure, and never put them in URLs or logs. Store them securely; this
JSON contract does not provide HttpOnly-cookie or CSRF protection.

The requested `/forgot-password`, `/reset-password`, `/verify-email`, and `/google`
endpoints are not implemented yet; frontend integration must not assume they exist.
Email delivery and Google credential validation are not configured. Do not expose a
placeholder flow as working authentication.