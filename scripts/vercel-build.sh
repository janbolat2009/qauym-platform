#!/usr/bin/env bash
set -euo pipefail

case "${VERCEL_ENV:-}:${VERCEL_GIT_COMMIT_REF:-}" in
  production:main)
    npm run build
    npm run db:prepare
    ;;
  production:*|preview:main|development:main)
    echo 'The main Git branch must be the Vercel Production branch.' >&2
    exit 1
    ;;
  preview:*|development:*)
    exec npm run build
    ;;
  *)
    echo 'Vercel did not provide the deployment environment and Git branch.' >&2
    exit 1
    ;;
esac
