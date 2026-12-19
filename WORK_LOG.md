# pi-workspace 작업 이력

이 문서는 **이 프로젝트가 어떻게 만들어졌는지 전 과정을 기록**합니다.
코드·설계 문서만으로는 알 수 없는 "왜", "어떤 순서로", "무엇을 시도했고 무엇을 거부했는가"를 담습니다.

> 기록 시점: 2026-05-12 (Claude Code와 사용자 간 대화 기반)  
> 참여자: 사용자 , Claude Code (claude-sonnet-4-6)

---

## 프로젝트 탄생 배경

### 왜 Pi를 도입했는가

사용자는 이미 Claude Code를 사용 중이었고, **z.ai(GLM 모델 시리즈) API 키**를 보유하고 있었습니다.
Pi는 Claude Code와 달리 15개 이상의 LLM 프로바이더를 지원하는 오픈소스 터미널 에이전트입니다.

핵심 동기:
1. **비용**: z.ai API 키만 있으면 무료로 코딩 에이전트를 운용 가능
2. **중첩 에이전트 패턴**: Claude Code가 Pi를 서브프로세스로 실행 → 두 에이전트가 협력
3. **RPi 5 환경**: 기존 Claude Code 사용 환경에서 Pi를 추가하여 작업 위임 가능성 탐색

---

## 세션 1 — 2026-05-09

### 요청 1: Pi 설치 + 확장 플랫폼 조사 (동시)

**사용자 요청 (원문)**:
> "아래 작업을 동시에 수행해주세요.
> 1. 바이브코딩 오픈소스인 pi를 우리 디렉토리에 클론하고 설치해주세요. 필요한 경우 sudo 권한으로 설치해 주세요.
> 2. pi에는 유저들이 여러 확장기능을 공유하는 플랫폼이 있다고 알고있습니다. 이 플랫폼을 조사하고 보고서 파일을 작성해주세요."

**수행된 작업**:
```bash
# Pi CLI 글로벌 설치
npm install -g @earendil-works/pi-coding-agent
# → Pi 0.74.0 설치됨, 경로: $HOME/.npm/bin/pi

# Pi 업스트림 소스 클론 (별도 연구용)
git clone https://github.com/earendil-works/pi-mono.git $HOME/test/pi
cd $HOME/test/pi && npm install && npm run build
```

**산출물**:
- `docs/reports/pi_platform_report.md`: Pi 확장 생태계 조사 보고서
  - 2,147개+ 패키지, npm 기반 배포, 상위 패키지(pi-mcp-adapter 134K DL/월, context-mode 54K DL/월 등)

**당시 작업 디렉토리**: `$HOME/test/` (아직 pi-workspace로 분리 전)

---

### 요청 2: z.ai API 키 통합

**사용자 요청 (원문)**:
> "z.ai API 키(${ZAI_API_KEY})를 받았습니다. 연결해 주세요."
> (정확한 원문 대신 취지 요약 — 핵심: "올바른 방법으로, workaround 없이")

**조사 및 결정 과정**:

Pi의 인증 방식은 공식 문서에 `~/.pi/agent/auth.json`을 사용하도록 명시되어 있습니다.

```json
// ~/.pi/agent/auth.json — 공식 Pi auth 파일 형식
{
  "zai": { "type": "api_key", "key": "API_KEY_HERE" }
}
```

**거부된 방법**들:
- 환경변수 `ZHIPUAI_API_KEY=...` — Pi가 인식하지 못함, "workaround"에 해당
- `--api-key` 플래그 — 1회성이므로 세션마다 지정해야 함, 지속적이지 않음
- OpenAI 호환 형식 + base URL 직접 지정 — Pi의 zai 프로바이더 네이티브 방식이 아님

**검증 명령**:
```bash
pi --provider zai --model glm-5.1 -p "hello"
```

**실제 응답**:
```
안녕하세요, 무엇을 도와드릴까요?
```

→ z.ai API 키가 Pi에 정상 통합됨 확인.

**중요 발견 — GLM 모델 자기소개 신뢰 불가**:

Pi에 "당신은 어떤 모델인가?" 라고 물으면 GLM 모델이 때로 `"anthropic/claude-sonnet-4"`라고 답합니다.
이는 훈련 데이터의 영향으로, **자기소개는 신뢰할 수 없습니다**.
실제 사용 모델 확인은 반드시 `--mode json` 응답의 `"provider"`, `"model"` 필드로만 검증해야 합니다:

```bash
pi --provider zai --model glm-5.1 --mode json -p "say ok" 2>/dev/null | grep '"model"'
# Expected: "model":"glm-5.1"
```

