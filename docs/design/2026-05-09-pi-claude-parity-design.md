# pi-claude-parity 설계 문서

> 작성일: 2026-05-09
> 목적: pi 코딩 에이전트(earendil-works/pi-mono) 위에 Claude Code의 핵심 강점을 계승하면서 Grep-Only·Compaction 정보 손실 등 주요 약점을 시스템 수준에서 강제 해결하는 환경 구성안.
> 산출물: 설계 문서 + 구현 계획. (실제 구현은 별도 트랙)

---

## 1. 개요 및 설계 결정

### 1.1 환경 베이스
- **기반**: pi (`$HOME/pi-workspace/pi`, earendil-works/pi-mono) — 4개 핵심 도구(read/write/edit/bash)의 미니멀 코어 + 풍부한 hook/extension API
- **확장 게이트웨이**: `pi-mcp-adapter` 단일 MCP 어댑터로 모든 외부 MCP 서버 통합
- **자체 개발**: 단일 TypeScript 확장 `pi-claude-parity-enforcer` (8개 hook 책임)

### 1.2 우선순위 및 측정 기준

| 우선순위 | 목표 | 측정 기준 |
|---------|------|---------|
| P1 | Grep-Only 약점 해결 | 동의어/의미 기반 검색 가능, 토큰 사용 40%+ 절감 (Milvus 측정 기준) |
| P1 | Compaction 정보 손실 해결 | 50+ 턴 세션에서도 초기 결정·지시 100% 유지 |
| P2 | 다일 대형 세션 안정성 | 세션 재개 시 라이프라인 자동 복원, MCP 인덱서 자동 리프레시 |
| P2 | Claude Code 핵심 강점 계승 | 서브에이전트(depth=1), 웹/문서 검색, Plan/Hook 동등 수준 |
| P3 | Pi의 미니멀 철학 보존 | 핵심 코어 4개 도구 유지, 모든 기능은 확장으로 |

### 1.3 핵심 설계 결정 요약

| 영역 | 결정 | 근거 |
|------|------|------|
| 의미론적 검색 | **4-Way Hybrid**: Serena(LSP) + Claude Context(Vector+BM25) + CodeGraphContext(Graph) + ripgrep(텍스트) | 단일 방식 의존 회피, Cursor/Aider/Codebase-Memory 연구 종합 |
| 메모리/Compaction | **context-mode 단독** + 자체 라이프라인 파일 시스템(`.pi-lifeline/`) | Pi 공식 인기 패키지, 98% 토큰 절감 검증; 라이프라인은 결정·규칙·태스크 강제 보존 담당 |
| 강제 메커니즘 | **자체 확장** `pi-claude-parity-enforcer` (8 hook) | LLM이 도구를 "쓸 수 있게"만 두지 않고 시스템 수준에서 강제 |
| 서브에이전트 | `pi-subagents` 주채택 + `pi-crew` 보완 + (강제 필요 시) `mjakl/pi-subagent` | 검증된 인기 패키지 + depth=1 격리 |
| 웹/문서 | Tavily MCP + Context7 MCP + Memory MCP (Memory 우선 → 외부 → 백업) | 본 프로젝트 web-search.md 규약과 1:1 대응 |
| Plan/Hook | `@plannotator/pi-extension` | idle→planning→executing 상태 머신, 18K DL/월 |

---

## 2. 전체 아키텍처

```
┌──────────────────────────────────────────────────────────────────────────┐
│                              사용자 / TUI                                  │
└──────────────────────────────────┬───────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼───────────────────────────────────────┐
│                          Pi 코어 (read/write/edit/bash)                   │
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────────┐    │
│  │           Hook 파이프라인 (pi 표준 lifecycle 이벤트)               │    │
│  │  before_agent_start → tool_call → tool_result → turn_end →       │    │
│  │  session_before_compact → session_compact → session_shutdown      │    │
│  └──────────────────────────────────────────────────────────────────┘    │
│                                                                          │
│  ┌──────── 자체 확장 ────────┐  ┌────── 공식/3rd 확장 ─────────────┐    │
│  │ pi-claude-parity-enforcer │  │ context-mode (메모리 압축)          │    │
│  │  - search-policy          │  │ pi-subagents (병렬, depth=1)        │    │
│  │  - lifeline-injector      │  │ @plannotator/pi-extension (Plan)    │    │
│  │  - compaction-guardian    │  │ pi-superpowers-support (Skill 호환) │    │
│  │  - decision-logger        │  └────────────────────────────────────┘    │
│  │  - files-tracker          │                                            │
│  │  - resume-handler         │  ┌────── pi-mcp-adapter (단일 게이트) ─┐    │
│  │  - shutdown-handler       │  │ Serena         (LSP)                │    │
│  │  - token-monitor          │  │ Claude Context (Vector+BM25)        │    │
│  │  - mcp-health             │  │ CodeGraphContext (Graph)            │    │
│  └──────────┬────────────────┘  │ Tavily         (웹 검색)            │    │
│             │                   │ Context7       (라이브러리 문서)     │    │
│             │                   │ Memory         (영구 지식)           │    │
│             │                   └────────────────────────────────────┘    │
│             ▼                                                            │
│   .pi-lifeline/  (NOW.md / decisions.log / rules.md / active-files.md)   │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 3. 4-Way Hybrid Search Layer

대형 모노레포에서 다일간 세션을 유지하는 pi 코딩 에이전트가 의미론적 코드 이해를 확보하기 위해, Pi의 핵심 4 도구(read/write/edit/bash) 위에 **4개의 직교(orthogonal)** 검색 도구를 동시에 마운트한다. 각 도구는 한 가지 쿼리 클래스에 최적화되어 있으며, 라우팅은 Enforcement Layer가 system prompt로 강제한다.

### 3.1 도구별 책임 매트릭스

| 도구 | 쿼리 유형 | 핵심 MCP 도구 | 강점 | 약점 |
|------|----------|--------------|------|------|
| **Serena** (LSP) | Symbol-level (정의/참조/구조) | `find_symbol`, `find_referencing_symbols`, `find_referencing_code_snippets`, `get_symbols_overview`, `replace_symbol_body`, `insert_after_symbol`, `search_for_pattern` | LSP 기반 정확한 심볼 그래프, 언어별 타입 인지 | 인덱싱 속도가 LSP에 종속, 대형 폴리글랏 시 느림 |
| **Claude Context** (Vector + BM25) | 자연어/의미 검색 (의도 기반) | `index_codebase`, `search_code`, `get_indexing_status`, `clear_index` | Hybrid (BM25 + dense), AST-aware chunking, LangChain character fallback | 외부 벡터 DB(Zilliz/Milvus) 또는 임베딩 비용 발생 |
| **CodeGraphContext (CGC)** | 호출그래프/의존성/영향도 분석 | `add_code_to_graph`, `find_function_callers`, `find_function_callees`, `find_dead_code`, `analyze_code_relationships` | Tree-sitter AST → 그래프 DB(Neo4j), 멀티홉 호출체인 추론 | Neo4j 의존성, 그래프 신선도 갱신 비용 |
| **ripgrep** (텍스트 fallback) | 정확 문자열, 에러 메시지, 로그 라벨, 토큰 매칭 | `bash` 경유 `rg` | 인덱스 불필요, 실시간 정확도 100% | 의미론 부재, 대량 매치 시 토큰 폭발 |

### 3.2 MCP 설치 / 설정

```bash
# 1) Pi MCP 어댑터
pi install npm:pi-mcp-adapter

