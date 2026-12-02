# Project Instructions — genea

## Model policy (mandatory)

- Use DeepSeek V4 Flash 0731 (`openrouter/OpenRouter/deepseek/deepseek-v4-flash-0731`) for ALL model usage in this session, including any subagents, background agents, or delegated tasks.
- Never switch to another model — for any reason — without asking the user first. If the model is unavailable or fails, STOP and tell the user; do not substitute a different model.
- If delegation is necessary, pin the same DeepSeek model explicitly on every subagent launch.
- If the user manually changes the model in the chat picker, treat that as applying to the main chat only; ask before deciding what model subagents run on.

## Token economy (mandatory)

- Default to doing work directly in this session. Do not spawn subagents unless the task genuinely requires separate context (e.g., large independent research threads or long-running builds).
- Never launch parallel subagents. At most one subagent at a time.
- Give any subagent a narrow, bounded objective with a clear stop condition; no open-ended exploration.
- Do not start background/detached agents unless the user explicitly asks.
- Before delegating, tell the user in one line what is being delegated and why — then proceed only if it is clearly worth the tokens.
- Keep responses concise; avoid re-reading large files or re-running searches when the answer is already available.
