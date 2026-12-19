# Pi 코딩 에이전트 — Claude Code 에이전트 운용 가이드

이 문서는 Claude Code 에이전트가 Pi(바이브코딩 오픈소스 CLI)를 서브프로세스로 실행하여
조사·코딩·파일 작성 등의 작업을 위임하는 방법을 설명합니다.

---

## 환경 정보

| 항목 | 값 |
|------|-----|
| Pi 버전 | 0.74.0 |
| 설치 경로 | `~/.npm-global/bin/pi` (글로벌) |
| 소스 경로 | `$HOME/test/pi/` |
| API 프로바이더 | z.ai (Zhipu AI, GLM 시리즈) |
| 인증 파일 | `~/.pi/agent/auth.json` (설정 완료) |
| 기본 모델 | `glm-5.1` (권장) |

---

## 핵심 실행 패턴

### 1. 비대화형 작업 위임 (`-p` 플래그)

Claude Code 에이전트가 Pi에게 작업을 위임하는 가장 중요한 패턴입니다.

```bash
pi --provider zai --model glm-5.1 -p "여기에 작업 지시 작성"
```

- `-p` / `--print`: 비대화형 모드. Pi가 작업을 완료하면 결과를 출력하고 종료
- Pi는 내장 도구(`read`, `write`, `edit`, `bash`)를 사용해 자율적으로 작업 수행
- 파일 작성을 요청하면 Pi가 직접 `write` 도구로 파일을 생성함

### 2. 파일 작성 위임 (검증된 패턴)

```bash
pi --provider zai --model glm-5.1 -p \
  "X에 대해 조사하고 /절대/경로/파일명.md 에 한국어로 보고서를 작성해줘"
```

**주의**: 파일 경로는 반드시 절대 경로로 지정할 것. 상대 경로는 Pi의 working directory 기준이므로 혼란을 줄 수 있음.

### 3. 파일을 컨텍스트로 전달

```bash
pi --provider zai --model glm-5.1 -p @파일명.md "이 파일을 분석해줘"
```

---

## 사용 가능한 z.ai 모델

```
provider  model         context   max-out   thinking  images
zai       glm-4.5-air   131.1K    98.3K     yes       no
zai       glm-4.7       204.8K    131.1K    yes       no
zai       glm-5-turbo   200K      131.1K    yes       no
zai       glm-5.1       200K      131.1K    yes       no     ← 기본 권장
zai       glm-5v-turbo  200K      131.1K    yes       yes    ← 이미지 지원
```

**모델 선택 기준**:
- 일반 조사/코딩: `glm-5.1`
- 이미지 포함 작업: `glm-5v-turbo`
- 빠른 응답 필요: `glm-4.5-air` 또는 `glm-5-turbo`
- 더 넓은 컨텍스트: `glm-4.7` (204K)

모델 목록 재확인: `pi --list-models zai`

---

## 주요 옵션 레퍼런스

| 옵션 | 설명 | 예시 |
|------|------|------|
| `--provider zai` | z.ai 프로바이더 지정 | 항상 포함 |
| `--model glm-5.1` | 모델 지정 | `--model zai/glm-5.1` 도 가능 |
| `-p "..."` | 비대화형 실행 후 종료 | 에이전트 위임 시 필수 |
| `--thinking high` | 추론 수준 설정 (off/minimal/low/medium/high/xhigh) | 복잡한 작업 시 |
| `--tools read,bash` | 허용 도구 제한 | 읽기 전용 모드 등 |
| `--no-tools` | 모든 도구 비활성화 | 순수 텍스트 응답만 필요할 때 |
| `--system-prompt "..."` | 시스템 프롬프트 커스터마이징 | 역할 부여 시 |
| `--append-system-prompt "..."` | 기존 시스템 프롬프트에 추가 | |
| `--session <id>` | 특정 세션 파일 지정 | 세션 재개 시 |
| `--continue` / `-c` | 직전 세션 이어서 진행 | |
| `--no-session` | 세션 저장 안 함 (일회성) | 민감 작업 시 |

