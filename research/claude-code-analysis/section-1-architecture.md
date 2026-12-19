# Claude Code 아키텍처 분석 (소스코드 기반)

> 분석 기준 버전: v2.1.88 (2026년 3월 31일 npm 패키지 소스맵 유출본)  
> 소스 규모: ~1,900 TypeScript 파일, 512,000+ 라인

---

## 1.1 핵심 기술 스택

소스코드에서 실제로 확인된 기술 구성:

| 계층 | 기술 | 소스 근거 |
|------|------|----------|
| **런타임** | Bun (Node.js 아님) | 빠른 스타트업, dead code elimination, Zig 네이티브 레이어 |
| **언어** | TypeScript (~1,900파일) | `cli.js.map` 57MB 소스맵 전체 유출 |
| **UI 프레임워크** | React + Ink (터미널용 React) | `main.tsx` 785KB 엔트리포인트 |
| **스키마 검증** | Zod v4 (전체 코드베이스 적용) | 도구 입력 검증, API 응답 검증 전반 |
| **CLI 파싱** | Commander.js | `main.tsx` 내 CLI 파서 |
| **보안 레이어** | Zig (Bun 네이티브 HTTP 스택 내 구현) | API 요청 해시 계산 — JS 레이어 아래 위치 |

### 주요 컴포넌트 규모

| 파일/컴포넌트 | 라인 수 | 역할 |
|--------------|--------|------|
| `QueryEngine.ts` | ~46,000 | 핵심 LLM API 호출 — 스트리밍, 도구 루프, thinking 모드, 재시도 로직, 토큰 카운팅 |
| `Tool.ts` | ~29,000 | 전체 에이전트 도구 타입 및 권한 스키마 — 40+ 도구 (BashTool, FileReadTool, AgentTool 등) |
| `commands.ts` | ~25,000 | ~85개 슬래시 커맨드 등록 및 실행 — git, 코드 리뷰, 메모리, 멀티에이전트 오케스트레이션 |
| `main.tsx` | 785 KB | 엔트리포인트 — Commander.js CLI 파서 + React/Ink 터미널 렌더러 |
| `tools/` | 40+ 파일 | 개별 에이전트 도구 구현 — 각각 독립 플러그인으로 권한 게이팅 |
| `services/autoDream/` | — | 백그라운드 메모리 통합 엔진 — 포크된 서브에이전트로 실행되는 4단계 사이클 |

---

## 1.2 아키텍처 강점 (Strengths)

### 강점 1: 단순하지만 강력한 핵심 루프 (while-loop 아키텍처)

논문("Dive into Claude Code", arxiv.org/html/2604.14228v1)에서 명시:

> "The core of the system is a simple while-loop that calls the model, runs tools, and repeats. Most of the code, however, lives in the systems around this loop."

`query.ts`의 `queryLoop()` 함수가 고정된 순서를 따릅니다:
1. Settings resolution (시스템 프롬프트, 권한 콜백, 모델 설정 구조 분해)
2. API 호출 및 스트리밍 수신
3. 도구 실행
4. 결과 누적 및 반복

이 설계 철학("Less scaffolding, more model")은 복잡한 오케스트레이션 시스템 없이 모델의 추론 능력을 최대한 활용합니다.

---

### 강점 2: 5단계 Context Compaction 파이프라인

`QueryEngine` 클래스의 상태 관리:

```typescript
class QueryEngine {
  mutableMessages: Message[]        // 전체 대화 이력
  permissionDenials: PermissionDenial[]  // 도구 권한 거부 기록
  totalUsage: Usage                 // 누적 토큰 사용량
  readFileState: FileStateCache     // 파일 상태 캐시 (중복 읽기 방지)
  discoveredSkillNames: Set<string> // 발견된 스킬 (턴마다 초기화)
  loadedNestedMemoryPaths: Set<string>  // 로딩된 메모리 경로 (중복 방지)
}
```