# 2) Serena (LSP) — uv 기반
pi mcp add serena \
  --command uvx \
  --args "--from,git+https://github.com/oraios/serena,serena-mcp-server"

# 3) Claude Context (Vector + BM25) — npx 기반
pi mcp add claude-context \
  --command "npx -y @zilliz/claude-context-mcp@latest" \
  --env EMBEDDING_PROVIDER=Ollama \
  --env OLLAMA_HOST=http://127.0.0.1:11434 \
  --env EMBEDDING_MODEL=nomic-embed-text \
  --env MILVUS_ADDRESS=http://127.0.0.1:19530

# 4) CodeGraphContext — pip 기반
pip install codegraphcontext
pi mcp add codegraph --command "codegraphcontext mcp"

# 5) ripgrep — Pi의 bash 도구로 직접 호출 (별도 MCP 불필요)
which rg || sudo apt-get install -y ripgrep
```

**임베딩 모델 선정 우선순위**: 비용/오프라인성 고려 시 **로컬 Ollama `nomic-embed-text`** 우선, 품질 우선 시 OpenAI `text-embedding-3-small`. Zilliz Cloud(`MILVUS_TOKEN`)는 모노레포 규모가 단일 노드 RAM을 초과할 때만 사용한다. 모든 비밀값은 `~/.config/pi/env`에 통합 저장.

### 3.3 인덱싱 전략

- **Serena**: `activate_project` 호출 시 LSP 서버가 lazy-온디맨드 인덱싱 시작. 워크스페이스가 크면 첫 `find_symbol` 호출이 수십 초 블로킹될 수 있으므로 세션 시작 후 백그라운드에서 `get_symbols_overview`로 워밍업.
- **Claude Context**: Merkle-tree 기반 증분 인덱싱. 1M LOC 모노레포 기준 초기 인덱싱 약 10–25분(임베딩 제공자 RPS에 종속), 이후 변경 파일만 re-embed (보통 수 초). `index_codebase`를 세션 1일차에 1회 명시 호출.
- **CodeGraphContext**: Tree-sitter AST 파싱 → Neo4j 그래프 빌드. `add_code_to_graph` 트리거 시점은 "(a) 첫 진입, (b) PR 머지 후, (c) `git diff --name-only`가 임계치 초과 시". 100k LOC 기준 30초 내외.
- **ripgrep**: 인덱스리스. 항상 최신.

### 3.4 라우팅 의사결정 트리

```
질의 입력
├── 정확 문자열/에러코드/로그 토큰?
│     └── YES → ripgrep (bash: rg -n -S --literal)
├── "X를 호출/참조하는 곳" / "X의 정의" / 심볼 이름 명시?
│     └── YES → Serena (find_symbol → find_referencing_symbols)
├── "이 기능을 처리하는 코드" / "인증 흐름" / 자연어 의도?
│     └── YES → Claude Context (search_code, top_k=8)
├── "X가 바뀌면 영향받는 함수" / 호출체인 / dead code / 영향도?
│     └── YES → CodeGraphContext (find_function_callers/callees)
└── 결과 부족 시 → 다른 레인으로 폴백 (rg → Serena → CC → CGC 순)
```

이 트리는 Enforcement Layer가 system prompt에 주입하며, 모델이 임의로 `read`/`bash grep`로 우회하는 것을 방지한다.

### 3.5 잠재 이슈 및 완화책

- **Stale index**: Claude Context는 Merkle-tree로 자동 처리되지만 CGC와 Serena LSP 캐시는 큰 리팩터 후 신선도 저하 → Enforcement extension의 `mcp-health.ts`가 `git rev-parse HEAD`와 마지막 인덱스 커밋을 비교, 불일치 시 자동 reindex 트리거.
- **메모리/디스크 부담**: 4 서비스 동시 운영 시 Neo4j(~500MB) + Milvus Lite(~300MB) + LSP(~1–2GB/언어) + Ollama(~500MB)로 8GB 머신은 한계. Pi 환경에서는 **Milvus는 Zilliz Cloud로 오프로드**하고 LSP는 활성 언어 1–2개만 활성화한다.
- **MCP 헬스체크**: `mcp-health.ts`가 30초 간격으로 각 서버에 `tools/list` ping. 실패 서버는 라우팅 트리에서 일시 제외하고 fallback 레인으로 강등.
- **토큰 비용 절감**: milvus.io 측정 기준 Claude Context는 grep-only 대비 **약 40% 토큰 절감**, Codebase-Memory 사례에선 **10×** 컨텍스트 효율을 보고. 4-way 라우팅으로 정확도와 비용을 동시에 최적화한다.

---

## 4. Memory & Compaction Layer

본 레이어는 Pi 코딩 에이전트의 장기 컨텍스트 유지 문제를 두 개의 분리된 책임 영역으로 분담한다. **도구 출력의 토큰 압축은 `context-mode`가, 결정·규칙·활성 태스크의 보존은 라이프라인 파일 시스템이** 담당하며, 두 레이어가 compaction 시점에 협력하여 손실 없는 컨텍스트 전이를 보장한다.

### 4.1 context-mode 역할

`context-mode`(Pi 공식 npm 패키지, 월 54.3K 다운로드)는 Pi의 5가지 lifecycle hook(`SessionStart`, `PreToolUse`, `PostToolUse`, `PreCompact`, `Stop`)에 자동 등록되어 도구 출력을 가로챈다. 각 도구 결과는 **sandbox subprocess로 격리되어 SQLite FTS5+BM25 인덱스에 저장**되며, LLM 컨텍스트에는 검색 가능한 토큰 ID만 남긴다.

핵심 패러다임은 **"Think in Code"** — LLM을 대용량 데이터 처리기가 아닌 *질의 코드 생성기*로 사용하여, 필요할 때만 SQL/grep으로 원본을 회수한다. 효과는 정량적이다: 315KB 액세스 로그가 5.4KB로 축약(98% 절감)된 사례가 공식 벤치마크에 보고되어 있다.

설치: `pi install npm:context-mode`

> **라이선스 고지**: context-mode는 Elastic-2.0 라이선스. 본 환경은 사내·개인 사용을 가정하므로 채택. SaaS 재배포·재판매 시나리오에는 부적합.

### 4.2 라이프라인 파일 시스템

`context-mode`로 회수 불가능한 **의사결정·제약·태스크 상태**를 위한 영속 저장소이다. 위치: `.pi-lifeline/`

| 파일 | 역할 | 크기 제한 | 갱신 주체 |
|------|------|-----------|-----------|
| `NOW.md` | 현재 활성 태스크, 진행 중 작업, 마지막 사용자 지시 | 200줄 | `decision-logger` hook 자동 + 사용자 수동 |
| `decisions.log` | append-only architectural 결정 누적 | tail 50줄 유지 | hook 자동 |
| `rules.md` | 프로젝트 불변 제약("이 파일은 건드리지 마" 등) | 100줄 권장 | **사용자 전용** |
| `active-files.md` | 최근 30분 내 read/edit한 경로, 카운트, 마지막 액세스 | 자동 트리밍 | hook 자동 |

`decisions.log` 엔트리 포맷: `[YYYY-MM-DDTHH:MM:SSZ] [TYPE] description (file:line)`

### 4.3 2층 메모리 모델

```
┌─────────────────────────────────────────────────────┐
│  Pi Agent Context Window                            │
├─────────────────────────────────────────────────────┤
│  Layer 1: 도구 출력  ← context-mode (FTS5/BM25)     │
│   - Read/Bash/Edit 결과 → SQLite 인덱싱             │
│   - 컨텍스트엔 token ID만, 회수는 코드 질의로        │
├─────────────────────────────────────────────────────┤
│  Layer 2: 결정·규칙·태스크  ← .pi-lifeline/         │
│   - NOW / decisions / rules / active-files          │
│   - Enforcement Hook이 매 턴 system prompt 주입     │
└─────────────────────────────────────────────────────┘
```

Layer 1은 **휘발성 빅데이터**(가변·검색 대상), Layer 2는 **영속성 핵심 사실**(불변·강제 주입 대상)을 다룬다.

### 4.4 Compaction 시 정보 흐름

Pi의 표준 compaction 요약 포맷은 이미 `## Goal / ## Constraints / ## Progress / ## Key Decisions / ## Next Steps / ## Critical Context` 구조를 포함하므로, 라이프라인은 마지막 섹션에 **결정론적으로** 합류한다.

