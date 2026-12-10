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

## Database

The API keeps everything (users, recipes and images) in one SQLite file. Its
path comes from `DATABASE_PATH` and defaults to `assets/fastkitchen.sqlite3`.
On startup the backend creates the file if needed and applies `db/schema.sql`,
whose statements are all `IF NOT EXISTS`, so an empty file is a working
database.

The file uses WAL mode, so copy it with SQLite's online backup, not `cp`, while
the API runs. To work locally on a copy of production:

```bash
ssh tatooine "python3 -c \"import sqlite3; sqlite3.connect('/srv/fastkitchen-backend/data/fastkitchen.sqlite3').backup(sqlite3.connect('/tmp/fastkitchen-copy.sqlite3'))\""
scp tatooine:/tmp/fastkitchen-copy.sqlite3 assets/fastkitchen.sqlite3
ssh tatooine rm /tmp/fastkitchen-copy.sqlite3
```

All statements run on one connection on one thread, one at a time, so run a
single backend worker per database file.

Search and title sorting ignore case and accents (`fold` in `db/database.py`),
as the former MariaDB collation did.

Run the database tests with:

```bash
python -m unittest discover tests
```

`scripts/migrate_mysql_to_sqlite.py` is the one-off migration from the former
MariaDB database. It needs `mysql-connector-python`, which is no longer a
requirement of the API.