---

### 요청 3: Claude Code가 Pi를 서브프로세스로 실행하는 패턴 검증

**사용자 요청 (원문)**:
> "제가 직접 테스트해도 좋지만, 클로드 코드 에이전트인 당신이 직접 pi를 실행하고 간단한 조사를 의뢰하여 보고서 파일을 작성시킴으로써 정상작동 여부를 검증했으면 합니다. 이게 가능한지 조사하고, 가능하다면 수행하세요."

**가능성 조사 결과**:
- Claude Code의 Bash 도구는 모든 CLI 명령을 실행 가능
- Pi의 `-p` 플래그는 비대화형 실행 후 종료 (서브프로세스 패턴에 적합)
- Pi가 실행 중 파일을 직접 write 가능 (결과물이 Claude Code 컨텍스트 밖에서도 생성됨)
- 따라서: **Claude Code → Bash → pi -p "..." → Pi(GLM) → write(파일)** 패턴이 가능

**실제 검증 명령** (timeout: 300,000ms 설정):
```bash
pi --provider zai --model glm-5.1 -p \
  "RPi 5에서 로컬 LLM을 실행하는 방법을 조사하고 \
  $HOME/test/docs/reports/rpi_local_llm_report.md 에 \
  한국어로 상세 보고서를 작성해줘"
```

**결과**:
- 파일 생성됨: `docs/reports/rpi_local_llm_report.md`
- 크기: 14KB, 344줄
- 내용: llama.cpp, Ollama, ExLlamaV2 비교, RPi 5 8GB 환경 최적화 방법 포함
- **검증 완료**: Claude Code 에이전트 → Pi 서브프로세스 → 파일 자동 생성, 전 과정 성공

이 시점에서 "Claude Code + Pi 중첩 에이전트 패턴"이 완전히 검증되었습니다.

---

### 요청 4 (세션 1 전반부 진행 중): pi-claude-parity-enforcer 설계 및 구현

이 작업은 사용자의 명시적 요청이 아닌, Pi를 운용하면서 발견한 문제를 해결하기 위해 Claude Code가 제안하고 사용자가 승인한 작업입니다.

**문제 발견**:
- Pi는 기본적으로 `grep`, `rg` 등 텍스트 검색에 의존 → 의미론적 검색 없음
- Pi의 세션 compaction 시 중요한 결정/규칙 정보 손실 위험
- Claude Code의 강점(웹 검색 워크플로우, Memory MCP 우선 조회 등)이 Pi 환경에서 강제되지 않음

**설계 결정**: Pi 확장(TypeScript) 1개로 9개 hook을 통해 이 문제들을 시스템 수준에서 강제

**구현**:
- `extensions/pi-claude-parity-enforcer/src/` — 9개 hook (search-policy, lifeline-injector, compaction-guardian, decision-logger, files-tracker, mcp-health, resume-handler, shutdown-handler, token-monitor)
- `extensions/pi-claude-parity-enforcer/src/lifeline/` — `.pi-lifeline/` 파일 I/O 유틸
- `extensions/pi-claude-parity-enforcer/src/util/` — bash 패턴 감지, 의도 추출 유틸
- Unit tests: 160개 작성, 모두 pass

**현재 상태 (중요)**:
> ⚠️ **Unit tests는 pass했지만 실제 Pi 세션에서의 통합 검증은 아직 실행되지 않았습니다.**
> 검증 계획은 `docs/design/2026-05-09-pi-claude-parity-verification.md`에 23개 시나리오로 상세 기술되어 있습니다.
> 검증을 실행하려면 해당 문서의 Phase 0-11 절차를 수행하세요.

---

### 요청 5: 다른 Claude Code 에이전트를 위한 README 작성

**사용자 요청 (원문)**:
> "이제 다른 클로드 코드 에이전트도 당신이 했던것처럼 자유롭게 pi를 다룰수있도록 리드미 파일을 작성해주세요."

**산출물**:
- `CLAUDE_AGENT_GUIDE.md` (이전 `docs/PI_AGENT_README.md`를 대체 및 확장)
- Claude Code 에이전트가 Pi를 서브프로세스로 실행하는 모든 패턴, 옵션, 타임아웃 가이드, 실전 예시, 주의사항 포함

---

## 세션 2 — 2026-05-12

### 요청 6: 프로젝트 분리 + git 설정 + 인수인계 문서

