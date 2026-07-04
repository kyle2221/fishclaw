/* ================= FISHCLAW console ================= */

const chatLog = document.getElementById("chat-log");
const inputForm = document.getElementById("input-form");
const chatInput = document.getElementById("chat-input");
const sendBtn = document.getElementById("send-btn");
const micBtn = document.getElementById("mic-btn");
const ttsBtn = document.getElementById("tts-btn");
const reactor = document.getElementById("reactor");
const reactorLabel = document.getElementById("reactor-label");
const syslogList = document.getElementById("syslog-list");
const pillModel = document.getElementById("pill-model");
const pillState = document.getElementById("pill-state");
const pillClock = document.getElementById("pill-clock");

// Full conversation history sent to the server on every turn.
const history = [];
let busy = false;
let ttsEnabled = false;

/* ---------------- boot sequence ---------------- */

const BOOT_LINES = [
  "FISHCLAW v1.0 — initializing…",
  "> reactor core ........ ONLINE",
  "> holographic HUD ..... ONLINE",
  "> voice synthesis ..... ONLINE",
  "> memory bank ......... MOUNTED",
  "> reasoning core ...... LINKING",
  "",
  "Good day. All systems at your disposal.",
];

async function bootSequence() {
  const bootText = document.getElementById("boot-text");
  for (const line of BOOT_LINES) {
    bootText.textContent += line + "\n";
    await sleep(line ? 220 : 120);
  }
  await sleep(500);
  document.getElementById("boot-overlay").classList.add("done");
  greet();
}

function greet() {
  addMessage(
    "assistant",
    "At your service, sir. Ask me anything — I can check the time, run calculations, " +
      "perform system diagnostics, and remember what matters to you."
  );
  chatInput.focus();
}

/* ---------------- status + clock ---------------- */

async function loadStatus() {
  try {
    const res = await fetch("/api/status");
    const s = await res.json();
    pillModel.textContent = `MODEL ${s.model.toUpperCase()}`;
    if (s.demoMode) {
      pillState.textContent = "DEMO MODE";
      pillState.className = "pill warn";
      logSys("reasoning core offline — demo mode", true);
    } else {
      pillState.textContent = "ONLINE";
      pillState.className = "pill on";
      logSys("reasoning core linked", true);
    }
  } catch {
    pillState.textContent = "OFFLINE";
    pillState.className = "pill warn";
  }
}

setInterval(() => {
  pillClock.textContent = new Date().toLocaleTimeString([], { hour12: false });
}, 500);

/* ---------------- chat ---------------- */

inputForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (text && !busy) sendMessage(text);
});

async function sendMessage(text) {
  busy = true;
  sendBtn.disabled = true;
  chatInput.value = "";
  stopSpeaking();

  addMessage("user", text);
  history.push({ role: "user", content: text });

  setReactor("thinking", "PROCESSING");
  const bubble = addMessage("assistant", "", { streaming: true });
  let assistantText = "";

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history }),
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

    for await (const event of readSSE(res.body)) {
      if (event.type === "text") {
        assistantText += event.text;
        renderStreaming(bubble, assistantText);
      } else if (event.type === "tool_use") {
        logSys(`engaging ${event.name}…`, true);
      } else if (event.type === "tool_result") {
        logSys(`${event.name} complete`);
      } else if (event.type === "error") {
        assistantText = assistantText || event.message;
        renderFinal(bubble, assistantText, true);
      }
    }
  } catch (err) {
    assistantText = assistantText || "Connection to my core was interrupted, sir.";
    renderFinal(bubble, assistantText, true);
    logSys("link error: " + err.message, true);
  }

  renderFinal(bubble, assistantText || "…");
  history.push({ role: "assistant", content: assistantText || "…" });
  if (ttsEnabled && assistantText) speak(assistantText);

  setReactor("", "IDLE");
  busy = false;
  sendBtn.disabled = false;
  chatInput.focus();
}

/** Parse a fetch body as server-sent events, yielding decoded JSON objects. */
async function* readSSE(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop();
    for (const part of parts) {
      const line = part.trim();
      if (line.startsWith("data: ")) {
        try {
          yield JSON.parse(line.slice(6));
        } catch {
          /* skip malformed frame */
        }
      }
    }
  }
}