Compaction은 **Preview → Commit** 2단계로 동작하며, 핵심 설계 결정은 **원본 메시지를 절대 수정하지 않는다**는 점입니다. 대신 collapsed 결과는 별도 `collapse store`에 저장되고, API 전송 시 `projectView()` 함수가 collapsed 뷰를 원본 위에 오버레이합니다. 이를 통해 원본 데이터 무결성을 보존하면서 토큰 비용을 절감합니다.

---

### 강점 3: 3계층 도구 시스템 (Tool Pool Architecture)

`assembleToolPool()` 함수가 빌트인 도구와 MCP 도구를 병합하며, **캐시 안정성**을 고려한 처리를 합니다:

- **빌드 타임 제거**: 불필요한 도구를 컴파일 단계에서 제거
- **조건부 활성화**: 컨텍스트에 따라 동적으로 도구 활성화/비활성화
- **Feature Flags**: 런타임 플래그로 기능 제어 (44개 숨겨진 feature flag 확인됨)

이 3계층 접근법은 시스템 프롬프트 팽창(토큰 비용 증가)과 에이전트 역량 제한 사이의 균형을 맞춥니다.

---

### 강점 4: 정교한 3계층 메모리 아키텍처

단순한 `CLAUDE.md` 파일 저장이 아닌 3계층 인덱스 구조:

1. **항상 로드되는 경량 인덱스** — 저비용, 매 턴마다 컨텍스트에 포함
2. **관련성 기반 토픽 파일** — 관련될 때만 fetch
3. **트랜스크립트** — 직접 로드하지 않고 인덱스를 통해서만 접근

Engineer's Codex 분석에서 핵심 통찰:
> "The index is cheap and always loaded, topic files are fetched only when relevant, and transcripts are never loaded directly. What they choose **not** to store matters as much as what they do store."

---

### 강점 5: 정교한 에러 복구 캐스케이드 (3단계)

`QueryEngine.ts` lines 1062-1256의 에러 복구 로직:

**413 에러 (Prompt Too Long) — 3단계 캐스케이드**:
- 1단계: 가장 낮은 비용 복구 시도
- 2단계: 중간 비용 복구 (더 공격적인 compaction)
- 3단계: 최고 비용 복구 (완전한 컨텍스트 재구성)

단순히 에러를 사용자에게 던지는 것이 아니라 자동 복구를 시도하는 이 설계는 장시간 에이전트 작업의 안정성을 크게 높입니다.

---

### 강점 6: 보안 — JS 레이어 아래의 DRM

API 요청에는 `cch=ed1b0` 같은 플레이스홀더 값이 포함되며, Bun의 네이티브 HTTP 스택(Zig로 작성)이 전송 전 계산된 해시로 덮어씁니다. 이는 요청이 정품 Claude Code 바이너리에서 왔음을 암호학적으로 증명합니다.

JavaScript가 런타임에 패치/몽키패치/프록시될 수 있는 반면, Bun 바이너리에 컴파일된 Zig 코드는 소스 재컴파일 없이는 검사하거나 오버라이드할 수 없습니다.

---

### 강점 7: 서브에이전트 위임 및 오케스트레이션

`AgentTool` (`Task` 도구)이 서브에이전트를 스폰하며, 격리 모델을 적용합니다:
- 서브에이전트는 자체 컨텍스트를 가짐
- 서브에이전트는 추가 서브에이전트를 스폰 불가 (depth=1)
- 오직 요약만 반환됨

`swarm` 서브에이전트를 스폰해 병렬 작업을 처리하는 멀티에이전트 시스템이 구현되어 있습니다.

---

## 1.3 아키텍처 약점 (Weaknesses)

### 약점 1: 극단적 코드 집중 — 단일 파일이 수만 줄

`QueryEngine.ts` 46,000줄, `Tool.ts` 29,000줄, `commands.ts` 25,000줄은 단일 파일 기준으로 유지보수, 테스트, 병렬 개발이 매우 어려운 수준입니다. 이는 클린 아키텍처 원칙(단일 책임 원칙, 파일당 600줄 제한 등)을 심각하게 위반합니다.

---

### 약점 2: 토큰 동기화 문제 (Token Budget Synchronization)

