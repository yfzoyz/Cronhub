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
echo "OK: dist-node/app.js + dist-node/public/"