/* ---------------- rendering ---------------- */

function addMessage(role, text, { streaming = false } = {}) {
  const wrap = document.createElement("div");
  wrap.className = `msg ${role}`;
  const who = document.createElement("div");
  who.className = "who";
  who.textContent = role === "user" ? "YOU" : "FISHCLAW";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  wrap.append(who, bubble);
  chatLog.appendChild(wrap);

  if (streaming) {
    renderStreaming(bubble, text);
  } else {
    bubble.append(...formatText(text));
  }
  chatLog.scrollTop = chatLog.scrollHeight;
  return bubble;
}

function renderStreaming(bubble, text) {
  bubble.replaceChildren(...formatText(text));
  const cursor = document.createElement("span");
  cursor.className = "cursor";
  bubble.appendChild(cursor);
  chatLog.scrollTop = chatLog.scrollHeight;
}

function renderFinal(bubble, text, isError = false) {
  bubble.replaceChildren(...formatText(text));
  if (isError) bubble.closest(".msg").classList.add("error");
  chatLog.scrollTop = chatLog.scrollHeight;
}

/** Safe minimal formatting: text nodes plus <code> for `inline code`. */
function formatText(text) {
  const nodes = [];
  const parts = String(text).split(/(`[^`\n]+`)/g);
  for (const part of parts) {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      const code = document.createElement("code");
      code.textContent = part.slice(1, -1);
      nodes.push(code);
    } else if (part) {
      nodes.push(document.createTextNode(part));
    }
  }
  return nodes;
}

/* ---------------- reactor + syslog ---------------- */

function setReactor(state, label) {
  reactor.className = "reactor" + (state ? ` ${state}` : "");
  reactorLabel.textContent = label;
  reactorLabel.className = "reactor-label" + (state ? " active" : "");
}

function logSys(text, hot = false) {
  const li = document.createElement("li");
  li.textContent = text;
  if (hot) li.className = "hot";
  syslogList.appendChild(li);
  while (syslogList.children.length > 40) syslogList.firstChild.remove();
  syslogList.scrollTop = syslogList.scrollHeight;
}

/* ---------------- voice input (Web Speech API) ---------------- */

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null;

if (SpeechRec) {
  recognizer = new SpeechRec();
  recognizer.lang = "en-US";
  recognizer.interimResults = false;
  recognizer.maxAlternatives = 1;

  recognizer.onresult = (e) => {
    const transcript = e.results[0][0].transcript.trim();
    if (transcript) sendMessage(transcript);
  };
  recognizer.onend = () => {
    micBtn.classList.remove("recording");
    if (!busy) setReactor("", "IDLE");
  };
  recognizer.onerror = () => logSys("voice input error", true);
} else {
  micBtn.title = "Voice input not supported in this browser";
}

micBtn.addEventListener("click", () => {
  if (!recognizer || busy) return;
  if (micBtn.classList.contains("recording")) {
    recognizer.stop();
    return;
  }
  micBtn.classList.add("recording");
  setReactor("listening", "LISTENING");
  logSys("listening…", true);
  recognizer.start();
});

/* ---------------- voice output ---------------- */

function pickVoice() {
  const voices = speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "en-GB" && /male|daniel|arthur/i.test(v.name)) ||
    voices.find((v) => v.lang === "en-GB") ||
    voices.find((v) => v.lang.startsWith("en")) ||
    null
  );
}

function speak(text) {
  if (!("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(text.replace(/`/g, ""));
  const voice = pickVoice();
  if (voice) utterance.voice = voice;
  utterance.rate = 1.02;
  utterance.pitch = 0.9;
  speechSynthesis.speak(utterance);
}

function stopSpeaking() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}

ttsBtn.addEventListener("click", () => {
  ttsEnabled = !ttsEnabled;
  ttsBtn.classList.toggle("active", ttsEnabled);
  logSys(ttsEnabled ? "voice replies enabled" : "voice replies muted");
  if (!ttsEnabled) stopSpeaking();
});

/* ---------------- init ---------------- */

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

loadStatus();
bootSequence();
