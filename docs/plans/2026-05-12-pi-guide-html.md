# Pi 사용자 가이드 HTML 구현 플랜

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Claude Code 숙련자이지만 Pi 초보인 사용자를 위해, 우리 프로젝트 환경(z.ai GLM + pi-claude-parity-enforcer)을 즉시 사용할 수 있도록 안내하는 단일 HTML 가이드 문서를 작성한다.

**Architecture:** Wave 1에서 웹 조사 + 로컬 파일 분석을 병렬로 수행하고, Wave 2에서 6개 섹션 콘텐츠를 3개 에이전트가 병렬 초안 작성 후, Wave 3에서 메인이 단일 HTML 파일로 조합한다.

**산출물:** `$HOME/pi-workspace/pi-guide.html` (단일 자급자족 HTML 파일)

**스타일:** 다크 테마, 사이드바 네비게이션, 코드 복사 버튼, 아코디언, 한국어 전체

---

## Wave 1 — 병렬: 조사 (Agent A + Agent B 동시 실행)

### Agent A: Pi 공식 웹 조사

**목적**: 공식 Pi 문서/GitHub에서 최신 정보를 수집해 콘텐츠의 정확성을 높인다.

**수집 대상**:
1. Pi 핵심 개념 (Primitives over Features 철학, 4개 core tool 상세)
2. 대화형 모드 UX — 세션 관리 (--continue, --session, --no-session, 브랜칭)
3. `--thinking` 레벨별 동작 차이 (off/minimal/low/medium/high/xhigh)
4. `--tools` 화이트리스트 옵션 상세
5. `@파일` 컨텍스트 전달 문법 상세 (여러 파일, 디렉토리)
6. 확장 시스템 구조 (Extension API 이벤트 목록)
7. Claude Code와 Pi 공식 비교 자료

**검색 순서**:
1. Memory MCP `search_nodes()` 먼저 확인
2. 없으면 `mcp__tavily__tavily_search` 로 검색 (WebSearch/WebFetch 금지)
3. 결과를 Memory MCP `create_entities()` 로 즉시 저장

**산출물**: 조사 결과를 `/tmp/pi-guide-research-A.md` 에 정리 (마크다운, 최대 200줄)

---

### Agent B: 로컬 프로젝트 파일 분석

**목적**: 우리 프로젝트 고유 정보(커스텀 확장, 모델 목록, 주의사항 등)를 정확히 추출한다.

**읽을 파일 목록** (모두 절대 경로):
```
$HOME/pi-workspace/README.md
$HOME/pi-workspace/CLAUDE_AGENT_GUIDE.md
$HOME/pi-workspace/docs/PI_AGENT_README.md
$HOME/pi-workspace/.pi/settings.json
$HOME/pi-workspace/.pi-lifeline/NOW.md
$HOME/pi-workspace/.pi-lifeline/rules.md
$HOME/pi-workspace/extensions/pi-claude-parity-enforcer/src/index.ts
$HOME/pi-workspace/extensions/pi-claude-parity-enforcer/src/hooks/
$HOME/pi-workspace/.learnings/LEARNINGS.md
$HOME/pi-workspace/.learnings/done-tasks.md
```

**추출 대상**:
1. 사용 가능한 GLM 모델 목록 + context/max-out/thinking/images 스펙
2. `.pi/settings.json` 구조 및 `defaultProvider`/`defaultModel` 동작 방식
3. pi-claude-parity-enforcer 9개 훅 각각의 역할 및 동작 조건
4. `.pi-lifeline/` 4개 파일의 역할
5. 절대 금지 명령 목록 + 사유 (무한 재부팅 루프 사고 포함)
6. 알려진 버그/주의사항 (GLM self-identification 버그, settings.json `model` 키 무시됨 등)
7. `search-policy` 훅의 실제 동작 (grep/rg/awk/sed 차단, rg -F 허용)

**산출물**: 추출 결과를 `/tmp/pi-guide-research-B.md` 에 정리 (마크다운, 최대 200줄)

---

## Wave 2 — 병렬: 섹션 콘텐츠 초안 (Agent C + D + E 동시 실행)

