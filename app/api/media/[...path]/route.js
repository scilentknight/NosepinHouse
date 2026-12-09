import { readFile, stat } from "fs/promises";
import path from "path";

const UPLOAD_ROOT = path.join(process.cwd(), "public", "uploads");
const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif" };

/**
 * Fallback for /uploads/* (see the afterFiles rewrite in next.config.mjs). `next start` only serves
 * public files that existed at startup, so images uploaded later are streamed from disk here.
 * Only image files inside public/uploads can be read; upload names are random UUIDs, so they are
 * cached as immutable.
 */
export async function GET(_request, { params }) {
  const { path: segments } = await params;
  const target = path.resolve(UPLOAD_ROOT, ...segments);
  const type = TYPES[path.extname(target).toLowerCase()];
  if (!type || !target.startsWith(UPLOAD_ROOT + path.sep)) return new Response("Not found", { status: 404 });
  try {
    const info = await stat(target);
    if (!info.isFile()) return new Response("Not found", { status: 404 });
    const body = await readFile(target);
    return new Response(body, {
      headers: {
        "Content-Type": type,
        "Content-Length": String(info.size),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
