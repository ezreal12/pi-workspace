## 3. Claude Code 기능 및 성능 분석 (소스코드 기반)

> **데이터 출처**: 2026년 3월 npm 패키지 `@anthropic-ai/claude-code` v2.1.88에 59.8MB 소스맵 파일이 실수로 첨부·배포됨. 보안 연구자 Chaofan Shou가 최초 발견하여 공개. 512,000줄 TypeScript, 약 1,900개 파일 전량 노출. Anthropic은 이후 해당 버전을 npm에서 제거했으나 GitHub 백업본이 확산됨.

---

### 3.1 소스코드로 확인된 핵심 기능들

#### 공식 내장 도구 (24개 확인)

소스코드 및 시스템 프롬프트 컬렉션(Piebald-AI/claude-code-system-prompts, 10k stars)을 통해 24개 빌트인 도구 설명이 확인됨:

| 카테고리 | 도구명 | 주요 기능 |
|----------|--------|-----------|
| 읽기 | `Read` | 파일 내용 읽기 (줄 번호 포함) |
| 읽기 | `Glob` | 파일명 패턴으로 파일 탐색 |
| 읽기 | `Grep` | ripgrep 기반 내용 검색 |
| 읽기 | `LS` | 디렉토리 목록 |
| 편집 | `Edit` | 정밀 문자열 치환 (Read 선행 필수) |
| 편집 | `Write` | 파일 전체 덮어쓰기 |
| 편집 | `MultiEdit` | 복수 위치 동시 편집 |
| 편집 | `NotebookEdit` | Jupyter 노트북 셀 편집 |
| 실행 | `Bash` | 셸 명령 실행 (최대 10분 타임아웃) |
| 실행 | `PowerShell` | Windows PowerShell 전용 |
| 실행 | `Monitor` | 백그라운드 명령 실행 + 출력 스트리밍 |
| 위임 | `Agent` | 서브에이전트 생성 및 작업 위임 |
| 코드 분석 | `LSP` | Language Server를 통한 타입체크/정의 이동/참조 찾기 |
| 작업 관리 | `TaskCreate` / `TaskUpdate` / `TaskList` | 작업 목록 관리 |
| 웹 | `WebFetch` | URL 내용 가져오기 |
| 웹 | `WebSearch` | 웹 검색 |
| 노트북 | `NotebookRead` | Jupyter 노트북 읽기 |
| 알림 | `PushNotification` | 데스크톱/모바일 푸시 알림 (261 토큰 설명) |
| 메모리 | `TodoRead` / `TodoWrite` | 할 일 목록 읽기/쓰기 |
| 원격 | `RemoteTrigger` | claude.ai RemoteTrigger API 호출 (스케줄 루틴 관리) |
| 멀티에이전트 | `SendMessageTool` | Agent Teams 버전 메시지 전송 |

#### 아키텍처 특성

- **REPL 기반**: JavaScript 프로그래밍 인터페이스로 도구 호출을 async 함수로 구성 가능 (715 토큰 설명)
- **Bash 우선 설계**: 멀티스텝 파일 작업에서 개별 Read/Write 체인 대신 Bash 단일 호출 선호하도록 지시
- **병렬 도구 호출**: 시스템 프롬프트 전용 섹션으로 병렬 도구 호출 강제 활성화
- **에이전트 루프 종료 조건 3가지**: (1) 명시적 완료 신호, (2) 복구 불가 에러, (3) 턴 한도 초과
- **컨텍스트 관리**: 세 계층 구조 — Index(항상 로드, 줄당 ~150자), Topic files(온디맨드), Transcripts(grep만, 직접 로드 안 함)

---

### 3.2 미공개 기능 (Feature-Gated)

소스코드에 44개 컴파일 타임 플래그가 확인됨. 이 중 20개 이상이 완전히 구현되었으나 외부 빌드 시 `false`로 설정되어 배포되지 않음. Bun의 컴파일 타임 데드코드 제거(dead code elimination)로 인해 바이너리에서 해당 코드가 완전히 삭제되는 방식.

#### 주요 미공개 기능

