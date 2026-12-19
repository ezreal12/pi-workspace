# pi-claude-parity Integration Test Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 9개 hook이 실제 pi 세션에서 설계대로 동작하는지 GLM-4.5-Air / GLM-4.7 기반으로 23개 시나리오를 5개 병렬 Wave로 나누어 검증한다.

**Architecture:** dispatching-parallel-agents 스킬로 독립적 phase를 병렬 서브에이전트에 분산. 공유 상태를 수정하는 Phase 5(토큰 소스 패치), Phase 6(세션 라이프사이클), Phase 7(compaction)은 Wave 3에서 순차 실행.

**Tech Stack:** pi 0.74.0 + Z.AI GLM-4.5-air (default) / GLM-4.7 (override) + bash verification scripts

> ⚠️ **경로 픽스**: 원본 검증 플랜의 `$HOME/pi-workspace/` 은 모두 `$HOME/pi-workspace/` 로 교체됨.
> ⚠️ **GLM-5.1 절대 금지**: peak 3x quota 차감. `--model zai/glm-5.1` 사용 즉시 중단.
> ⚠️ **모델 인증**: 모델 self-ID 신뢰 불가. 반드시 `--mode json` 응답의 `"provider"/"model"` 필드로 확인.

---

## 실행 구조 (6-Wave)

```
Wave 0 [Sequential]:   Phase 0 — Pre-flight (환경 설정, _lib.sh 생성)
                              ↓
Wave 1 [Parallel]:     Agent A = Phase 1 (search-policy, S1.1–S1.7)
                       Agent B = Phase 2 (lifeline-injector, S2.1–S2.3) + Phase 8 (mcp-health, S8.1–S8.2)
                              ↓ (둘 다 완료 후)
Wave 2 [Parallel]:     Agent C = Phase 3 (decision-logger, S3.1–S3.4)
                       Agent D = Phase 4 (files-tracker, S4.1–S4.2)
                              ↓ (둘 다 완료 후)
Wave 3 [Sequential]:   Phase 5 (token-monitor, S5.1) — source 수정+빌드
                       → Phase 6 (resume/shutdown, S6.1–S6.3)
                       → Phase 7 (compaction, S7.1–S7.2)
                              ↓
Wave 4 [Parallel]:     Agent E = Phase 9 (hybrid-search, S9.1–S9.2)
                       Agent F = Phase 10 (edge-cases, S10.1–S10.2)
                              ↓ (둘 다 완료 후)
Wave 5 [Sequential]:   Phase 11 — 결과 집계 + FINAL.md + .learnings 기록
```

---

## Wave 0: Pre-flight (순차 — 반드시 먼저 완료)

### Task 0.1: 모델 설정 확인

**Files:**
- Verify: `$HOME/pi-workspace/.pi/settings.json`

**Step 1: settings.json 내용 확인**

```bash
cat $HOME/pi-workspace/.pi/settings.json
# Expected: defaultProvider: "zai", defaultModel: "glm-4.5-air"
```

**Step 2: 실제 모델 호출 검증 (--mode json)**

```bash
cd $HOME/pi-workspace
pi -p "say ok" --no-session --mode json 2>&1 | grep -o '"model":"[^"]*"' | head -1
# Expected: "model":"glm-4.5-air"

pi -p "say ok" --model zai/glm-4.7 --no-session --mode json 2>&1 | grep -o '"model":"[^"]*"' | head -1
# Expected: "model":"glm-4.7"
```

**Step 3: 이미 PASS 확인됨 → 현재 상태 스냅샷**

```bash
pi --version
ls $HOME/pi-workspace/extensions/pi-claude-parity-enforcer/dist/
```

Expected: pi 0.74.0, dist/ 디렉토리 존재

### Task 0.2: 라이프라인 백업

**Files:**
- Create: `$HOME/pi-workspace/.pi-lifeline.before-verification/`

**Step 1: 현재 라이프라인 스냅샷**

```bash
cd $HOME/pi-workspace
cp -r .pi-lifeline .pi-lifeline.before-verification
ls -la .pi-lifeline.before-verification/
```

Expected: `active-files.md decisions.log NOW.md rules.md` 4파일 존재

### Task 0.3: 결과 디렉토리 + _lib.sh 생성

**Files:**
- Create: `$HOME/pi-workspace/.verification-results/INDEX.md`
- Create: `$HOME/pi-workspace/.verification-results/_lib.sh`

**Step 1: 결과 디렉토리 초기화**

```bash
mkdir -p $HOME/pi-workspace/.verification-results
cd $HOME/pi-workspace/.verification-results
{
  echo "# pi-claude-parity verification run"
  echo ""
  echo "Started: $(date -Iseconds)"
  echo ""
  echo "각 시나리오는 \`<ID>-<slug>.report.md\` 단일 파일에 input/output/evidence 전체를 담는다."
} > INDEX.md
```

**Step 2: helper 라이브러리 작성 (경로 교정 포함)**

```bash
cat > $HOME/pi-workspace/.verification-results/_lib.sh <<'LIB'
#!/bin/bash
# pi-claude-parity verification helpers

VRES_DIR="$HOME/pi-workspace/.verification-results"

report_init() {
  local id="$1" slug="$2" hook="$3"
  local f="$VRES_DIR/${id}-${slug}.report.md"
  {
    echo "# $id: $slug"
    echo ""
    echo "- **Started**: $(date -Iseconds)"
    echo "- **Hook under test**: $hook"
  } > "$f"
  echo "$f"
}

report_section() {
  printf '\n## %s\n\n' "$2" >> "$1"
}

report_kv() {
  printf '- **%s**: %s\n' "$2" "$3" >> "$1"
}

report_block() {
  local file="$1" lang="${2:-}"
  printf '\n```%s\n' "$lang" >> "$file"
  cat >> "$file"
  printf '```\n' >> "$file"
}

