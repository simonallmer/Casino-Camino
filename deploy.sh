#!/bin/bash
# Rebuild the game, copy it into public/, and deploy to Firebase Hosting.
# Usage: ./deploy.sh [firebase-project-id]   (defaults to casino-camino)
set -e
cd "$(dirname "$0")"
PROJECT="${1:-casino-camino}"
python3 build.py
mkdir -p public && cp index.html public/index.html
if command -v firebase >/dev/null 2>&1; then FB="firebase"; else FB="npx -y firebase-tools@latest"; fi
$FB deploy --only hosting --project "$PROJECT"
