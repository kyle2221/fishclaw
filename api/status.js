// Vercel serverless function: GET /api/status
export default async function handler(_req, res) {
  const { demoMode, modelName } = await import("../lib/chat-handler.js");
  res.status(200).json({ online: true, demoMode, model: modelName });
}