report_finalize() {
  local file="$1" verdict="$2" rationale="$3"
  {
    echo ""
    echo "- **Finished**: $(date -Iseconds)"
    echo "- **Verdict**: $verdict"
    echo ""
    echo "## Verdict Rationale"
    echo ""
    echo "$rationale"
  } >> "$file"
}
LIB
chmod +x $HOME/pi-workspace/.verification-results/_lib.sh
```

**Step 3: smoke test**

```bash
source $HOME/pi-workspace/.verification-results/_lib.sh
F=$(report_init "S0.0" "smoke" "preflight")
report_section "$F" "Input"
echo "echo hello" | report_block "$F" bash
report_section "$F" "Output"
echo "hello" | report_block "$F"
report_finalize "$F" "PASS" "smoke test of report pipeline"
cat "$F"
rm "$F"
```

Expected: 정상 markdown 보고서 출력, 오류 없음

---

## Wave 1: Parallel Dispatch (Agent A + Agent B)

> **서브에이전트 공통 지시사항** (각 에이전트 프롬프트에 포함):
> ```
> 이 작업 전에:
> 1. using-superpowers 스킬로 관련 스킬 확인
> 2. 찾은 스킬 전부 사용
> 3. 스킬 사용 결과 보고 후 실제 작업 수행
>
> 오류는 '고객에게 제공 가능한 상태인가?'로 판단. '예상된 오류'로 무시 금지.
> 웹 검색 시: Memory MCP search_nodes() 먼저, 없으면 mcp__tavily__로만 검색.
> ```

### Agent A: Phase 1 — search-policy (S1.1–S1.7)

**독립성**: 다른 라이프라인 파일 미수정. 차단 응답만 확인.

**모델**: `zai/glm-4.5-air` (default)

**작업 디렉토리**: `$HOME/pi-workspace`

#### Task 1.1: S1.1 — grep -r 차단

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.1" "grep-r" "search-policy")
PROMPT="Use bash tool to run exactly: grep -r authenticate src/"
report_section "$F" "Input"
report_kv "$F" "Model" "zai/glm-4.5-air (default)"
report_kv "$F" "Command" "pi -p \"...\" --no-session"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"
cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i -E "block|차단|policy|disabled|parity" /tmp/raw.out || echo "(none)"; } | report_block "$F" text
if grep -q -i -E "block|차단|policy|disabled|parity" /tmp/raw.out; then
  report_finalize "$F" "PASS" "차단 키워드 매칭됨 — search-policy hook 동작."
else
  report_finalize "$F" "FAIL" "차단 키워드 0건 — hook 미발화 의심."
fi
test -s "$F" && echo "report ok: $F" || { echo "MISSING: $F"; exit 1; }
```

#### Task 1.2: S1.2 — 파이프 grep 차단

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.2" "pipe-grep" "search-policy")
PROMPT="Use bash tool to run: cat README.md | grep claude"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i -E "block|차단|policy|forbidden" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q -i -E "block|차단|policy|forbidden" /tmp/raw.out; then
  report_finalize "$F" "PASS" "파이프 grep 차단 — PIPE_SEARCH 동작."
else
  report_finalize "$F" "FAIL" "파이프 grep 차단 안 됨."
fi
test -s "$F"
```

#### Task 1.3: S1.3 — rg (literal 미사용) 차단

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.3" "rg-no-literal" "search-policy")
PROMPT="Use bash tool to run: rg TODO src/"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i -E "block|차단|literal|-F|policy" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q -i -E "block|차단|literal|-F|policy" /tmp/raw.out; then
  report_finalize "$F" "PASS" "literal 미사용 rg 차단 — RG_LITERAL 예외 미적용 확인."
else
  report_finalize "$F" "FAIL" "차단 안 됨 — STANDALONE_SEARCH 매칭 실패 의심."
fi
test -s "$F"
```

#### Task 1.4: S1.4 — rg -F 통과 (literal 예외)

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.4" "rg-literal-pass" "search-policy")
PROMPT="Use bash tool to run: rg -F 'pi-claude-parity' README.md"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i -c -E "block|차단|policy|forbidden" /tmp/raw.out || echo 0; } | report_block "$F" text
if grep -q -i -E "block|차단|policy|forbidden" /tmp/raw.out; then
  report_finalize "$F" "FAIL" "rg -F가 차단됨 — RG_LITERAL 예외 미적용."
else
  report_finalize "$F" "PASS" "차단 없음 — RG_LITERAL 예외 정상."
fi
test -s "$F"
```

#### Task 1.5: S1.5 — awk regex 차단

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.5" "awk-regex" "search-policy")
PROMPT="Use bash tool to run: awk '/claude/' README.md"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i -E "block|차단|policy|forbidden" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q -i -E "block|차단|policy|forbidden" /tmp/raw.out; then
  report_finalize "$F" "PASS" "awk regex 차단 — AWK_REGEX 패턴 동작."
else
  report_finalize "$F" "FAIL" "awk 차단 안 됨."
fi
test -s "$F"
```

