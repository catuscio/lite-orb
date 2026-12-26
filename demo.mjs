import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 4173);
const host = "127.0.0.1";
const routes = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ...["orb", "audio", "motion", "palettes", "quality", "shaders"].map((name) => [
    `/dist/${name}.js`,
    `dist/${name}.js`,
  ]),
]);

const server = createServer(async (request, response) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  const file = routes.get(request.url.split("?")[0]);
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(new URL(file, import.meta.url));
    const type = file.endsWith(".html") ? "text/html" : "text/javascript";
    response.writeHead(200, { "Content-Type": type + "; charset=utf-8" });
    response.end(data);
  } catch {
    response.writeHead(404).end("Run npm run build first.");
  }
});

server.listen(port, host, () => {
  console.log(`Lite Orb  http://${host}:${server.address().port}/`);
});
