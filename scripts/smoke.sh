#!/usr/bin/env bash
# 端到端冒烟：注册 → 登录 → 建会话 → SSE 流式 → 重命名 → 删除 → 再查询
# 用法：bash scripts/smoke.sh [BASE_URL]
# 默认跑 Docker 部署的 8080；本地开发可传 http://127.0.0.1:5173 或 :8000
set -euo pipefail

BASE="${1:-http://localhost:8080}"
USER="smoke$(date +%s)"
PASS="secret123"
fail() { echo "✗ $*" >&2; exit 1; }
ok() { echo "✓ $*"; }

# 取 JSON 字段：优先 python，退化到 sed
jget() { python -c "import sys,json;d=json.load(sys.stdin);print(d$1)" 2>/dev/null; }

echo "BASE=$BASE USER=$USER"

curl -sf -m 10 "$BASE/api/health" | grep -q '"ok":true' || fail "health"

TOKEN=$(curl -sf -X POST "$BASE/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"$USER\",\"password\":\"$PASS\"}" | jget "['token']")
[ -n "$TOKEN" ] || fail "register"
ok "注册"

LOGIN=$(curl -sf -X POST "$BASE/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"$USER\",\"password\":\"$PASS\"}" | jget "['token']")
[ -n "$LOGIN" ] || fail "login"
ok "登录"

AUTH="Authorization: Bearer $LOGIN"

CID=$(curl -sf -X POST "$BASE/api/conversations" -H "$AUTH" \
  -H 'Content-Type: application/json' -d '{}' | jget "['id']")
[ -n "$CID" ] || fail "create conversation"
ok "新建会话 #$CID"

SSE_OUT="$(mktemp)"
BODY_OUT="$(mktemp)"
trap 'rm -f "$SSE_OUT" "$BODY_OUT"' EXIT
# 中文走 UTF-8 文件，避免 shell 传参时的编码问题
python -c "import json,sys;json.dump({'conversation_id':int(sys.argv[1]),'content':'冒烟：用 Markdown 写一句话'},open(sys.argv[2],'w',encoding='utf-8'),ensure_ascii=False)" "$CID" "$BODY_OUT"
curl -sf -N -m 60 -X POST "$BASE/api/chat/stream" -H "$AUTH" \
  -H 'Content-Type: application/json' \
  --data-binary "@$BODY_OUT" > "$SSE_OUT"
grep -q 'event: meta' "$SSE_OUT" || fail "SSE meta"
grep -q 'event: content_delta' "$SSE_OUT" || fail "SSE content_delta"
grep -q 'event: done' "$SSE_OUT" || fail "SSE done"
ok "SSE 流式（meta → content_delta → done）"

RENAME_OUT="$(mktemp)"
python -c "import json,sys;json.dump({'title':'冒烟改过的标题'},open(sys.argv[1],'w',encoding='utf-8'),ensure_ascii=False)" "$RENAME_OUT"
curl -sf -X PATCH "$BASE/api/conversations/$CID" -H "$AUTH" \
  -H 'Content-Type: application/json' --data-binary "@$RENAME_OUT" \
  | python -c 'import sys,json;print(json.load(sys.stdin)["title"])' | grep -q '冒烟改过的标题' || fail "rename"
rm -f "$RENAME_OUT"
ok "重命名"

MSG_COUNT=$(curl -sf "$BASE/api/conversations/$CID/messages" -H "$AUTH" | python -c 'import sys,json;print(len(json.load(sys.stdin)))')
[ "$MSG_COUNT" -ge 2 ] || fail "messages persisted (got $MSG_COUNT)"
ok "消息落库（$MSG_COUNT 条）"

STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE/api/conversations/$CID" -H "$AUTH")
[ "$STATUS" = "204" ] || fail "delete (got $STATUS)"
ok "删除"

LIST=$(curl -sf "$BASE/api/conversations" -H "$AUTH")
echo "$LIST" | grep -q "\"id\":$CID" && fail "删除后仍能查到"
ok "删除后不可见"

echo
echo "全部冒烟通过 ✅"
