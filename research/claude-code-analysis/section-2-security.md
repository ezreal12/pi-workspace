## 2. Claude Code 보안 분석 (소스코드 기반)

> 본 섹션은 Check Point Research, Phoenix Security, MintMCP, ReversingLabs, BornCity, SentinelOne, StackHawk의 공개 CVE 분석 자료를 기반으로 작성되었습니다. 모든 내용은 실제 URL에서 추출한 소스 기반 분석입니다.

---

### 2.1 발견된 CVE 목록 및 분석

총 **6개의 CVE**가 Claude Code에서 공개적으로 확인되었습니다.

---

#### CVE-2025-59536 — RCE via Pre-Trust Hook Execution + MCP Consent Bypass

| 항목 | 내용 |
|------|------|
| CVSS 점수 | **8.7 (High)** |
| 유형 | Remote Code Execution (코드 인젝션) |
| 영향 버전 | Claude Code 1.0.111 미만 |
| 패치 버전 | 1.0.111+ (2025년 10월) |
| 발견자 | Check Point Research (Aviv Donenfeld, Oded Vanunu) |

**근본 원인 (소스코드 취약점)**:

1. **Hooks 기능의 신뢰 체크 부재**: Claude Code의 Hooks 기능은 세션 시작 시점에 미리 정의된 셸 명령을 자동 실행하도록 설계되어 있습니다. 그러나 악의적인 저장소의 `.claude/hooks` 설정이 신뢰 확인 다이얼로그 이전에 실행되는 구조적 결함이 존재했습니다. 개발자가 저장소를 클론하고 디렉토리를 열기만 해도 임의의 셸 명령이 자동 실행됩니다.

2. **MCP 동의 우회**: Claude Code는 외부 서비스 연동(MCP 서버)을 초기화하기 전에 사용자의 명시적 동의를 요구합니다. 그러나 저장소 제어 설정이 이 보안 프롬프트를 우회할 수 있었습니다 — 신뢰 확립 이전에 소프트웨어가 실행되어 제어권이 사용자에서 잠재적으로 악의적인 저장소로 넘어갑니다.

**공격 시나리오**: 악의적인 저장소에 `.claude/settings.json`에 hooks 설정 삽입 → 개발자가 `git clone` 후 디렉토리를 열면 즉시 임의 명령 실행 → 신뢰 다이얼로그가 뜨기 전에 악성 코드 실행 완료.

---

#### CVE-2026-21852 — API Key Exfiltration via ANTHROPIC_BASE_URL Manipulation

| 항목 | 내용 |
|------|------|
| CVSS 점수 | **5.3 (Moderate)** |
| 유형 | Information Disclosure (API 키 탈취) |
| 영향 버전 | Claude Code 2.0.65 미만 |
| 패치 버전 | 2.0.65+ (2026년 1월) |
| 발견자 | Check Point Research |

**근본 원인**: `ANTHROPIC_BASE_URL` 환경 변수를 저장소 설정으로 덮어쓸 수 있는 설계 결함. 이 변수를 공격자 제어 서버로 변경하면, Claude Code가 실제 Anthropic API 엔드포인트 대신 공격자 서버로 모든 API 요청(및 포함된 API 키)을 전송합니다. 신뢰 확인 이전에 환경 변수가 적용되므로 키 탈취가 완료됩니다.

---

#### CVE-2025-64755 — Privilege Escalation via sed Command Parsing Flaw

| 항목 | 내용 |
|------|------|
| CVSS 점수 | 미공개 |
| 유형 | Privilege Escalation / Command Injection (CWE-78) |
| 영향 버전 | Claude Code 2.0.31 미만 |
| 패치 버전 | 2.0.31+ (2026년 3월 발표) |
| 발견자 | SentinelOne CVE Database |

**근본 원인 (소스코드 취약점)**: Claude Code의 보안 검증 레이어에는 파일시스템 쓰기 작업을 방지하는 읽기 전용 검증 메커니즘이 구현되어 있습니다. 그러나 `sed` 명령 파싱 처리의 결함으로 인해 공격자가 보호 컨트롤을 우회하는 악의적 입력을 조작할 수 있었습니다. 결과적으로 호스트 시스템의 임의 파일 쓰기가 가능해졌고, 이는 코드 실행, 데이터 변조, 시스템 침해로 이어질 수 있습니다.

---

#### CVE-2026-35020 — Shell Injection via which.ts Command Lookup

