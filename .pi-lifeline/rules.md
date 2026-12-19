# PI Session Rules

## Search Policy
- Text search via grep/rg without -F/--literal flag is BLOCKED
- Use `rg -F "exact string"` for literal search
- Use Serena MCP (symbol lookup), Claude Context MCP (semantic), or CodeGraph MCP (graph) for code search

## 4-Way Hybrid Search Strategy
1. **Serena** (`serena_*`): Symbol definitions, references, class/function lookup
2. **Claude Context** (`claude_context_*`): Semantic similarity, conceptual search
3. **CodeGraph** (`codegraph_*`): Call graphs, dependency chains
4. **ripgrep -F**: Exact string/pattern matching (only allowed search CLI)

## Code Quality
- Max 600 lines per file — split if exceeded
- TDD: write failing test before implementation
- No mock/fake data in production paths

## Lifeline Maintenance
- Update NOW.md with current context before long gaps
- Log major decisions to decisions.log
- Keep active-files.md current (auto-managed by files-tracker hook)