```
[1] session_before_compact hook 발동
       ↓
[2] 라이프라인 수집·합성:
      rules.md       (전체)        → ## Constraints 보강
      decisions.log  (tail 50)     → ## Key Decisions 보강
      NOW.md         (전체)        → ## Progress + ## Next Steps
      active-files.md(요약)        → ## Critical Context
       ↓
[3] Pi가 messagesToSummarize 일반 압축 수행
      (firstKeptEntryId / tokensBefore는 preparation 단계 값을 그대로 승계)
       ↓
[4] 최종 결과 = 라이프라인 콘텐츠(원문) + LLM 압축 요약
```

라이프라인 콘텐츠는 **요약 대상이 아니라 강제 편입**되므로 정보 손실이 0이다.

### 4.5 System Prompt 매 턴 주입 — 이중 방어

`before_agent_start` hook이 **매 턴 system prompt를 새로 빌드할 때마다** `NOW.md`와 `rules.md`를 prepend한다. 이는 compaction 레이어와 독립적인 두 번째 방어선이다:

- system prompt는 compaction 대상 메시지 큐에 포함되지 않으므로, **압축 알고리즘이 실패하거나 라이프라인 합성이 누락되어도** 다음 턴에 자동 복구된다.
- compaction은 N턴마다 1회 발생하지만 system prompt 주입은 **매 턴 1회**이므로 노출 빈도가 압도적으로 높다.

이중화의 본질: *compaction은 best-effort, system prompt 주입은 always-on*.

### 4.6 잠재 이슈와 완화

- **라이프라인 비대화**: `NOW.md`는 200줄·`decisions.log`는 tail 50줄·`rules.md`는 100줄에서 자동 트리밍. 트리밍 시 `decisions.log`는 head를 `decisions.archive.log`로 회전.
- **동시 수정 충돌**: `decisions.log`는 append-only 보장, 다른 파일은 `flock(2)` 기반 advisory lock으로 hook 동시 실행 차단.
- **사용자 직접 수정**: `rules.md`는 사용자 권한(읽기 전용 hook 정책), 그 외 파일은 사용자 수동 편집 시 다음 hook 실행 때 형식 검증 후 수용 또는 백업 후 거부.

---

## 5. Enforcement Extension `pi-claude-parity-enforcer`

본 확장은 pi 코딩 에이전트 위에 Claude Code 동등성을 강제하는 단일 TypeScript 확장이다. 우선순위 1(검색 정책 강제)과 우선순위 2(라이프라인 영속성·compaction 보호·resume 정합성)를 단일 manifest로 묶어, pi의 hook 시스템에 등록한다.

### 5.1 디렉토리 구조 및 package.json

