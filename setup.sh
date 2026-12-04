#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js versi 18 atau lebih baru wajib dipasang terlebih dahulu."
  exit 1
fi
node deploy-all.js
