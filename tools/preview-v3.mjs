import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../app/", import.meta.url));
const port = Number(process.argv[2] || 8743);
const types = { ".html":"text/html", ".css":"text/css", ".js":"text/javascript", ".mjs":"text/javascript",
  ".ttf":"font/ttf", ".svg":"image/svg+xml", ".png":"image/png", ".webmanifest":"application/manifest+json" };
http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url,"http://127.0.0.1");
    if (url.pathname === "/api/ai/import") {
      res.writeHead(503,{"Content-Type":"application/json"}).end(JSON.stringify({code:"ai_not_configured"})); return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
    const file = path.resolve(root,"." + decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
    const rel = path.relative(root,file);
    if (rel.startsWith("..") || path.isAbsolute(rel)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200,{"Content-Type":types[path.extname(file)] || "application/octet-stream","Cache-Control":"no-cache"});
    res.end(req.method === "HEAD" ? undefined : data);
  } catch { res.writeHead(404).end(); }
}).listen(port,"127.0.0.1",()=>console.log("RE:MEMORY · http://127.0.0.1:" + port + "/"));