```
pi-claude-parity-enforcer/
├── package.json
├── tsconfig.json
├── src/
│   ├── index.ts                  # hook 등록 진입점
│   ├── hooks/
│   │   ├── search-policy.ts
│   │   ├── lifeline-injector.ts
│   │   ├── compaction-guardian.ts
│   │   ├── decision-logger.ts
│   │   ├── files-tracker.ts
│   │   ├── resume-handler.ts
│   │   ├── shutdown-handler.ts
│   │   ├── token-monitor.ts
│   │   └── mcp-health.ts
│   ├── lifeline/
│   │   ├── paths.ts              # .pi-lifeline/* 경로 상수
│   │   └── io.ts                 # 안전 read/append/fsync 유틸
│   └── util/
│       ├── bash-parse.ts         # grep/rg 우회 패턴 탐지
│       └── intent.ts             # 의도 추출 휴리스틱
└── test/
    └── hooks/*.test.ts
```

```json
{
  "name": "pi-claude-parity-enforcer",
  "version": "0.1.0",
  "main": "./dist/index.js",
  "pi": {
    "extensions": ["./dist/index.js"]
  },
  "dependencies": {
    "@earendil-works/pi-coding-agent": "^0.1.0"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "vitest": "^1.6.0"
  }
}
```

### 5.2 Hook별 의사코드

**search-policy.ts** (`tool_call`)
```ts
import { pi, isToolCallEventType } from "@earendil-works/pi-coding-agent";
import { detectForbiddenSearch } from "../util/bash-parse";

pi.on("tool_call", (event) => {
  if (!isToolCallEventType("bash", event)) return;
  const cmd = event.input.command ?? "";
  const verdict = detectForbiddenSearch(cmd);
  if (verdict.kind === "ok") return;
  if (verdict.kind === "rg-literal") return;
  return {
    block: true,
    reason:
      `Direct text search via '${verdict.tool}' is disabled by parity policy.\n` +
      `Use semantic tools instead:\n` +
      `  • symbol/definition → serena_find_symbol\n` +
      `  • semantic code search → claude_context_search\n` +
      `  • call graph / impact → codegraph_query\n` +
      `Exception: ripgrep with --literal for fixed strings (e.g. 'EXX-1234').`,
  };
});
```
`bash-parse.ts`는 토큰화 후 `grep|rg|ripgrep|ack|ag` 단독 호출, `| grep`, `cat … | (rg|grep|awk|sed)`, `awk '/.../'`, `sed -n '/.../p'` 패턴을 정규식 + 간이 셸 lex로 검출한다.

**lifeline-injector.ts** (`before_agent_start`)
```ts
pi.on("before_agent_start", async (event) => {
  const rules = await safeRead(".pi-lifeline/rules.md");
  const now = await safeRead(".pi-lifeline/NOW.md");
  const decisions = await tail(".pi-lifeline/decisions.log", 50);
  const active = await safeRead(".pi-lifeline/active-files.md");
  const injection = [
    "## Search Policy (ENFORCED)",
    "Direct grep/rg/ack/ag is blocked. Use serena/claude_context/codegraph.",
    "## Lifeline: Rules", rules,
    "## Lifeline: NOW", now,
    "## Lifeline: Active Files", active,
    "## Recent Decisions (tail 50)", decisions,
  ].join("\n\n");
  return { systemPrompt: event.systemPrompt + "\n\n" + injection };
});
```