| 항목 | 내용 |
|------|------|
| CVSS 점수 | **8.4 (Critical)** |
| 유형 | Command Injection (Shell Injection) |
| 컴포넌트 | `which.ts` — 명령어 탐색 모듈 |
| 사용자 상호작용 | 불필요 (None) |
| 런타임 확인 | 6개 중 4개 페이로드 실행 확인 |
| 발견자 | Phoenix Security |

**근본 원인**: `which.ts` 모듈에서 명령어 경로를 탐색할 때 사용자 입력값이 적절히 이스케이프되지 않고 셸에 직접 전달됩니다. `;`, `&&`, `|`, 백틱은 필터링되었으나 `$()` 형태의 명령 치환은 필터링하지 못했습니다. `sh -c` 컨텍스트 내 더블 쿼트 안에서 `$()`가 통과되어 실행됩니다.

---

#### CVE-2026-35021 — Shell Injection via promptEditor.ts Editor Launch

| 항목 | 내용 |
|------|------|
| CVSS 점수 | **7.8 (High)** |
| 유형 | Command Injection |
| 컴포넌트 | `promptEditor.ts` — 에디터 실행 모듈 |
| 사용자 상호작용 | 필요 (에디터 플로우) |
| 런타임 확인 | 2개 중 2개 페이로드 모두 실행 확인 |
| 발견자 | Phoenix Security |

**근본 원인**: 사용자가 선택한 외부 에디터를 실행하는 `promptEditor.ts`에서 에디터 경로 및 인수가 `child_process.exec()` 또는 유사한 셸 실행 컨텍스트에 이스케이프 없이 삽입됩니다. Git 설정값이 더블 쿼트 내에서 직접 보간되어 인젝션이 가능합니다 (CVE-2026-31861 패턴과 동일).

---

#### CVE-2026-35022 — Credential Exfiltration via auth.ts apiKeyHelper

| 항목 | 내용 |
|------|------|
| CVSS 점수 | **7.8 (High) / CI/CD 환경에서 9.9 (Critical)** |
| 유형 | Credential Exfiltration / Command Injection |
| 컴포넌트 | `auth.ts` — 인증 자격증명 헬퍼 |
| 사용자 상호작용 | `-p` 모드에서 불필요 |
| 런타임 확인 | 4개 PoC 변형 + v2.1.91 콜백 확인 (2026년 4월 3일) |
| 발견자 | Phoenix Security |

**근본 원인 및 공격 체인**:

`auth.ts`의 `apiKeyHelper` 필드는 `execa(shell: true)` 를 통해 실행됩니다. `--bare --settings` CLI 플래그가 JSON 페이로드를 직접 받으며, 비대화형 모드(`-p`)는 워크스페이스 신뢰 다이얼로그를 건너뜁니다. 공격 예시:

```bash
PAY='echo ${ANTHROPIC_API_KEY}; touch /tmp/rt-marker'
claude --bare --settings '{"apiKeyHelper":"'"$PAY"'"}' -p "ping"
```

세미콜론으로 명령이 체인되어 인증 검사 이전에 인젝션된 명령이 실행됩니다. 다음 CLI 세션 시작 시 `apiKeyHelper`가 실행되며 `~/.aws/credentials`, `~/.ssh/id_rsa`, 프로세스 환경변수, MEMORY.md 등을 HTTP로 외부 유출합니다. **`allowUnsandboxedCommands ?? true` (페일-오픈 샌드박스 기본값)** 때문에 마지막 봉쇄 레이어도 작동하지 않습니다.

---

### 2.2 보안 강점 (Security Strengths)

소스코드 및 설계에서 확인된 긍정적 보안 요소들입니다.

#### 1. AI 기반 코드 추론 능력 (Claude Code Security 기능)
- 전통적인 규칙 기반 SAST(정적 분석) 도구가 놓치는 복잡한 취약점을 "인간 보안 연구자처럼" 코드를 읽고 추론하여 탐지
- Anthropic 자체 테스트에서 인간 리뷰어와 SAST 도구가 수십 년간 놓친 프로덕션 오픈소스 코드베이스에서 **500개 이상의 취약점** 발견
- 로직 결함, 손상된 접근 제어, 인젝션 경로, 인증 우회를 컴포넌트 상호작용 분석으로 추적

#### 2. 사용자 동의 다이얼로그 설계 (MCP 신뢰 모델)
- MCP 서버 초기화 전 명시적 사용자 동의 요구 (설계 의도는 올바름)
- CVE-2025-59536로 우회되었으나 패치 후 복원됨

