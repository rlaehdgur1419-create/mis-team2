#!/usr/bin/env bash
# ============================================================
# 청년정책매칭플랫폼 — 서비스 시작·중지·재시작·상태 점검
#
#   ./check_project.sh start      # 의존성 확인 → 프론트 빌드 → 백엔드(9532) → 프론트(9512) → 도메인 점검
#   ./check_project.sh stop       # 두 서비스 중지
#   ./check_project.sh restart    # 중지 후 시작
#   ./check_project.sh status     # 프로세스·로컬·도메인 상태 (기본값)
#   ./check_project.sh logs       # 최근 로그
#   ./check_project.sh seed       # DB 스키마 재생성 + 시드 데이터 (기존 데이터 삭제!)
#
# 구성: https://p12.sumzip.com → (외부 nginx) → 이 서버 :9512 (vite preview, 정적 빌드)
#                                              └ /api/* → 127.0.0.1:9532 (Express 백엔드)
# ============================================================
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BE_DIR="$ROOT/backend"
FE_DIR="$ROOT/frontend"
RUN_DIR="$ROOT/.run"
LOG_DIR="$ROOT/logs"
BE_PORT=9532
FE_PORT=9512
DOMAIN="p12.sumzip.com"
mkdir -p "$RUN_DIR" "$LOG_DIR"

c_ok=$'\033[32m'; c_err=$'\033[31m'; c_warn=$'\033[33m'; c_dim=$'\033[2m'; c_off=$'\033[0m'
ok()   { echo "  ${c_ok}✓${c_off} $*"; }
fail() { echo "  ${c_err}✗${c_off} $*"; }
warn() { echo "  ${c_warn}!${c_off} $*"; }
step() { echo; echo "▶ $*"; }

port_pids() { lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | sort -u; }

http_code() { curl -s -o /dev/null -m "${2:-5}" -w '%{http_code}' "$1" 2>/dev/null; }

