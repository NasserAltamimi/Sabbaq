import { defineConfig, loadEnv } from "vite";
import { mkdir, appendFile } from "node:fs/promises";
import { join } from "node:path";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  function install(server) {
    server.middlewares.use("/api/events", async (req, res) => {
      if (env.VITE_SEND_EVENTS !== "true") {
        res.writeHead(404).end();
        return;
      }
      if (req.method !== "POST") {
        res.writeHead(405, { Allow: "POST" }).end();
        return;
      }
      try {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (Buffer.byteLength(body) > 8192) {
            res.writeHead(413).end();
            return;
          }
        }
        const e = JSON.parse(body);
        if (
          !/^[a-f0-9-]{36}$/i.test(e.session_id) ||
          !Number.isInteger(e.seq) ||
          e.seq < 1 ||
          typeof e.type !== "string" ||
          typeof e.screen !== "string" ||
          !Number.isFinite(Date.parse(e.ts)) ||
          !e.payload ||
          typeof e.payload !== "object"
        )
          throw Error();
        const dir = join(process.cwd(), ".local-data", "events");
        await mkdir(dir, { recursive: true });
        await appendFile(
          join(dir, e.session_id + ".ndjson"),
          JSON.stringify(e) + "\n",
        );
        res.writeHead(204).end();
      } catch {
        res.writeHead(400).end();
      }
    });
  }
  return {
    plugins: [
      {
        name: "local-demo-events",
        configureServer: install,
        configurePreviewServer: install,
      },
    ],
  };
});
