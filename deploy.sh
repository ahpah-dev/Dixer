#!/bin/sh
# Deploy Dixer to Cloudflare Pages
# Usage: sh deploy.sh [project-name]
# Requires: wrangler CLI (npm install -g wrangler) and CLOUDFLARE_API_TOKEN env var
set -eu
cd "$(dirname "$0")"

PROJECT_NAME="${1:-dixer}"

echo "Building Dixer..."
sh build.sh

echo ""
echo "Deploying to Cloudflare Pages (project: $PROJECT_NAME)..."
echo ""

# Check if wrangler is available
if ! command -v wrangler &> /dev/null; then
  echo "Error: wrangler CLI not found. Install it with: npm install -g wrangler"
  echo "Then login with: wrangler login"
  exit 1
fi

# Deploy using wrangler pages deploy
wrangler pages deploy dist --project-name="$PROJECT_NAME" --commit-dirty=true

echo ""
echo "Deployed! Your site should be live at https://$PROJECT_NAME.pages.dev"
