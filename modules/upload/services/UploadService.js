import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import sharp from "sharp";
import AppError from "@/core/errors/AppError";

const ALLOWED_FOLDERS = ["categories", "brands", "products", "variants", "banners", "invoices", "payment", "avatars"];
const ALLOWED_MIME = new Set(["image/jpg", "image/jpeg", "image/png", "image/webp", "image/gif"]);
// Formats sharp must detect from the file bytes (the browser-supplied MIME type is not trusted).
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp", "gif"]);
const MAX_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_PIXELS = 40_000_000; // decompression-bomb guard
const MAX_EDGE = { avatars: 512, default: 2000 };

export default class UploadService {
  /**
   * Validates and normalises an uploaded image:
   *  - size and declared type checked first (cheap), then the bytes are decoded by sharp, so a
   *    renamed script or HTML file is rejected;
   *  - EXIF metadata (including GPS location) is stripped and orientation applied;
   *  - long edge capped (2000px, avatars 512px) and re-encoded as WebP (GIF kept, to preserve
   *    animation). Originals from phones are often 3–6 MB; the stored file is typically < 400 KB.
   */
  async storeImage(file, folder) {
    if (!(file instanceof File)) throw new AppError("No file provided", 400);
    if (!ALLOWED_MIME.has(file.type)) throw new AppError("Unsupported file type. Use JPG, JPEG, PNG, WEBP, or GIF.", 400);
    if (file.size > MAX_SIZE_BYTES) throw new AppError("File exceeds the 10MB limit", 400);

    const input = Buffer.from(await file.arrayBuffer());
    let metadata;
    try {
      metadata = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
    } catch {
      throw new AppError("The file is not a valid image.", 400);
    }
    if (!ALLOWED_FORMATS.has(metadata.format)) throw new AppError("Unsupported image format.", 400);

    const isGif = metadata.format === "gif";
    const maxEdge = MAX_EDGE[folder] ?? MAX_EDGE.default;
    let pipeline = sharp(input, { limitInputPixels: MAX_PIXELS, animated: isGif }).rotate();
    pipeline = pipeline.resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true });
    const output = isGif ? await pipeline.gif().toBuffer() : await pipeline.webp({ quality: 82 }).toBuffer();

    const filename = `${randomUUID()}.${isGif ? "gif" : "webp"}`;
    const uploadDir = path.join(process.cwd(), "public", "uploads", folder);
    await mkdir(uploadDir, { recursive: true });
    await writeFile(path.join(uploadDir, filename), output);
    return { url: `/uploads/${folder}/${filename}` };
  }

  async uploadAdminFile(file, folder) {
    if (typeof folder !== "string" || !ALLOWED_FOLDERS.includes(folder)) {
      throw new AppError("Invalid upload folder", 400);
    }
    return this.storeImage(file, folder);
  }

  async uploadUserAvatar(file) {
    return this.storeImage(file, "avatars");
  }
}
