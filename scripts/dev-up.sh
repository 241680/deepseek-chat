#!/usr/bin/env bash
# 本地开发一键启动：MySQL 容器 + 后端 uvicorn + 前端 Vite
# 用法：bash scripts/dev-up.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB_NAME="deepseek-mysql-dev"

echo "==> 1/3 启动 MySQL 容器 ($DB_NAME)"
if docker ps -a --format '{{.Names}}' | grep -qx "$DB_NAME"; then
  docker start "$DB_NAME" >/dev/null
else
  docker run -d --name "$DB_NAME" -p 3306:3306 \
    -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=deepseek_chat \
    -e MYSQL_USER=deepseek -e MYSQL_PASSWORD=deepseek mysql:8 \
    --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci >/dev/null
fi

echo "==> 等待 MySQL 就绪…"
for _ in $(seq 1 30); do
  if docker exec "$DB_NAME" mysqladmin ping -h 127.0.0.1 -uroot -proot --silent >/dev/null 2>&1; then
    echo "    MySQL ready"
    break
  fi
  sleep 2
done

echo "==> 2/3 启动后端 uvicorn (http://127.0.0.1:8000)"
cd "$ROOT/backend"
[ -d .venv ] || python -m venv .venv
# Windows 用 Scripts/，类 Unix 用 bin/
if [ -x .venv/Scripts/python.exe ]; then PY=.venv/Scripts/python.exe; else PY=.venv/bin/python; fi
"$PY" -m pip install -q -r requirements.txt
[ -f .env ] || cp .env.example .env
"$PY" -m uvicorn app.main:app --reload --port 8000 &
BACK_PID=$!

echo "==> 3/3 启动前端 Vite (http://localhost:5173)"
cd "$ROOT/frontend"
[ -d node_modules ] || npm install
npm run dev &
FRONT_PID=$!

trap 'kill "$BACK_PID" "$FRONT_PID" 2>/dev/null || true' EXIT INT TERM
echo
echo "全部启动：后端 8000 / 前端 5173 / MySQL 3306。Ctrl+C 停止。"
wait
