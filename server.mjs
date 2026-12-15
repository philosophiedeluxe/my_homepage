import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { realpath, readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = await realpath(fileURLToPath(new URL(".", import.meta.url)));
const openInBrowser = process.platform === "win32" && process.argv.includes("--open");
const host = openInBrowser ? "127.0.0.1" : process.env.HOST || "127.0.0.1";
const requestedPort = Number(process.env.PORT || 4173);
const port = Number.isInteger(requestedPort) && requestedPort > 0 && requestedPort <= 65535 ? requestedPort : 4173;

const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".webmanifest", "application/manifest+json; charset=utf-8"],
]);

function send(response, status, body, contentType = "text/plain; charset=utf-8") {
  response.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  response.end(body);
}

const server = createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    send(response, 405, "Method not allowed");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url || "/", `http://${host}`).pathname);
  } catch {
    send(response, 400, "Bad request");
    return;
  }

  const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  let filePath = resolve(projectRoot, relativePath);
  if (filePath !== projectRoot && !filePath.startsWith(`${projectRoot}${sep}`)) {
    send(response, 403, "Forbidden");
    return;
  }

  try {
    const fileInfo = await stat(filePath);
    if (fileInfo.isDirectory()) filePath = resolve(filePath, "index.html");
    const actualPath = await realpath(filePath);
    if (actualPath !== projectRoot && !actualPath.startsWith(`${projectRoot}${sep}`)) {
      send(response, 403, "Forbidden");
      return;
    }
    const content = await readFile(actualPath);
    response.writeHead(200, {
      "Content-Type": contentTypes.get(extname(actualPath).toLowerCase()) || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
      send(response, 404, "Not found");
      return;
    }
    send(response, 500, "Server error");
  }
});

server.on("error", error => {
  if (openInBrowser && error.code === "EADDRINUSE" && error.port === port) {
    server.listen(0, host);
    return;
  }
  console.error(`Die Vorschau konnte nicht gestartet werden: ${error.message}`);
  process.exitCode = 1;
});

server.once("listening", () => {
  const address = server.address();
  const actualHost = address.family === "IPv6" ? `[${host}]` : host;
  const url = `http://${actualHost}:${address.port}/`;
  console.log(`Projekt ZERO: ${url}`);
  console.log("Strg+C beendet die Vorschau.");
  if (openInBrowser) {
    execFile("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-Command", `Start-Process -FilePath '${url}' -ErrorAction Stop`
    ], { windowsHide: true }, error => {
      if (error) console.error(`Der Standardbrowser konnte nicht geöffnet werden. Vorschau: ${url}`);
    });
  }
});

server.listen(port, host);
