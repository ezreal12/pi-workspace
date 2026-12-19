# Claude Code 소스코드 기반 분석 - URL 인덱스

> 수집일: 2026-05-09  
> 목적: Claude Code 소스코드 유출(2026-03-31) 이후 소스코드 기반 장단점 분석 자료 수집

---

## 카테고리 1: 아키텍처 및 설계 분석

| # | 제목 | URL | 핵심 내용 |
|---|------|-----|---------|
| 1 | Dive into Claude Code (학술 논문, arXiv) | https://arxiv.org/html/2604.14228v1 | 5가지 철학·13가지 설계 원칙 도출, 소스코드 체계적 분석 |
| 2 | Diving into Claude Code's Source Code Leak (Engineer's Codex) | https://read.engineerscodex.com/p/diving-into-claude-codes-source-code | 메모리 시스템·프롬프트 캐시 경계·Anti-distillation 분석 |
| 3 | Claude Code Architecture Analysis (Bits, Bytes and Neural Networks) | https://bits-bytes-nn.github.io/insights/agentic-ai/2026/03/31/claude-code-architecture-analysis.html | QueryEngine·StreamingToolExecutor·permission 3-layer 분석 |
| 4 | How Claude Code Builds a System Prompt | https://www.dbreunig.com/2026/04/04/how-claude-code-builds-a-system-prompt.html | 시스템 프롬프트 동적 조립 과정 상세 분석 |
| 5 | Anthropic's Claude Code npm Package (Cloud Herder) | https://www.cloudherder.nz/posts/anthropic-claude-code-npm-package | 1,900개 TS파일·512K 라인 규모, 핵심 아키텍처 |
| 6 | Claude Code Source Leak 2026: The Complete Guide | https://decodethefuture.org/en/claude-code-source-leak-complete-guide/ | KAIROS·autoDream·ULTRAPLAN 등 feature-gated 기능 |
| 7 | Claude Code Ultimate Guide: Architecture | https://github.com/FlorianBruniaux/claude-code-ultimate-guide/blob/main/guide/core/architecture.md | 8가지 핵심 도구·REPL 루프 아키텍처 |
| 8 | Poking Around Claude Code (Han, Not Solo) | https://leehanchung.github.io/blogs/2025/03/07/claude-code/ | 최초 npm 패키지 분해 분석 (2025년 3월) |
| 9 | Claude Code Source Code Leaked: What's Inside 2026 (The AI Corner) | https://www.the-ai-corner.com/p/claude-code-source-code-leaked-2026 | 44개 feature flag·미출시 기능 로드맵 |
| 10 | Dive into Claude Code GitHub Repo (VILA-Lab) | https://github.com/VILA-Lab/Dive-into-Claude-Code | 학술 연구 지원 리포지토리, 커뮤니티 프로젝트 목록 |

---

## 카테고리 2: 보안 취약점 분석

