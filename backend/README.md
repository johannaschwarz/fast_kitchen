# Recipe Manager Web App Backend

```bash
pip install -r requirements.txt
```

```bash
uvicorn app:app --reload
```

## Recipe gate (passphrase protection)

Recipes and images are only served to visitors who have entered the shared
passphrase. The backend reads the gate configuration from `assets/creds.json`:

```json
{
  "gate_secret": "a long random value that signs the gate tokens",
  "gate_passphrase": "the passphrase you share with friends",
  "gate_token_version": 1,
  "gate_token_expire_days": 90
}
```

Generate a suitable `gate_secret` with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(64))"
```

The same values can be provided through `GATE_SECRET`, `GATE_PASSPHRASE`,
`GATE_TOKEN_VERSION` and `GATE_TOKEN_EXPIRE_DAYS` environment variables, which
take precedence over `creds.json`.

Tokens are signed with `gate_secret`, which is separate from the user-login
`secret_key`. To revoke every issued gate token, either change `gate_secret` or
increase `gate_token_version`, then restart the backend. Changing the
passphrase only affects future unlocks; existing tokens stay valid until they
expire or one of the revocation values changes.

The passphrase itself is never sent to the browser and is only compared on the
server. This is a low-friction shared-password gate, not a replacement for the
per-user login used for creating and editing recipes.

### How the browser gets access

`POST /gate/unlock` sets a host-only `gate_token` cookie for the API's host
(`flottekueche.de`, where the API is served under `/api`). The cookie is `HttpOnly`, `SameSite=Lax`, and `Secure`
when the request is HTTPS, so the frontend never handles the token itself. Image
tags pointing at the API automatically send this cookie, and normal API calls
use `credentials: 'include'`.

Because the cookie is credentialed, CORS must use explicit frontend origins.
The defaults are `https://flottekueche.de`, `https://www.flottekueche.de`,
`http://localhost:5173` and `http://127.0.0.1:5173`. Override them with a
comma-separated `FRONTEND_ORIGINS` environment variable if needed.

For local HTTP development the cookie is automatically non-`Secure`. If you
run behind a TLS-terminating proxy that does not forward `X-Forwarded-Proto`,
set `GATE_COOKIE_SECURE=true` explicitly (or `false` for plain HTTP).

### Unlock rate limiting

Failed passphrase attempts are limited in memory per client IP. The state is
not stored in the database and resets when the backend restarts; with multiple
worker processes each process has its own counters. Defaults are 5 failed
attempts per 5 minutes, followed by a 5-minute lockout. Configure them with:

```text
GATE_MAX_FAILED_ATTEMPTS=5
GATE_ATTEMPT_WINDOW_SECONDS=300
GATE_LOCKOUT_SECONDS=300
```

Set `GATE_MAX_FAILED_ATTEMPTS=0` to disable the limiter. The client IP is taken
from the last `X-Forwarded-For` value (the one added by the trusted reverse
proxy), falling back to the socket address.

### Database connections

The MySQL pool is created once per backend process. Idle connections stay open,
so the maximum number of connections used is `DB_POOL_SIZE` per process. The
production and local backends share the same MySQL user and therefore the same
`max_user_connections` budget.

The default pool size is conservative (`2`). For local development use one
connection only:

```bash
DB_POOL_SIZE=1 task backend
```

Idle connections are recycled every 30 seconds so MySQL's `wait_timeout` does
not turn them into `Lost connection to MySQL server during query` errors. Both
values can be overridden:

```text
DB_POOL_SIZE=2
DB_POOL_RECYCLE_SECONDS=30
```

Do not raise `DB_POOL_SIZE` without accounting for every backend process and
the MySQL user connection limit.