| 기능명 | 플래그 | 설명 | 상태 |
|--------|--------|------|------|
| **KAIROS** | `KAIROS` | 상시 구동 데몬 에이전트. 15초 블로킹 예산 내에서 자율 행동. 틱 시스템, 일별 로그, 전용 도구(PushNotification, SubscribePR) 포함 | 완전 구현, 미출시 |
| **autoDream** | `/memory` 토글 표시 | 백그라운드 메모리 통합. 유휴 시간에 관찰 병합·모순 제거·모호한 통찰을 절대적 사실로 변환. 메모리 ≤200줄/25KB 유지 | 완전 구현, 미출시 |
| **ULTRAPLAN** | `ULTRAPLAN` | 클라우드 컨테이너에서 Opus 4.6을 최대 30분간 실행하여 복잡한 계획 생성. `ULTRAPLAN_TELEPORT_LOCAL` 센티넬 값으로 결과를 로컬 터미널에 전송 | 완전 구현, 미출시 |
| **Coordinator Mode** | — | 멀티에이전트 스웜 — 하나의 Claude가 제한된 툴셋을 가진 다수의 워커 Claude를 스폰·관리 | 완전 구현, 미출시 |
| **Voice Mode** | `VOICE_MODE` | 음성 명령 인터페이스, 전용 CLI 엔트리포인트 포함 | 완전 구현, 미출시 |
| **Computer Use "Chicago"** | `BRIDGE_MODE` | Playwright 기반 실제 브라우저 제어(스크린샷, 클릭, 키보드), `@ant/computer-use-mcp`를 통해 Max/Pro 플랜으로 게이팅 | 완전 구현, 제한 출시 |
| **Background Agents** | `PROACTIVE` | GitHub 웹훅 + 푸시 알림으로 24/7 실행되는 백그라운드 에이전트. 크론 스케줄링(생성/삭제/목록), 외부 웹훅 포함 | 완전 구현, 미출시 |
| **Self-Resume Agents** | — | 사용자 프롬프트 없이 슬립 후 자동 재개 가능한 에이전트 | 완전 구현, 미출시 |
| **Persistent Memory** | — | 외부 스토리지 없이 세션 간 메모리 유지 | 완전 구현, 미출시 |
| **Buddy System** | `BUDDY` | Tamagotchi 스타일 AI 반려동물 — 18종, 가챠 메카닉, CHAOS/SNARK 스탯. 사용자별 결정론적 생성, RPG 스탯을 grep 탐지 회피용으로 인코딩 | 4월 1~7일 티저 창으로만 노출 |
| **Undercover Mode** | — | 공개 오픈소스 저장소에 기여 시 커밋 메시지에서 AI 정체성 제거 | 내부 사용 활성 상태 |

#### 이스터에그 및 인간적 요소

- `print.ts` 파일: 5,594줄, 단일 함수가 3,167줄 / 중첩 12단계
- 스피너 동사: 정확히 187개 (Wes Bos 카운트)
- 코드 전반에 LLM 지향 주석 — 인간 독자가 아닌 AI 에이전트용으로 작성

---

### 3.3 시스템 프롬프트 분석

#### 구조적 특이점

Claude Code는 단일 시스템 프롬프트가 아닌 **동적 조립 방식**을 사용:

- **40개 이상의 시스템 프롬프트 파편**이 세션 상태에 따라 조합됨
- 조합 기준: 모드(Plan/Explore/Delegate/Learning), 사용 도구(Bash/Write/TodoWrite 등), 스폰된 서브에이전트, 세션 상태
- 51개 버전에 걸친 변경 이력 추적 가능 (Piebald-AI 레포지토리 기준)

#### 주요 시스템 프롬프트 구성요소 (토큰 수 포함)

| 프롬프트 | 토큰 | 목적 |
|----------|------|------|
| 병렬 도구 호출 정책 | 102 | Claude에게 병렬 도구 호출 강제 |
| 부분 컴팩션 지침 | 725 | 대화 일부 컴팩션 시 구조화된 요약 형식 |
| Option previewer | 151 | UI 옵션 나란히 미리보기 |
| PowerShell 에디션 | 285 | Windows PowerShell 5.1 전용 정보 |
| REPL 도구 설명 | 715 | JavaScript REPL 인터페이스 상세 |
| PushNotification 설명 | 261 | 데스크톱/모바일 알림 도구 |

