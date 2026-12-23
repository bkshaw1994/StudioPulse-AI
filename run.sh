#!/usr/bin/env bash

set -uo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR" || exit 1

fail() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

port_open() {
  nc -z 127.0.0.1 "$1" >/dev/null 2>&1
}

http_status() {
  curl -sS -o /dev/null -w '%{http_code}' --max-time 2 "$1" 2>/dev/null || true
}

if ! command -v nc >/dev/null 2>&1; then
  fail "netcat (nc) is required to check local service ports."
fi

if port_open 3000 || port_open 8080; then
  if port_open 3000 && port_open 8080 \
    && [ "$(http_status http://localhost:3000)" = "200" ] \
    && [ "$(http_status http://localhost:8080/actuator/health)" = "200" ]; then
    printf 'StudioPulse is already running:\n  Frontend: http://localhost:3000\n  Backend:  http://localhost:8080\n'
    exit 0
  fi
  fail "Port 3000 or 8080 is already in use. Stop the existing service and try again."
fi

if ! java -version >/dev/null 2>&1; then
  if [ -x /usr/libexec/java_home ]; then
    detected_java_home="$(/usr/libexec/java_home -v 21 2>/dev/null || true)"
    if [ -n "$detected_java_home" ]; then
      JAVA_HOME="$detected_java_home"
      export JAVA_HOME
    fi
  fi

  if ! java -version >/dev/null 2>&1 \
    && [ -x "/Applications/IntelliJ IDEA CE.app/Contents/jbr/Contents/Home/bin/java" ]; then
    JAVA_HOME="/Applications/IntelliJ IDEA CE.app/Contents/jbr/Contents/Home"
    export JAVA_HOME
  fi

  if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/java" ]; then
    PATH="$JAVA_HOME/bin:$PATH"
    export PATH
  fi
fi

if ! java -version >/dev/null 2>&1; then
  fail "Java 21 is required. Install a JDK 21 or configure JAVA_HOME."
fi

JAVA_MAJOR="$(java -version 2>&1 | sed -n '1s/.*version "\([0-9][0-9]*\).*/\1/p')"
if [ -z "$JAVA_MAJOR" ] || [ "$JAVA_MAJOR" -lt 21 ]; then
  fail "Java 21 or newer is required."
fi

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  fail "Node.js and npm are required. Install Node.js 20 LTS or newer."
fi

if [ ! -x frontend/node_modules/.bin/next ]; then
  printf 'Installing frontend dependencies...\n'
  (cd frontend && npm ci --ignore-scripts) || fail "Frontend dependency installation failed."
fi

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  printf 'Starting PostgreSQL and Redis with Docker Compose...\n'
  if [ -f backend/.env ]; then
    if ! docker compose --env-file backend/.env up -d; then
      if port_open 5432 && port_open 6379; then
        printf 'Docker Compose could not start; using the local PostgreSQL and Redis services.\n'
      else
        fail "Docker Compose failed to start PostgreSQL and Redis."
      fi
    fi
  else
    if ! docker compose up -d; then
      if port_open 5432 && port_open 6379; then
        printf 'Docker Compose could not start; using the local PostgreSQL and Redis services.\n'
      else
        fail "Docker Compose failed to start PostgreSQL and Redis."
      fi
    fi
  fi
elif ! port_open 5432 || ! port_open 6379; then
  fail "Docker Compose is unavailable and PostgreSQL/Redis are not running locally. Install Docker Desktop or start both services."
fi

wait_for_port() {
  port="$1"
  attempts=60
  while [ "$attempts" -gt 0 ]; do
    if port_open "$port"; then
      return 0
    fi
    sleep 1
    attempts=$((attempts - 1))
  done
  return 1
}

if ! wait_for_port 5432; then
  fail "PostgreSQL is unavailable on localhost:5432. Start Docker Desktop or a local PostgreSQL service."
fi
if ! wait_for_port 6379; then
  fail "Redis is unavailable on localhost:6379. Start Docker Desktop or a local Redis service."
fi

backend_pid=""
frontend_pid=""

cleanup() {
  trap - EXIT INT TERM
  if [ -n "$frontend_pid" ]; then
    kill "$frontend_pid" 2>/dev/null || true
  fi
  if [ -n "$backend_pid" ]; then
    kill "$backend_pid" 2>/dev/null || true
  fi
  if [ -n "$frontend_pid" ]; then
    wait "$frontend_pid" 2>/dev/null || true
  fi
  if [ -n "$backend_pid" ]; then
    wait "$backend_pid" 2>/dev/null || true
  fi
  printf '\nStopped the frontend and backend. PostgreSQL and Redis remain running.\n'
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

(cd backend && SPRING_PROFILES_ACTIVE="${SPRING_PROFILES_ACTIVE:-dev}" exec ./mvnw spring-boot:run) &
backend_pid=$!
(cd frontend && exec ./node_modules/.bin/next dev -p 3000) &
frontend_pid=$!

printf 'Starting StudioPulse...\n'
printf '  Frontend: http://localhost:3000\n'
printf '  Backend:  http://localhost:8080\n'
printf 'Press Ctrl+C to stop the frontend and backend.\n'

while true; do
  if ! kill -0 "$backend_pid" 2>/dev/null; then
    wait "$backend_pid"
    exit_code=$?
    printf 'Backend process stopped (exit %s).\n' "$exit_code" >&2
    exit "$exit_code"
  fi
  if ! kill -0 "$frontend_pid" 2>/dev/null; then
    wait "$frontend_pid"
    exit_code=$?
    printf 'Frontend process stopped (exit %s).\n' "$exit_code" >&2
    exit "$exit_code"
  fi
  sleep 1
done