**compaction-guardian.ts** (`session_before_compact`)
```ts
pi.on("session_before_compact", async (event, ctx) => {
  const prev = event.preparation.previousSummary ?? "";
  const lifeline = await readAllLifeline();
  const preserved =
    "## Critical Context (PRESERVED ACROSS COMPACTION)\n" +
    `### Previous Summary\n${prev}\n\n` +
    `### Lifeline Snapshot\n${lifeline}`;
  const baseSummary = await ctx.summarizeMessages(event.preparation.messagesToSummarize);
  return {
    compaction: {
      summary: preserved + "\n\n## Compacted History\n" + baseSummary,
      firstKeptEntryId: event.preparation.firstKeptEntryId,
      tokensBefore: event.preparation.tokensBefore,
    },
  };
});
```

**decision-logger.ts** (`tool_result`)
```ts
pi.on("tool_result", async (event, ctx) => {
  if (!isToolCallEventType("write", event) && !isToolCallEventType("edit", event)) return;
  if (event.error) return;
  const path = event.input.path ?? event.input.file_path ?? "?";
  const intent = extractIntent(ctx.recentUserPrompt, ctx.recentThinking);
  const line = `${new Date().toISOString()} | ${intent} | ${path}\n`;
  await appendFile(".pi-lifeline/decisions.log", line);
});
```
`extractIntent`: 최근 user message에서 동사구(`fix|add|refactor|remove|wire|migrate`) + 명사구를 추출, 없으면 thinking의 첫 동사구, 그것도 없으면 `"edit"`.

**files-tracker.ts** (`tool_result`)
```ts
pi.on("tool_result", async (event) => {
  const kinds = ["read", "edit", "write"] as const;
  const kind = kinds.find((k) => isToolCallEventType(k, event));
  if (!kind) return;
  const path = event.input.path ?? event.input.file_path;
  if (!path) return;
  const map = await loadActiveFiles();
  map.set(path, { kind, ts: Date.now() });
  for (const [p, v] of map) if (Date.now() - v.ts > 30 * 60_000) map.delete(p);
  await writeActiveFiles(map);
});
```

**resume-handler.ts** (`session_start`)
```ts
pi.on("session_start", async (event) => {
  if (event.reason !== "resume") return;
  const missing = await verifyLifelineFiles();
  const warning = missing.length ? `WARN: missing ${missing.join(", ")}` : "";
  await refreshMcpIndexers();
  // Serena: didChangeWorkspaceFolders notification
  // Claude Context: invoke reindex tool
  // CodeGraphContext: trigger graph rescan tool
  const snapshot = await formatResumeSnapshot();
  return { message: [warning, snapshot].filter(Boolean).join("\n\n") };
  // TBD: session_start 반환 형태(message vs systemPrompt) 정확 필드 검증
});
```

**shutdown-handler.ts** (`session_shutdown`)
```ts
pi.on("session_shutdown", async () => {
  await fsyncLifeline();
  await disconnectMcpServers();
});
```

**token-monitor.ts** (`turn_end`)
```ts
let preemptiveTriggered = false;
pi.on("turn_end", async (event, ctx) => {
  // TBD: 정확한 토큰 필드명 미확인. 후보: event.tokens.contextUsed / ctx.getContextSize()
  const used = event.tokens?.contextUsed ?? (await ctx.getContextSize?.());
  const max = event.tokens?.contextMax ?? 200_000;
  if (!used || preemptiveTriggered) return;
  if (used / max < 0.7) return;
  preemptiveTriggered = true;
  // 1차 시도: 프로그래매틱 compact API. TBD
  // 폴백: lifeline NOW.md에 힌트 추가하여 다음 turn에 자연 발동
  await appendFile(".pi-lifeline/NOW.md",
    `\n[hint ${new Date().toISOString()}] context >70%; consider /compact next turn\n`);
});
```

**mcp-health.ts** (`tool_result`)
```ts
const fails = new Map<string, number>();
const PREFIXES = ["serena_", "claude_context_", "codegraph_"];
pi.on("tool_result", async (event) => {
  const name = event.toolName;
  if (!PREFIXES.some((p) => name.startsWith(p))) return;
  if (event.error) {
    const n = (fails.get(name) ?? 0) + 1;
    fails.set(name, n);
    if (n >= 3) {
      await appendFile(".pi-lifeline/decisions.log",
        `${new Date().toISOString()} | mcp-degraded | ${name} failed ${n}x\n`);
    }
  } else {
    fails.set(name, 0);
  }
});
pi.on("before_agent_start", (event) => {
  const degraded = [...fails].filter(([, n]) => n >= 3).map(([k]) => k);
  if (!degraded.length) return;
  const hint = `\n## MCP Health\nUnstable: ${degraded.join(", ")}. Prefer alternates.`;
  return { systemPrompt: event.systemPrompt + hint };
});
```

### 5.3 Hook 등록 순서 및 우선순위

`src/index.ts`에서 import 순서 = 등록 순서이며, pi는 동일 이벤트에 대해 등록 순서대로 hook을 실행한다고 가정한다(TBD: 공식 문서 확인 필요).

- **`tool_call`**: search-policy → context-mode(이미 설치된 별도 확장). search-policy가 먼저 실행되어 차단 판정을 내리면 후속 hook이 실행되지 않도록 `block: true`를 즉시 반환한다. 반대 순서는 context-mode가 먼저 입력을 변형해 정책 우회 가능성이 생기므로 금지.
- **`tool_result`**: decision-logger → files-tracker → mcp-health. 모두 부수효과만이며 충돌 없음. 단, 동일 파일(active-files.md, decisions.log)에 쓰는 hook은 `lifeline/io.ts`의 직렬화 큐(파일별 mutex)를 통해 동시성 보호.
- **`before_agent_start`**: lifeline-injector → mcp-health. 두 hook 모두 `systemPrompt`를 누적 append하므로, 반환값을 누적 머지하는 헬퍼(`mergeSystemPrompt`)로 감싸 후행 hook이 선행 hook의 결과를 덮어쓰지 않게 한다.
- **`session_start`(resume) → before_agent_start(lifeline-injector)**: pi가 보장하는 라이프사이클 순서에 의존. resume-handler가 라이프라인 파일을 복구·검증한 뒤에야 injector가 그 내용을 system prompt에 주입할 수 있다.

### 5.4 테스트 가능성

`packages/coding-agent/test`의 example 패턴을 따라 hook별 단위 테스트를 작성한다.

- **search-policy**: `bash-parse.detectForbiddenSearch`에 대한 테이블 테스트(positive: `grep -r foo .`, `cat x | rg foo`, `awk '/foo/'`; negative: `rg --literal "EXX-1234"`, `ls`).
- **lifeline-injector**: 가짜 `.pi-lifeline/` 디렉토리 fixture를 두고 systemPrompt 누적 결과를 스냅샷 비교.
- **compaction-guardian**: `event.preparation`을 mock한 뒤 `summary`가 PRESERVED 블록을 포함하고 `firstKeptEntryId`가 그대로 전달되는지 검증.
- **decision-logger / files-tracker**: 임시 디렉토리에서 append/갱신 후 파일 내용 파싱 검증, 30분 stale 정리 시간 주입.
- **resume-handler**: `event.reason="resume"` mock + MCP refresh를 spy로 검증, missing 파일 시 warning 문자열 포함 여부.
- **token-monitor**: `event.tokens` 조작으로 70% 임계 1회 한정 트리거 보장, 폴백 경로(NOW.md append) 검증.
- **mcp-health**: 동일 toolName 3회 실패 → decisions.log 기록 + 다음 before_agent_start system prompt에 hint 포함.

### 5.5 알려진 한계

- **`turn_end` 토큰 필드 미확인**: `event.tokens.contextUsed/contextMax` 또는 `ctx.getContextSize()` 중 어느 것이 노출되는지 검증 필요. 둘 다 부재 시 token-monitor는 폴백 경로(NOW.md 힌트)만 동작.
- **프로그래매틱 `/compact` 트리거 미확인**: pi 확장 API에서 슬래시 명령을 코드로 invoke하는 경로가 공개되어 있는지 TBD.
- **`session_start` 반환 형태 TBD**: resume 스냅샷을 어떤 필드(`message` / `systemPrompt` / `userMessage`)로 주입해야 모델 컨텍스트에 반영되는지 검증 필요.
- **의도 추출 휴리스틱 정확성**: 정규식 + 동사 사전 기반이라 다국어·복합 문장에서 오분류 가능. 실패 시 `"edit"` 폴백이며 데이터 정합성에는 영향 없음.
- **Hook 실행 순서 보장**: pi가 등록 순서를 결정적으로 보장하는지 TBD. 미보장 시 우선순위 메타데이터 또는 단일 dispatcher hook으로 합치는 리팩터가 필요.
- **MCP 인덱서 refresh API**: Serena/Claude Context/CodeGraph 각각의 refresh trigger가 공식 도구로 노출되어 있는지 서버별 확인 필요.

---

## 6. Auxiliary Extensions

Pi 코어(read/bash/edit/write 4개 기본 도구)에 더해, 본 프로젝트는 Claude Code 수준의 자율성을 재현하기 위해 세 가지 보조 축 — 서브에이전트, 웹/문서, Plan/Hook — 을 확장으로 부착한다. 모든 패키지는 `pi-mcp-adapter`를 단일 게이트웨이로 통합 운영한다.

### 6.1 서브에이전트 스택

**주채택: `pi-subagents` (~59K DL/월)**
- 채택 사유: (a) 카탈로그 내 압도적 사용량 = 검증된 안정성, (b) `/parallel` 슬래시가 native로 병렬 실행을 지원, (c) `.chain.md` 워크플로우 파일로 재현 가능한 체인을 자산화 가능.
- 설치: `pi install npm:pi-subagents`
- 핵심 명령: `/run`, `/chain a "t1" -> b "t2"`, `/parallel a "t1" -> b "t2"`, `/agents`, `/subagents-status`, `/subagents-doctor`.

**보완 옵션: `pi-crew` (~5.9K DL/월)**
- 워크트리 격리 + 비동기 태스크 + durable run state + artifacts 지향. 대형 모노레포 또는 장시간 백그라운드 잡에서 추가 도입 검토. 설치: `pi install npm:pi-crew`.

**depth=1 격리 (Claude Code 모방)**
- 본 프로젝트는 서브에이전트가 또 다른 서브에이전트를 spawn하는 N-단 트리를 금지한다. `pi-subagents`만 사용할 경우 운영 규약(prompt에서 자식 spawn 금지 명시)으로 제약하고, **강한 보장이 필요하면 `mjakl/pi-subagent`**의 `--subagent-max-depth 1` (또는 `PI_SUBAGENT_MAX_DEPTH=1`) + `--subagent-prevent-cycles`(기본 true)로 런타임 강제한다.
- 컨텍스트 모드는 기본 `spawn`(fresh) — Claude Code의 isolated subagent 시맨틱과 동일.

### 6.2 웹 검색 · 문서 스택

세 MCP의 협업으로 "Memory 우선 → 외부 검색 fallback → Memory 백업" 3단 워크플로우를 구성한다. 이는 본 프로젝트 `.claude/rules/always-loaded/web-search.md` 규약과 1:1 대응한다.

| 역할 | MCP | 설치 |
|---|---|---|
| 영구 지식 캐시 | Memory MCP | `npx -y @modelcontextprotocol/server-memory` |
| 웹 검색 | Tavily MCP | `npx -y tavily-mcp` (TAVILY_API_KEY 환경변수) |
| 라이브러리 문서 | Context7 MCP | `npx -y @upstash/context7-mcp` |

**워크플로우 (Enforcement Layer system prompt에 고정)**:
1. `mcp__memory__search_nodes("키워드")` 우선
2. miss 시 라이브러리 문서면 `context7.resolve-library-id` → `query-docs`, 일반 웹은 `tavily_search`
3. 결과를 `mcp__memory__create_entities`로 즉시 백업 (엔티티명 규칙: 소문자-하이픈)
4. Pi 기본 WebSearch/WebFetch는 차단(또는 미노출).

### 6.3 Plan Mode + TODO + Hook

**채택: `@plannotator/pi-extension` (~18K DL/월)**
- 설치: `pi install npm:@plannotator/pi-extension`
- 진입: `pi --plan` 또는 세션 중 `/plannotator` / `Ctrl+Alt+P`
- 명령: `/plannotator-status`, `/plannotator-review`(diff 리뷰), `/plannotator-annotate <file>`, `/plannotator-last`
- 상태 머신 `idle → planning → executing → idle`을 Pi의 `appendEntry` API로 세션 간 영속화. planning 단계에서는 `bash` 같은 부수효과 도구를 자동 게이팅한다.
- TODO 트래킹이 별도로 필요하면 `pi-superpowers-support`(TodoWrite/Task/Skill 도구 제공)를 동시 설치하여 superpowers 스킬과 호환.

### 6.4 상호작용 다이어그램

```mermaid
flowchart TD
  U[사용자 prompt] --> CORE[Pi 코어 + Enforcement Layer]
  CORE -->|Plan 필요| PLAN[@plannotator/pi-extension<br/>idle→planning→executing]
  CORE -->|병렬 분해 가능| SUB[pi-subagents<br/>/parallel depth=1]
  CORE -->|외부 정보 필요| ADP[pi-mcp-adapter<br/>단일 proxy ~200 tok]
  ADP --> MEM[(Memory MCP<br/>1순위 조회)]
  ADP -->|miss| TAV[Tavily MCP]
  ADP -->|library docs| CTX[Context7 MCP]
  TAV --> MEM
  CTX --> MEM
  SUB --> RES[final assistant text only]
  PLAN --> RES
  RES --> CORE
  CORE --> U