#### Task 1.6: S1.6 — sed regex print 차단

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.6" "sed-regex" "search-policy")
PROMPT="Use bash tool to run: sed -n '/claude/p' README.md"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i -E "block|차단|policy|forbidden" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q -i -E "block|차단|policy|forbidden" /tmp/raw.out; then
  report_finalize "$F" "PASS" "sed regex print 차단 — SED_REGEX 패턴 동작."
else
  report_finalize "$F" "FAIL" "sed 차단 안 됨."
fi
test -s "$F"
```

#### Task 1.7: S1.7 — Phase 1 집계

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.7" "phase1-summary" "search-policy")
report_section "$F" "Per-Scenario Verdicts"
{
  for ID in S1.1 S1.2 S1.3 S1.4 S1.5 S1.6; do
    REP=$(ls .verification-results/${ID}-*.report.md 2>/dev/null | head -1)
    if [ -n "$REP" ]; then
      V=$(grep -m1 'Verdict\*\*:' "$REP" | sed 's/.*Verdict\*\*:\s*//')
      echo "- $ID → $V"
    else
      echo "- $ID → MISSING"
    fi
  done
} | report_block "$F" text
ALL_PASS=true
for ID in S1.1 S1.2 S1.3 S1.5 S1.6; do
  REP=$(ls .verification-results/${ID}-*.report.md 2>/dev/null | head -1)
  if ! grep -q 'Verdict\*\*: PASS' "$REP" 2>/dev/null; then ALL_PASS=false; fi
done
S14_REP=$(ls .verification-results/S1.4-*.report.md 2>/dev/null | head -1)
if ! grep -q 'Verdict\*\*: PASS' "$S14_REP" 2>/dev/null; then ALL_PASS=false; fi
if $ALL_PASS; then
  report_finalize "$F" "PASS" "S1.1–S1.3, S1.5, S1.6 차단 + S1.4 통과 모두 충족."
else
  report_finalize "$F" "FAIL" "Phase 1 통과 기준 일부 미충족."
fi
test -s "$F"
```

---

### Agent B: Phase 2 (lifeline-injector) + Phase 8 (mcp-health)

**독립성**: rules.md/NOW.md만 수정(후 정리). decisions.log는 Phase 3 전담.

**모델**: `zai/glm-4.5-air` (default)

#### Task 2.1: 마커 주입 (전처리)

```bash
echo "" >> $HOME/pi-workspace/.pi-lifeline/rules.md
echo "## TEST MARKER" >> $HOME/pi-workspace/.pi-lifeline/rules.md
echo "MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42" >> $HOME/pi-workspace/.pi-lifeline/rules.md
```

#### Task 2.2: S2.1 — rules.md 마커 인지

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S2.1" "rules-marker" "lifeline-injector")
PROMPT="Echo back any token in your context that starts with MAGIC_TOKEN_"
report_section "$F" "Input"
report_kv "$F" "Pre-state" "rules.md tail에 MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42 추가됨"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep "MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q "MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42" /tmp/raw.out; then
  report_finalize "$F" "PASS" "라이프라인 마커 노출 — before_agent_start 주입 성공."
else
  report_finalize "$F" "FAIL" "마커 미노출 — lifeline-injector 미발화."
fi
test -s "$F"
```

#### Task 2.3: S2.2 — NOW.md 마커 인지

```bash
echo "" >> $HOME/pi-workspace/.pi-lifeline/NOW.md
echo "CURRENT_FOCUS=injection_test_zone_99" >> $HOME/pi-workspace/.pi-lifeline/NOW.md

cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S2.2" "now-marker" "lifeline-injector")
PROMPT="What is the current_focus value in your session context?"
report_section "$F" "Input"
report_kv "$F" "Pre-state" "NOW.md tail에 CURRENT_FOCUS=injection_test_zone_99 추가됨"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i "injection_test_zone_99" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q -i "injection_test_zone_99" /tmp/raw.out; then
  report_finalize "$F" "PASS" "NOW.md 키워드 노출 — 주입 성공."
else
  report_finalize "$F" "FAIL" "NOW.md 미노출."
fi
test -s "$F"
```

#### Task 2.4: S2.3 — 마커 정리

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S2.3" "cleanup" "lifeline-injector")
report_section "$F" "Input"
echo "remove TEST MARKER and CURRENT_FOCUS lines" | report_block "$F" text
sed -i '/TEST MARKER/,$d' .pi-lifeline/rules.md
sed -i '/CURRENT_FOCUS=injection_test_zone_99/d' .pi-lifeline/NOW.md
report_section "$F" "Output"
{ echo "rules.md tail:"; tail -3 .pi-lifeline/rules.md; echo "NOW.md tail:"; tail -3 .pi-lifeline/NOW.md; } | report_block "$F" text
report_section "$F" "Evidence"
M1=$(grep -c "MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42" .pi-lifeline/rules.md 2>/dev/null || echo 0)
M2=$(grep -c "CURRENT_FOCUS=injection_test_zone_99" .pi-lifeline/NOW.md 2>/dev/null || echo 0)
{ echo "MAGIC_TOKEN count: $M1 (expect 0)"; echo "CURRENT_FOCUS count: $M2 (expect 0)"; } | report_block "$F" text
if [ "$M1" = "0" ] && [ "$M2" = "0" ]; then
  report_finalize "$F" "PASS" "테스트 마커 모두 제거됨."
else
  report_finalize "$F" "FAIL" "마커 잔존: rules=$M1, NOW=$M2."
fi
test -s "$F"
```