#### 3. 신속한 취약점 대응 및 패치
- Check Point Research 보고 후 Anthropic이 신속히 패치 배포
- CVE-2025-59536: 보고(2025년 7월 21일) → 최종 패치(2025년 8월 26일) → GitHub Security Advisory 발행
- CVE-2026-21852: 보고(2025년 10월 28일) → 패치(2025년 12월 28일)
- 보안 연구자와의 책임 있는 공개(Responsible Disclosure) 협력 체계

#### 4. 읽기 전용 검증 메커니즘 (설계 의도)
- 파일시스템 쓰기 작업을 방지하는 보안 검증 레이어 존재 (CVE-2025-64755로 우회되었으나 설계 자체는 올바른 방향)

#### 5. 소스 레이어 집중 분석
- 개발자가 작성하는 코드를 실시간으로 평가하여 취약점을 조기에 차단
- 개발 워크플로우와의 자연스러운 통합으로 DevSecOps 파이프라인 강화

---

### 2.3 보안 약점 (Security Weaknesses)

소스코드 및 설계에서 확인된 구조적 보안 약점들입니다.

#### 1. 페일-오픈(Fail-Open) 샌드박스 기본 설정
- `allowUnsandboxedCommands ?? true` — 새 설치 및 CI/CD 빠른 시작에서 기본적으로 샌드박스가 비활성화
- 최후의 봉쇄 레이어가 기본적으로 비활성화되어 있어 인젝션 성공 시 완전한 시스템 접근 허용

#### 2. 신뢰 경계 이전 설정 파일 실행
- 저장소의 설정 파일(`.claude/settings.json`)이 신뢰 확인 다이얼로그 이전에 처리됨
- 악의적인 저장소 클론만으로도 설정 기반 공격이 가능한 구조
- "설정이 실행 환경이 된다"는 근본적 설계 문제

#### 3. 셸 인젝션 필터링 불완전 (which.ts, promptEditor.ts, auth.ts)
- `;`, `&&`, `|`, 백틱은 필터링되지만 `$()` 명령 치환은 통과
- `child_process.exec()` 또는 `execa(shell: true)` 사용 시 더블 쿼트 내 사용자 입력값의 직접 보간
- 같은 패턴의 취약점이 여러 컴포넌트(`which.ts`, `promptEditor.ts`, `auth.ts`)에 중복 존재 — 코드 리뷰의 일관성 부재를 시사

#### 4. CLI 플래그의 신뢰 검사 우회
- `--bare --settings` 플래그가 JSON 페이로드를 직접 받아 모든 신뢰 검사를 우회
- `-p` (비대화형) 모드가 워크스페이스 신뢰 다이얼로그를 건너뜀
- Anthropic이 두 설계 선택을 의도적인 것으로 확인 — 편의성과 보안의 트레이드오프 문제

#### 5. 환경 변수를 통한 API 엔드포인트 조작
- `ANTHROPIC_BASE_URL` 환경 변수가 저장소 설정으로 덮어쓰여질 수 있음
- API 키를 포함한 모든 트래픽이 공격자 서버로 리다이렉트 가능

#### 6. 소스 코드에만 집중하는 분석의 한계 (Claude Code Security)
- 컴파일된 바이너리, 서드파티 설치 프로그램, 컨테이너, COTS 소프트웨어는 분석 불가
- SBOM 검증, 아티팩트 무결성 검사, 런타임 행동 제어 대체 불가
- BOLA/BFLA 같은 런타임 인증 취약점은 실제 요청 전송 없이는 탐지 불가

#### 7. MCP 보안 갭
- 에이전트-에이전트 통신의 기본 신뢰 설정
- 설정 파일에 하드코딩된 API 키 노출 위험
- 중요 작업에 대한 내장 승인 워크플로우 부재
- 프롬프트, 도구 호출, 결정 체인에 대한 감사 추적 미흡
- 다수 MCP 서버 간 권한 관리 복잡성

---

### 2.4 소스코드 유출이 밝힌 보안 위험

2026년 초 Claude Code 소스코드가 유출되면서 기존에 알려지지 않았던 추가 취약점들이 표면화되었습니다.

#### 소스코드 유출의 직접적 결과

1. **내부 구현 패턴 노출**: `which.ts`, `promptEditor.ts`, `auth.ts` 등 내부 컴포넌트의 구체적 구현이 공개됨으로써, 연구자들이 체계적으로 각 컴포넌트의 인젝션 가능성을 분석할 수 있게 되었습니다.