---

## 실제 사용 예시

### 조사 + 보고서 작성

```bash
pi --provider zai --model glm-5.1 -p \
  "2026년 기준 Python 비동기 프레임워크 비교 조사 후 \
  $HOME/test/async_report.md 에 한국어로 보고서 작성해줘. \
  FastAPI, aiohttp, Starlette를 성능/생태계/사용 편의성 기준으로 비교할 것."
```

### 코드 리뷰

```bash
pi --provider zai --model glm-5.1 -p \
  @$HOME/test/some_script.py \
  "이 코드를 리뷰하고 개선점을 $HOME/test/review.md 에 작성해줘"
```

### 복잡한 추론이 필요한 작업

```bash
pi --provider zai --model glm-5.1 --thinking high -p \
  "다음 알고리즘 설계 문제를 분석하고 최적 접근법을 설명해줘: ..."
```

### 특정 디렉토리 코드 분석

```bash
pi --provider zai --model glm-5.1 -p \
  "src/ 디렉토리의 Python 파일들을 읽고 전체 구조를 분석해서 \
  $HOME/test/architecture.md 에 정리해줘"
```

### 도구 제한 (읽기 전용 조사)

```bash
pi --provider zai --model glm-5.1 --tools read,bash -p \
  "현재 디렉토리의 파일 구조와 주요 파일 내용을 요약해줘"
```

---

## 인증 설정 구조

API 키는 `~/.pi/agent/auth.json`에 영구 저장되어 있습니다.
매번 `--api-key`를 지정할 필요가 없습니다.

```json
{
  "zai": {
    "type": "api_key",
    "key": "..."
  }
}
```

임시로 다른 키를 사용하려면:
```bash
pi --provider zai --model glm-5.1 --api-key 다른키값 -p "..."
```

---

## 확장 기능 (Extensions)

Pi는 npm 패키지 형태의 확장 기능을 지원합니다.

```bash
# 확장 설치
pi install <패키지명>

# 설치된 확장 목록
pi list

# 확장 업데이트
pi update

# 확장 플랫폼 카탈로그
# https://pi.dev/packages (2,147개+ 패키지)
```

주요 확장: `pi-subagents`(서브에이전트 체인), `context-mode`(컨텍스트 압축), `pi-mcp-adapter`(MCP 연동)

---

## Bash 도구 실행 시 주의사항

Pi는 `bash` 도구로 시스템 명령을 직접 실행할 수 있습니다.
**시작 프로그램 등록 관련 명령은 절대 Pi에게 지시하지 마세요.**

Pi에게 위임하면 안 되는 작업:
- `systemctl enable` / `cron @reboot` / autostart 등록
- `/boot/` 수정, `cmdline.txt`, `config.txt` 변경
- `rm -rf` 등 파괴적 삭제

---

## Bash 도구에서 직접 실행할 때 타임아웃

Pi 작업은 LLM API 왕복 + 도구 실행 시간이 포함되므로
Claude Code의 Bash 도구 실행 시 **충분한 타임아웃**을 설정하세요.

| 작업 유형 | 권장 타임아웃 |
|-----------|-------------|
| 단순 텍스트 응답 | 30초 |
| 파일 1~2개 읽기/쓰기 | 60~120초 |
| 다단계 조사 + 보고서 작성 | 180~300초 |
| 복잡한 코드 수정 작업 | 300~600초 |

---

## 검증된 작동 이력

이 환경에서 실제로 수행된 작업 목록:

| 날짜 | 작업 | 결과 파일 | 모델 |
|------|------|-----------|------|
| 2026-05-09 | 라즈베리파이 로컬 LLM 조사 보고서 | `rpi_local_llm_report.md` (14KB, 344줄) | glm-5.1 |
| 2026-05-09 | z.ai API 연동 테스트 | — | glm-5.1 |