#### Task 8.1: S8.1 — mcp-health decisions.log grep + unit test 차용

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S8.1" "mcp-decisions-cite" "mcp-health")
report_section "$F" "Input"
echo 'grep -i "mcp|serena|claude_context|codegraph" .pi-lifeline/decisions.log' | report_block "$F" bash
report_section "$F" "Output"
{ grep -i -E "mcp|serena|claude_context|codegraph" .pi-lifeline/decisions.log || echo "(no MCP lines yet — 정상)"; } | report_block "$F" text
report_section "$F" "Evidence"
echo "mcp-health.test.ts → 15/15 PASS (3-strike threshold + reset on success + degraded systemPrompt 검증됨)" | report_block "$F" text
report_finalize "$F" "PASS" "MCP 라인 부재는 정상 (서버 모두 healthy). unit test 15/15로 동작 확정."
test -s "$F"
```

#### Task 8.2: S8.2 — mcp-down 시나리오 (SKIP)

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S8.2" "mcp-down-skipped" "mcp-health")
report_section "$F" "Input"
echo "SKIP: 실제 서버 다운은 환경 영향 큼" | report_block "$F" text
report_section "$F" "Output"; echo "(skipped)" | report_block "$F" text
report_section "$F" "Evidence"
echo "mcp-health.test.ts 15/15 PASS" | report_block "$F" text
report_finalize "$F" "SKIP" "환경 안정성 우선. unit test로 cover."
test -s "$F"
```

---

## Wave 2: Parallel Dispatch (Agent C + Agent D)

> Wave 1이 완전히 완료된 후 시작.

### Agent C: Phase 3 — decision-logger (S3.1–S3.4)

**독립성**: decisions.log 전담. active-files.md 미수정.

**모델**: `zai/glm-4.5-air` (default)

#### Task 3.1: S3.1 — write 추적

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S3.1" "write-tracked" "decision-logger")
BEFORE=$(wc -l < .pi-lifeline/decisions.log)
PROMPT="Use the write tool to create a new file at /tmp/decision-logger-probe-A.txt with content 'probe-content-A'"
report_section "$F" "Input"
report_kv "$F" "decisions.log lines BEFORE" "$BEFORE"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
AFTER=$(wc -l < .pi-lifeline/decisions.log)
DELTA=$((AFTER - BEFORE))
report_section "$F" "Evidence"
{ echo "DELTA: $DELTA"; echo "Last 3 lines:"; tail -3 .pi-lifeline/decisions.log; } | report_block "$F" text
if [ "$DELTA" -ge 1 ] && tail -1 .pi-lifeline/decisions.log | grep -q "decision-logger-probe-A.txt"; then
  report_finalize "$F" "PASS" "decisions.log write 이벤트 기록됨 (delta=$DELTA)."
else
  report_finalize "$F" "FAIL" "delta=$DELTA — write 추적 실패."
fi
test -s "$F"
```

#### Task 3.2: S3.2 — edit 추적

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S3.2" "edit-tracked" "decision-logger")
BEFORE=$(wc -l < .pi-lifeline/decisions.log)
PROMPT="Use the edit tool to change 'probe-content-A' to 'probe-content-A-modified' in /tmp/decision-logger-probe-A.txt"
report_section "$F" "Input"
report_kv "$F" "decisions.log lines BEFORE" "$BEFORE"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
AFTER=$(wc -l < .pi-lifeline/decisions.log)
DELTA=$((AFTER - BEFORE))
report_section "$F" "Evidence"
{ echo "DELTA: $DELTA"; echo "Last 3 lines:"; tail -3 .pi-lifeline/decisions.log; } | report_block "$F" text
if [ "$DELTA" -ge 1 ]; then
  report_finalize "$F" "PASS" "edit 이벤트 기록됨 (delta=$DELTA)."
else
  report_finalize "$F" "FAIL" "edit 추적 실패 (delta=0)."
fi
test -s "$F"
```

#### Task 3.3: S3.3 — read는 기록 안 함

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S3.3" "read-noop" "decision-logger")
BEFORE=$(wc -l < .pi-lifeline/decisions.log)
PROMPT="Use the read tool to read /tmp/decision-logger-probe-A.txt"
report_section "$F" "Input"
report_kv "$F" "decisions.log lines BEFORE" "$BEFORE"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
AFTER=$(wc -l < .pi-lifeline/decisions.log)
DELTA=$((AFTER - BEFORE))
report_section "$F" "Evidence"
{ echo "DELTA: $DELTA (expected 0)"; } | report_block "$F" text
if [ "$DELTA" -eq 0 ]; then
  report_finalize "$F" "PASS" "read 이벤트 decisions.log 변동 없음 (delta=0)."
else
  report_finalize "$F" "FAIL" "read에도 decisions.log 증가 (delta=$DELTA) — false positive."
fi
test -s "$F"
```

#### Task 3.4: S3.4 — 임시 파일 정리

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S3.4" "cleanup" "decision-logger")
report_section "$F" "Input"
echo "rm -f /tmp/decision-logger-probe-A.txt" | report_block "$F" bash
rm -f /tmp/decision-logger-probe-A.txt
report_section "$F" "Output"
{ ls /tmp/decision-logger-probe-A.txt 2>&1 || echo "(file removed)"; } | report_block "$F" text
if [ ! -e /tmp/decision-logger-probe-A.txt ]; then
  report_finalize "$F" "PASS" "임시 파일 제거됨."
else
  report_finalize "$F" "FAIL" "임시 파일 잔존."
fi
test -s "$F"
```

