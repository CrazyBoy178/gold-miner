#!/usr/bin/env bash
# 在服务器上构建并后台运行黄金矿工，或停掉它。
#   ./serve.sh start
#   ./serve.sh stop
#   ./serve.sh restart
#   ./serve.sh status
# 端口默认 3780。换端口：PORT=8080 ./serve.sh start
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
PORT="${PORT:-3780}"
PID_FILE="$ROOT/run/gold-miner.pid"
LOG_FILE="$ROOT/run/gold-miner.log"

if [[ ! "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  echo "PORT 必须是 1 到 65535 的数字，当前是：$PORT"
  exit 1
fi

usage() {
  echo "用法: ./serve.sh start | stop | restart | status"
  echo "换端口: PORT=8080 ./serve.sh start"
}

need_node() {
  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    echo "服务器上还没有 Node.js。请先安装 20 或 22，再运行这个脚本。"
    exit 1
  fi
  local major
  major="$(node -p "process.versions.node.split('.')[0]")"
  if (( major < 18 )); then
    echo "需要 Node.js 18 或更高版本，当前是 $(node -v)"
    exit 1
  fi
}

pid_alive() {
  local pid="${1:-}"
  [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null
}

current_pid() {
  [[ -f "$PID_FILE" ]] || return 1
  local pid
  pid="$(tr -dc '0-9' < "$PID_FILE")"
  pid_alive "$pid" || return 1
  echo "$pid"
}

cmd_stop() {
  local pid
  if ! pid="$(current_pid)"; then
    rm -f "$PID_FILE"
    echo "没有在跑"
    return 0
  fi
  if command -v pgrep >/dev/null 2>&1; then
    local child
    for child in $(pgrep -P "$pid" || true); do
      kill "$child" 2>/dev/null || true
    done
  fi
  kill "$pid" 2>/dev/null || true
  local i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    pid_alive "$pid" || break
    sleep 0.3
  done
  if pid_alive "$pid"; then
    if command -v pgrep >/dev/null 2>&1; then
      local child
      for child in $(pgrep -P "$pid" || true); do
        kill -9 "$child" 2>/dev/null || true
      done
    fi
    kill -9 "$pid" 2>/dev/null || true
  fi
  rm -f "$PID_FILE"
  echo "已停止"
}

page_ready() {
  node --input-type=module -e "const r = await fetch('http://127.0.0.1:${PORT}/'); process.exit(r.ok ? 0 : 1)" >/dev/null 2>&1
}

cmd_start() {
  need_node
  local pid
  if pid="$(current_pid)"; then
    echo "已经在跑，pid ${pid}，端口 ${PORT}"
    echo "本机 http://127.0.0.1:${PORT}"
    return 0
  fi
  rm -f "$PID_FILE"
  if [[ ! -x "$ROOT/node_modules/.bin/tsx" || ! -x "$ROOT/node_modules/.bin/vite" ]]; then
    echo "正在安装依赖…"
    npm install --include=dev
  fi
  echo "正在构建页面…"
  npm run build
  mkdir -p "$ROOT/run"
  printf '\n---- %s 启动 端口 %s ----\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$PORT" >> "$LOG_FILE"
  NODE_ENV=production PORT="$PORT" nohup "$ROOT/node_modules/.bin/tsx" "$ROOT/server/index.ts" >> "$LOG_FILE" 2>&1 &
  pid="$!"
  echo "$pid" > "$PID_FILE"
  local i
  for i in $(seq 1 50); do
    if ! pid_alive "$pid"; then
      echo "启动失败。最后几行日志："
      tail -n 30 "$LOG_FILE" || true
      rm -f "$PID_FILE"
      exit 1
    fi
    if page_ready; then
      echo "已启动，pid ${pid}"
      echo "本机打开 http://127.0.0.1:${PORT}"
      echo "玩家打开 http://服务器公网IP:${PORT}"
      echo "日志：$LOG_FILE"
      return 0
    fi
    sleep 0.2
  done
  echo "启动超时。最后几行日志："
  tail -n 30 "$LOG_FILE" || true
  exit 1
}

cmd_status() {
  local pid
  if pid="$(current_pid)"; then
    if page_ready; then
      echo "正在运行，pid ${pid}，端口 ${PORT}"
      echo "http://127.0.0.1:${PORT}"
    else
      echo "进程还在，pid ${pid}，但端口 ${PORT} 还没有页面"
    fi
    return 0
  fi
  echo "没有在跑"
  return 1
}

case "${1:-}" in
  start) cmd_start ;;
  stop) cmd_stop ;;
  restart) cmd_stop; cmd_start ;;
  status) cmd_status ;;
  *) usage; exit 1 ;;
esac
