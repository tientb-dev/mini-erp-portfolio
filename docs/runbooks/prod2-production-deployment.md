# PROD2 — Production deployment runbook

Mini ERP production: Docker Compose stack `deploy/compose.prod.yml` (project `mini-erp`) behind the shared Caddy gateway at
`https://erp.destinylabs.io.vn`. Images are built by the manual **Images** workflow and pulled on the server. Deployment,
migration, bootstrap, backup and restore are manual. PROD3 applies this runbook on the VPS.

## 1. Topology

```
Internet ─► shared Caddy (80/443, network: edge, fixed IP)
              └─ erp.destinylabs.io.vn: /api/* → erp-api:3100 (prefix stripped), /* → erp-web:8080
network mini-erp_internal (internal: true): db, api      volumes: mini-erp_pgdata, mini-erp_dossiers
```

- No service publishes a host port. Only `api` and `web` join `edge`, under the aliases `erp-api` and `erp-web`. `db` stays internal.
- The site block template is `deploy/Caddyfile.erp.example`: HSTS, `nosniff`, CSP, 25 MB request limit on `/api`.
- The API runs as `node` (UID 1000) with `NODE_ENV=production`. It refuses to start without a valid `DATABASE_URL`,
  a `JWT_ACCESS_SECRET` of at least 32 characters, an absolute `DOSSIER_STORAGE_DIR` (set to `/data/dossiers` by the image)
  and `TRUST_PROXY`. It also refuses to start when `TEST_DATABASE_URL` is set. Swagger (`/docs`) and CORS are off; `GET /api/health` checks the database.

### TRUST_PROXY

Express trusts `X-Forwarded-For` only from `TRUST_PROXY`, which decides the client address used by the login rate limits.

- Give the gateway a **fixed address** on `edge` (`ipv4_address` in its compose file, outside the range Docker hands out),
  then set `TRUST_PROXY` to that single address. A subnet such as the edge subnet also works, but it trusts every container on
  `edge`, including other applications' containers. `true` is rejected.
- Caddy without `trusted_proxies` replaces any client-sent `X-Forwarded-For` with the real client address.
- The rehearsal showed one pitfall: an address taken by another container makes the gateway fail to start. Reserve it before starting the app.

## 2. Server files (`/opt/mini-erp`)

Copy `deploy/compose.prod.yml`, `deploy/backup.sh`, `deploy/restore.sh` and `deploy/.env.prod.example` from the release commit.

```bash
cp .env.prod.example .env.prod && chmod 600 .env.prod
# Fill IMAGE_TAG, POSTGRES_PASSWORD, JWT_ACCESS_SECRET, TRUST_PROXY, EDGE_NETWORK.
# Generate secrets without echoing them into history, e.g.:
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env.prod
sed -i "s/^JWT_ACCESS_SECRET=.*/JWT_ACCESS_SECRET=$(openssl rand -hex 32)/" .env.prod
alias erp='docker compose -f compose.prod.yml --env-file .env.prod'
```

Secrets live only in `.env.prod` on the server. Never put them in the repository, an image, a build argument or a command line.

## 3. Release an image

1. Merge to `main`. CI runs on the merged commit (`push` to `main`).
2. In GitHub Actions run **Images** on `main`. It stops unless `test-build` passed for that commit, then pushes
   `ghcr.io/tientb-dev/mini-erp-api:<sha>` and `ghcr.io/tientb-dev/mini-erp-web:<sha>`.
3. The images hold only compiled code and production dependencies. They contain no `.env`, tests, test helpers
   (`test-*`, `oa3-test-locks`), Test/demo fixtures or docs. Every fixture script is named `database/test-fixture.*` or
   `database/seed-<name>.*` (today `seed-demo`, `seed-catalog`, `seed-grr-uat`) and `api.Dockerfile` removes both patterns,
   so a new fixture must follow that naming. The API image keeps only these database scripts: `migrate.js`,
   `seed.js` (`--production`) and `provision-demo.js` (PROD4.1).

## 4. First deployment and bootstrap (clean PROD)