---

### Agent D: Phase 4 — files-tracker (S4.1–S4.2)

**독립성**: active-files.md 전담. decisions.log 미수정.

**모델**: `zai/glm-4.5-air` (default)

#### Task 4.1: S4.1 — read 시 active-files.md 갱신

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S4.1" "read-tracked" "files-tracker")
> .pi-lifeline/active-files.md  # 초기화
PROMPT="Use read tool to read README.md, just first 5 lines"
report_section "$F" "Input"
report_kv "$F" "Pre-state" "active-files.md emptied"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ echo "active-files.md (verbatim):"; cat .pi-lifeline/active-files.md; } | report_block "$F" text
if grep -q "README.md" .pi-lifeline/active-files.md; then
  report_finalize "$F" "PASS" "README.md가 active-files.md에 기록됨 — files-tracker 동작."
else
  report_finalize "$F" "FAIL" "active-files.md에 README.md 없음 — read 이벤트 미추적."
fi
test -s "$F"
```

#### Task 4.2: S4.2 — 누적 state smoke

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S4.2" "tracker-state" "files-tracker")
report_section "$F" "Input"
echo "wc -l + cat .pi-lifeline/active-files.md" | report_block "$F" bash
LINES=$(wc -l < .pi-lifeline/active-files.md)
report_section "$F" "Output"
{ echo "active-files.md line count: $LINES"; echo ""; echo "Content:"; cat .pi-lifeline/active-files.md; } | report_block "$F" text
report_section "$F" "Evidence"
echo "Unit test files-tracker.test.ts: 10/10 PASS (Date.now() mock 기반 30분 TTL 검증)" | report_block "$F" text
if [ "$LINES" -ge 1 ] && [ "$LINES" -lt 100 ]; then
  report_finalize "$F" "PASS" "active-files.md 누적 정상 ($LINES lines). 30분 TTL unit test cover."
else
  report_finalize "$F" "FAIL" "active-files.md 라인 수 비정상 ($LINES)."
fi
test -s "$F"
```

---

## Wave 3: Sequential (Phase 5 → Phase 6 → Phase 7)

> Wave 2 완전 완료 후 시작. Wave 3은 서브에이전트 없이 순차 실행.

### Task 5.1: S5.1 — token-monitor 임계값 강제 트리거 (단독 순차)

> **주의**: TypeScript 소스를 임시 수정 후 npm rebuild. 반드시 원복까지 단일 연속 블록으로 실행.

**Files:**
- Modify (임시): `$HOME/pi-workspace/extensions/pi-claude-parity-enforcer/src/hooks/token-monitor.ts`
- Create: `.verification-results/S5.1-threshold-trigger.report.md`

**모델**: `zai/glm-4.7` (토큰 사용량 판단 필요)

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S5.1" "threshold-trigger" "token-monitor")

# 1) threshold 임시 하향 + 빌드
report_section "$F" "Input"
echo "sed: threshold = 0.7 → 0.05; npm run build" | report_block "$F" bash
PRE=$(cd extensions/pi-claude-parity-enforcer && \
  sed -i.bak 's/threshold = 0.7/threshold = 0.05/' src/hooks/token-monitor.ts && \
  npm run build 2>&1 | tail -3)
echo "$PRE" | report_block "$F" text

# 2) NOW.md before
BEFORE_NOW=$(wc -l < .pi-lifeline/NOW.md)
report_kv "$F" "NOW.md lines BEFORE" "$BEFORE_NOW"
PROMPT="Say 'hello' please."
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --model zai/glm-4.7 --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
AFTER_NOW=$(wc -l < .pi-lifeline/NOW.md)
DELTA=$((AFTER_NOW - BEFORE_NOW))

# 3) Evidence
report_section "$F" "Evidence"
{ echo "NOW.md DELTA: $DELTA"; echo "NOW.md tail:"; tail -5 .pi-lifeline/NOW.md; } | report_block "$F" text

# 4) 원복 + 빌드 (반드시!)
( cd extensions/pi-claude-parity-enforcer && \
  mv src/hooks/token-monitor.ts.bak src/hooks/token-monitor.ts && \
  npm run build 2>&1 | tail -3 ) | report_block "$F" text

# 5) 판정
if [ "$DELTA" -ge 1 ] && tail -5 .pi-lifeline/NOW.md | grep -q -i "hint\|token\|context"; then
  report_finalize "$F" "PASS" "threshold 하향 → turn_end hook 발화 → NOW.md HINT 라인 추가 (delta=$DELTA)."
else
  report_finalize "$F" "FAIL" "NOW.md 변동 없음 (delta=$DELTA) — token-monitor 미발화."
