import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Minimal .env loader (no dependency): KEY=VALUE lines, # comments.
const ROOT = path.dirname(fileURLToPath(import.meta.url));
try {
  const env = fs.readFileSync(path.join(ROOT, ".env"), "utf8");
  for (const line of env.split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith("#") && !(m[1] in process.env) && m[2] !== "") {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
} catch {
  // no .env file — fine
}

const { createClient, runAgentTurn, runDemoTurn, MODEL } = await import("./lib/agent.js");

const app = express();
const PORT = process.env.PORT || 3000;
const client = createClient();
const demoMode = client === null;

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(ROOT, "public")));

app.get("/api/status", (_req, res) => {
  res.json({ online: true, demoMode, model: demoMode ? "demo-core" : MODEL });
});

app.post("/api/chat", async (req, res) => {
  const { messages } = req.body ?? {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "Body must include a non-empty messages array." });
  }
  const valid = messages.every(
    (m) =>
      m &&
      (m.role === "user" || m.role === "assistant") &&
      typeof m.content === "string" &&
      m.content.length > 0
  );
  if (!valid || messages[messages.length - 1].role !== "user") {
    return res.status(400).json({ error: "Messages must alternate user/assistant strings, ending with a user message." });
  }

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
});

function friendlyError(err) {
  const name = err?.constructor?.name ?? "";
  if (name === "AuthenticationError") return "Authentication failure — check ANTHROPIC_API_KEY.";
  if (name === "RateLimitError") return "Rate limited by the API — give me a moment, sir.";
  if (name === "APIConnectionError") return "I can't reach the Anthropic API — check the network connection.";
  if (typeof err?.status === "number" && err.status >= 500) return "The API is having a moment — try again shortly.";
  console.error("[fishclaw] chat error:", err);
  return "An unexpected fault occurred in my reasoning core.";
}

app.listen(PORT, () => {
  const mode = demoMode ? "DEMO MODE (no ANTHROPIC_API_KEY — canned responses)" : `online — model: ${MODEL}`;
  console.log(`\n  ⚡ FISHCLAW ${mode}`);
  console.log(`  ⚡ Console at http://localhost:${PORT}\n`);
});
