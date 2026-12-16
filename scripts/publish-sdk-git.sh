#!/usr/bin/env bash
set -euo pipefail

# Option 1 SDK Git publisher: builds sdk/ and publishes a prebuilt, zero-dependency package
# (package.json + dist/) to the root of a dedicated release branch (default: sdk-dist)
# plus a version tag (default: sdk-v<version>) so npm, pnpm, yarn, and bun can install directly.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SDK_DIR="$ROOT_DIR/sdk"

REMOTE_URL=""
DRY_RUN=0
FORCE_TAG=0
SKIP_TEST=0

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --force-tag) FORCE_TAG=1 ;;
    --skip-test) SKIP_TEST=1 ;;
    -h|--help)
      echo "Usage: ./scripts/publish-sdk-git.sh [remote-url] [--dry-run] [--force-tag] [--skip-test]"
      echo ""
      echo "Env overrides: SDK_BRANCH (default: sdk-dist), SDK_TAG (default: sdk-v<version>), SDK_REMOTE (default: origin)"
      exit 0
      ;;
    *)
      if [[ -z "$REMOTE_URL" ]]; then
        REMOTE_URL="$arg"
      else
        echo "Error: unexpected argument '$arg'" >&2
        exit 1
      fi
      ;;
  esac
done

for bin in node npm git; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Error: required command '$bin' not found." >&2
    exit 1
  fi
done

VERSION="$(node -p "require('$SDK_DIR/package.json').version")"
PKG_NAME="$(node -p "require('$SDK_DIR/package.json').name")"
BRANCH="${SDK_BRANCH:-sdk-dist}"
TAG="${SDK_TAG:-sdk-v$VERSION}"
REMOTE="${SDK_REMOTE:-origin}"

if [[ "$DRY_RUN" -eq 0 && -z "$REMOTE_URL" ]]; then
  if git -C "$ROOT_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    REMOTE_URL="$(git -C "$ROOT_DIR" remote get-url "$REMOTE" 2>/dev/null || true)"
  fi
  if [[ -z "$REMOTE_URL" ]]; then
    echo "Error: no git remote '$REMOTE' found." >&2
    echo "Pass a remote URL explicitly, for example:" >&2
    echo "  ./scripts/publish-sdk-git.sh git@github.com:USER/SessionReplay.git" >&2
    exit 1
  fi
fi

echo "[sdk] Building $PKG_NAME@$VERSION..."
(
  cd "$SDK_DIR"
  [[ -d node_modules ]] || npm install
  npm run typecheck
  if [[ "$SKIP_TEST" -eq 0 ]]; then
    npm test
  fi
  npm run build
)

STAGE_DIR="$(mktemp -d)"
trap 'rm -rf "$STAGE_DIR"' EXIT

cp -R "$SDK_DIR/dist" "$STAGE_DIR/dist"

# Emit a minimal runtime-only package.json (rrweb is already bundled in dist/; no build step or devDeps on install).
node -e '
const fs = require("node:fs");
const src = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
const out = {
  name: src.name,
  version: src.version,
  description: "Prebuilt browser SDK for SessionReplay (published from sdk/ directory).",
  type: src.type,
  main: src.main,
  module: src.module,
  browser: src.browser,
  types: src.types,
  exports: src.exports,
  files: src.files,
};
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 2) + "\n");
' "$SDK_DIR/package.json" "$STAGE_DIR/package.json"

cat <<EOF > "$STAGE_DIR/README.md"
# $PKG_NAME

Prebuilt distribution branch (\`$BRANCH\`) generated from \`sdk/\` for direct Git installation.

\`\`\`bash
npm install git+https://github.com/USER/SessionReplay.git#$TAG
\`\`\`

\`\`\`ts
import { initReplay, identify, getSessionId } from '$PKG_NAME';
\`\`\`
EOF

SRC_SHA="local"
if git -C "$ROOT_DIR" rev-parse --short HEAD >/dev/null 2>&1; then
  SRC_SHA="$(git -C "$ROOT_DIR" rev-parse --short HEAD)"
fi

(
  cd "$STAGE_DIR"
  git init -q
  git checkout -q -B "$BRANCH"
  git config user.name "${GIT_AUTHOR_NAME:-SessionReplay SDK Bot}"
  git config user.email "${GIT_AUTHOR_EMAIL:-sdk-bot@sessionreplay.local}"
  git add -A
  git commit -q -m "chore(sdk): publish $PKG_NAME@$VERSION ($SRC_SHA)"
  git tag -a "$TAG" -m "Release $PKG_NAME@$VERSION ($SRC_SHA)"

  if [[ "$DRY_RUN" -eq 1 ]]; then
    echo "[dry-run] Staged $BRANCH @ $TAG successfully (no push performed)."
    echo "[dry-run] Files:"
    git ls-files
    exit 0
  fi

  if [[ "$FORCE_TAG" -eq 0 ]]; then
    if git ls-remote --exit-code --tags "$REMOTE_URL" "refs/tags/$TAG" >/dev/null 2>&1; then
      echo "Error: tag '$TAG' already exists on remote. Bump sdk/package.json version or pass --force-tag." >&2
      exit 1
    fi
  fi

  echo "[git] Pushing branch '$BRANCH' and tag '$TAG' to remote..."
  git push --force "$REMOTE_URL" "HEAD:refs/heads/$BRANCH"
  if [[ "$FORCE_TAG" -eq 1 ]]; then
    git push --force "$REMOTE_URL" "refs/tags/$TAG"
  else
    git push "$REMOTE_URL" "refs/tags/$TAG"
  fi
)

if [[ "$DRY_RUN" -eq 0 ]]; then
  echo ""
  echo "Published $PKG_NAME@$VERSION to branch '$BRANCH' and tag '$TAG'."
  echo "Install in any JS/TS app with:"
  echo "  npm install git+<your-repo-url>#$TAG"
fi
