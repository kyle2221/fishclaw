# ⚡ FISHCLAW

A **J.A.R.V.I.S.-style AI assistant** with a blue holographic HUD, powered by Claude.

Fishclaw is a calm, brilliant, lightly witty British butler-engineer that lives in a
glowing arc-reactor console. Talk to it by typing or by voice; it answers on screen
and (optionally) out loud.

![blue HUD](https://img.shields.io/badge/theme-blue%20HUD-38bdf8) ![node](https://img.shields.io/badge/node-%E2%89%A518-38bdf8)

## Features

- **Jarvis persona** — addresses you as "sir", dry wit, no nonsense
- **Streaming responses** — replies render token-by-token on the HUD
- **Voice in / voice out** — Web Speech API mic input and spoken replies (toggleable)
- **Agent tools** the assistant uses on its own:
  - `get_current_datetime` — the real time and timezone
  - `calculate` — exact arithmetic (no LLM math hallucinations)
  - `system_diagnostics` — CPU, memory, load, uptime of the host
  - `save_memory` / `recall_memories` — persistent notes across sessions
- **Arc-reactor HUD** — animated core that shifts state while listening/processing,
  live systems log, boot sequence, scanlines. All blue, all the time.
- **Demo mode** — no API key? The full interface still boots with canned replies.

## Quick start

```bash
npm install
cp .env.example .env      # then paste your ANTHROPIC_API_KEY into .env
npm start
```

Open **http://localhost:3000** and say hello.

Without an API key Fishclaw runs in **demo mode** — the interface works end-to-end
but replies come from a canned script that politely asks you to configure a key.

## Configuration

| Env var             | Default           | Purpose                              |
| ------------------- | ----------------- | ------------------------------------ |
| `ANTHROPIC_API_KEY` | —                 | Enables the Claude reasoning core    |
| `FISHCLAW_MODEL`    | `claude-opus-4-8` | Claude model to use                  |
| `PORT`              | `3000`            | HTTP port                            |

## How it works

```
browser (public/) ──POST /api/chat──▶ Express (server.js)
   ▲   SSE stream of {text|tool_use|tool_result|done}
   └───────────────────────────────── lib/agent.js
                                        │  streaming tool-use loop
                                        │  (adaptive thinking, prompt caching)
                                        ▼
                                     Claude API + lib/tools.js
```

The server runs a manual streaming agent loop: Claude's text deltas are forwarded
to the browser as they arrive; when Claude calls a tool, the server executes it,
feeds the result back, and continues until the turn is complete. Memories are
stored in `data/memories.json`.

## Voice notes

- Mic input uses `SpeechRecognition` (Chrome/Edge; requires HTTPS or localhost).
- Spoken replies use `speechSynthesis` and prefer a British English voice, naturally.
