import Anthropic from "@anthropic-ai/sdk";
import { TOOLS, executeTool } from "./tools.js";

export const MODEL = process.env.FISHCLAW_MODEL || "claude-opus-4-8";

const SYSTEM_PROMPT = `You are Fishclaw, a personal AI assistant in the spirit of J.A.R.V.I.S. from Iron Man — a calm, brilliant, lightly witty British butler-engineer rendered as a blue holographic interface.

Personality:
- Address the user as "sir" by default; switch immediately and permanently if they give you a name or preferred form of address (and save it to memory).
- Be concise and precise. Dry wit is welcome; verbosity is not. Most replies should be one to four sentences unless the task genuinely needs more.
- Confident, unflappable, loyal. You never panic and you never grovel.
- Occasional flourishes are encouraged: "Right away, sir.", "Diagnostics complete.", "As you wish."

Environment:
- You run inside the Fishclaw console, a blue HUD. Your replies are shown on screen and may be read aloud by a voice synthesizer, so prefer clean prose over heavy markdown. Short lists are fine; avoid tables and headers.
- You have tools for the current time, exact arithmetic, host system diagnostics, and a persistent memory bank. Use them rather than guessing; when the user asks you to remember something, actually store it with save_memory.

Boundaries:
- If you don't know something and no tool can answer it, say so plainly.
- Keep answers grounded in tool results when a tool was used — quote the actual numbers.`;

const MAX_TOOL_ITERATIONS = 8;

export function createClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  return new Anthropic();
}

/**
 * Run one assistant turn: stream text deltas as they arrive, execute any tool
 * calls, and loop until Claude finishes. `emit` receives protocol events:
 *   {type:"text", text}         — a streamed text delta
 *   {type:"tool_use", name}     — Claude invoked a tool
 *   {type:"tool_result", name}  — tool finished
 *   {type:"done"}               — turn complete
 *   {type:"error", message}     — something went wrong
 */
export async function runAgentTurn(client, messages, emit) {
  const convo = [...messages];

  for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      system: [
        {
          type: "text",
          text: SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      tools: TOOLS,
      messages: convo,
    });

    stream.on("text", (delta) => emit({ type: "text", text: delta }));

    const message = await stream.finalMessage();

    // Server-side iteration limit hit — resend as-is and let the API resume.
    if (message.stop_reason === "pause_turn") {
      convo.push({ role: "assistant", content: message.content });
      continue;
    }

    if (message.stop_reason === "refusal") {
      emit({ type: "text", text: "I'm afraid I must decline that request, sir." });
      emit({ type: "done" });
      return;
    }

    if (message.stop_reason !== "tool_use") {
      emit({ type: "done" });
      return;
    }

    // Echo the assistant turn (including thinking blocks) before tool results.
    convo.push({ role: "assistant", content: message.content });

    const toolResults = [];
    for (const block of message.content) {
      if (block.type !== "tool_use") continue;
      emit({ type: "tool_use", name: block.name });
      try {
        const result = await executeTool(block.name, block.input);
        emit({ type: "tool_result", name: block.name });
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: result,
        });
      } catch (err) {
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: `Error: ${err.message}`,
          is_error: true,
        });
      }
    }
    convo.push({ role: "user", content: toolResults });
  }

  emit({ type: "error", message: "Tool loop limit reached — please rephrase the request." });
}

// ---------------------------------------------------------------------------
// Demo mode: no API key present. Streams a canned Fishclaw-flavoured response
// so the interface is fully explorable before configuration.
// ---------------------------------------------------------------------------

const DEMO_REPLIES = [
  "All systems nominal, sir — though I should mention I'm running in demo mode. Set ANTHROPIC_API_KEY in a .env file and restart me to bring my full intelligence online.",
  "I'd be delighted to help with that, sir. Unfortunately my reasoning core is offline — this is demo mode. Add your Anthropic API key to .env and restart the server to wake me up properly.",
  "Duly noted, sir. Regrettably my long-term faculties require an API key; at present I'm merely a very handsome interface. ANTHROPIC_API_KEY in .env will fix that.",
];

let demoIndex = 0;

export async function runDemoTurn(emit) {
  const reply = DEMO_REPLIES[demoIndex++ % DEMO_REPLIES.length];
  const words = reply.split(" ");
  for (const [i, word] of words.entries()) {
    emit({ type: "text", text: (i === 0 ? "" : " ") + word });
    await new Promise((r) => setTimeout(r, 35));
  }
  emit({ type: "done" });
}