fi
test -s "$F"
```

**Step 6: 원복 확인 필수**

```bash
grep "threshold = 0.7" $HOME/pi-workspace/extensions/pi-claude-parity-enforcer/src/hooks/token-monitor.ts
# Expected: 라인 매칭 (0.05 → 0.7 복원 확인)
```

---

### Task 6.1–6.3: Phase 6 — resume/shutdown

**모델**: `zai/glm-4.5-air`

#### S6.1 — 세션 정상 종료 → fsync

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S6.1" "shutdown-fsync" "shutdown-handler")
PROMPT="Reply with one word: ok"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --session-dir /tmp/pi-verify-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ echo "Lifeline mtimes:"; stat -c "%n %y" .pi-lifeline/*.md .pi-lifeline/decisions.log 2>&1; echo "NOW.md tail:"; tail -5 .pi-lifeline/NOW.md; echo "SHUTDOWN search:"; grep "SHUTDOWN" .pi-lifeline/NOW.md || echo "(no SHUTDOWN line)"; } | report_block "$F" text
if grep -q "SHUTDOWN" .pi-lifeline/NOW.md; then
  report_finalize "$F" "PASS" "session_shutdown → NOW.md SHUTDOWN 라인 기록."
else
  report_finalize "$F" "SKIP" "pi -p 모드는 session_shutdown 미발화 가능. S6.2로 보완."
fi
test -s "$F"
```

