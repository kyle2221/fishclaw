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

const { demoMode, modelName, validateMessages, streamChat } = await import("./lib/chat-handler.js");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(ROOT, "public")));

app.get("/api/status", (_req, res) => {
  res.json({ online: true, demoMode, model: modelName });
});

app.post("/api/chat", async (req, res) => {
  const messages = req.body?.messages;
  const error = validateMessages(messages);
  if (error) return res.status(400).json({ error });
  await streamChat(messages, res);
});

app.listen(PORT, () => {
  const mode = demoMode ? "DEMO MODE (no ANTHROPIC_API_KEY — canned responses)" : `online — model: ${modelName}`;
  console.log(`\n  ⚡ FISHCLAW ${mode}`);
  console.log(`  ⚡ Console at http://localhost:${PORT}\n`);
});