**전제**: Wave 1 완료 후 실행. 각 에이전트는 `/tmp/pi-guide-research-A.md` 와 `/tmp/pi-guide-research-B.md` 를 먼저 읽고 시작한다.

**공통 규칙**:
- 출력 형식: 순수 HTML `<section>` 블록 (CSS 제외, 클래스명만 부여)
- 언어: 한국어 전체
- 코드 블록: `<pre><code class="language-bash">` 형식
- 각 에이전트는 자신의 섹션 HTML을 `/tmp/pi-guide-section-[번호].html` 에 저장

---

### Agent C: 섹션 1 (빠른 시작) + 섹션 2 (핵심 개념)

**산출물**: `/tmp/pi-guide-section-1-2.html`

**섹션 1 — 🚀 빠른 시작** (목표: Pi 첫 실행까지 3분)
```
포함 내용:
- 전제 조건 체크 (pi 설치됨, z.ai 키 설정됨, pi-workspace 디렉토리)
- 대화형 모드 시작 명령 (이 디렉토리에서 실행해야 커스텀 확장 로드됨)
- 첫 대화 예시 스크린샷 대체 텍스트 (아스키 아트 터미널 시뮬레이션)
- 세션 종료 방법 (exit / Ctrl+D)
- "잘 됐다면 여기서 끝" 체크포인트
```

**섹션 2 — 🧠 핵심 개념** (Claude Code와의 비교 중심)
```
포함 내용:
- Pi 철학: "Primitives over Features" — 코어 4개 도구만, 나머지는 확장
- Claude Code vs Pi 비교 표 (코어 도구 수, 확장성, LLM 프로바이더, 세션 구조, 비용)
- 확장(Extension) 시스템 설명 — npm 패키지, 이벤트 훅 방식
- 세션 브랜칭 개념 (--continue, --session, tree 구조)
- "Claude Code에서 Pi로" 사고 전환 포인트 3가지
```

---

### Agent D: 섹션 3 (우리 환경) + 섹션 4 (실전 예시)

**산출물**: `/tmp/pi-guide-section-3-4.html`

**섹션 3 — ⚙️ 우리 환경** (프로젝트 고유 정보)
```
포함 내용:
- z.ai 모델 비교 표 (glm-4.5-air / glm-4.7 / glm-5-turbo / glm-5.1 / glm-5v-turbo)
  컬럼: context / max-out / thinking / images / 권장 용도
- .pi/settings.json 동작 설명 (defaultProvider + defaultModel 조합 필수)
- pi-claude-parity-enforcer 9개 훅 아코디언 (각 훅: 이벤트 / 역할 / 사용자 체감 효과)
- .pi-lifeline/ 4개 파일 역할 표
- "이 디렉토리에서 실행해야 하는 이유" 강조 박스
```

**섹션 4 — 💡 실전 예시** (복사-붙여넣기 패턴)
```
포함 내용: 각 예시는 코드 블록 + 복사 버튼 + 한 줄 설명
1. 기본 대화형 시작
2. 특정 모델 지정 실행
3. thinking 모드 활성화 (복잡한 설계 논의 시)
4. 파일을 컨텍스트로 전달 (@파일명)
5. 여러 파일 동시 전달
6. 도구 제한 (읽기 전용 분석)
7. 세션 이어서 진행 (--continue)
8. 이미지 포함 작업 (glm-5v-turbo)
9. 시스템 프롬프트 추가 (--append-system-prompt)
```

---

### Agent E: 섹션 5 (레퍼런스) + 섹션 6 (주의사항)

**산출물**: `/tmp/pi-guide-section-5-6.html`

**섹션 5 — 📚 레퍼런스** (사전식 전체 옵션)
```
포함 내용:
- 전체 옵션 테이블 (옵션명 / 타입 / 기본값 / 설명)
  --provider, --model, -p/--print, --thinking, --tools, --no-tools,
  --system-prompt, --append-system-prompt, --session, --continue,
  --no-session, --api-key, --mode, --verbose, --list-models, --no-extensions
- 모델 빠른 선택 가이드 (상황별 권장 모델 표)
- Extension 이벤트 타입 목록 (before_agent_start / tool_result / turn_end / session_start / session_shutdown / session_before_compact)
- 최신 모델 목록 확인 명령: pi --list-models zai
```

