import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
};

/** Sajikan hasil `npm run build`. Mengembalikan false bila berkas tidak ada. */
export async function serveStatic(distDir, pathname, response, headOnly = false) {
  let relative;
  try { relative = decodeURIComponent(pathname); } catch { return false; }
  const file = resolve(distDir, `.${relative === "/" ? "/index.html" : relative}`);
  const ext = extname(file).toLowerCase();
  if (!file.startsWith(distDir + sep) || !TYPES[ext]) return false;
  let content;
  try { content = await readFile(file); } catch { return false; }
  response.writeHead(200, {
    "Content-Type": TYPES[ext],
    // Nama berkas di /assets memuat hash isi, jadi aman disimpan lama. Sisanya selalu dicek ulang.
    "Cache-Control": relative.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
  });
  response.end(headOnly ? undefined : content);
  return true;
}