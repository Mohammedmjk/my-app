#!/usr/bin/env bash
# Builds the offline web reader and copies it into the Android app's assets.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
assets="$root/android/app/src/main/assets/www"

cd "$root"
VITE_BUNDLED_APP=1 npm run build

mkdir -p "$assets"
rsync -a --delete "$root/dist/" "$assets/"

echo "assets ready: $(du -sh "$assets" | cut -f1) in android/app/src/main/assets/www"
