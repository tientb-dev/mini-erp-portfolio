#!/usr/bin/env bash
# Mini ERP restore (PROD2). DESTRUCTIVE: replaces the whole database and dossier volume with one backup.
# Everything created after that backup is lost. Usage: deploy/restore.sh backups/<timestamp>
# Env: ENV_FILE (default deploy/.env.prod), PROJECT (default mini-erp).
set -euo pipefail
cd "$(dirname "$0")"
ENV_FILE=${ENV_FILE:-.env.prod}
PROJECT=${PROJECT:-mini-erp}
compose() { docker compose -p "$PROJECT" -f compose.prod.yml --env-file "$ENV_FILE" "$@"; }

src=${1:?Usage: restore.sh <backup directory>}
[ -f "$src/db.dump" ] && [ -f "$src/dossiers.tar" ] && [ -f "$src/SHA256SUMS" ] || { echo "Not a complete backup: $src" >&2; exit 1; }
(cd "$src" && sha256sum -c --quiet SHA256SUMS)

echo "This REPLACES the database and all dossier files of project '$PROJECT' with backup $src."
echo "Data created after that backup will be lost. Take a fresh backup first if you may need it."
if [ "${CONFIRM:-}" != "$PROJECT" ]; then
  read -r -p "Type the project name ($PROJECT) to continue: " answer
  [ "$answer" = "$PROJECT" ] || { echo "Aborted." >&2; exit 1; }
fi

compose stop api
compose exec -T db sh -c 'dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < "$src/db.dump"
compose run --rm --no-deps -T --entrypoint sh api -c 'find /data/dossiers -mindepth 1 -delete && tar -xf - -C /data/dossiers' < "$src/dossiers.tar"

# Make the volume match the restored database exactly: drop files it does not know, fail if a committed file is missing.
keys=$(compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "SELECT storage_key FROM document_dossier_files"')
committed=$(compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "SELECT storage_key FROM document_dossier_files WHERE committed_at IS NOT NULL"')
printf '%s\n' "$keys" "---" "$committed" | compose run --rm --no-deps -T --entrypoint sh api -c '
  known=""; committed=""; part=known
  while IFS= read -r line; do
    if [ "$line" = "---" ]; then part=committed; continue; fi
    [ -n "$line" ] && eval "$part=\"\$$part \$line\""
  done
  cd /data/dossiers
  for f in *; do [ -e "$f" ] || continue; case " $known " in *" $f "*) ;; *) rm -f -- "$f"; echo "Pruned unreferenced file: $f";; esac; done
  missing=0
  for k in $committed; do [ -f "$k" ] || { echo "Missing dossier file: $k" >&2; missing=1; }; done
  exit $missing'

# Sessions open when the backup was taken must not come back to life (PROD4: shared demo sessions included).
# Tokens issued after the backup have no session row any more and fail on their own.
compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c "UPDATE user_sessions SET expires_at = now() WHERE revoked_at IS NULL AND expires_at > now()"'

compose start api
echo "Restore complete from $src. Every session has ended: users (and demo visitors) sign in again."