```bash
erp pull
erp up -d db
erp run --rm --no-deps api node dist/database/migrate.js     # permissions, ADMIN role, workflow tables
IFS= read -r -p 'Admin username: ' SEED_ADMIN_USERNAME
IFS= read -r -s -p 'Initial admin password (min 12 chars): ' SEED_ADMIN_PASSWORD; echo
# PROD3-DEF-001: seed only a valid UTF-8 password; otherwise stop here and seed nothing.
if printf '%s' "$SEED_ADMIN_PASSWORD" | iconv -f UTF-8 -t UTF-8 >/dev/null 2>&1; then
  echo "Password: ${#SEED_ADMIN_PASSWORD} characters (count assumes a UTF-8 locale), valid UTF-8"
  export SEED_ADMIN_USERNAME SEED_ADMIN_PASSWORD
  erp run --rm --no-deps -e SEED_ADMIN_USERNAME -e SEED_ADMIN_PASSWORD api node dist/database/seed.js --production
  erp up -d
  curl -fsS https://erp.destinylabs.io.vn/api/health
  # Prove the seeded password signs in over HTTP (prints only the status; expect 200). JSON is built by node, not the shell.
  erp exec -T -e SEED_ADMIN_USERNAME -e SEED_ADMIN_PASSWORD api node -e "fetch('http://127.0.0.1:3100/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:process.env.SEED_ADMIN_USERNAME,password:process.env.SEED_ADMIN_PASSWORD})}).then(r=>{console.log('admin login',r.status);process.exit(r.status===200?0:1)})"
else
  echo 'STOP: the password is not valid UTF-8. Nothing was seeded. Re-enter it (see the note below).' >&2
fi
unset SEED_ADMIN_USERNAME SEED_ADMIN_PASSWORD
```

Type the password exactly as it will be typed in the browser, and check that the printed character count is the one
you intended. Any characters are allowed (not only ASCII), but they must be valid UTF-8. In PROD3-DEF-001 the terminal
added an invalid UTF-8 byte to a 13-character ASCII password (14 received). The stored hash then matched only that
terminal string, and the browser got 401. Where that byte came from in the terminal session is not yet known. If the
check fails again, look at the SSH client, the terminal encoding and the input method before seeding.
The character count is only a visual aid: `${#var}` counts characters in a UTF-8 locale (check `locale`, e.g.
`LANG=C.UTF-8`), but bytes in a `C`/`POSIX` locale, so a non-ASCII password then shows a larger number. The UTF-8
check itself does not depend on the locale.
`IFS=` keeps leading/trailing spaces, which a plain `read -r` strips. Do not hand-write the password into a
`curl -d '{...}'` JSON body: `\`, `"` and `$` are changed by JSON or the shell and give a false 401.

`seed --production` is idempotent. It creates the ADMIN account (forced password change at first sign-in), the standard
business roles and the workflow candidate groups (empty). It does **not** create a unit of measure, a warehouse, users or documents.
After the first sign-in, change the password. Then create Master Data, users, roles and candidate group members in the UI.

**Never run on PROD:** `seed:demo`, `seed:test-fixture`, `seed --fixture-users`, `seed:catalog`, `reset-pr-test.sql`,
`docker compose down -v`. The fixtures also refuse any database not named `mini_erp_test`.

## 5. Update

Short downtime is accepted. Set `IMAGE_TAG=<new sha>` in `.env.prod`, then:

```bash
erp pull
# With new migrations (check the release diff for apps/api/src/database/migrations):
erp stop api                      # no writes during backup + migration
./backup.sh
erp run --rm --no-deps api node dist/database/migrate.js
erp up -d
# Smoke: /api/health 200, sign in, open a HĐ, a PR, a PO, download a dossier file.
```

Without migrations: `erp pull && erp up -d`, then run the smoke test.

