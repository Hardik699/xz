#!/usr/bin/env bash
set -euo pipefail
echo "Running devcontainer post-create script"

if command -v corepack >/dev/null 2>&1; then
  echo "Enabling corepack"
  corepack enable || true
fi

# Prefer known Codespaces/Gitpod mount locations
if [ -f /root/app/code/package.json ]; then
  cd /root/app/code
  echo "Found package.json in /root/app/code"
elif [ -d /workspaces ]; then
  repo_dir=$(ls -d /workspaces/* 2>/dev/null | head -n1 || true)
  if [ -n "$repo_dir" ] && [ -f "$repo_dir/package.json" ]; then
    cd "$repo_dir"
    echo "Found package.json in $repo_dir"
  else
    echo "No package.json under /workspaces/*, will run pnpm in current directory"
  fi
else
  echo "No known workspace mounts found; running pnpm install in current directory"
fi

if command -v pnpm >/dev/null 2>&1; then
  echo "Running pnpm install"
  pnpm install || true
else
  echo "pnpm not found, attempting to use corepack to prepare pnpm"
  corepack prepare pnpm@latest --activate || true
  pnpm install || true
fi

echo "post-create finished"