| # | 제목 | URL | 핵심 내용 |
|---|------|-----|---------|
| 11 | RCE and API Token Exfiltration (Check Point Research) | https://research.checkpoint.com/2026/rce-and-api-token-exfiltration-through-claude-code-project-files-cve-2025-59536/ | CVE-2025-59536(CVSS 8.7)·CVE-2026-21852(CVSS 5.3) 근본 원인 분석 |
| 12 | Three CVEs in Claude Code CLI: Shell Injection to Exfiltration (Phoenix Security) | https://phoenix.security/claude-code-leak-to-vulnerability-three-cves-in-claude-code-cli-and-the-chain-that-connects-them/ | CVE-2026-35020/35021/35022 연쇄 취약점 분석 |
| 13 | Claude Code CVE Enterprise Analysis (MintMCP) | https://www.mintmcp.com/blog/claude-code-cve | CVE-2025-59536·CVE-2026-21852 엔터프라이즈 영향 |
| 14 | Claude Code Security: Key Strengths and Weaknesses (ReversingLabs) | https://www.reversinglabs.com/blog/claude-code-security | 보안 SAST 도구로서의 강점·한계 분석 |
| 15 | Vulnerabilities CVE-2025-59536, CVE-2026-21852 (Born's Tech) | https://borncity.com/win/2026/03/02/vulnerabilities-cve-2025-59536-cve-2026-21852-in-anthropic-claude-code/ | 취약점 기술 분석, Hook/MCP 공격 벡터 |
| 16 | CVE-2025-64755: Claude Code Privilege Escalation (SentinelOne) | https://www.sentinelone.com/vulnerability-database/cve-2025-64755/ | sed 파싱 취약점으로 파일 쓰기 제한 우회 |
| 17 | CVE-2026-25723 (NVD NIST) | https://nvd.nist.gov/vuln/detail/CVE-2026-25723 | piped sed 명령 취약점으로 .claude 폴더 쓰기 허용 |
| 18 | Claude Code Security vs /security-review (StackHawk) | https://www.stackhawk.com/blog/claude-code-security-vs-security-review/ | AI 보안 도구의 한계·런타임 테스트 부재 |

---

## 카테고리 3: 기능 및 시스템 프롬프트 분석

| # | 제목 | URL | 핵심 내용 |
|---|------|-----|---------|
| 19 | Claude Code Source Code Leak: 8 Hidden Features (MindStudio) | https://www.mindstudio.ai/blog/claude-code-source-code-leak-8-hidden-features/ | 병렬 도구 호출·Direct 커뮤니케이션 패턴 등 8가지 |
| 20 | Claude Code's Entire System Prompt Just Leaked (Medium/Coding Nexus) | https://medium.com/coding-nexus/claude-codes-entire-system-prompt-just-leaked-10d16bb30b87 | 40+ 시스템 프롬프트 조각·51버전 변경이력 분석 |
| 21 | An Analysis of the Claude 4 System Prompt (PromptHub) | https://www.prompthub.us/blog/an-analysis-of-the-claude-4-system-prompt | Claude 4 시스템 프롬프트 구조·도구 섹션 분석 |
| 22 | Claude Code System Prompts Collection (Piebald-AI) | https://github.com/Piebald-AI/claude-code-system-prompts | 수집된 시스템 프롬프트 목록 (195~1,493 토큰 범위) |
| 23 | Claude Code Pros and Cons Analysis (Apiyi.com) | https://help.apiyi.com/en/claude-code-pros-cons-ban-risk-analysis-en.html | 사용자 경험 기반 장단점·비용·사용 제한 분석 |

---

## 카테고리 4: 커뮤니티 반응 및 산업 영향

| # | 제목 | URL | 핵심 내용 |
|---|------|-----|---------|
| 24 | Claude Code's Full Source Code Just Leaked (mean.ceo) | https://blog.mean.ceo/claude-codes-full-source-code-just-leaked/ | 유출 전체 사건 분석·비즈니스 영향·보안 CVE |
| 25 | Anthropic Accidentally Exposes Claude Code Source (InfoQ) | https://www.infoq.com/news/2026/04/claude-code-source-leak/ | 전문가 커뮤니티 반응·아키텍처 발견 요약 |
| 26 | Interpretation of Claude Code Source Leak (Apiyi.com) | https://help.apiyi.com/en/claude-code-source-leak-march-2026-impact-ai-agent-industry-en.html | AI 에이전트 산업에 미치는 영향 분석 |
| 27 | The Great Claude Code Leak of 2026 (Dev.to) | https://dev.to/varshithvhegde/the-great-claude-code-leak-of-2026-accident-incompetence-or-the-best-pr-stunt-in-ai-history-3igm | 사고·무능·PR스턴트 여부 커뮤니티 토론 |
| 28 | Claude Code Source Leaked via npm (The Hacker News) | https://thehackernews.com/2026/04/claude-code-tleaked-via-npm-packaging.html | 보안 뉴스 관점의 사건 보도 |
| 29 | Claude Code Source Accidentally Leaked (BleepingComputer) | https://www.bleepingcomputer.com/news/artificial-intelligence/claude-code-source-code-accidentally-leaked-in-npm-package/ | Anthropic 공식 확인·사건 경과 보도 |
| 30 | Claw Code: Clean-Room Rewrite (claw-code.codes) | https://claw-code.codes/ | 소스코드 기반 Python 재구현 프로젝트 |
| 31 | Collection of Claude Code Source Code (GitHub, chauncygu) | https://github.com/chauncygu/collection-claude-code-source-code | 소스코드 관련 자료 총집합 (84,000+ stars) |
| 32 | Is Claude Code Getting Worse? (Hacker News) | https://news.ycombinator.com/item?id=47936579 | 성능 저하 논쟁 커뮤니티 토론 |

---

## 카테고리 5: 코딩 정확도 분석

| # | 제목 | URL | 핵심 내용 |
|---|------|-----|---------|
| 33 | Why I'm Against Claude Code's Grep-Only Retrieval (Milvus) | https://milvus.io/blog/why-im-against-claude-codes-grep-only-retrieval-it-just-burns-too-many-tokens.md | Grep-Only 검색 40% 토큰 낭비·의미론적 검색 부재 실증; Boris Cherny HN 발언 인용 |
| 34 | An Empirical Study of Bugs in Claude Code (arXiv 2603.20847) | https://arxiv.org/html/2603.20847 | Context Compaction Error 38건(1.0%)·State/Context Management 버그 253건(6.6%) 실증 연구 |
| 35 | Claude Code April 2026 Quality Postmortem (Anthropic) | https://www.anthropic.com/engineering/april-23-postmortem | 추론 이력 캐싱 버그·추론 노력 하향·장황함 프롬프트로 3% 코딩 품질 저하; 공식 포스트모텀 |
| 36 | Claude Code Compaction Explained (Okhlopkov) | https://okhlopkov.com/claude-code-compaction-explained/ | Compaction 동작 원리·정보 손실 패턴·"decision context is the first casualty" 실무 분석 |

---

## 소스코드 유출 사건 타임라인

```
2025-03-07: 1차 유출 - @anthropic-ai/claude-agent-sdk에 cli.js 번들 포함
2025-03-09: (leehanchung) npm 패키지 최초 분해 분석 블로그 포스트
2025-10-xx: CVE-2025-59536 패치 (Claude Code 1.0.111+)
2026-01-xx: CVE-2026-21852 패치 (Claude Code 2.0.65+)
2026-02-25: Check Point Research CVE 공개
2026-03-07: 2차 유출 - cli.js 번들 재노출
2026-03-11: CVE-2025-64755 공개 (sed 파싱 취약점)
2026-03-31: **3차 대규모 유출** - v2.1.88에 59.8MB cli.js.map 포함
            - 512,000줄·1,906개 TypeScript 파일 완전 노출
            - 보안 연구자 Chaofan Shou(@Fried_rice) 최초 공개
            - 2시간 만에 GitHub 미러 50,000+ stars
2026-04-01: Anthropic 공식 확인 ("human error, not security breach")
2026-04-01: Nano Claude Code v1.0 (~1,300줄 Python 재구현) 공개
2026-04-02: Nano Claude Code v2.0 (~3,400줄) 공개
2026-04-04: (dbreunig) 시스템 프롬프트 조립 과정 분석 블로그 포스트
2026-04-xx: DMCA 테이크다운 시작 (GitHub 일부 미러 삭제)
```

---

## 분석 보고서 구성

- [section-1-architecture.md](section-1-architecture.md) - 아키텍처 및 설계 분석
- [section-2-security.md](section-2-security.md) - 보안 취약점 분석
- [section-3-features.md](section-3-features.md) - 기능 및 성능 분석
- [section-4-community.md](section-4-community.md) - 커뮤니티 반응 및 산업 영향
- [FINAL-REPORT.md](FINAL-REPORT.md) - 종합 분석 보고서 (에이전트 완료 후 생성)
