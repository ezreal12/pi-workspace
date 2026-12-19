#!/usr/bin/env bash
# pi-workspace 환경 초기 구성 스크립트
# 새 머신 또는 초기화 후 1회 실행

set -euo pipefail

WORKSPACE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
echo "[pi-workspace] 설정 시작: $WORKSPACE_DIR"

# ── 1. Node.js 확인 ──────────────────────────────────────────────────────────
if ! command -v node &>/dev/null; then
  echo "[오류] Node.js가 설치되어 있지 않습니다. Node 18+ 를 먼저 설치하세요."
  exit 1
fi
echo "[OK] Node.js $(node --version)"

# ── 2. Pi CLI 설치 ────────────────────────────────────────────────────────────
if ! command -v pi &>/dev/null; then
  echo "[설치] Pi CLI 글로벌 설치 중..."
  npm install -g @earendil-works/pi-coding-agent
else
  echo "[OK] Pi CLI $(pi --version) 이미 설치됨"
fi

# ── 3. Pi 업스트림 소스 클론 (없을 경우) ─────────────────────────────────────
if [ ! -d "$WORKSPACE_DIR/pi" ]; then
  echo "[클론] Pi 업스트림 소스 클론 중..."
  git clone https://github.com/earendil-works/pi-mono.git "$WORKSPACE_DIR/pi"
  cd "$WORKSPACE_DIR/pi" && npm install && npm run build
  echo "[OK] Pi 소스 빌드 완료"
else
  echo "[OK] Pi 소스 이미 존재: $WORKSPACE_DIR/pi"
fi

# ── 4. 커스텀 확장 빌드 ────────────────────────────────────────────────────────
ENFORCER_DIR="$WORKSPACE_DIR/extensions/pi-claude-parity-enforcer"
if [ -d "$ENFORCER_DIR" ]; then
  echo "[빌드] pi-claude-parity-enforcer 빌드 중..."
  cd "$ENFORCER_DIR"
  npm install
  npm run build
  echo "[OK] 확장 빌드 완료"
fi

# ── 5. 글로벌 Pi 설정 확인 ────────────────────────────────────────────────────
PI_GLOBAL_DIR="$HOME/.pi/agent"
mkdir -p "$PI_GLOBAL_DIR"

# 글로벌 settings.json — 공식 확장 패키지 등록
GLOBAL_SETTINGS="$PI_GLOBAL_DIR/settings.json"
if [ ! -f "$GLOBAL_SETTINGS" ]; then
  cat > "$GLOBAL_SETTINGS" <<'EOF'
{
  "packages": [
    "npm:pi-mcp-adapter",
    "npm:context-mode",
    "npm:pi-subagents",
    "npm:@plannotator/pi-extension"
  ]
}
EOF
  echo "[생성] 글로벌 settings.json 작성됨"
else
  echo "[OK] 글로벌 settings.json 이미 존재"
fi

# auth.json 안내
AUTH_FILE="$PI_GLOBAL_DIR/auth.json"
if [ ! -f "$AUTH_FILE" ] || ! grep -q '"zai"' "$AUTH_FILE" 2>/dev/null; then
  echo ""
  echo "[주의] z.ai API 키가 설정되지 않았습니다."
  echo "       아래 형식으로 $AUTH_FILE 에 추가하세요:"
  echo '       { "zai": { "type": "api_key", "key": "YOUR_KEY_HERE" } }'
  echo ""
else
  echo "[OK] z.ai API 키 설정됨"
fi

# ── 6. .pi/settings.json 심볼릭 링크 (프로젝트 작업 시 커스텀 확장 자동 로드) ──
PROJECT_PI="$WORKSPACE_DIR/.pi/settings.json"
echo "[INFO] 프로젝트 Pi 설정: $PROJECT_PI"
echo "       이 디렉토리에서 pi 실행 시 커스텀 확장이 자동 로드됩니다."

echo ""
echo "══════════════════════════════════════════════════"
echo " 설정 완료! 다음 명령으로 Pi를 시작하세요:"
echo "   cd $WORKSPACE_DIR"
echo "   pi --provider zai --model glm-5.1"
echo "══════════════════════════════════════════════════"