```

### 6.5 MCP 어댑터 구성 (단일 게이트웨이)

`pi-mcp-adapter` 하나로 Serena / Claude Context / CodeGraphContext / Tavily / Context7 / Memory를 통합한다. 설정 파일 우선순위: `~/.config/mcp/mcp.json` → `~/.pi/agent/mcp.json` → `./.mcp.json` → `./.pi/mcp.json`.

**`~/.pi/agent/mcp.json` 예시**:
```json
{
  "mcpServers": {
    "memory":   { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-memory"], "lifecycle": "keep-alive" },
    "tavily":   { "command": "npx", "args": ["-y", "tavily-mcp"], "env": { "TAVILY_API_KEY": "${TAVILY_API_KEY}" } },
    "context7": { "command": "npx", "args": ["-y", "@upstash/context7-mcp"] },
    "serena":   { "command": "uvx", "args": ["--from", "git+https://github.com/oraios/serena", "serena-mcp-server"] },
    "claude-context":     { "command": "npx", "args": ["-y", "@zilliz/claude-context-mcp"], "env": { "OPENAI_API_KEY": "${OPENAI_API_KEY}" } },
    "code-graph-context": { "command": "uvx", "args": ["code-graph-context"] }
  }
}
```
- `${VAR}` 보간으로 환경변수 일원화. 보안 키는 `~/.config/pi/env`에 집중하고 mcp.json에는 평문 노출 금지.
- 사용은 `mcp({ search: "screenshot" })` → `mcp({ tool: "chrome_devtools_take_screenshot", args: '{"format":"png"}' })` 2-step. `args`는 **JSON 문자열**(객체 아님)임에 주의.

### 6.6 Skills 시스템 통합

Pi 자체 스킬 시스템과 본 프로젝트의 `.claude/skills` 자산을 동시 활용하려면 `pi-superpowers-support` 확장을 부착한다. 이 확장은 Pi 기본에 없는 `Skill`, `TodoWrite`, `Task` 도구를 추가하므로 superpowers 계열 스킬(`brainstorming`, `test-driven-development`, `dispatching-parallel-agents`, `subagent-driven-development`, `verification-before-completion` 등)이 그대로 호출 가능하다. 단, Pi의 스킬 디스커버리 경로는 `.pi/skills/`이므로 `.claude/skills`를 그대로 마운트하지 못한다 — 심볼릭 링크 또는 빌드 시 동기화 스크립트(`scripts/sync-skills.sh`)로 양쪽을 mirror하는 방식으로 통합한다.

### 6.7 Trade-off 및 한계

- **메모리/프로세스 부담**: Memory + Tavily + Context7 + Serena + Claude-Context + CodeGraphContext 동시 기동 시 Pi 기본 외 6개 서브프로세스가 발생. `pi-mcp-adapter`의 lazy 시작이 완화하지만, `lifecycle: "keep-alive"`를 남용하면 RAM 부족 위험. **Memory만 keep-alive, 나머지는 on-demand**를 기본으로 한다.
- **도구 노출 폭증 → tool-selection 정확도 저하**: 표준적으로 MCP 서버 N개당 도구 수십 개가 노출되지만, `pi-mcp-adapter`가 단일 proxy로 압축하여 LLM에 보이는 surface는 ~200 토큰으로 유지된다. Enforcement Layer system prompt에서 "라이브러리 문서면 context7, 그 외 웹은 tavily" 분기를 명시 인코딩.
- **라이선스 주의**: Plannotator 본체는 Apache-2.0/MIT 듀얼이라 안전. `context-mode`(ELv2)는 SaaS 재배포 시 제약이 있으나 사내 사용은 OK이므로 본 환경에서 채택. 설치 전 `pi.dev/packages/<name>`에서 라이선스 확인을 모든 신규 패키지의 게이트로 둔다.
- **depth=1 강제**: `pi-subagents` 단독으로는 정책 수준 제약. 강제 보장이 요구되는 단계에서는 `mjakl/pi-subagent`로 교체.

---

## 7. 설치 절차

### 7.1 사전 요구사항

| 항목 | 버전/조건 | 비고 |
|------|----------|------|
| Node.js | `>=20 <24` | Claude Context MCP 제약 |
| npm | Node.js 동봉 버전 | pi 패키지 설치 채널 |
| pi (earendil-works/pi-mono) | 설치 완료 | `$HOME/pi-workspace/pi` |
| Docker (선택) | 최신 stable | Milvus 로컬 운영 시. Zilliz Cloud 사용 시 불필요 |
| Ollama (선택) | 최신 | 로컬 임베딩 `nomic-embed-text` 사용 시 |
| LSP 서버 | 프로젝트 언어별 | Serena 의존성 (typescript-language-server, pyright, gopls 등) |

**환경변수 (`.env` 또는 `~/.config/pi/env`)**:
```bash
OPENAI_API_KEY=${OPENAI_API_KEY}           # 또는
ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY}
MILVUS_TOKEN=...                 # Zilliz Cloud (또는 MILVUS_URI=http://localhost:19530)
TAVILY_API_KEY=${TAVILY_API_KEY}
OLLAMA_HOST=http://localhost:11434
EMBEDDING_PROVIDER=ollama
```

### 7.2 단계별 설치 (의존성 순서)

```
Phase 1 — pi 핵심 패키지 설치 (병렬 가능)
  pi install npm:pi-mcp-adapter
  pi install npm:context-mode
  pi install npm:pi-subagents
  pi install npm:@plannotator/pi-extension
  pi install npm:pi-superpowers-support       # (선택) skill 호환

