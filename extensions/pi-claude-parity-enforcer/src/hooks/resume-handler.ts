import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  verifyLifelineFiles,
  ensureLifelineDir,
  appendLine,
} from "../lifeline/io.js";
import { NOW_MD, DECISIONS_LOG } from "../lifeline/paths.js";

export interface ResumeHandlerOptions {
  nowPath?: string;
  decisionsPath?: string;
}

export function registerResumeHandler(
  pi: ExtensionAPI,
  options: ResumeHandlerOptions = {},
): void {
  const nowPath = options.nowPath ?? NOW_MD;
  const decisionsPath = options.decisionsPath ?? DECISIONS_LOG;

  pi.on("session_start", async (event) => {
    if (event.reason !== "resume") return;

    const ok = await verifyLifelineFiles();
    const ts = new Date().toISOString();

    if (!ok) {
      // 라이프라인 손상/누락 → 재생성 초기화
      await ensureLifelineDir();
      await appendLine(
        nowPath,
        `\n[${ts}] RESUME: lifeline files missing, reinitializing\n`,
      );
      await appendLine(
        decisionsPath,
        `${ts} | resume-reinit | some files were missing\n`,
      );
    } else {
      await appendLine(
        nowPath,
        `\n[${ts}] RESUME: session restored from ${event.previousSessionFile ?? "previous session"}\n`,
      );
    }

    // 다음 세션에서 MCP 인덱서 새로고침을 위한 힌트 (LLM이 직접 tool 호출)
    // LRN-20260509-004: MCP refresh는 before_agent_start.message로 LLM에 지시해야 함
    // session_start는 void-only이므로 NOW.md 기록으로 대체
    await appendLine(
      nowPath,
      `[${ts}] ACTION: refresh MCP indexers (serena, claude_context, codegraph)\n`,
    );
  });
}
