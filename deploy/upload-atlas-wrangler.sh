#!/usr/bin/env bash
# Upload the streaming atlas to R2 with Wrangler (no S3 API token needed;
# uses the account you are logged in to with `npx wrangler login`).
#
#   R2_BUCKET=pixel-atlas ATLAS_PREFIX=atlas/v3 ./deploy/upload-atlas-wrangler.sh
#
# Required: R2_BUCKET and an unused versioned ATLAS_PREFIX such as atlas/v3.
# Optional: ATLAS_DIR (default public/atlas), JOBS (parallel uploads, default 8).
set -euo pipefail
: "${R2_BUCKET:?set R2_BUCKET}"
PREFIX="${ATLAS_PREFIX:?Set ATLAS_PREFIX to an unused prefix such as atlas/v3}"
if [[ ! "$PREFIX" =~ ^atlas/v([3-9]|[1-9][0-9]+)$ ]]; then
  printf '%s\n' 'Choose an unused ATLAS_PREFIX such as atlas/v3. atlas/v1 and atlas/v2 are protected.' >&2
  exit 1
fi
SRC="${ATLAS_DIR:-public/atlas}"
JOBS="${JOBS:-8}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WRANGLER="$ROOT/node_modules/.bin/wrangler"
[ -x "$WRANGLER" ] || { echo "run npm install first" >&2; exit 1; }
cd "$ROOT/$SRC"
export R2_BUCKET PREFIX WRANGLER
find . -path './cap-zh' -prune -o -type f ! -name '.*' -print | sed 's#^\./##' | sort | xargs -P "$JOBS" -I{} sh -c '
  f="$1"
  case "$f" in
    *.webp) t=image/webp ;;
    *.png) t=image/png ;;
    *.json) t=application/json ;;
    *) t=application/octet-stream ;;
  esac
  for try in 1 2 3; do
    if "$WRANGLER" r2 object put "$R2_BUCKET/$PREFIX/$f" --file "$f" --remote \
        --content-type "$t" --cache-control "public, max-age=31536000, immutable" >/dev/null 2>&1; then
      echo "ok $f"; exit 0
    fi
    sleep $try
  done
  echo "FAILED $f" >&2; exit 1
' _ {}
