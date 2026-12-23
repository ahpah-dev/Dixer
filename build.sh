#!/bin/sh
set -eu
cd "$(dirname "$0")"
set -- src/app1.js src/app2.js src/direct.js src/discovery.js src/app2b.js src/app3.js src/app4.js src/commands.js src/bots.js src/social.js src/custom.js src/profiles.js src/roles.js src/app5.js
cat "$@" | node --input-type=module --check
{
cat <<'H'
<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
<meta name="theme-color" content="#0d0e12">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="description" content="Dixer — private, peer-to-peer chat. No servers, no tracking, no censorship.">
<title>Dixer</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='18' fill='%236366f1'/%3E%3Ctext x='32' y='46' font-size='40' font-weight='800' text-anchor='middle' fill='white' font-family='Arial'%3ED%3C/text%3E%3C/svg%3E">
<style>
H
cat src/style.css src/panels.css
echo '</style></head><body>'
cat src/sky.html src/body.html
echo '<script type="module">'
cat "$@"
echo '</script></body></html>'
} > Dixer.html

# Build deployable dist/ directory for Cloudflare Pages
rm -rf dist
mkdir -p dist
cp src/landing.html dist/index.html
cp Dixer.html dist/app.html
cp Dixer.html dist/Dixer.html

# Copy static assets if they exist
[ -f src/_headers ] && cp src/_headers dist/_headers || true
[ -f src/_redirects ] && cp src/_redirects dist/_redirects || true

echo built-ok
echo "dist/ ready for Cloudflare Pages deployment"
