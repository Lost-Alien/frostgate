import http from "node:http";
import crypto from "node:crypto";
import { createRuntimeDepsFromEnv, handleHttpRequest } from "./server.js";

const port = Number(process.env.PORT || 8787);
const deps = createRuntimeDepsFromEnv();

const server = http.createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const rawBody = Buffer.concat(chunks).toString("utf8");
  const url = new URL(req.url || "/", `http://localhost:${port}`);
  const query: Record<string, string | undefined> = {};
  url.searchParams.forEach((v, k) => {
    query[k] = v;
  });
  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.headers)) {
    headers[k] = Array.isArray(v) ? v.join(",") : v;
  }

  const out = await handleHttpRequest(
    {
      method: req.method || "GET",
      path: url.pathname,
      query,
      headers,
      rawBody,
      awsRequestId: `local-${crypto.randomBytes(4).toString("hex")}`,
    },
    deps
  );

  res.writeHead(out.statusCode, out.headers);
  res.end(out.body);
});

server.listen(port, () => {
  console.log(`FrostGate local API running on http://localhost:${port} (store: ${deps.store.mode})`);
});