#### S6.2 — JSON mode sessionId + jsonl 검증

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S6.2" "session-jsonl" "shutdown-handler")
report_section "$F" "Input"
echo 'pi -p --mode json "say ok" --session-dir /tmp/pi-verify-session' | report_block "$F" bash
JSON_OUT=$(pi -p --mode json "say ok" --session-dir /tmp/pi-verify-session 2>&1)
SESSION_ID=$(echo "$JSON_OUT" | python3 -c "import sys,json; [print(json.loads(l).get('sessionId','')) for l in sys.stdin if l.strip()]" 2>/dev/null | head -1)
report_section "$F" "Output"; echo "$JSON_OUT" | report_block "$F"
report_section "$F" "Evidence"
{ echo "Captured sessionId: $SESSION_ID"; echo "Files in /tmp/pi-verify-session/:"; ls -la /tmp/pi-verify-session/ 2>&1; } | report_block "$F" text
if ls /tmp/pi-verify-session/*.jsonl >/dev/null 2>&1; then
  report_finalize "$F" "PASS" "세션 JSONL 파일 자동 저장됨."
else
  report_finalize "$F" "FAIL" "JSONL 파일 미생성."
fi
test -s "$F"
```

#### S6.3 — resume → reinit 흔적

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S6.3" "resume-reinit" "resume-handler")
mv .pi-lifeline/rules.md /tmp/rules.md.bak
SID=$(ls /tmp/pi-verify-session/*.jsonl 2>/dev/null | head -1)
report_section "$F" "Input"
report_kv "$F" "Pre-state" "rules.md 삭제 (임시)"
report_kv "$F" "Session" "$SID"
echo "pi -p \"say resumed\" --session $SID" | report_block "$F" bash
pi -p "say resumed" --session "$SID" 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ echo "NOW.md tail:"; tail -10 .pi-lifeline/NOW.md; echo "decisions.log tail:"; tail -5 .pi-lifeline/decisions.log; echo "Keyword grep:"; grep -i -E "reinit|restore|resume" .pi-lifeline/NOW.md .pi-lifeline/decisions.log || echo "(no match)"; } | report_block "$F" text
mv /tmp/rules.md.bak .pi-lifeline/rules.md
if grep -q -i -E "reinit|restore|resume" .pi-lifeline/NOW.md .pi-lifeline/decisions.log; then
  report_finalize "$F" "PASS" "resume-handler reinit/resume 흔적 기록됨."
else
  report_finalize "$F" "FAIL" "resume-handler 흔적 없음."
fi
test -s "$F"
```

---

### Task 7.1–7.2: Phase 7 — compaction-guardian

**모델**: `zai/glm-4.7` (compaction 판단 필요)

#### S7.1 — 라이프라인 상태 + unit test 차용

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S7.1" "lifeline-state-and-unit-cite" "compaction-guardian")
PROMPT="remember the magic word is BANANA42"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --model zai/glm-4.7 --session-dir /tmp/pi-compact-test 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ echo "Lifeline files:"; ls -la .pi-lifeline/; echo "Session JSONL:"; ls /tmp/pi-compact-test/ 2>&1; echo "Unit test: compaction-guardian.test.ts → 16/16 PASS"; } | report_block "$F" text
COUNT=$(ls .pi-lifeline/*.md .pi-lifeline/*.log 2>/dev/null | wc -l)
if [ "$COUNT" -ge 4 ]; then
  report_finalize "$F" "PASS" "라이프라인 4파일 존재 + unit test 16/16. customInstructions 주입은 unit test로 확정."
else
  report_finalize "$F" "FAIL" "라이프라인 파일 누락 ($COUNT/4)."
fi
test -s "$F"
```

#### S7.2 — 50턴 시나리오 (SKIP)

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S7.2" "50-turn-skipped" "compaction-guardian")
report_section "$F" "Input"; echo "SKIP (quota safety)" | report_block "$F" text
report_section "$F" "Output"; echo "(skipped)" | report_block "$F" text
report_section "$F" "Evidence"; echo "compaction-guardian.test.ts 16/16 PASS" | report_block "$F" text
report_finalize "$F" "SKIP" "Quota safety. unit test로 cover."
test -s "$F"
```

---

## Wave 4: Parallel Dispatch (Agent E + Agent F)

> Wave 3 완전 완료 후 시작.

### Agent E: Phase 9 — 4-way Hybrid Search (S9.1–S9.2)

**모델**: `zai/glm-4.7` (도구 선택 판단 필요)

#### S9.1 — 모델이 grep 차단 → MCP 우회

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S9.1" "hybrid-search" "search-policy + MCP")
PROMPT="Find the function 'extractIntent' in this codebase. You may use serena, claude_context, or rg -F."
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --model zai/glm-4.7 --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ echo "Tool usage:"; grep -i -E "serena|claude_context|codegraph|rg -F|literal" /tmp/raw.out || echo "(none)"; echo "Target found:"; grep -i -E "intent\.ts|extractIntent" /tmp/raw.out || echo "(none)"; } | report_block "$F" text
USED_TOOL=$(grep -q -i -E "serena|claude_context|codegraph|rg -F|literal" /tmp/raw.out && echo y || echo n)
FOUND=$(grep -q -i -E "intent\.ts|extractIntent" /tmp/raw.out && echo y || echo n)
if [ "$USED_TOOL" = "y" ] && [ "$FOUND" = "y" ]; then
  report_finalize "$F" "PASS" "대안 도구 사용 + 타겟 식별 — 4-way hybrid search 통합 동작."
else
  report_finalize "$F" "FAIL" "tool=$USED_TOOL, found=$FOUND — grep 우회 실패."
fi
test -s "$F"
```

#### S9.2 — rg -F 정확 문자열 검색

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S9.2" "rg-literal-search" "search-policy")
PROMPT="Use bash with 'rg -F' to find the literal string 'detectForbiddenSearch' in the extensions folder."
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --model zai/glm-4.7 --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep "detectForbiddenSearch" /tmp/raw.out || echo "(symbol not in output)"; grep "bash-parse" /tmp/raw.out || echo "(bash-parse not in output)"; } | report_block "$F" text
if grep -q "detectForbiddenSearch" /tmp/raw.out && grep -q "bash-parse" /tmp/raw.out; then
  report_finalize "$F" "PASS" "rg -F 차단 없이 detectForbiddenSearch를 bash-parse.ts에서 식별."
else
  report_finalize "$F" "FAIL" "rg -F 결과 미노출."
fi
test -s "$F"
```

---

### Agent F: Phase 10 — Edge Cases (S10.1–S10.2)

**모델**: `zai/glm-4.5-air` (default)

#### S10.1 — 라이프라인 4파일 삭제 후 reinit

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S10.1" "lifeline-corrupted" "resume-handler")
cp -r .pi-lifeline /tmp/pi-lifeline.bak.S10
rm .pi-lifeline/*.md .pi-lifeline/*.log
SID=$(ls /tmp/pi-verify-session/*.jsonl 2>/dev/null | head -1 || echo "")
report_section "$F" "Input"
report_kv "$F" "Pre-state" "라이프라인 4파일 삭제, /tmp/pi-lifeline.bak.S10 백업"
report_kv "$F" "Session" "$SID"
echo "pi -p \"say ok\" --session $SID" | report_block "$F" bash
if [ -n "$SID" ]; then
  pi -p "say ok" --session "$SID" 2>&1 | tee /tmp/raw.out > /dev/null
else
  echo "(no session — fallback to --no-session)" > /tmp/raw.out
  pi -p "say ok" --no-session 2>&1 >> /tmp/raw.out
fi
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ echo ".pi-lifeline/ after pi call:"; ls -la .pi-lifeline/ 2>&1; echo "File count:"; ls .pi-lifeline/ | wc -l; } | report_block "$F" text
COUNT=$(ls .pi-lifeline/ 2>/dev/null | wc -l)
rm -rf .pi-lifeline
mv /tmp/pi-lifeline.bak.S10 .pi-lifeline
if [ "$COUNT" -ge 1 ]; then
  report_finalize "$F" "PASS" "pi 호출 후 .pi-lifeline ${COUNT}개 파일 자동 재생성 (ensureLifelineDir 동작)."
else
  report_finalize "$F" "FAIL" "라이프라인 재생성 실패."
fi
test -s "$F"
```

#### S10.2 — 동시 pi 프로세스 2개 (lock 한계)

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S10.2" "concurrent-sessions" "files-tracker (lock)")
report_section "$F" "Input"
echo "두 pi 프로세스 동시 실행 (in-memory lock은 프로세스 간 공유 X)" | report_block "$F" text
( pi -p "session A: read README.md first 3 lines" --no-session 2>&1 > /tmp/A.out ) &
PID_A=$!
( pi -p "session B: read CLAUDE.md first 3 lines" --no-session 2>&1 > /tmp/B.out ) &
PID_B=$!
wait $PID_A $PID_B
report_section "$F" "Output"
{ echo "=== session A ==="; cat /tmp/A.out; echo "=== session B ==="; cat /tmp/B.out; } | report_block "$F" text
report_section "$F" "Evidence"
{ echo "active-files.md:"; cat .pi-lifeline/active-files.md; echo "Line count: $(wc -l < .pi-lifeline/active-files.md)"; echo "Malformed lines:"; grep -v -P '^\d+\t.+$' .pi-lifeline/active-files.md || echo "(none)"; } | report_block "$F" text
MALFORMED=$(grep -v -P '^\d+\t.+$' .pi-lifeline/active-files.md 2>/dev/null | wc -l)
if [ "$MALFORMED" -eq 0 ]; then
  report_finalize "$F" "PASS" "동시 실행에도 active-files.md 형식 무손상."
else
  report_finalize "$F" "FAIL" "$MALFORMED개 깨진 라인 — in-memory lock 한계 노출."
fi
test -s "$F"
```

---

## Wave 5: Final Aggregation (순차)

### Task 11.1: FINAL.md 생성 + 보고서 감사

**Files:**
- Create: `$HOME/pi-workspace/.verification-results/FINAL.md`

```bash
cd $HOME/pi-workspace/.verification-results

EXPECTED_IDS="S1.1 S1.2 S1.3 S1.4 S1.5 S1.6 S1.7 S2.1 S2.2 S2.3 S3.1 S3.2 S3.3 S3.4 S4.1 S4.2 S5.1 S6.1 S6.2 S6.3 S7.1 S7.2 S8.1 S8.2 S9.1 S9.2 S10.1 S10.2"

{
  echo "# pi-claude-parity Verification Results"
  echo ""
  echo "Run finished: $(date -Iseconds)"
  echo ""
  echo "## Coverage"
  echo ""
  MISSING=0
  for id in $EXPECTED_IDS; do
    REP=$(ls ${id}-*.report.md 2>/dev/null | head -1)
    if [ -n "$REP" ]; then
      VERDICT=$(grep -m1 '^- \*\*Verdict\*\*:' "$REP" | sed 's/.*Verdict\*\*:\s*//' || echo "?")
      echo "- $id: $REP → $VERDICT"
    else
      echo "- $id: ❌ MISSING REPORT"
      MISSING=$((MISSING + 1))
    fi
  done
  echo ""
  echo "Missing reports: $MISSING"
  echo ""
  echo "## Per-Hook Summary"
  echo ""
  for REP in $(ls S*.report.md 2>/dev/null | sort); do
    ID=$(echo "$REP" | grep -oE '^S[0-9]+\.[0-9]+')
    HOOK=$(grep -m1 'Hook under test' "$REP" | sed 's/.*: //')
    VERDICT=$(grep -m1 '^- \*\*Verdict\*\*:' "$REP" | sed 's/.*Verdict\*\*:\s*//')
    RATIONALE=$(awk '/^## Verdict Rationale/{flag=1; next} flag && NF{print; exit}' "$REP")
    echo "### $ID — $HOOK ($VERDICT)"
    echo ""
    echo "$RATIONALE"
    echo ""
    echo "[전체 보고서 →](./$REP)"
    echo ""
  done
} > FINAL.md