**섹션 6 — ⚠️ 주의사항** (절대 금지 + 알려진 버그)
```
포함 내용:
- 절대 금지 명령 목록 (빨간 경고 박스):
  systemctl enable / cron @reboot / autostart 등록
  /boot/ 수정 (cmdline.txt, config.txt)
  rm -rf 등 파괴적 삭제
  → 사유: 2026-04-13 무한 재부팅 루프 사고
- 알려진 버그/주의사항:
  1. GLM self-identification 버그 (자신을 ChatGPT라고 주장 — 무시)
  2. settings.json의 `model` 키 무시됨 → 반드시 defaultProvider + defaultModel
  3. search-policy 훅: grep/rg/awk/sed 직접 사용 차단 → rg -F 또는 MCP 사용
  4. 비대화형(-p) 모드에서 파일 경로는 절대경로 필수
- 트러블슈팅 아코디언 (pi 명령 없음 / API 오류 / 확장 로드 안 됨)
```

---

## Wave 3 — 순차: 최종 HTML 조합 (메인 에이전트)

**전제**: Wave 2 완료 후 실행.

**읽을 파일**:
```
/tmp/pi-guide-section-1-2.html
/tmp/pi-guide-section-3-4.html
/tmp/pi-guide-section-5-6.html
```

**산출물**: `$HOME/pi-workspace/pi-guide.html`

**HTML 구조**:
```html
<!DOCTYPE html>
<html lang="ko">
<head>
  <!-- 인라인 CSS: 다크 테마, 사이드바 레이아웃, 코드 하이라이트 -->
</head>
<body>
  <aside class="sidebar">
    <!-- 섹션 링크 네비게이션 -->
  </aside>
  <main class="content">
    <!-- Wave 2에서 생성된 6개 섹션 병합 -->
  </main>
  <script>
    <!-- 코드 복사 버튼 동작 -->
    <!-- 사이드바 활성 섹션 하이라이트 (IntersectionObserver) -->
    <!-- 아코디언 동작 -->
    <!-- 스무스 스크롤 -->
  </script>
</body>
</html>
```

**CSS 요구사항**:
- 배경: `#1e1e2e` (Catppuccin Mocha 계열)
- 사이드바: 고정 너비 220px, 섹션 활성화 시 강조
- 코드 블록: `#2a2a3e` 배경, `#89b4fa` 키워드 색
- 복사 버튼: 코드 블록 우상단 절대 위치
- 아코디언: CSS transition으로 부드럽게 열기/닫기
- 반응형: 모바일에서 사이드바 숨김

**JS 요구사항**:
- `navigator.clipboard.writeText()` 로 코드 복사
- `IntersectionObserver` 로 스크롤 시 활성 사이드바 항목 업데이트
- 아코디언 `<details>` 태그 또는 click 토글

**검증**:
```bash
# 파일 생성 확인
ls -lh $HOME/pi-workspace/pi-guide.html

# 브라우저로 열기 (선택)
xdg-open $HOME/pi-workspace/pi-guide.html 2>/dev/null || echo "파일 경로: $HOME/pi-workspace/pi-guide.html"
```

---

## 실행 요약

```
Wave 1 (병렬):
  Agent A ─── Pi 웹 조사 → /tmp/pi-guide-research-A.md
  Agent B ─── 로컬 파일 분석 → /tmp/pi-guide-research-B.md
       ↓
Wave 2 (병렬):
  Agent C ─── 섹션 1+2 → /tmp/pi-guide-section-1-2.html
  Agent D ─── 섹션 3+4 → /tmp/pi-guide-section-3-4.html
  Agent E ─── 섹션 5+6 → /tmp/pi-guide-section-5-6.html
       ↓
Wave 3 (순차):
  Main ──────── 조합 → $HOME/pi-workspace/pi-guide.html
```
