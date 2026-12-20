# pi-workspace

Pi 코딩 에이전트와 Claude Code 하네스 운용을 위한 설정·커스텀 확장·문서를 모아 둔 워크스페이스 저장소입니다.

Last updated: 2026-12-20

> 기존 문서 기준 대상 환경: Raspberry Pi 5 8GB, Pi CLI 0.74.0, z.ai (GLM)

## 주요 구성

- **Pi 프로젝트 설정** — `.pi/settings.json`에서 커스텀 확장 `../extensions/pi-claude-parity-enforcer`를 로드하고 `defaultProvider`를 `zai`, `defaultModel`을 `glm-4.5-air`로 지정합니다.
- **커스텀 Pi 확장** — `extensions/pi-claude-parity-enforcer/` (TypeScript). `src/index.ts`에서 9개 hook을 등록합니다: `search-policy`, `lifeline-injector`, `compaction-guardian`, `decision-logger`, `files-tracker`, `mcp-health`, `resume-handler`, `shutdown-handler`, `token-monitor`.
- **Claude Code 하네스** — `.claude/` 아래에 `agents/`, `commands/`, `hooks/`, `rules/`, `skills/`, `state/`, `mapping/`, `docs/`, `scripts/`와 `settings.json`이 있습니다. v2 표준 흐름은 `/plan` → `/generate` → `/qa` → `/audit`입니다.
- **세션 컨텍스트/학습 기록** — `.pi-lifeline/` (`NOW.md`, `rules.md`, `active-files.md`), `.learnings/` (`ERRORS.md`, `LEARNINGS.md`, `FEATURE_REQUESTS.md`, `done-tasks.md`), `.memory/memory.jsonl`, `proposals/`.
- **MCP 설정** — `.mcp.json`에 `sequential-thinking`, `context7`, `git-mcp`, `memory`, `chrome-devtools`, `playwright` 서버가 정의되어 있습니다.
- **문서** — `pi-guide.html` (단일 HTML 가이드), `CLAUDE_AGENT_GUIDE.md` (Claude Code에서 Pi 서브프로세스 실행 가이드), `WORK_LOG.md`, `docs/design/`, `docs/plans/`, `docs/reports/`, `research/claude-code-analysis/`.

## 사용법

### 1. 새 머신 구성

```bash
git clone <저장소-URL> ~/pi-workspace
cd ~/pi-workspace
bash setup.sh
```

`setup.sh`가 수행하는 작업:

1. Node.js 존재 확인 (Node 18+)
2. Pi CLI 글로벌 설치 (`npm install -g @earendil-works/pi-coding-agent`)
3. `earendil-works/pi-mono`를 `pi/`로 클론하고 빌드 (디렉토리가 없을 때)
4. `extensions/pi-claude-parity-enforcer` 의존성 설치 및 빌드
5. `~/.pi/agent/settings.json` 생성 (없을 때, 공식 확장 패키지 목록) 및 `~/.pi/agent/auth.json` 설정 안내

### 2. z.ai API 키 설정

`~/.pi/agent/auth.json`:

```json
{
  "zai": { "type": "api_key", "key": "YOUR_ZAI_API_KEY_HERE" }
}
```

### 3. Pi 실행

```bash
cd ~/pi-workspace

# 대화형 모드
pi --provider zai --model glm-5.1

# 비대화형 단일 작업
pi --provider zai --model glm-5.1 -p "작업 지시"
```

### 4. 확장 빌드 및 테스트

```bash
cd ~/pi-workspace/extensions/pi-claude-parity-enforcer
npm install
npm run build   # tsc → dist/
npm test        # vitest run (기존 문서 기록: 160/160 통과)
```

### 5. Claude Code에서 Pi에 작업 위임

```bash
pi --provider zai --model glm-5.1 -p "X를 조사하고 /절대/경로/report.md 에 보고서 작성"
pi --provider zai --model glm-5.1 -p @파일명.md "이 파일을 분석해줘"
```

자세한 옵션과 타임아웃 권장값은 `CLAUDE_AGENT_GUIDE.md`를 참조하세요.

## 저장소 구조

```text
pi-workspace/
├── README.md
├── CLAUDE.md
├── CLAUDE_AGENT_GUIDE.md
├── WORK_LOG.md
├── pi-guide.html
├── setup.sh
├── init.sh
├── .pi/settings.json
├── .mcp.json
├── .pi-lifeline/
│   ├── NOW.md
│   ├── rules.md
│   └── active-files.md
├── .claude/
│   ├── settings.json
│   ├── agents/
│   ├── commands/
│   ├── hooks/
│   ├── rules/
│   ├── skills/
│   ├── state/
│   ├── mapping/
│   ├── docs/
│   └── scripts/
├── extensions/
│   └── pi-claude-parity-enforcer/
│       ├── package.json
│       └── src/
│           ├── index.ts
│           ├── hooks/
│           ├── lifeline/
│           └── util/
├── .learnings/
├── .memory/memory.jsonl
├── docs/
│   ├── design/
│   ├── plans/
│   ├── reports/
│   └── PI_AGENT_README.md
├── research/claude-code-analysis/
└── proposals/
```

## 요구사항 및 주의사항

- **Node.js 18+**와 npm이 필요합니다 (`setup.sh` 기준).
- Pi 업스트림 소스 `pi/`, `node_modules/`, `dist/`는 `.gitignore`에 의해 git에서 제외됩니다. 새 머신에서는 `setup.sh` 또는 수동 빌드가 필요합니다.
- Pi 실행에는 `~/.pi/agent/auth.json`의 z.ai API 키가 필요합니다. `setup.sh`는 이 파일을 자동 생성하지 않고 안내만 출력합니다.
- `.pi/settings.json`은 `defaultProvider`와 `defaultModel` 조합을 사용합니다. 기존 문서에 따르면 `model` 키 단독 지정은 무시됩니다.
- `.claude/settings.json`은 `CLAUDE.md`, `.claude/rules/**`, `.env`, `secrets/**`에 대한 Edit/Write를 거부하도록 설정되어 있습니다. `proposals/`는 하네스 개선 제안 전용 디렉토리입니다.
- `init.sh`는 v2 `.claude/` 구조 검증 스크립트입니다. `.claude/state/specs`, `contracts`, `observations`, `eval-logs`, `eval-results` 같은 빈 디렉토리는 git에 추적되지 않으므로 새 클론에서는 실행 전에 생성해야 합니다.
- 기존 문서 기준 절대 금지 사항: 사용자의 명시적 허가 없이 `systemctl enable` / `cron @reboot` 등록, `/boot/` 수정, `rm -rf` 같은 파괴적 삭제를 하지 않습니다 (`CLAUDE_AGENT_GUIDE.md`).

## 관련 링크

- Pi 공식 사이트: https://pi.dev
- Pi 문서: https://pi.dev/docs/latest
- Pi 확장 카탈로그: https://pi.dev/packages
- GitHub (pi-mono): https://github.com/earendil-works/pi-mono
- z.ai 대시보드: https://www.z.ai
