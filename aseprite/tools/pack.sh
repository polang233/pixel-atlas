#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
dir=.local/aseprite
stage="$dir/package"
test -s "$stage/atlas.dat" || { echo 'Run node aseprite/tools/catalog.mjs first.' >&2; exit 1; }
test -s "$stage/glyphs.lua" && test -s "$stage/brand.lua" || { echo "Run node aseprite/tools/brand.mjs and node aseprite/tools/font.mjs first." >&2; exit 1; }
node aseprite/tools/starter.mjs
cp aseprite/src/*.lua aseprite/src/package.json aseprite/src/CREDITS.txt LICENSE public/licenses/NOTICE.txt public/licenses/Apache-2.0.txt public/fonts/OFL-fusion-pixel.txt "$stage/"
files="package.json main.lua atlas.lua browser.lua edit.lua panel.lua swap.lua glyphs.lua brand.lua LICENSE CREDITS.txt NOTICE.txt Apache-2.0.txt OFL-fusion-pixel.txt"
cd "$dir"
for file in $files; do cp "package/$file" "starter/$file"; done
# Each archive starts empty. No removed script or local preference can survive.
work=$(mktemp -d ./pack.XXXXXX)
(cd starter && zip -q -X -6 "../$work/core.zip" $files atlas.dat)
mv "$work/core.zip" Pixel-Atlas.aseprite-extension
if [ "${1:-}" != "--core-only" ]; then
  zip -q -X -6 -j "$work/full.zip" ../../aseprite/library/package.json ../../aseprite/library/atlas-night.gpl package/CREDITS.txt package/LICENSE package/NOTICE.txt package/Apache-2.0.txt package/OFL-fusion-pixel.txt package/atlas.dat
  mv "$work/full.zip" Pixel-Atlas-Library.aseprite-extension
fi
rmdir "$work"
ls -lh Pixel-Atlas*.aseprite-extension
