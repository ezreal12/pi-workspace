import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerSearchPolicy } from "./hooks/search-policy.js";
import { registerLifelineInjector } from "./hooks/lifeline-injector.js";
import { registerCompactionGuardian } from "./hooks/compaction-guardian.js";
import { registerDecisionLogger } from "./hooks/decision-logger.js";
import { registerFilesTracker } from "./hooks/files-tracker.js";
import { registerResumeHandler } from "./hooks/resume-handler.js";
import { registerShutdownHandler } from "./hooks/shutdown-handler.js";
import { registerTokenMonitor } from "./hooks/token-monitor.js";
import { registerMcpHealth } from "./hooks/mcp-health.js";

export default function enforcer(pi: ExtensionAPI): void {
  // 등록 순서 = 실행 우선순위
  // tool_call: search-policy first (block 판정)
  registerSearchPolicy(pi);
  // before_agent_start: lifeline-injector then mcp-health
  registerLifelineInjector(pi);
  // session_before_compact
  registerCompactionGuardian(pi);
  // tool_result handlers (independent)
  registerDecisionLogger(pi);
  registerFilesTracker(pi);
  // mcp-health: tool_result + before_agent_start
  registerMcpHealth(pi);
  // session lifecycle
  registerResumeHandler(pi);
  registerShutdownHandler(pi);
  // turn_end
  registerTokenMonitor(pi);
}