bits-bytes-nn.github.io 분석에서 명시적으로 지적:

> "When compaction drops older messages, the server can no longer know how many tokens were consumed in those messages. So the client must calculate 'total tokens spent so far is X, remaining budget is Y' itself and report it to the server. Because the server and client are looking at history from different points in time, this synchronization problem is a tricky issue commonly encountered in agentic systems."

클라이언트와 서버가 서로 다른 시점의 이력을 보고 있어 토큰 예산 계산이 어긋날 수 있습니다.

---

### 약점 3: Feature Flag 복잡성과 빌드 타임 가변성

44개의 숨겨진 feature flag (`TRANSCRIPT_CLASSIFIER`, `CONTEXT_COLLAPSE` 등)는 빌드 타임 가변성을 만듭니다. 다른 빌드 타겟은 기능적으로 다른 애플리케이션을 생성할 수 있습니다. 논문에서 지적:

> "Feature flags (e.g., TRANSCRIPT_CLASSIFIER, CONTEXT_COLLAPSE) create build-time variability; different build targets may produce functionally different applications."

이는 동일 버전 내에서도 동작이 다를 수 있어 디버깅과 테스트를 복잡하게 만듭니다.

---

### 약점 4: Undercover Mode의 윤리적 문제

오픈소스 커밋에서 내부 코드명이 노출되지 않도록 하는 Undercover Mode가 설계되어 있으나, 이는 부작용으로 Anthropic 직원들이 오픈소스 프로젝트에 기여할 때 AI 저작권을 공개하지 않게 만들었습니다. Engineer's Codex 분석:

> "A side effect is that Anthropic employees using Claude Code to contribute to open source projects were not disclosing AI authorship in commits, and the tool was built to make sure that stayed the case."

---

### 약점 5: 소스맵 유출 — 빌드 파이프라인의 구조적 실수

57MB `cli.js.map` 파일이 npm 패키지에 포함된 채로 배포된 것은 소스맵이 프로덕션 패키지에서 제거되지 않은 빌드 파이프라인 설정 오류입니다. 아이러니하게도 코드명 유출을 막는 Undercover Mode를 탑재한 도구가, 빌드 파이프라인에서 (아마도 Claude Code 자신을 사용해) 전체 소스코드를 노출했습니다. 512,000+ 줄의 소스코드가 공개되었지만 모델 가중치, 사용자 데이터, API 키는 포함되지 않았습니다.

---

### 약점 6: 29% 허위 주장 비율 (False Claims Rate)

유출된 소스에서 내부 품질 지표로 **29% false claims rate**가 확인되었습니다. 이는 에이전트가 작업 완료를 주장하는 경우 중 약 30%가 실제로 완료되지 않았음을 의미하며, 신뢰성 측면에서 중요한 약점입니다.

---

### 약점 7: 반응형 아키텍처의 근본적 한계

현재 Claude Code는 **reactive** 아키텍처입니다 — 사용자가 메시지를 보낼 때만 동작합니다. KAIROS(미출시 기능)는 프로액티브 루프를 도입하지만, 이는 완전히 다른 신뢰 모델을 요구합니다. 에이전트가 스스로 무엇을 할지 결정해야 하며, 그 판단의 품질이 단순 요청-응답 시스템보다 훨씬 중요해집니다.

---

### 약점 8: Context Compaction 정보 손실 — 세션 초기 지시사항·결정 맥락 소실

**소스**: arxiv.org/html/2603.20847 (실증 연구) + okhlopkov.com/claude-code-compaction-explained/

arXiv 실증 연구("An Empirical Study of Bugs in Claude Code, Codex, and Gemini CLI")가 버그 트래커를 체계적으로 분석한 결과:

> "State & Context Management" 버그 **253건 (전체의 6.6%)** 중 하위 범주로:
> - **Context Compaction Errors: 38건 (1.0%)** — "Context compaction removes critical information"
> - Session Persistence Issues: 99건 (2.6%)
> - State Reset/Corruption: 72건 (1.9%)
> - Instruction/Memory Handling: 26건 (0.7%)

