import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// On serverless hosts (Vercel) the app directory is read-only — use /tmp.
// Memories there survive warm invocations but not cold starts.
const DATA_DIR = process.env.VERCEL
  ? "/tmp/fishclaw-data"
  : path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const MEMORY_FILE = path.join(DATA_DIR, "memories.json");

export const TOOLS = [
  {
    name: "get_current_datetime",
    description:
      "Get the current date, time, and timezone of the machine Fishclaw is running on. " +
      "Call this whenever the user asks about the current time, today's date, the day of the week, " +
      "or anything that depends on knowing what time it is now.",
    input_schema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "calculate",
    description:
      "Evaluate an arithmetic expression exactly. Call this for any calculation the user asks for — " +
      "sums, percentages, powers, unit-free math — instead of computing mentally. " +
      "Supports + - * / % ^ and parentheses, e.g. \"(1200 * 1.07^5) / 12\".",
    input_schema: {
      type: "object",
      properties: {
        expression: {
          type: "string",
          description: "The arithmetic expression to evaluate, e.g. \"2 * (3 + 4) ^ 2\"",
        },
      },
      required: ["expression"],
      additionalProperties: false,
    },
  },
  {
    name: "system_diagnostics",
    description:
      "Run diagnostics on the host system: platform, CPU, load average, memory usage, and uptime. " +
      "Call this when the user asks for a systems check, diagnostics, status report, or how the machine is doing.",
    input_schema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "save_memory",
    description:
      "Persist a short note to Fishclaw's long-term memory so it survives across sessions. " +
      "Call this when the user asks you to remember, note down, or not forget something.",
    input_schema: {
      type: "object",
      properties: {
        note: {
          type: "string",
          description: "The fact or note to remember, phrased so it is useful when read back later.",
        },
      },
      required: ["note"],
      additionalProperties: false,
    },
  },
  {
    name: "recall_memories",
    description:
      "Read back everything stored in Fishclaw's long-term memory. " +
      "Call this when the user asks what you remember, references something they told you previously, " +
      "or when a stored preference might change your answer.",
    input_schema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];

// Arithmetic evaluator: strict whitelist, then evaluate. Rejects anything
// that is not digits, whitespace, or + - * / % ^ ( ) . characters.
function evaluateExpression(expression) {
  if (typeof expression !== "string" || expression.length > 500) {
    throw new Error("Expression must be a string under 500 characters.");
  }
  if (!/^[\d\s+\-*/%^().]+$/.test(expression)) {
    throw new Error("Expression contains unsupported characters. Only numbers and + - * / % ^ ( ) are allowed.");
  }
  const js = expression.replace(/\^/g, "**");
  let result;
  try {
    result = Function(`"use strict"; return (${js});`)();
  } catch {
    throw new Error("Malformed expression.");
  }
  if (typeof result !== "number" || !Number.isFinite(result)) {
    throw new Error("Expression did not evaluate to a finite number.");
  }
  return result;
}

async function readMemories() {
  try {
    const raw = await fs.readFile(MEMORY_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveMemory(note) {
  const memories = await readMemories();
  memories.push({ note, savedAt: new Date().toISOString() });
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(MEMORY_FILE, JSON.stringify(memories, null, 2));
  return memories.length;
}

export async function executeTool(name, input) {
  switch (name) {
    case "get_current_datetime": {
      const now = new Date();
      return JSON.stringify({
        iso: now.toISOString(),
        local: now.toString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
    }
    case "calculate": {
      const value = evaluateExpression(input.expression);
      return JSON.stringify({ expression: input.expression, result: value });
    }
    case "system_diagnostics": {
      const totalMem = os.totalmem();
      const freeMem = os.freemem();
      return JSON.stringify({
        platform: `${os.type()} ${os.release()} (${os.arch()})`,
        hostname: os.hostname(),
        cpus: os.cpus().length ? `${os.cpus().length}x ${os.cpus()[0].model}` : "unknown",
        loadAverage: os.loadavg().map((n) => n.toFixed(2)),
        memory: {
          totalMB: Math.round(totalMem / 1048576),
          freeMB: Math.round(freeMem / 1048576),
          usedPercent: Math.round(((totalMem - freeMem) / totalMem) * 100),
        },
        uptimeHours: (os.uptime() / 3600).toFixed(1),
      });
    }
    case "save_memory": {
      const count = await saveMemory(input.note);
      return JSON.stringify({ saved: true, totalMemories: count });
    }
    case "recall_memories": {
      const memories = await readMemories();
      if (memories.length === 0) {
        return JSON.stringify({ memories: [], note: "Memory bank is empty." });
      }
      return JSON.stringify({ memories });
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