**Re-running `seed.js --production` on an existing database** (needed when a release adds roles, candidate groups or system
data, e.g. INV5.6). Every insert is `ON CONFLICT DO NOTHING`: existing roles, their permissions and existing users stay as
administered, and no password is changed. The seed still requires `SEED_ADMIN_USERNAME` and `SEED_ADMIN_PASSWORD` and stops
before writing anything if either is missing. It creates an ADMIN account only when **neither** the username (case-insensitive)
**nor** the employee code `SEED_ADMIN_EMPLOYEE_CODE` (default `ADMIN`) exists yet. Evidence: [PROD5 §11.3](prod5-readiness-review.md#113-b-04--seed---production-khi-nâng-cấp).

```bash
# 1. Read the existing ADMIN account(s). Prints usernames and employee codes only.
erp exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT u.username, u.employee_code FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE r.code = '\''ADMIN'\''"'
# 2. Enter exactly that username. The password is a throwaway value: it is never stored for an existing account.
IFS= read -r -p 'Existing admin username: ' SEED_ADMIN_USERNAME
SEED_ADMIN_PASSWORD=$(openssl rand -hex 16)
export SEED_ADMIN_USERNAME SEED_ADMIN_PASSWORD
erp run --rm --no-deps -e SEED_ADMIN_USERNAME -e SEED_ADMIN_PASSWORD api node dist/database/seed.js --production
unset SEED_ADMIN_USERNAME SEED_ADMIN_PASSWORD
# 3. Step 1 again: the same rows, no new ADMIN.
```

Stop if step 1 prints no row, or if the ADMIN employee code is not `ADMIN` and you are unsure of the username: an unknown
username with a free employee code creates a second ADMIN. The variables are passed by name (`-e NAME`), so their values never
appear on the command line, in shell history or in logs.

**Outbound release (INV5.6).** Gate first: confirm the running image, `migrations` history, data (GIR/GI, warehouses without branch or warehouse group, open ĐNNK/PNK) and configuration; any difference from [INV5.6 §4](inv5.6-outbound-integration-readiness.md#4-migration--deployment-readiness) → stop and report to BA. Then: backup → `migrate.js` → `seed.js --production` (project warehouse group) → Admin maps warehouse branch (M2b) and warehouse group (W2b) and configures `GIR_APPROVE`/`GI_APPROVE` → `provision-demo.js` dry run, then `--apply` → set `PUBLIC_DEMO_ACCOUNTS` to `publicDemoAccountsValue()` → smoke.

## 6. Rollback

- **Image only (no migration in between):** set the previous `IMAGE_TAG`, then run `erp up -d`.
- **After a migration:** migrations are not reverted automatically. Set the previous `IMAGE_TAG` and restore the backup taken
  right before the migration (section 8). **Everything written after that backup is lost.**

## 7. Backup

`./backup.sh` writes `backups/<UTC timestamp>/{db.dump, dossiers.tar, SHA256SUMS}` with mode 600/700:

1. `pg_dump -Fc` of the database, then a tar of the dossier volume.
2. Both parts are verified (`pg_restore --list`, `tar -t`) and checksummed in a `.partial-*` directory, then renamed.
   Any failure exits non-zero and leaves no backup.
3. After a successful backup only, the newest `KEEP` (7) backups are kept.

**Consistency:** the application never deletes a committed dossier file. Replacing a file keeps the old one for History, and the
hourly cleanup removes only expired, unattached staging files. So every file the dump references still exists when the volume
is archived right after. Files staged between the dump and the tar have no row in the dump; restore removes them.

```cron
# crontab -e on the server (daily 02:30 server time)
30 2 * * * cd /opt/mini-erp && ./backup.sh >> backups/backup.log 2>&1
```

**Off-server copy:** from your own machine, copy the newest backup and verify it:
`scp -r <user>@<vps>:/opt/mini-erp/backups/<timestamp> ./mini-erp-backups/ && (cd ./mini-erp-backups/<timestamp> && sha256sum -c SHA256SUMS)`.

RPO is about 24 hours, or the last pre-deployment backup if that is newer.

## 8. Restore (destructive)

```bash
./restore.sh backups/<timestamp>      # asks you to type the project name (mini-erp)
```

1. The script checks the checksums and stops `api`.
2. It drops and recreates the database, then runs `pg_restore --exit-on-error`.
3. It empties the dossier volume and extracts the archive.
4. It removes files that the restored database does not know, and fails if a committed file is missing.
5. It starts `api`.

The result is the exact state at backup time. Everything created after it is lost, so take a fresh backup first if you may need it.

## 9. Operations

- **Logs:** `erp logs -f api`. Docker `json-file` keeps 3 × 10 MB per container.
- **Restart policy:** `unless-stopped`. The API stops cleanly on SIGTERM (`enableShutdownHooks`, grace 20 s).
- **Memory (rehearsal, local Docker):** api 104–158 MiB, db 38–72 MiB, web 10–15 MiB, idle and under 400 concurrent requests.
  No `mem_limit` is set yet: decide it from PROD3 measurements on the VPS.
- **Images:** api ~484 MB, web ~95 MB. Prune old tags with `docker image prune`, keeping the previous release for rollback.

## 10. Rehearsal (PROD2, local, isolated)

The rehearsal ran with compose project `mini-erp-prodcheck`, network `prodcheck-edge` (172.31.250.0/24), gateway
`127.0.0.1:18080`, volumes `mini-erp-prodcheck_pgdata` / `_dossiers` and throwaway secrets. The compose file declares no
explicit resource names, so every resource took the project prefix; the Dev resources (`mini-erp-portfolio_*`) were not touched.
To repeat it, use another `-p`, `EDGE_NETWORK` and `ENV_FILE`. The scripts take `PROJECT`, `ENV_FILE`, `BACKUP_DIR` and `KEEP`.
On Windows Git Bash, set `MSYS_NO_PATHCONV=1`.
