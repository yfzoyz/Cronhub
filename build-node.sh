#!/bin/bash
# 构建 serv00/ct8 预构建产物到 dist-node/（提交到 serv00-ct8 分支后，
# oneclick.sh 直接从分支拉取部署，服务器上不用再构建）
set -e
cd "$(dirname "$0")"

npm run build   # vite build -> dist/client（同时产出 Workers 版 dist/cronjob，忽略）
npx esbuild node/server.ts --bundle --platform=node --target=node22 --format=cjs --outfile=dist-node/app.js
rm -rf dist-node/public
cp -r dist/client dist-node/public
rm -f dist-node/public/_headers
# 版本文件：热升级的当前版本来源（git commit + 构建时间）；无 git 时记 dev
COMMIT=$(git rev-parse HEAD 2>/dev/null || echo dev)
BUILT_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
printf '{"commit":"%s","builtAt":"%s"}\n' "$COMMIT" "$BUILT_AT" > dist-node/version.json
echo "OK: dist-node/app.js + dist-node/public/ (version $COMMIT @ $BUILT_AT)"