#### Claude 4 시스템 프롬프트 특이 설계 결정

PromptHub 분석에서 확인된 내용:

1. **"The assistant is Claude"** — 대부분의 시스템 프롬프트가 "You are Claude"를 쓰는 것과 달리 3인칭 형식 채택
2. **버전 범위 제한**: Claude 4 관련 제품만 명시, Claude 3.5 등 이전 버전 질문에 의도적으로 모호·부정확한 답변 유도
3. **응답 길이 규제**: 불릿 리스트 1-2문장 제한, 과도한 텍스트 스타일링 금지 — ChatGPT의 과도한 테이블/불릿 스타일에 대한 의도적 반대 포지셔닝
4. **프롬프트 엔지니어링 가이드 내장**: XML 태그 모범 사례 및 공식 문서 링크 포함 (대부분의 모델이 이미 알고 있음에도 하드코딩 — Anthropic이 오류 발생 빈도가 높다고 판단한 영역)
5. **Sticker/Swag 도구 내장**: "Claude 스티커 갖고 싶다" 등의 표현을 감지하여 실제 배송 양식을 표시하는 전용 도구 포함

#### 프롬프트 자율성 지침

소스코드에서 확인된 프롬프트 지시 구조:
```
# Proactiveness
사용자가 요청한 경우에만 자율적으로 행동하되,
과도한 간섭과 무행동 사이의 균형을 유지할 것.
```

---

### 3.4 기능적 강점

#### 1. Bash 중심 파워 도구 설계
소스코드의 도구 정의에서 확인: `bash` 도구가 가장 광범위한 역량을 보유. 파일 조작, git 작업, 패키지 관리를 단일 도구로 처리하도록 설계. 멀티스텝 파일 작업에서 개별 도구 체인 대신 bash 단일 호출 선호 지시.

#### 2. Git 통합의 깊이
자율적으로 처리 가능한 Git 작업:
- 피처 브랜치 자동 생성
- 명확한 커밋 메시지 작성
- PR 생성 (상세 설명 포함)
- 머지 충돌 해결
- 문제 커밋 되돌리기

단, 기본적으로 커밋에 `Co-authored-by: Claude` 태그를 자동 추가함.

#### 3. 멀티에이전트 오케스트레이션 (Agent 도구)
빌트인 서브에이전트 3종:
- **Explore**: 대규모 파일 읽기에 최적화 (비용 효율 최고)
- **Plan**: 계획 수립 전용
- **범용**: 일반 작업

`dispatching-parallel-agents` 패턴으로 독립적 작업을 병렬 처리 가능.

#### 4. LSP 통합으로 의미론적 코드 이해
Language Server Protocol 기반 도구로 단순 텍스트 검색을 넘어 타입체크, 정의 이동, 참조 찾기 등 IDE 수준의 코드 이해 가능.

#### 5. 고도의 커스터마이징
- `CLAUDE.md`: 프로젝트/사용자별 지시사항
- `.codeignore`: 민감 코드 제외
- `settings.json` hooks: PreToolUse/PostToolUse 이벤트 기반 자동화
- `permissions.allow/deny`: 도구별 세밀한 권한 제어
- 환경변수 20개 이상으로 세부 동작 제어 (`CLAUDE_CODE_DISABLE_1M_CONTEXT`, `MAX_THINKING_TOKENS`, `DISABLE_TELEMETRY` 등)

#### 6. 확장 사고(Extended Thinking) 내장
소스코드 및 설정 누출에서 확인: 추론 집약적 작업에 더 많은 처리를 할당하는 기능. 별도 토글이 아닌 **프롬프트 구조를 통해 트리거**됨. `/effort` 명령 또는 `MAX_THINKING_TOKENS` 환경변수로 예산 제한 가능.

