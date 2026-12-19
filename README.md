# pi-workspace

Pi 코딩 에이전트 기반 개발 환경 — 설치, 설정, 커스텀 확장, 운용 가이드를 모두 포함한 단일 저장소.

> 대상 머신: Raspberry Pi 5 8GB (`$HOME`)
> Pi 버전: 0.74.0 | LLM 프로바이더: z.ai (GLM-5.1) | 최종 업데이트: 2026-05-12

---

## 목차

0. [현재 상태 (인수인계 핵심)](#0-현재-상태-인수인계-핵심)
1. [프로젝트 개요](#1-프로젝트-개요)
2. [디렉토리 구조](#2-디렉토리-구조)
3. [빠른 시작](#3-빠른-시작)
4. [Pi란 무엇인가](#4-pi란-무엇인가)
5. [설치 상세](#5-설치-상세)
6. [z.ai API 키 설정](#6-zai-api-키-설정)
7. [사용 가능한 모델](#7-사용-가능한-모델)
8. [커스텀 확장: pi-claude-parity-enforcer](#8-커스텀-확장-pi-claude-parity-enforcer)
9. [Pi 설정 파일 구조](#9-pi-설정-파일-구조)
10. [Pi를 서브프로세스로 실행하기 (Claude Code 에이전트)](#10-pi를-서브프로세스로-실행하기-claude-code-에이전트)
11. [핵심 운용 규칙](#11-핵심-운용-규칙)
12. [문서 목록](#12-문서-목록)
13. [트러블슈팅](#13-트러블슈팅)

---

## 0. 현재 상태 (인수인계 핵심)

> 이 섹션은 "어디까지 됐고, 무엇이 아직 안 됐는지"를 한눈에 보여줍니다.
> 전체 작업 이력은 `WORK_LOG.md`를 참조하세요.

### 검증된 항목 (실제 작동 확인)

| 항목 | 검증 방법 | 결과 |
|------|-----------|------|
| Pi CLI 설치 (`pi --version`) | 직접 실행 | v0.74.0 확인 |
| z.ai API 연결 | `pi --provider zai --model glm-5.1 -p "hello"` | 정상 응답 |
| Claude Code → Pi 서브프로세스 패턴 | Pi가 `rpi_local_llm_report.md` (14KB) 직접 작성 | 전 과정 검증 완료 |
| pi-claude-parity-enforcer 유닛 테스트 | `npm test` | 160/160 통과 |
| `.pi/settings.json` 프로젝트 설정 | 직접 테스트 | `defaultProvider`+`defaultModel` 조합 작동 확인 |

### 미완료 항목 (다음 세션에서 할 일)

| 항목 | 우선순위 | 비고 |
|------|---------|------|
| pi-claude-parity-enforcer **통합 테스트** 미실행 | 🔴 높음 | 유닛 테스트 통과 ≠ 실제 Pi 세션에서 작동. `docs/design/2026-05-09-pi-claude-parity-verification.md`의 23개 시나리오 전부 미실행 |
| MCP 서버 미설치 | 🟡 중간 | Serena, Claude Context, CodeGraph, Tavily, Memory, Context7 — 설계에는 있으나 설치 안 됨 |
| `dist/` git 미포함 | 🟡 중간 | `.gitignore`로 제외됨. 새 머신에서 `npm run build` 필수 (`setup.sh`가 자동화) |
| `pi/` 소스 git 미포함 | 🟢 낮음 | `.gitignore`로 제외됨. 새 머신에서 `git clone` 또는 `setup.sh` 실행 필요 |

### 알려진 위험 요소

| 위험 | 영향 | 대응 |
|------|------|------|
| Node.js v24.14.1 설치됨 | Claude Context MCP 패키지가 `>=20 <24` 요구 — 설치 실패 가능 | Claude Context MCP 설치 시 Node 20/22로 다운그레이드 또는 nvm 사용 |
| GLM 모델 자기 인식 버그 | GLM이 자신을 "ChatGPT" 또는 "GPT" 라고 주장 | 무시. 동작에는 영향 없음 |
| `.pi/settings.json`의 `model` 키는 무시됨 | `"model": "glm-5.1"` 단독 사용 시 묵묵히 무시 | 반드시 `"defaultProvider"` + `"defaultModel"` 조합 사용 |

---

## 1. 프로젝트 개요

이 저장소는 Pi 코딩 에이전트를 이 Raspberry Pi 5 머신에서 운용하기 위한 모든 것을 담고 있습니다.

### 무엇을 담고 있나

| 항목 | 위치 | 설명 |
|------|------|------|
| Pi 업스트림 소스 | `pi/` | earendil-works/pi-mono 클론 (git에서 제외, 직접 클론 필요) |
| 커스텀 Pi 확장 | `extensions/pi-claude-parity-enforcer/` | Claude Code의 강점을 Pi에 이식한 자체 개발 확장 |
| 설계 문서 | `docs/design/` | pi-claude-parity 아키텍처 및 검증 계획 |
| 조사 보고서 | `docs/reports/` | Pi 플랫폼 조사, RPi 로컬 LLM 현황 |
| Claude Code 가이드 | `CLAUDE_AGENT_GUIDE.md` | Claude Code 에이전트가 Pi를 서브프로세스로 활용하는 방법 |
| 연구 자료 | `research/` | Claude Code 아키텍처 분석 등 |
| Pi 설정 | `.pi/settings.json` | 이 디렉토리에서 Pi 실행 시 적용되는 프로젝트 설정 |
| Pi 라이프라인 | `.pi-lifeline/` | 세션 간 컨텍스트 유지를 위한 상태 파일 |

---

## 2. 디렉토리 구조

```
pi-workspace/
├── README.md                          # 이 파일 — 전체 인수인계 문서
├── CLAUDE_AGENT_GUIDE.md              # Claude Code 에이전트 Pi 운용 가이드
├── setup.sh                           # 환경 초기 구성 스크립트 (1회 실행)
│
├── pi/                                # [git 제외] Pi 업스트림 소스
│   └── (earendil-works/pi-mono 클론)
│
├── extensions/
│   └── pi-claude-parity-enforcer/     # 커스텀 Pi 확장 (TypeScript)
│       ├── src/
│       │   ├── index.ts               # 확장 진입점 (9개 hook 등록)
│       │   ├── hooks/                 # 각 hook 구현체 + 테스트
│       │   ├── lifeline/              # 라이프라인 파일 I/O
│       │   └── util/                  # 공통 유틸
│       ├── dist/                      # 빌드 산출물 (tsc)
│       └── package.json
│
├── docs/
│   ├── design/
│   │   ├── 2026-05-09-pi-claude-parity-design.md      # 아키텍처 설계
│   │   └── 2026-05-09-pi-claude-parity-verification.md # 검증 계획
│   ├── reports/
│   │   ├── pi_platform_report.md      # Pi 확장 플랫폼 조사 (2026-05-09)
│   │   └── rpi_local_llm_report.md    # RPi 로컬 LLM 현황 보고서 (2026-05-09, Pi 작성)
│   └── PI_AGENT_README.md             # 구버전 Claude Code 가이드 (CLAUDE_AGENT_GUIDE.md로 대체)
│
├── research/
│   └── claude-code-analysis/          # Claude Code 아키텍처/보안/기능 분석
│       ├── FINAL-REPORT.md
│       ├── section-1-architecture.md
│       ├── section-2-security.md
│       ├── section-3-features.md
│       └── section-4-community.md
│
├── .pi/
│   └── settings.json                  # 프로젝트 Pi 설정 (커스텀 확장 경로 등)
│
├── .pi-lifeline/                      # Pi 세션 간 컨텍스트 보존 파일
│   ├── NOW.md                         # 현재 작업 상태
│   ├── rules.md                       # Pi 세션 규칙
│   ├── decisions.log                  # 주요 결정 이력
│   └── active-files.md                # 현재 활성 파일 목록
│
└── .gitignore
```

---

## 3. 빠른 시작

### 새 머신에서 환경 재구성

```bash
git clone <이-저장소-URL> ~/pi-workspace
cd ~/pi-workspace
bash setup.sh
```

`setup.sh`가 자동으로 수행하는 작업:
1. Pi CLI npm 글로벌 설치 (`@earendil-works/pi-coding-agent`)
2. Pi 업스트림 소스 클론 및 빌드 (`pi/` 디렉토리)
3. `pi-claude-parity-enforcer` 확장 빌드
4. 글로벌 `~/.pi/agent/settings.json` 생성 (공식 확장 패키지 등록)
5. `~/.pi/agent/auth.json` API 키 설정 안내

### z.ai API 키 등록 (수동)

```bash
cat > ~/.pi/agent/auth.json <<'EOF'
{
  "zai": { "type": "api_key", "key": "YOUR_ZAI_API_KEY_HERE" }
}
EOF
```

### 기본 실행

```bash
# 대화형 모드 (이 디렉토리에서 실행 → 커스텀 확장 자동 로드)
cd ~/pi-workspace
pi --provider zai --model glm-5.1

# 비대화형 단일 작업
pi --provider zai --model glm-5.1 -p "src/ 디렉토리 구조를 분석해줘"
```

---

## 4. Pi란 무엇인가

Pi는 Mario Zechner(libGDX 제작자)가 만든 **오픈소스 터미널 코딩 에이전트**입니다.

- **GitHub**: https://github.com/earendil-works/pi-mono (45,900+ stars)
- **공식 사이트**: https://pi.dev
- **라이선스**: MIT

### 핵심 철학: "Primitives over Features"

Pi 코어는 단 4개의 도구만 내장합니다:

| 도구 | 역할 |
|------|------|
| `read` | 파일 읽기 |
| `write` | 파일 쓰기 |
| `edit` | 파일 수정 |
| `bash` | 셸 명령 실행 |

나머지 모든 기능(서브에이전트, 플랜 모드, 컨텍스트 압축, 웹 검색 등)은 **확장(Extension)**으로 추가합니다. 이 철학이 2,147개 이상의 커뮤니티 패키지 생태계를 만들어냈습니다.

### Claude Code와의 비교

| 항목 | Pi | Claude Code |
|------|-----|------------|
| 코어 도구 수 | 4개 | 다수 내장 |
| 확장성 | npm 패키지로 무제한 확장 | 스킬 시스템 |
| LLM 프로바이더 | 15+ 프로바이더 지원 | Claude (Anthropic) |
| 세션 관리 | 트리 구조 세션, 브랜칭 | 선형 세션 |
| 가격 | API 키만 있으면 무료 | 구독/API 요금 |

---

## 5. 설치 상세

### 현재 설치 상태

```
Pi CLI:  $HOME/.npm/bin/pi (글로벌 npm 설치)
버전:    0.74.0
패키지:  @earendil-works/pi-coding-agent
```

### 수동 재설치

```bash
# npm 글로벌 설치
npm install -g @earendil-works/pi-coding-agent

# 또는 소스에서 빌드
cd ~/pi-workspace/pi
npm install
npm run build
./pi-test.sh  # 로컬 실행 테스트
```

### 글로벌 설치 확장 패키지

`~/.pi/agent/settings.json`에 등록된 공식 확장:

| 패키지 | 역할 |
|--------|------|
| `pi-mcp-adapter` | MCP(Model Context Protocol) 서버 연동 |
| `context-mode` | 컨텍스트 윈도우 98% 절약 (FTS5 지식베이스) |
| `pi-subagents` | 서브에이전트 체인 및 병렬 실행 |
| `@plannotator/pi-extension` | 플랜 모드 (idle→planning→executing 상태 머신) |

---

## 6. z.ai API 키 설정

### z.ai란?

Zhipu AI(智谱AI)의 글로벌 브랜드. GLM(General Language Model) 시리즈 LLM을 제공하며 **OpenAI API와 완전 호환**되는 엔드포인트를 운영합니다.

- **API Base URL**: `https://api.z.ai/v1`
- **인증 방식**: `Authorization: Bearer YOUR_API_KEY`
- **대시보드**: https://www.z.ai

### 인증 파일 위치

```
~/.pi/agent/auth.json   ← 글로벌 설정 (모든 디렉토리에서 유효)
```

### 인증 파일 형식

```json
{
  "zai": { "type": "api_key", "key": "YOUR_API_KEY" }
}
```

### 임시 키 오버라이드

```bash
pi --provider zai --model glm-5.1 --api-key OTHER_KEY -p "작업 지시"
```

---

## 7. 사용 가능한 모델

```
provider  model         context   max-out   thinking  images
zai       glm-4.5-air   131.1K    98.3K     yes       no
zai       glm-4.7       204.8K    131.1K    yes       no
zai       glm-5-turbo   200K      131.1K    yes       no
zai       glm-5.1       200K      131.1K    yes       no     ← 기본 권장
zai       glm-5v-turbo  200K      131.1K    yes       yes    ← 이미지 지원
```

**모델 선택 기준**:

| 상황 | 권장 모델 |
|------|----------|
| 일반 코딩 / 조사 | `glm-5.1` |
| 이미지 포함 작업 | `glm-5v-turbo` |
| 빠른 응답 필요 | `glm-4.5-air` 또는 `glm-5-turbo` |
| 긴 컨텍스트 필요 | `glm-4.7` (204K) |
| 복잡한 추론 | `glm-5.1 --thinking high` |

최신 목록 확인: `pi --list-models zai`

---

## 8. 커스텀 확장: pi-claude-parity-enforcer

### 목적

Claude Code의 핵심 강점을 Pi 위에 **시스템 수준에서 강제**하는 자체 개발 TypeScript 확장입니다. "도구를 쓸 수 있게만 두지 않고 실제로 올바르게 사용되도록 강제"하는 것이 핵심입니다.

### 9개 Hook 책임

| Hook | 이벤트 | 역할 |
|------|--------|------|
| `search-policy` | `tool_call` | 정확한 검색 강제 (`rg -F`, Serena, Claude Context, CodeGraph만 허용) |
| `lifeline-injector` | `before_agent_start` | 세션 시작 시 `.pi-lifeline/` 컨텍스트 자동 주입 |
| `compaction-guardian` | `session_before_compact` | 컴팩션 전 중요 결정·규칙 보존 |
| `decision-logger` | `tool_result` | 주요 결정을 `decisions.log`에 자동 기록 |
| `files-tracker` | `tool_result` | 수정된 파일을 `active-files.md`에 자동 추적 |
| `mcp-health` | `before_agent_start` + `tool_result` | MCP 서버 상태 모니터링 |
| `resume-handler` | 세션 재개 | 라이프라인 복원 및 컨텍스트 재주입 |
| `shutdown-handler` | 세션 종료 | `NOW.md` 업데이트, 종료 로그 기록 |
| `token-monitor` | `turn_end` | 토큰 사용량 모니터링 및 경고 |

### 빌드

```bash
cd ~/pi-workspace/extensions/pi-claude-parity-enforcer
npm install
npm run build   # tsc → dist/

# 테스트 실행 (160개 테스트)
npm test
```

### 활성화 방법

이 프로젝트의 `.pi/settings.json`에 이미 등록되어 있습니다:

```json
{
  "packages": ["../extensions/pi-claude-parity-enforcer"],
  "defaultProvider": "zai",
  "defaultModel": "glm-4.5-air"
}
```

`~/pi-workspace` 디렉토리 안에서 `pi`를 실행하면 자동으로 로드됩니다.

---

## 9. Pi 설정 파일 구조

### 글로벌 설정 (`~/.pi/agent/`)

```
~/.pi/agent/
├── auth.json           # API 키 (모든 프로바이더)
├── settings.json       # 글로벌 확장 패키지 목록
├── mcp.json            # MCP 서버 설정
├── bin/rg              # ripgrep 바이너리 (Pi가 자동 설치)
└── sessions/           # 세션 파일 저장소 (git 제외)
```

### 프로젝트 설정 (`.pi/`)

```
.pi/
└── settings.json       # 이 디렉토리에서 pi 실행 시 덮어쓰는 설정
```

프로젝트 설정이 글로벌 설정보다 **우선 적용**됩니다.

### 라이프라인 (`.pi-lifeline/`)

Pi 세션 간 컨텍스트를 유지하기 위한 파일 시스템 기반 메모리입니다.

| 파일 | 내용 |
|------|------|
| `NOW.md` | 현재 작업 상태, 활성 작업, MCP 서버 목록 |
| `rules.md` | Pi 세션 규칙 (검색 정책, 코드 품질 기준 등) |
| `decisions.log` | 주요 결정 및 종료 이력 타임스탬프 |
| `active-files.md` | 현재 수정 중인 파일 목록 (자동 관리) |

---

## 10. Pi를 서브프로세스로 실행하기 (Claude Code 에이전트)

Claude Code 에이전트가 Pi를 서브프로세스로 실행해 작업을 위임하는 것이 **검증된 패턴**입니다.

자세한 내용은 `CLAUDE_AGENT_GUIDE.md`를 참조하세요.

### 핵심 명령

```bash
# 비대화형 작업 위임 (가장 자주 쓰는 패턴)
pi --provider zai --model glm-5.1 -p "작업 지시"

# 파일 작성 포함 작업
pi --provider zai --model glm-5.1 -p \
  "X를 조사하고 /절대경로/report.md 에 보고서 작성해줘"
```

### 검증된 작동 이력

| 날짜 | 작업 | 결과 | 모델 |
|------|------|------|------|
| 2026-05-09 | RPi 로컬 LLM 조사 + 보고서 자동 작성 | `docs/reports/rpi_local_llm_report.md` (14KB) | glm-5.1 |
| 2026-05-09 | z.ai API 연동 검증 | "안녕하세요, 무엇을 도와드릴까요?" 응답 | glm-5.1 |

---

## 11. 핵심 운용 규칙

### 절대 금지 사항 (CRITICAL)

아래 작업은 **사용자의 명시적 허가 없이 절대 수행 금지**입니다.

```
systemctl enable / cron @reboot / autostart 등록
/boot/ 수정 (cmdline.txt, config.txt)
rm -rf 등 파괴적 삭제
```

**사유**: 2026-04-13, llama-server를 `systemctl enable`한 결과 8GB RAM 초과로 무한 재부팅 루프 발생.

### Pi에게 위임 가능한 작업

- 파일 읽기/쓰기/수정
- 조사 및 보고서 작성
- 코드 리뷰 및 분석
- bash 명령 실행 (안전한 범위 내)

### Pi에게 위임하면 안 되는 작업

- systemctl enable / cron @reboot
- /boot/ 파일 수정
- 패키지 시스템 전역 변경 (`apt upgrade` 등)
- SSH 키 및 인증 설정 변경

### Bash 타임아웃 설정 (Claude Code에서 실행 시)

| 작업 유형 | 권장 타임아웃 |
|-----------|-------------|
| 단순 텍스트 응답 | 30,000ms |
| 파일 1~2개 읽기/쓰기 | 60,000~120,000ms |
| 다단계 조사 + 보고서 작성 | 180,000~300,000ms |
| 복잡한 코드 수정 작업 | 300,000~600,000ms |

---

## 12. 문서 목록

| 문서 | 경로 | 설명 |
|------|------|------|
| 이 파일 | `README.md` | 전체 인수인계 문서 |
| **작업 이력** | `WORK_LOG.md` | 세션별 상세 작업 이력, 결정 이유, 현재 상태, Gotchas — 인수인계 핵심 |
| Claude Code 가이드 | `CLAUDE_AGENT_GUIDE.md` | Claude Code 에이전트 Pi 운용 가이드 |
| Pi 아키텍처 설계 | `docs/design/2026-05-09-pi-claude-parity-design.md` | pi-claude-parity-enforcer 설계 문서 |
| 검증 계획 | `docs/design/2026-05-09-pi-claude-parity-verification.md` | 확장 검증 절차 (미실행) |
| Pi 플랫폼 조사 | `docs/reports/pi_platform_report.md` | Pi 확장 생태계 전체 조사 (2026-05-09) |
| RPi 로컬 LLM | `docs/reports/rpi_local_llm_report.md` | RPi에서 로컬 LLM 실행 현황 (Pi가 작성) |
| Claude Code 분석 | `research/claude-code-analysis/FINAL-REPORT.md` | Claude Code 아키텍처/보안/기능 비교 분석 |

---

## 13. 트러블슈팅

### `pi: command not found`

```bash
# npm 글로벌 bin 경로 확인
npm bin -g
# 출력 경로가 PATH에 없으면 .bashrc에 추가
export PATH="$(npm bin -g):$PATH"
```

### API 인증 실패

```bash
# 키 확인
cat ~/.pi/agent/auth.json

# 연결 테스트
pi --provider zai --model glm-5.1 -p "hello" 2>&1
```

### 확장이 로드되지 않음

```bash
# 빌드 재실행
cd ~/pi-workspace/extensions/pi-claude-parity-enforcer
npm run build

# pi-workspace 디렉토리에서 실행하고 있는지 확인
# (.pi/settings.json이 있는 디렉토리에서만 커스텀 확장이 로드됨)
cd ~/pi-workspace
pi --verbose --provider zai --model glm-5.1
```

### 메모리 부족 (RPi 5 8GB)

```bash
# 모델을 경량 모델로 전환
pi --provider zai --model glm-4.5-air -p "작업 지시"

# context-mode 확장 활성화로 토큰 절약
# (글로벌 settings.json에 이미 포함됨)
```

---

## 관련 링크

- Pi 공식 사이트: https://pi.dev
- Pi 문서: https://pi.dev/docs/latest
- Pi 확장 카탈로그: https://pi.dev/packages
- GitHub (pi-mono): https://github.com/earendil-works/pi-mono
- z.ai 대시보드: https://www.z.ai
