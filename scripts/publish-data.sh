#!/usr/bin/env bash
# Publishes data/github.json as the only file of the `data` branch, in a single commit without history, so the branch
# never grows. Nothing in the working tree or on the current branch changes.
#   scripts/publish-data.sh [remote]
set -euo pipefail

remote="${1:-origin}"
file="data/github.json"
[ -s "$file" ] || { echo "$file is missing: run npm run data first." >&2; exit 1; }

export GIT_AUTHOR_NAME="Aman4563" GIT_AUTHOR_EMAIL="amanyadavmhow2@gmail.com"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"

# In a workflow the token is handed to this one push and never stored in the repository's settings.
if [ -n "${GITHUB_TOKEN:-}" ]; then
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="credential.helper"
  export GIT_CONFIG_VALUE_0='!f() { echo username=x-access-token; echo "password=$GITHUB_TOKEN"; }; f'
fi

blob="$(git hash-object -w "$file")"
tree="$(printf '100644 blob %s\tgithub.json\n' "$blob" | git mktree)"
commit="$(git commit-tree "$tree" -m "GitHub numbers, $(date -u +%F)")"
git push --quiet --force "$remote" "$commit:refs/heads/data"
echo "published $file to the data branch ($commit)"
