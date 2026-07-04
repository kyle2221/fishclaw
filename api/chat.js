// Vercel serverless function: POST /api/chat
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "POST only." });
    return;
  }
  const { validateMessages, streamChat } = await import("../lib/chat-handler.js");
  const messages = req.body?.messages;
  const error = validateMessages(messages);
  if (error) {
    res.status(400).json({ error });
    return;
  }
  await streamChat(messages, res);
}