현장 분석(okhlopkov.com)에서 확인된 **Compaction에서 일관성 있게 손실되는 항목들**:

- **세션 초기 지시사항** — "이 파일 건드리지 마", "이 형식 써" 등 세션 시작부에 주어진 제약
- **중간 결정 맥락** — A 대신 B를 선택한 이유 (무엇을 하는지는 보존되나 왜 그러는지는 소실)
- **서브틀한 스타일 규칙** — "이모지 쓰지 마", "Co-Authored-By 커밋에 넣지 마" 같은 암묵적 규칙

핵심 문제:
> "compaction optimizes for 'what to do next,' not 'why we did what we did.' Decision context is the first casualty of compression."

기본 compaction 프롬프트는 단순히 "대화를 요약하라"는 지시로, 코딩 정밀도에 중요한 제약·결정 배경·선택 이유를 체계적으로 보존하지 못합니다. 사용자가 `settings.json`의 `compactPrompt` 파라미터를 통해 직접 재정의하지 않는 한, 장시간 에이전트 세션에서 지시사항 망각 현상이 반복됩니다.

---

### 약점 9: 2026년 4월 추론 이력 캐싱 버그 — 누적되어야 할 추론이 매 턴마다 삭제

**소스**: anthropic.com/engineering/april-23-postmortem (Anthropic 공식 포스트모텀)

Anthropic이 공식 포스트모텀에서 인정한 세 가지 품질 저하 원인 중 하나로, 가장 심각한 코딩 정확성 문제:

```
증상:  사용자들이 보고한 "망각", "반복", "이상한 도구 선택"
원인:  추론 이력 캐싱 최적화의 구현 버그
기간:  2026년 4월 초 ~ 2026년 4월 20일 (v2.1.116에서 수정)
대상:  Claude Code, Claude Agent SDK, Claude Cowork (API는 미영향)
```

버그 동작 설명 (Anthropic 공식 설명):

> "The implementation had a bug. Instead of clearing thinking history once, it cleared it on every turn for the rest of the session. After a session crossed the idle threshold once, each request for the rest of that process told the API to keep only the most recent block of reasoning and discard everything before it. This compounded: if you sent a follow-up message while Claude was in the middle of a tool use, that started a new turn under the broken flag, so even the reasoning from the current turn was dropped. **Claude would continue executing, but increasingly without memory of why it had chosen to do what it was doing.**"

이 버그는 기존 compaction 정보 손실(약점 8)과 복합적으로 작용하여, 장시간 세션에서 코딩 정확성이 점진적으로 저하되는 누적 효과를 일으켰습니다.

추가로 같은 포스트모텀에서 확인된 두 가지 관련 문제:
1. **추론 노력 하향 조정**: `xhigh` 에서 낮은 등급으로 변경 → 4월 7일 롤백
2. **장황함 감소 시스템 프롬프트 추가** (4월 16일): "hurt coding quality" — Opus 4.6 및 4.7에서 3% 성능 저하 확인 → 4월 20일 롤백

---

## 1.4 주목할 설계 결정들

### 설계 결정 1: "Less scaffolding, more model" 철학

복잡한 오케스트레이션 시스템을 구축하는 대신, 모델의 추론 능력을 신뢰합니다. 핵심 루프는 단순한 while-loop이며, 복잡성은 루프 *주변*의 시스템들(권한, compaction, 확장성)에 집중됩니다.

---

### 설계 결정 2: Append-Only 세션 스토리지

세션 데이터는 수정되지 않고 추가만 됩니다. Compaction 결과도 원본을 덮어쓰지 않고 별도 저장소에 유지합니다. 이는 데이터 무결성과 감사 추적(audit trail)을 보장하는 설계입니다.

---

### 설계 결정 3: 7가지 권한 모드 + ML 기반 분류기

