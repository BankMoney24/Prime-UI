#!/usr/bin/env bash
# PRIME: safe GitHub Pages update. Keeps existing main history and unrelated repository files.
set -Eeuo pipefail
REPO_URL="${PRIME_REPO:-https://github.com/BankMoney24/Prime-UI.git}"
BRANCH="${PRIME_BRANCH:-main}"
SOURCE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TEMP="$(mktemp -d "${TMPDIR:-/tmp}/prime-pim-XXXXXXXX")"
trap 'rm -rf "$TEMP"' EXIT
for required in index.html app.js data.js styles.css pim.js pim.css tim.js tim.css tim-industrial-core.js tim-industrial-ui.js tim-industrial.css prime-refresh.js prime-refresh.css prime-dialog-ux.js prime-dialog-ux.css prime-polish.css assets/js/qrcode.js README.md; do
  if [[ ! -f "$SOURCE/$required" ]]; then echo "Missing required file: $required" >&2;exit 2;fi
done
command -v git >/dev/null || { echo 'Git must be installed.' >&2;exit 2; }
if command -v node >/dev/null; then
  echo 'Running syntax, PIM and TIM workflow checks...'
  (cd "$SOURCE" && for js in app.js data.js pim.js tim.js tim-industrial-core.js tim-industrial-ui.js prime-refresh.js prime-dialog-ux.js; do node --check "$js"; done && for testfile in tests/*.mjs; do node "$testfile" >/dev/null || exit 1; done)
  echo 'All automated checks passed.' 
fi
echo "Cloning current $BRANCH from $REPO_URL"
if ! git clone --quiet --branch "$BRANCH" "$REPO_URL" "$TEMP/repo"; then
  echo 'Clone failed. Check repository URL and credentials.' >&2;exit 3
fi
mkdir -p "$TEMP/repo/assets/js" "$TEMP/repo/tests" "$TEMP/repo/docs"
# The logo may already be present in the remote repository.
# Do not block a valid deployment if a copied source package omitted it.
if [[ ! -f "$SOURCE/assets/prime-mark.svg" ]]; then
  if [[ -f "$TEMP/repo/assets/prime-mark.svg" ]]; then
    echo 'Local PRIME logo is missing; preserving the existing GitHub logo.'
  else
    echo 'PRIME logo missing both locally and in the repository.' >&2
    echo 'Restore assets/prime-mark.svg and rerun this script.' >&2
    exit 2
  fi
fi
files=(index.html app.js data.js styles.css pim.js pim.css tim.js tim.css
       tim-industrial-core.js tim-industrial-ui.js tim-industrial.css prime-refresh.js prime-refresh.css
       prime-dialog-ux.js prime-dialog-ux.css prime-polish.css
       README.md .nojekyll .gitignore assets/prime-mark.svg assets/js/qrcode.js
       tests/qa.mjs tests/interactions.mjs tests/pim.mjs tests/pim-integration.mjs tests/pim-workflows.mjs tests/dashboard-ux.mjs
       tests/modal-contract.mjs tests/tim-domain.mjs tests/tim-integration.mjs tests/tim-industrial.mjs tests/tim-industrial-ui.mjs tests/tim-closeout.mjs tests/tim-industry-screens.mjs tests/tim-operations.mjs
       docs/UI-REVIEW.md docs/REVIEW-GUIDE.md docs/PIM-INVENTORY-RESEARCH.md docs/PIM-QA-REPORT.md docs/PIM-DASHBOARD-UX-UPDATE.md
       docs/TIM-INDUSTRY-CONTROL.md docs/PIM-TIM-UX-QA-2026-11-05.md deploy-to-github.sh)
for rel in "${files[@]}"; do
  if [[ -f "$SOURCE/$rel" ]]; then cp "$SOURCE/$rel" "$TEMP/repo/$rel";fi
done
cd "$TEMP/repo"
existing=()
for path in "${files[@]}"; do if [[ -e "$path" ]]; then existing+=("$path"); fi; done
git add -- "${existing[@]}"
if git diff --cached --quiet; then
  echo 'No changes to push. The target branch already contains these files.';exit 0
fi
git -c user.name="${PRIME_COMMIT_NAME:-PRIME UI}" -c user.email="${PRIME_COMMIT_EMAIL:-prime-ui@users.noreply.github.com}" commit -m 'fix(ui): improve PIM and TIM forms, details and operational navigation' --quiet
if ! git push origin "$BRANCH"; then
  echo 'Push denied or branch changed. Use a GitHub account with write access, then rerun this script.' >&2
  echo 'No force push or remote history reset was used.' >&2;exit 4
fi
echo 'PRIME PIM/TIM UI improvements pushed.'
echo 'Repository: https://github.com/BankMoney24/Prime-UI'
echo 'Pages (if enabled): https://bankmoney24.github.io/Prime-UI/'
