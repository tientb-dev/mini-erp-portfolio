#!/usr/bin/env bash
# Mini ERP backup (PROD2): PostgreSQL custom-format dump, then the dossier volume, into backups/<UTC timestamp>/.
# A backup counts only once both parts are written, verified and checksummed; older backups are rotated only after that.
# Env: ENV_FILE (default deploy/.env.prod), PROJECT (default mini-erp), BACKUP_DIR (default deploy/backups), KEEP (default 7).
set -euo pipefail
umask 077 # backups hold every business record and file
cd "$(dirname "$0")"
ENV_FILE=${ENV_FILE:-.env.prod}
PROJECT=${PROJECT:-mini-erp}
BACKUP_DIR=${BACKUP_DIR:-backups}
KEEP=${KEEP:-7}
compose() { docker compose -p "$PROJECT" -f compose.prod.yml --env-file "$ENV_FILE" "$@"; }

stamp=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$BACKUP_DIR"
tmp="$BACKUP_DIR/.partial-$stamp"
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp"

# Order matters: committed dossier files are never deleted by the application, so every file the dump references
# still exists when the volume is archived right after. Files staged in between are pruned by restore.sh.
compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$tmp/db.dump"
compose run --rm --no-deps -T --entrypoint tar api -C /data/dossiers -cf - . > "$tmp/dossiers.tar"

# Verify both parts are readable before calling this a backup.
compose exec -T db pg_restore --list < "$tmp/db.dump" > /dev/null
tar -tf - < "$tmp/dossiers.tar" > /dev/null
(cd "$tmp" && sha256sum db.dump dossiers.tar > SHA256SUMS)
mv "$tmp" "$BACKUP_DIR/$stamp"
trap - EXIT
echo "Backup written: $BACKUP_DIR/$stamp"

# Rotate: keep the newest $KEEP completed backups (partials are never counted).
ls -1d "$BACKUP_DIR"/[0-9]*Z 2>/dev/null | sort | head -n -"$KEEP" | while read -r old; do rm -rf "$old"; echo "Rotated: $old"; done
