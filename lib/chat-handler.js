import { createClient, runAgentTurn, runDemoTurn, MODEL } from "./agent.js";

const client = createClient();

export const demoMode = client === null;
export const modelName = demoMode ? "demo-core" : MODEL;

/** Returns an error string if the payload is invalid, otherwise null. */
export function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return "Body must include a non-empty messages array.";
  }
  const valid = messages.every(
    (m) =>
      m &&
      (m.role === "user" || m.role === "assistant") &&
      typeof m.content === "string" &&
      m.content.length > 0
  );
  if (!valid || messages[messages.length - 1].role !== "user") {
    return "Messages must alternate user/assistant strings, ending with a user message.";
  }
  return null;
}

/** Stream one assistant turn to `res` as server-sent events. */
export async function streamChat(messages, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });

  const emit = (event) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  try {
    if (demoMode) {
      await runDemoTurn(emit);
    } else {
      await runAgentTurn(client, messages, emit);
    }
  } catch (err) {
    emit({ type: "error", message: friendlyError(err) });
  }
  res.end();
}

function friendlyError(err) {
  const name = err?.constructor?.name ?? "";
  if (name === "AuthenticationError") return "Authentication failure — check ANTHROPIC_API_KEY.";
  if (name === "RateLimitError") return "Rate limited by the API — give me a moment, sir.";
  if (name === "APIConnectionError") return "I can't reach the Anthropic API — check the network connection.";
  if (typeof err?.status === "number" && err.status >= 500) return "The API is having a moment — try again shortly.";
  console.error("[fishclaw] chat error:", err);
  return "An unexpected fault occurred in my reasoning core.";
}