# 터미널·부모 셸이 종료돼도 살아남도록 새 세션으로 완전히 분리해 실행 (macOS 에는 setsid 명령이 없어 perl 사용)
daemon() { # dir, log, pidfile, cmd...
  local dir="$1" log="$2" pidf="$3"; shift 3
  (cd "$dir" && nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV or die $!' -- "$@" >>"$log" 2>&1 </dev/null & echo $! >"$pidf")
}

wait_http() { # url, seconds
  local i
  for ((i = 0; i < $2; i++)); do
    [[ "$(http_code "$1" 2)" == "200" ]] && return 0
    sleep 1
  done
  return 1
}

kill_port() { # port, label
  local pids
  pids="$(port_pids "$1")"
  [[ -z "$pids" ]] && return 0
  for p in $pids; do
    local cmd; cmd="$(ps -o command= -p "$p" 2>/dev/null | cut -c1-80)"
    if kill "$p" 2>/dev/null; then echo "  ${c_dim}- $2 :$1 PID $p 종료 ($cmd)${c_off}"; else warn "PID $p 종료 권한 없음 ($cmd)"; fi
  done
  sleep 1
  for p in $(port_pids "$1"); do kill -9 "$p" 2>/dev/null; done
}

ensure_deps() {
  step "의존성 확인"
  command -v node >/dev/null || { fail "node 가 없습니다 (Node 20+ 필요)"; exit 1; }
  ok "node $(node -v)"
  for d in "$BE_DIR" "$FE_DIR"; do
    if [[ ! -d "$d/node_modules" ]]; then
      echo "  ${c_dim}npm install: $(basename "$d")${c_off}"
      (cd "$d" && npm install --no-audit --no-fund >>"$LOG_DIR/install.log" 2>&1) || { fail "$(basename "$d") npm install 실패 (logs/install.log)"; exit 1; }
    fi
    ok "$(basename "$d")/node_modules"
  done
  if [[ ! -f "$BE_DIR/.env" ]]; then
    fail "backend/.env 가 없습니다. backend/.env.example 을 복사해 DB 접속 정보를 채우세요."; exit 1
  fi
  ok "backend/.env"
}

build_frontend() {
  step "프론트엔드 빌드"
  local need=0
  [[ ! -f "$FE_DIR/dist/index.html" ]] && need=1
  if [[ $need -eq 0 ]] && [[ -n "$(find "$FE_DIR/src" "$FE_DIR/index.html" "$FE_DIR/vite.config.ts" -newer "$FE_DIR/dist/index.html" -type f 2>/dev/null | head -1)" ]]; then need=1; fi
  if [[ $need -eq 1 || "${FORCE_BUILD:-0}" == "1" ]]; then
    (cd "$FE_DIR" && npx vite build >"$LOG_DIR/build.log" 2>&1) && ok "빌드 완료 (frontend/dist)" || { fail "빌드 실패 (logs/build.log)"; tail -20 "$LOG_DIR/build.log"; exit 1; }
  else
    ok "변경 없음 — 기존 빌드 사용"
  fi
}

start_backend() {
  step "백엔드 시작 :$BE_PORT"
  kill_port "$BE_PORT" "backend"
  daemon "$BE_DIR" "$LOG_DIR/backend.log" "$RUN_DIR/backend.pid" "$BE_DIR/node_modules/.bin/tsx" src/server.ts
  if wait_http "http://127.0.0.1:$BE_PORT/api/health" 30; then
    ok "backend UP (PID $(port_pids $BE_PORT | head -1)) · DB 연결 정상"
  else
    fail "backend 가 30초 안에 응답하지 않습니다"; tail -20 "$LOG_DIR/backend.log"; return 1
  fi
}

start_frontend() {
  step "프론트엔드 시작 :$FE_PORT"
  kill_port "$FE_PORT" "frontend"   # 기존 임시 서버(python http.server 등)도 정리
  daemon "$FE_DIR" "$LOG_DIR/frontend.log" "$RUN_DIR/frontend.pid" "$FE_DIR/node_modules/.bin/vite" preview --host 0.0.0.0 --port "$FE_PORT" --strictPort
  if wait_http "http://127.0.0.1:$FE_PORT/" 30; then
    ok "frontend UP (PID $(port_pids $FE_PORT | head -1))"
  else
    fail "frontend 가 30초 안에 응답하지 않습니다"; tail -20 "$LOG_DIR/frontend.log"; return 1
  fi
}

stop_all() {
  step "서비스 중지"
  for svc in frontend backend; do
    local f="$RUN_DIR/$svc.pid"
    if [[ -f "$f" ]]; then local pid; pid="$(cat "$f")"; pkill -TERM -g "$pid" 2>/dev/null; pkill -P "$pid" 2>/dev/null; kill "$pid" 2>/dev/null; rm -f "$f"; fi
  done
  kill_port "$FE_PORT" "frontend"
  kill_port "$BE_PORT" "backend"
  [[ -z "$(port_pids $FE_PORT)$(port_pids $BE_PORT)" ]] && ok "중지 완료" || warn "일부 포트가 아직 사용 중입니다"
}

status() {
  step "프로세스"
  for pair in "frontend:$FE_PORT" "backend:$BE_PORT"; do
    local name="${pair%%:*}" port="${pair##*:}" pids
    pids="$(port_pids "$port" | tr '\n' ' ')"
    if [[ -n "$pids" ]]; then ok "$name :$port PID ${pids}— $(ps -o command= -p "$(echo "$pids" | awk '{print $1}')" 2>/dev/null | cut -c1-60)"; else fail "$name :$port 실행 중 아님"; fi
  done
  step "로컬 점검"
  local c
  c=$(http_code "http://127.0.0.1:$BE_PORT/api/health"); [[ $c == 200 ]] && ok "backend  /api/health → $c" || fail "backend  /api/health → $c"
  c=$(http_code "http://127.0.0.1:$FE_PORT/");           [[ $c == 200 ]] && ok "frontend /            → $c" || fail "frontend /            → $c"
  c=$(http_code "http://127.0.0.1:$FE_PORT/api/health"); [[ $c == 200 ]] && ok "frontend /api 프록시   → $c (9512 → 9532)" || fail "frontend /api 프록시   → $c"
  step "도메인 점검 https://$DOMAIN"
  c=$(http_code "https://$DOMAIN/" 10);               [[ $c == 200 ]] && ok "https://$DOMAIN/            → $c" || fail "https://$DOMAIN/            → $c"
  c=$(http_code "https://$DOMAIN/api/health" 10);     [[ $c == 200 ]] && ok "https://$DOMAIN/api/health  → $c" || fail "https://$DOMAIN/api/health  → $c"
  c=$(http_code "https://$DOMAIN/screening" 10);      [[ $c == 200 ]] && ok "https://$DOMAIN/screening   → $c (SPA 라우팅)" || fail "https://$DOMAIN/screening   → $c"
  if curl -s -m 10 "https://$DOMAIN/" | grep -q '청년정책매칭'; then ok "도메인이 청년정책매칭 앱을 서비스 중"; else warn "도메인 응답 본문이 앱이 아닙니다 (외부 nginx 가 다른 포트를 가리키는지 확인)"; fi
}

case "${1:-status}" in
  start)   ensure_deps; build_frontend; start_backend && start_frontend; status ;;
  stop)    stop_all ;;
  restart) stop_all; ensure_deps; build_frontend; start_backend && start_frontend; status ;;
  status)  status ;;
  logs)    for f in backend frontend; do echo "── $f.log"; tail -n "${2:-30}" "$LOG_DIR/$f.log" 2>/dev/null; done ;;
  seed)
    read -r -p "DB의 YPM 테이블을 모두 지우고 시드 데이터로 다시 만듭니다. 계속할까요? (yes/no) " a
    [[ "$a" == "yes" ]] || { echo "취소"; exit 0; }
    (cd "$BE_DIR" && npm run db:reset) && ok "시드 완료 — 백엔드 재시작 권장: ./check_project.sh restart" ;;
  *) echo "사용법: $0 {start|stop|restart|status|logs [N]|seed}"; exit 1 ;;
esac
