#!/usr/bin/env bash
# Build both halves of FieldIQ: the Vite bundle, then the Python dependencies.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Build frontend (produces frontend/dist, which the backend serves when present)
cd "$ROOT_DIR/frontend"
npm install
npm run build
cd "$ROOT_DIR"

# Install backend dependencies
cd "$ROOT_DIR/backend"
pip install -r requirements.txt
cd "$ROOT_DIR"

echo "Build complete. Run ./start.sh to launch locally."
