// Nexora AI server. The OpenAI key stays on the server and is never sent to browsers.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.OPENAI_API_KEY;
const TEXT_MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const PUBLIC_DIR = path.resolve(__dirname, "public");
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 12;
const requests = new Map();
const mime = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png", ".ico":"image/x-icon" };

function send(res, status, data, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" });
  res.end(type.startsWith("application/json") ? JSON.stringify(data) : data);
}
function rateLimited(req) {
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
  const now = Date.now();
  const entry = requests.get(ip);
  if (!entry || now - entry.start >= WINDOW_MS) { requests.set(ip, { start: now, count: 1 }); return false; }
  entry.count += 1;
  return entry.count > MAX_REQUESTS;
}
function readBody(req, maxBytes = 100_000) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", chunk => {
      raw += chunk;
      if (Buffer.byteLength(raw) > maxBytes) { reject(new Error("Request too large.")); req.destroy(); }
    });
    req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch { reject(new Error("Invalid JSON.")); } });
    req.on("error", reject);
  });
}
async function callOpenAI(endpoint, payload) {
  if (!API_KEY) throw new Error("The site owner has not configured the OpenAI API key yet.");
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || `OpenAI request failed (${response.status}).`);
  return data;
}
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/api/health") return send(res, 200, { ok: true, configured: Boolean(API_KEY) });
    if (req.method === "POST" && (url.pathname === "/api/chat" || url.pathname === "/api/image")) {
      if (rateLimited(req)) return send(res, 429, { error: "Too many requests. Please wait a minute and try again." });
      if (url.pathname === "/api/chat") {
        const body = await readBody(req);
        const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
        const task = String(body.task || "chat").slice(0, 40);
        const input = messages.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 8000) }));
        if (!input.length || !input.some(m => m.role === "user" && m.content.trim())) return send(res, 400, { error: "Please enter a message." });
        const data = await callOpenAI("https://api.openai.com/v1/responses", {
          model: TEXT_MODEL,
          instructions: `You are Nexora AI, a helpful all-in-one assistant. Current mode: ${task}. Be accurate, clear, and useful. If asked to write, produce polished content. If uncertain, say so.`,
          input,
          max_output_tokens: 1200
        });
        const answer = (data.output || []).flatMap(item => item.content || []).filter(c => c.type === "output_text").map(c => c.text).join("\n");
        return send(res, 200, { answer: answer || "I couldn't create a response. Please try again." });
      }
      const body = await readBody(req);
      const prompt = String(body.prompt || "").trim().slice(0, 2500);
      if (!prompt) return send(res, 400, { error: "Describe the image you want to create." });
      const data = await callOpenAI("https://api.openai.com/v1/images/generations", { model: "gpt-image-1", prompt, size: "1024x1024" });
      return send(res, 200, { image: data.data?.[0]?.b64_json ? `data:image/png;base64,${data.data[0].b64_json}` : null });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Method not allowed." });
    let relative;
    try { relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname); }
    catch { return send(res, 400, { error: "Bad URL." }); }
    const full = path.resolve(PUBLIC_DIR, "." + relative);
    if (full !== PUBLIC_DIR && !full.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, { error: "Forbidden." });
    fs.readFile(full, (err, content) => {
      if (err) return send(res, 404, { error: "Not found." });
      const type = mime[path.extname(full)] || "application/octet-stream";
      res.writeHead(200, { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache" });
      res.end(req.method === "HEAD" ? undefined : content);
    });
  } catch (error) {
    if (!res.headersSent) send(res, 500, { error: error.message || "Something went wrong." });
  }
});
server.listen(PORT, "0.0.0.0", () => console.log(`Nexora AI listening on port ${PORT}`));