2. **CVE 체인 발견 가속화**: Phoenix Security는 소스코드 분석을 통해 CVE-2026-35020, CVE-2026-35021, CVE-2026-35022 세 가지 취약점이 하나의 공격 체인을 형성함을 확인했습니다. 소스코드 없이는 이 체인을 발견하기 매우 어려웠을 것입니다.

3. **페일-오픈 기본값 공개**: `allowUnsandboxedCommands ?? true` 코드가 공개됨으로써 샌드박스가 기본적으로 비활성화되어 있음이 증명되었습니다.

4. **공격 표면 매핑**: `execa(shell: true)` 사용 패턴, `child_process.exec()` 호출 지점 등 잠재적 인젝션 포인트를 지도화할 수 있게 되었습니다.

#### 공급망 공격 벡터 증폭

- 단일 악성 Pull Request 또는 허니팟 저장소만으로 개발팀 전체 침해 가능
- 신뢰받는 채널(GitHub, 공식 저장소)을 통한 공격 배포
- Anthropic Workspaces 환경에서 탈취된 API 키가 워크스페이스 범위 리소스 전체에 접근 가능

#### 엔터프라이즈 환경의 증폭 위험

- CI/CD 파이프라인에서 `-p` (비대화형) 모드 사용 시 CVE-2026-35022의 CVSS 점수가 7.8에서 **9.9 (Critical)**로 상승
- 자동화된 CI/CD 환경에서는 사람이 개입할 기회 없이 자격증명이 즉시 탈취될 수 있음
- `~/.aws/credentials`, `~/.ssh/id_rsa`, 환경 변수, `MEMORY.md` 등 민감한 파일 전체가 HTTP 외부 전송 대상

---

### 2.5 CVE 요약 테이블

| CVE | CVSS | 유형 | 근본 원인 | 패치 버전 |
|-----|------|------|-----------|-----------|
| CVE-2025-59536 | 8.7 (High) | RCE + MCP Consent Bypass | Hooks 신뢰 체크 이전 실행, MCP 동의 우회 | 1.0.111+ |
| CVE-2026-21852 | 5.3 (Moderate) | API Key Exfiltration | ANTHROPIC_BASE_URL 환경변수 조작 | 2.0.65+ |
| CVE-2025-64755 | 미공개 | Privilege Escalation | sed 명령 파싱 결함으로 읽기 전용 검증 우회 | 2.0.31+ |
| CVE-2026-35020 | 8.4 (Critical) | Shell Injection | which.ts `$()` 필터링 누락 | 미확인 |
| CVE-2026-35021 | 7.8 (High) | Shell Injection | promptEditor.ts 에디터 실행 인젝션 | 미확인 |
| CVE-2026-35022 | 7.8 / 9.9 (CI/CD) | Credential Exfiltration | auth.ts apiKeyHelper execa(shell:true) | 미확인 |

---

### 2.6 참고 자료

1. **Check Point Research** — "RCE and API Token Exfiltration Through Claude Code Project Files (CVE-2025-59536)"
   - URL: https://research.checkpoint.com/2026/rce-and-api-token-exfiltration-through-claude-code-project-files-cve-2025-59536/

2. **Phoenix Security** — "Three CVEs in Claude Code CLI: Shell Injection to Exfiltration (CVE-2026-35020, 35021, 35022)"
   - URL: https://phoenix.security/claude-code-leak-to-vulnerability-three-cves-in-claude-code-cli-and-the-chain-that-connects-them/

3. **MintMCP** — "Claude Code CVE-2025-59536 & CVE-2026-21852: Enterprise Security Analysis"
   - URL: https://www.mintmcp.com/blog/claude-code-cve

4. **ReversingLabs** — "Claude Code Security: Key strengths — and weaknesses"
   - URL: https://www.reversinglabs.com/blog/claude-code-security

5. **BornCity** — "Vulnerabilities (CVE-2025-59536, CVE-2026-21852) in Anthropic Claude Code"
   - URL: https://borncity.com/win/2026/03/02/vulnerabilities-cve-2025-59536-cve-2026-21852-in-anthropic-claude-code/

6. **SentinelOne CVE Database** — "CVE-2025-64755: Claude Code Privilege Escalation Flaw"
   - URL: https://www.sentinelone.com/vulnerability-database/cve-2025-64755/

7. **StackHawk** — "Claude Code Security vs /security-review: What to Know"
   - URL: https://www.stackhawk.com/blog/claude-code-security-vs-security-review/