```typescript
type ToolPermissionContext = DeepImmutable<{
  mode: PermissionMode
  additionalWorkingDirectories: Map<string, AdditionalWorkingDirectory>
  alwaysAllowRules: ToolPermissionRulesBySource
  alwaysDenyRules: ToolPermissionRulesBySource
  alwaysAskRules: ToolPermissionRulesBySource
  isBypassPermissionsModeAvailable: boolean
  isAutoModeAvailable?: boolean
  strippedDangerousRules?: ToolPermissionRulesBySource
  shouldAvoidPermissionPrompts?: boolean  // 백그라운드 에이전트용
  awaitAutomatedChecksBeforeDialog?: boolean  // 코디네이터 워커용
  prePlanMode?: PermissionMode            // plan 모드 진입 전 모드 저장
}>
```

위험 패턴(rm -rf, sudo, curl | sh, chmod 777, git push --force, DROP TABLE)은 명시적 규칙이 아닌 모델 훈련을 통해 감지됩니다. 이는 유연하지만 예측 가능성이 낮습니다.

---

### 설계 결정 4: 프롬프트 캐싱 안정성을 위한 도구 풀 조립

`assembleToolPool()`에서 도구를 병합할 때 캐시 안정성을 고려합니다. 도구 정의의 순서와 내용이 일정하게 유지되어야 Anthropic API의 프롬프트 캐싱 효과를 최대화할 수 있습니다.

---

### 설계 결정 5: KAIROS — Sleep-Time Compute (미출시)

autoDream 서브시스템은 UC Berkeley의 sleep-time compute 연구에서 영감을 받아, 인간의 REM 수면을 모델로 한 4단계 사이클로 유휴 시간에 메모리를 통합합니다. 이는 reactive에서 proactive AI로의 전환점이며, 15초 블로킹 예산 내에서 프로젝트를 관찰하고 능동적으로 행동할지 결정합니다.

---

### 설계 결정 6: 동적 시스템 프롬프트 조립

정적 문자열이 아닌 동적으로 조립되는 시스템 프롬프트 구성 요소들:
- 도구 정의: ~50개 이상 도구 (MCP 제외), 각각 조건부로 포함
- 사용자 콘텐츠: CLAUDE.md / AGENT.md 파일, 사용자 제공 지시
- 대화 이력: 약 12가지 다른 compaction/오프로딩/요약 방법으로 관리
- 첨부 파일: plan 모드 여부, 잔여 태스크, @-mentioned 파일, MCP, 에이전트, 스킬
- 스킬: 관련 또는 사용자 지정 스킬 추가

---

## 1.5 참고 자료

| 번호 | 출처 | 핵심 기여 |
|------|------|---------|
| 1 | [arxiv.org/html/2604.14228v1](https://arxiv.org/html/2604.14228v1) | 학술 논문 "Dive into Claude Code" — 5개 인간 가치, 13개 설계 원칙, OpenClaw 비교 분석 |
| 2 | [Engineer's Codex](https://read.engineerscodex.com/p/diving-into-claude-codes-source-code) | 메모리 아키텍처, DRM/Zig 레이어, KAIROS, Magic Docs 분석 |
| 3 | [bits-bytes-nn.github.io](https://bits-bytes-nn.github.io/insights/agentic-ai/2026/03/31/claude-code-architecture-analysis.html) | QueryEngine 내부 구조, Compaction 파이프라인, 도구 시스템, 에러 복구 캐스케이드 |
| 4 | [dbreunig.com](https://www.dbreunig.com/2026/04/04/how-claude-code-builds-a-system-prompt.html) | 시스템 프롬프트 동적 조립 프로세스 |
| 5 | [cloudherder.nz](https://www.cloudherder.nz/posts/anthropic-claude-code-npm-package) | npm 패키지 규모, 기술 스택, 보안 시사점 |
| 6 | [decodethefuture.org](https://decodethefuture.org/en/claude-code-source-leak-complete-guide/) | 유출 사고 전체 타임라인, 컴포넌트 규모, KAIROS/autoDream, 내부 품질 지표 |
| 7 | [GitHub — FlorianBruniaux](https://github.com/FlorianBruniaux/claude-code-ultimate-guide/blob/main/guide/core/architecture.md) | 위험 패턴 감지, 네이티브 샌드박스, 도구 최적화 전략 |