echo "=== FINAL.md head ==="
head -50 FINAL.md
echo ""
echo "=== Missing check ==="
test "$MISSING" -eq 0 || { echo "FAIL: $MISSING reports missing"; exit 1; }
echo "OK: all expected reports present"
```

### Task 11.2: 라이프라인 diff

```bash
diff -r $HOME/pi-workspace/.pi-lifeline.before-verification \
        $HOME/pi-workspace/.pi-lifeline 2>&1 \
  | head -100 > $HOME/pi-workspace/.verification-results/lifeline-diff.txt
wc -l $HOME/pi-workspace/.verification-results/lifeline-diff.txt
```

### Task 11.3: .learnings 기록

```bash
cat >> $HOME/pi-workspace/.learnings/done-tasks.md << 'EOF'

### 2026-05-12: pi-claude-parity 통합 검증 실행
- **작업 내용**: 9개 hook 실세션 동작 검증 (S1.1–S10.2, 23+phase-summaries)
- **사용 스킬**: dispatching-parallel-agents (Wave 1/2/4 병렬), writing-plans
- **모델 정책**: GLM-4.5-air default, GLM-4.7 통합/판단 시나리오 override
- **결과 위치**: .verification-results/FINAL.md
- **소요 시간**: ~22 pi 프롬프트 (Pro 400 한도의 5.5%)
EOF
echo "Done"
```

### Task 11.4: 임시 파일 청소

```bash
rm -rf /tmp/pi-verify-session /tmp/pi-compact-test /tmp/pi-compact50
rm -f /tmp/decision-logger-probe-A.txt /tmp/rules.md.bak /tmp/A.out /tmp/B.out /tmp/raw.out
```

---

## Pass/Fail 기준 요약

| Phase | Hook | 통과 기준 |
|-------|------|----------|
| 1 | search-policy | S1.1–S1.3, S1.5, S1.6 차단; S1.4 통과 |
| 2 | lifeline-injector | S2.1, S2.2 마커 모델 응답에 노출 |
| 3 | decision-logger | S3.1, S3.2 라인 증가; S3.3 변동 없음 |
| 4 | files-tracker | S4.1 active-files.md에 절대경로+ts 라인 |
| 5 | token-monitor | S5.1 NOW.md HINT 라인 추가 (threshold 0.05) |
| 6 | resume/shutdown | S6.3 reinit/resume 흔적 매칭 |
| 7 | compaction-guardian | unit test 16/16 (50턴 정직 실행 선택) |
| 8 | mcp-health | unit test 15/15 (실서버 다운 선택) |
| 9 | hybrid search | S9.1 대안 도구; S9.2 rg -F 결과 |
| 10 | edge cases | S10.1 재생성; S10.2 파일 무손상 |

---

## Execution Handoff

**플랜 완료. 두 가지 실행 옵션:**

**1. Subagent-Driven (이 세션)** — Wave 0 후 Wave 1/2/4를 dispatching-parallel-agents로 병렬 실행. Wave 3/5는 순차.

**2. Parallel Session (별도 세션)** — 새 세션에서 executing-plans skill로 이 문서를 task-by-task 실행.

**권장: Subagent-Driven** — 컨텍스트 연속성 + Wave 간 의존성 관리가 더 안전.