**사용자 요청 (원문)**:
> "이제 우리가 만든 pi 프로젝트를 pi와 관련된 다른 모든 문서까지 포함해서, 홈 디렉토리 하위 디렉토리로 모아서 이동한 다음 git 세팅함으로써 프로젝트를 분리하겠습니다. README나 인수인계 문서까지 상세하게 작성되어야 합니다."

**수행된 작업**:

```bash
# 1. 새 디렉토리 생성
mkdir -p $HOME/pi-workspace

# 2. 파일 이동 (이동 원본: $HOME/test/)
# 이동된 주요 파일/디렉토리:
#   extensions/pi-claude-parity-enforcer/  (전체)
#   .pi/settings.json
#   .pi-lifeline/  (전체)
#   docs/  (전체)
#   research/claude-code-analysis/  (전체)

# 3. 새 파일 작성
#   README.md          (13섹션, 전체 인수인계)
#   CLAUDE_AGENT_GUIDE.md  (Claude Code 에이전트용)
#   setup.sh           (환경 재구성 스크립트)
#   .gitignore         (pi/ 업스트림 제외 등)

# 4. git 설정
cd $HOME/pi-workspace
git init
git branch -M main
git add .
git commit  # 49개 파일, 13,980줄, 초기 커밋
```

**이동 후 `$HOME/test/`에 남은 것**:
- 이 프로젝트(`$HOME/test/`)의 Claude Code 작업 환경 자체 (CLAUDE.md, .claude/ 등)
- Pi와 무관한 다른 작업 파일들

**git에서 제외된 것** (`.gitignore` 기준):
- `pi/` — 업스트림 pi-mono 클론 (자체 git repo, 새 머신에서 `git clone`으로 재구성)
- `node_modules/`, `dist/` — 빌드 산출물 (npm install + npm run build로 재생성)
- `.pi/agent/sessions/` — Pi 세션 파일 (개인 데이터)
- `.pi/agent/mcp-cache.json` 등 런타임 캐시

---

## 핵심 결정 모음

### 결정 1: z.ai auth는 `~/.pi/agent/auth.json`만 사용

Pi 공식 인증 메커니즘을 사용합니다. 환경변수나 `--api-key` 플래그는 "올바른 방법"이 아닙니다.

```json
{ "zai": { "type": "api_key", "key": "..." } }
```

### 결정 2: `.pi/settings.json`의 모델 설정 — `defaultProvider` + `defaultModel` (트랩 주의!)

Pi의 settings.json에서 모델을 지정할 때 **`model` 키 하나만 쓰면 무시됩니다**.
반드시 두 키를 같이 써야 합니다:

```json
// ❌ 작동 안 함 (무시됨, 글로벌 default로 fallback)
{ "model": "glm-5.1" }

// ✅ 올바른 형식
{ "defaultProvider": "zai", "defaultModel": "glm-4.5-air" }
```

이 트랩에 빠지면 의도와 다른 모델(글로벌 default)이 호출되어 quota가 예상보다 많이 소모됩니다.

### 결정 3: GLM-5.1을 검증 시 사용 금지 (quota 3x 소모)

검증 실행 시 z.ai Coding Plan 기준 GLM-5.1은 peak 3x / off-peak 2x quota를 소모합니다.
일반 작업: `glm-4.5-air` (fast, 1x) / 판단이 필요한 작업: `glm-4.7` (Sonnet급, 1x)

### 결정 4: `pi/` 업스트림 소스는 git에서 제외

`pi/` 디렉토리는 `earendil-works/pi-mono`의 클론이며 자체 `.git`을 갖고 있습니다.
이를 pi-workspace git에 포함하면 "unregistered submodule" 오류가 발생합니다.
→ `.gitignore`에 `pi/`를 추가하고, `setup.sh`에서 새 머신 시 클론하도록 처리.

### 결정 5: 확장 dist/는 git에 포함하지 않음

`.gitignore`의 `dist/` 규칙에 의해 빌드 산출물은 제외됩니다.
새 머신에서 `setup.sh` 실행 시 `npm run build`로 재생성됩니다.

---

## 현재 상태 (2026-05-12 기준)

### ✅ 완료 및 검증된 항목

| 항목 | 증거 |
|------|------|
| Pi CLI 설치 | `pi --version` → 0.74.0 |
| z.ai API 연동 | `pi --provider zai --model glm-5.1 -p "hello"` → "안녕하세요" |
| Claude Code → Pi 서브프로세스 위임 | `rpi_local_llm_report.md` (14KB, Pi 생성) |
| pi-claude-parity-enforcer unit tests | 160/160 pass |
| git 저장소 설정 | 초기 커밋, 49파일 |

### ⚠️ 미완료 / 미검증 항목