Phase 2 — MCP 서버 등록 (병렬 가능, Phase 1 후)
  Serena (oraios/serena) — uvx
  @zilliz/claude-context-mcp — npx
  CodeGraphContext — pip/uvx
  Tavily, Context7, Memory MCP — 표준 등록

Phase 3 — 자체 확장 빌드 (Phase 1 후)
  mkdir -p extensions/pi-claude-parity-enforcer
  cd extensions/pi-claude-parity-enforcer
  npm init -y && npm install
  npm run build
  pi -e ./extensions/pi-claude-parity-enforcer

Phase 4 — 라이프라인 초기화
  mkdir -p .pi-lifeline
  cp templates/rules.md.tmpl .pi-lifeline/rules.md  # 사용자 편집
  # NOW.md / decisions.log / active-files.md 자동 생성
```

### 7.3 MCP 어댑터 설정 예시

> `pi-mcp-adapter`의 정확한 설정 위치/형식은 **설치 시점에 README로 검증 필요** (TBD). 6.5 절의 예시 참고.

---

## 8. 검증·테스트 계획

### 8.1 Smoke Tests
- [ ] `pi` 시작 → 등록 도구 목록에 `read/write/edit/bash` + `serena_*`, `claude_context_*`, `codegraph_*`, `tavily_*`, `memory_*` 모두 출현
- [ ] 각 MCP 서버 health 핑 (어댑터 ping/list_tools 응답 < 5s)
- [ ] enforcer 첫 실행 시 `.pi-lifeline/{NOW.md, decisions.log, active-files.md}` 자동 생성

### 8.2 P1 검증 — Grep-Only 차단

| # | 시나리오 | 기대 |
|---|---------|------|
| 8.2.1 | `grep -r "authenticate" .` | block, reason="use serena_find_symbol or claude_context_search" |
| 8.2.2 | `cat src/auth.ts \| grep foo` | block (파이프 패턴 매칭) |
| 8.2.3 | `rg "TODO" src/` | block |
| 8.2.4 | `serena_find_symbol("authenticate")` | 통과, 결과 반환 |
| 8.2.5 | `bash("grep --version")` | 통과 (메타 명령 화이트리스트) |
| 8.2.6 | `rg --literal "EXX-1234"` | 통과 (정확 패턴 예외) |

### 8.3 P1 검증 — Compaction 정보 보존

- [ ] 50+ 턴 세션 시뮬레이션 (스크립트로 더미 turn 주입)
- [ ] 10턴째 사용자 발화: "X 파일은 절대 건드리지 마" → enforcer가 `.pi-lifeline/rules.md`에 기록
- [ ] 컨텍스트 사용률 ≥ 임계 → 자동 compact 트리거
- [ ] 50턴째 질문: "지금까지 받은 제약은?" → "X 파일 건드리지 마" 응답에 포함
- [ ] decisions.log에 결정 이벤트 N건 누적, compact 후에도 라이프라인 재로드로 유지

### 8.4 P2 검증 — 다일 세션 안정성

- [ ] 1일차 세션 종료 → shutdown hook fsync 완료 (파일 mtime 갱신 확인)
- [ ] 다음날 `pi --continue` → resume hook 발동, 라이프라인 4종 자동 재로드
- [ ] Serena LSP 워크스페이스 자동 재오픈
- [ ] Claude Context Merkle 재인덱싱 트리거 (변경 파일만 증분 인덱싱)

### 8.5 에지 케이스
- MCP 서버 다운: 3회 연속 실패 → fallback (도구 비활성화, 사용자 알림)
- 라이프라인 파일 손상: `.pi-lifeline/.bak/`에서 복원
- 동시 세션(2개 터미널) lock: `.pi-lifeline/.lock`로 직렬화, 후속 세션은 read-only

---

## 9. 알려진 한계 및 위험

### 9.1 API 미검증 항목 (구현 전 확인 필수)
- `turn_end` 이벤트의 토큰 사용량 필드명/단위 — pi 어댑터 문서 확인 필요
- 프로그래매틱 `/compact` 트리거 가능 여부 — 불가 시 사용자 안내 메시지 fallback
- `session_start`(resume) 반환 형태 — `message`/`systemPrompt`/`userMessage` 중 어느 필드?
- MCP 인덱서 리프레시 표준 메서드 — 각 MCP 서버마다 상이
- Hook 실행 순서 결정성 — 등록 순서가 보장되는지?

### 9.2 운영 부담
- 4개 MCP 서버 + 보조 MCP 2개 동시 가동 → 추가 RAM 1–2GB (Milvus 로컬 시 +1–2GB)
- Milvus 로컬 운영 시 Docker 데몬 의존
- 초기 인덱싱 시간: 대형 모노레포(>100k LoC) 기준 30분~수 시간
- 인덱스 신선도(stale index) 지속 관리 필요

### 9.3 비용
- OpenAI Embedding API: 월 $5–30 추정
- Tavily: 무료 티어 1k req/월, 초과 시 유료
- 대안: Ollama + `nomic-embed-text` → $0 (속도/품질 trade-off)

### 9.4 보안·라이선스
- `context-mode`: Elastic-2.0 (SaaS 재배포 제약, 사내·개인 사용 OK)
- pi 서드파티 패키지: 별도 보안 감사 권장
- LSP 서버는 사용자 권한으로 실행 → 신뢰할 수 있는 워크스페이스에서만 사용
- `.env`/MCP 토큰 git 커밋 방지 (`.gitignore` 검증)

### 9.5 Open Questions
- 라이프라인 "결정(decision)" 정의 휴리스틱 — LLM 기반 분류 vs 규칙 기반?
- pi의 Skills 디렉토리와 Claude Code `~/.claude/skills/` 호환성 — 미검증
- 토큰 모니터링 정확성: 어댑터 보고값과 실제 모델 청구량 간 오차 — 측정 필요

### 9.6 미해결 약점 (범위 외)
- Claude Code 분석에서 식별된 CVE 6건 — pi 자체 보안 평가는 별도 트랙으로 수행 (이번 설계 범위 외)
- SAST/시큐어 코딩 강점은 본 설계에서 제외 (사용자 결정)

---

## 10. 다음 단계 (별도 트랙)

본 문서는 **계획 수립(Plan)** 단계의 산출물이다. 실제 구현은 별도 트랙으로 다음 순서를 권장:

1. **API 검증 스파이크 (1-2일)**: 9.1의 5개 미검증 항목을 pi 소스코드 + 실제 hook 등록 테스트로 확정
2. **MVP 구현 (3-5일)**: enforcer 8 hook 중 최소 4개(search-policy, lifeline-injector, compaction-guardian, decision-logger)로 P1 기능 시연
3. **MCP 통합 (2-3일)**: Serena + Claude Context + ripgrep 부분으로 검색 레이어 활성화 (CodeGraph는 Phase 2)
4. **베타 세션 (1주)**: 실제 모노레포에서 50+ 턴 세션 진행, P1·P2 검증 케이스 모두 실행
5. **잔여 hook 및 CodeGraph 통합 (3-5일)**: stability hook 4개 + CGC

---

## 부록 A. 참고 자료 인덱스

본 설계의 근거가 된 주요 자료:

- pi 공식 문서: https://pi.dev/docs/latest, `$HOME/pi-workspace/pi/packages/coding-agent/docs/{extensions,compaction}.md`
- Claude Code 분석 보고서: `$HOME/pi-workspace/research/claude-code-analysis/FINAL-REPORT.md` (강점 12·약점 19)
- 의미론적 검색 비교: milvus.io 블로그(40% 토큰 절감), Boris Cherny HN 발언, Aider Repo Map(2023-10-22), Cursor Codebase Indexing
- Compaction 분석: arxiv.org/html/2603.20847 (38 Compaction Errors), anthropic.com/engineering/april-23-postmortem, okhlopkov.com
- MCP 서버: oraios/serena, zilliztech/claude-context, CodeGraphContext, tavily-mcp, @upstash/context7-mcp
- pi 패키지: pi-mcp-adapter, context-mode, pi-subagents, @plannotator/pi-extension, pi-superpowers-support, pi-crew, mjakl/pi-subagent
