#!/usr/bin/env bash
# Upload the generated atlas (public/atlas) to Cloudflare R2 with rclone.
#
#   R2_BUCKET=<bucket> ATLAS_PREFIX=atlas/v3 ./deploy/upload-atlas.sh [extra rclone flags]
#
# Environment:
#   R2_BUCKET      name of the R2 bucket (required)
#   RCLONE_REMOTE  name of the rclone remote that points at R2 (default: r2)
#   ATLAS_PREFIX   unused versioned prefix such as atlas/v3 (required)
#
# Credentials stay in the rclone remote (rclone.conf or RCLONE_CONFIG_* variables),
# never in this repo. See deploy/README.md.
set -euo pipefail

: "${R2_BUCKET:?Set R2_BUCKET to the name of the R2 bucket}"
REMOTE="${RCLONE_REMOTE:-r2}"
PREFIX="${ATLAS_PREFIX:?Set ATLAS_PREFIX to an unused prefix such as atlas/v3}"
if [[ ! "$PREFIX" =~ ^atlas/v([3-9]|[1-9][0-9]+)$ ]]; then
  printf '%s\n' 'Choose an unused ATLAS_PREFIX such as atlas/v3. atlas/v1 and atlas/v2 are protected.' >&2
  exit 1
fi
SRC="$(cd "$(dirname "$0")/.." && pwd)/public/atlas"
DEST="$REMOTE:$R2_BUCKET/$PREFIX"

if ! command -v rclone >/dev/null; then
  echo "rclone is not installed, see https://rclone.org/install/" >&2
  exit 1
fi
if [ ! -f "$SRC/meta.json" ]; then
  echo "No atlas at $SRC, build it with pipeline/build_atlas.py first" >&2
  exit 1
fi

echo "Uploading $SRC -> $DEST"
# Confirm the destination prefix is unused before uploading immutable objects.
# --checksum compares by MD5 from the bucket listing.
# --s3-no-check-bucket is needed for API tokens scoped to a single bucket.
rclone copy "$SRC" "$DEST" \
  --header-upload "Cache-Control: public, max-age=31536000, immutable" \
  --exclude ".DS_Store" \
  --exclude "/cap-zh/**" \
  --checksum \
  --transfers 32 \
  --checkers 32 \
  --s3-no-check-bucket \
  --progress \
  "$@"