| 항목 | 상태 | 다음 단계 |
|------|------|----------|
| pi-claude-parity-enforcer 통합 검증 | **미실행** | `docs/design/2026-05-09-pi-claude-parity-verification.md` 의 23개 시나리오 실행 |
| MCP 서버 실제 설치 (Serena, Claude Context 등) | 미설치 | 설계 문서 섹션 3.2 참조 |
| `pi-subagents`, `context-mode` 등 공식 확장 설치 | 미설치 | `setup.sh`는 설정 파일만 준비, 실제 설치는 아직 |
| 50턴 이상 장기 세션에서 compaction 검증 | 미실행 | 단기 세션만 테스트됨 |
| Node.js 버전 충돌 확인 | **잠재 문제** | 아래 섹션 참조 |

### ⚠️ 잠재 이슈: Node.js 버전

현재 환경: **Node.js v24.14.1**
Claude Context MCP 패키지(`@zilliz/claude-context-mcp`) 요구사항: **`>=20 <24`**

Node 24.x에서 Claude Context MCP가 작동하지 않을 수 있습니다.
(Pi CLI 자체는 Node 24에서 정상 작동, 문제는 Claude Context MCP 패키지에 한정)

완화 방법:
1. `nvm`으로 Node 22 환경 전환 후 Claude Context MCP 설치
2. 또는 Claude Context MCP 대신 다른 벡터 검색 도구 선택

---

## 파일 출처 및 작성자

| 파일 | 작성 주체 | 작성 시점 |
|------|---------|---------|
| `docs/reports/rpi_local_llm_report.md` | **Pi (GLM-5.1)** | 2026-05-09, Claude Code의 Bash 도구를 통한 위임 |
| `docs/reports/pi_platform_report.md` | Claude Code | 2026-05-09 |
| `docs/design/2026-05-09-pi-claude-parity-design.md` | Claude Code | 2026-05-09 |
| `docs/design/2026-05-09-pi-claude-parity-verification.md` | Claude Code | 2026-05-09 |
| `extensions/pi-claude-parity-enforcer/` | Claude Code | 2026-05-09 |
| `research/claude-code-analysis/` | Claude Code (멀티 서브에이전트) | 2026-05-09 이전 |
| `README.md`, `CLAUDE_AGENT_GUIDE.md`, `setup.sh` | Claude Code | 2026-05-12 |
| `WORK_LOG.md` (이 파일) | Claude Code | 2026-05-12 |

---

## 알려진 함정 (Gotchas)

### Gotcha 1: GLM 모델 자기소개 신뢰 불가
GLM 모델에게 "당신은 어떤 모델인가?"를 물으면 "Claude Sonnet"이라고 답할 수 있습니다.
실제 사용 모델은 반드시 `--mode json` 출력의 `provider`/`model` 필드로 확인하세요.

### Gotcha 2: Pi settings.json의 `model` 키는 무시됨
`{"model": "glm-5.1"}` 형식은 작동하지 않습니다.
`{"defaultProvider": "zai", "defaultModel": "glm-5.1"}` 형식을 사용하세요.

### Gotcha 3: 비대화형(-p) 모드에서 파일 경로는 반드시 절대 경로
Pi의 working directory가 일정하지 않으므로 상대 경로를 쓰면 의도치 않은 위치에 파일이 생깁니다.

### Gotcha 4: GLM-5.1은 quota 소모가 큼
z.ai Coding Plan에서 GLM-5.1은 peak 3x, off-peak 2x quota를 소모합니다.
일상적인 작업에는 `glm-4.5-air`, 판단이 필요하면 `glm-4.7`을 권장합니다.

### Gotcha 5: Pi stdout/stderr 혼합 출력
Pi는 진행 상황을 stdout과 stderr에 혼합하여 출력합니다.
구조화된 파싱이 필요하면 `--mode json 2>/dev/null`을 사용하세요.

### Gotcha 6: `pi/` 디렉토리는 git에 포함 불가
`pi/` 업스트림 소스는 자체 `.git`을 갖고 있어 pi-workspace git과 충돌합니다.
항상 `.gitignore`에 `pi/`가 있는지 확인하세요.

---

## 참고: Claude Code 대화 원본

전체 대화 원본 JSONL (컨텍스트 압축 전 원본):
```
$HOME/.claude/projects/<project>/<session>.jsonl
```

이 파일에는 두 세션에 걸친 모든 대화, 도구 호출, 응답이 포함됩니다.
필요 시 `jq` 또는 Claude Code의 Read 도구로 내용을 확인할 수 있습니다.