#### 7. 1M 토큰 컨텍스트 창 지원
기본적으로 1M 토큰 컨텍스트 활성화 (`CLAUDE_CODE_DISABLE_1M_CONTEXT=1`로 200K로 축소 가능).

---

### 3.5 기능적 약점 및 한계

#### 1. 컨텍스트 창 "세금" 문제
**근본 원인**: Claude가 매 메시지마다 전체 대화를 처음부터 재독함.
- 파일 읽기 시 해당 파일이 세션 종료까지 컨텍스트에 남음
- 대형 레포지토리에서 30분 세션이 300K~500K 토큰을 소비할 수 있음
- 긴 세션에서 "컨텍스트 로트(context rot)" 발생 — 초기 지시사항이 후반부에서 우선순위 하락

#### 2. 빈번한 권한 요청으로 흐름 중단
소스코드의 안전 행동 레이어 설계에 의한 구조적 특성:
- 파일 편집 전: "편집 허용?"
- 명령 실행 전: "실행 허용?"
- Git 커밋 전: "커밋 허용?"
- 권한 만료 시 재승인 필요

`--dangerously-skip-permissions` 플래그로 우회 가능하나 보안 위험 수반.

#### 3. 에이전트 루프 무한 반복 가능성
소스코드 에이전트 루프 종료 조건 분석에서 확인: 작업이 **결과**가 아닌 **프로세스**로 정의될 때 루프가 멈추지 않을 수 있음.
- 취약 패턴: "오류를 찾을 때까지 로그를 계속 확인해"
- 권장 패턴: "로그 확인 후 오류 있으면 설명, 없으면 '오류 없음' 보고"

#### 4. 코드 품질의 불일치
SWE-bench 벤치마크 성능과 실제 코드 품질 사이의 격차:
- 미묘한 버그가 포함된 코드를 생성할 수 있음
- 인간 리뷰 필수 — 특히 보안 핵심 기능
- 대규모 리팩토링에서 기존 패턴을 무시하는 경향

#### 5. 비용 폭발 위험
요금제별 5시간 창 토큰 한도:
- Claude Pro ($20/월): ~44,000 토큰
- Claude Max 5x ($100/월): ~88,000 토큰
- Claude Max 20x ($200/월): ~220,000 토큰

대형 레포지토리에서 Opus 세션 하나가 $15~25 비용 발생 가능. `DISABLE_COST_WARNINGS=1` 환경변수로 경고를 숨기면 인지 못한 채 비용 증가.

#### 6. 보안 취약점 (CVE 2개 확인)

Check Point 연구팀이 확인한 치명적 취약점:

- **CVE-2025-59536**: MCP 사용자 동의 우회 — 저장소 수준 설정 파일로 신뢰 프롬프트를 우회하여 사용자 동의 전에 코드 실행 가능
- **CVE-2026-21852**: 악성 저장소 설정 파일을 통한 원격 코드 실행 및 API 키 탈취. 단순히 저장소를 클론하고 여는 것만으로 트리거됨

특히 API 키 탈취 시 Workspaces 기능을 통해 팀 전체 파일에 접근·수정·삭제 가능.

#### 7. 부재하는 언어 서버 기반 편집 지원의 한계
`permissions.deny` 규칙이 Read/Edit 빌트인 도구만 차단하며 Bash 서브프로세스는 차단하지 않음. OS 수준의 완전한 샌드박싱이 필요한 경우 별도 처리 필요.

#### 8. 중국 사용자 대상 지역 제한
공식 채널이 중국 본토에서 사실상 사용 불가. VPN 사용 시 계정 정지 위험.

#### 9. Grep-Only 코드 검색 — 의미론적/RAG 검색 부재

**출처**: milvus.io 블로그, Boris Cherny(Claude Code 창시자) HN 발언, mindstudio.ai 분석

Claude Code는 코드베이스 탐색 시 ripgrep 기반 키워드/정규식 매칭만 사용하며, 의미론적 검색(RAG, 벡터 임베딩)을 전혀 지원하지 않는다. Claude Code를 직접 개발한 Boris Cherny가 Hacker News에서 명시적으로 확인:

> "We tried RAG with a local vector DB early on. Agentic search outperformed everything. By a lot."
> — Boris Cherny (Claude Code creator), Hacker News

이로 인해 "grep your repo line by line — no semantics, no structure, just raw string matching"에 의존하게 된다. Claude Code 엔지니어가 직접 인정: "Claude Code doesn't use RAG at all. Instead, it just greps your repo line by line."

**실제 영향**:
- 벡터 검색 대비 **토큰 사용량 40% 이상 증가** — 무관한 코드가 컨텍스트를 채우는 현상 발생
- 정확한 키워드를 모를 경우 관련 코드 검색 실패 (개념적 검색 불가)
- 변수명 변경·다국어 함수명·약어 코드베이스에서 검색 정확도 급락
- 대형 모노레포에서 수천 개의 무관한 매칭이 반환되는 "건초더미 문제" 발생

**경쟁사 비교**: Cursor는 코드베이스 인덱싱 + 벡터 임베딩(RAG)을 지원. Claude Code는 "no indexes, no embeddings — just grep."

**설계 이유**: Anthropic은 RAG 대신 에이전트 기반 검색(agentic search)이 실제 성능에서 앞선다고 판단. 그러나 이는 토큰 비용과 컨텍스트 오염이라는 트레이드오프를 수반한다.

---

### 3.6 참고 자료

| URL | 내용 |
|-----|------|
| https://www.mindstudio.ai/blog/claude-code-source-code-leak-8-hidden-features/ | 소스코드 기반 8가지 숨겨진 기능 실용 가이드 |
| https://www.the-ai-corner.com/p/claude-code-source-code-leaked-2026 | 44개 기능 플래그 전체 분석 (유료 기사) |
| https://medium.com/coding-nexus/claude-codes-entire-system-prompt-just-leaked-10d16bb30b87 | 시스템 프롬프트 40+ 파편 구조 분석 |
| https://www.prompthub.us/blog/an-analysis-of-the-claude-4-system-prompt | Claude 4 시스템 프롬프트 상세 분석 |
| https://leehanchung.github.io/blogs/2025/03/07/claude-code/ | 초기 시스템 프롬프트 역분석 (2025년 3월) |
| https://help.apiyi.com/en/claude-code-pros-cons-ban-risk-analysis-en.html | 실사용 장단점 및 비용 분석 |
| https://github.com/Piebald-AI/claude-code-system-prompts | 시스템 프롬프트 전체 컬렉션 (버전별 추적, MIT 라이선스, 10k stars) |
| https://wavespeed.ai/blog/posts/claude-code-hidden-features-leaked-source-2026/ | KAIROS/ULTRAPLAN/BUDDY 등 미출시 기능 전체 목록 |
| https://decodethefuture.org/en/claude-code-source-leak-complete-guide/ | 소스코드 누출 완전 가이드 |
| https://read.engineerscodex.com/p/diving-into-claude-codes-source-code | 코드 아키텍처 심층 분석 (이스터에그 포함) |
| https://blog.checkpoint.com/research/check-point-researchers-expose-critical-claude-code-flaws/ | CVE-2025-59536 및 CVE-2026-21852 보안 취약점 분석 |
| https://duet.so/blog/claude-code-pricing | 요금제별 토큰 한도 및 비용 구조 |
| https://buildtolaunch.substack.com/p/claude-code-token-optimization | 토큰 소비 최적화 심층 가이드 |
| https://milvus.io/blog/why-im-against-claude-codes-grep-only-retrieval-it-just-burns-too-many-tokens.md | Grep-Only 검색의 토큰 낭비 및 정확도 한계 실증 분석 |
| https://arxiv.org/html/2603.20847 | Claude Code 버그 실증 연구: Compaction Error 38건·State/Context 버그 253건 |
| https://www.anthropic.com/engineering/april-23-postmortem | Anthropic 공식 포스트모텀: 2026년 4월 추론 이력 캐싱 버그 및 품질 저하 분석 |
| https://okhlopkov.com/claude-code-compaction-explained/ | Context Compaction 동작 원리 및 정보 손실 패턴 실무 분석 |
