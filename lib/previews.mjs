import { mkdir, readdir, rename, rm, stat, utimes } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

// Both static builds and Express use the same display copies. Never modify the
// source folders, which are read-only mounts under Compose.
const pending = new Map();

export function ensurePreview(root, source, id) {
  if (!["inside", "outside"].includes(source) || !/^\d{3,16}$/.test(id)) {
    throw new Error("Invalid preview path");
  }
  const name = source + "-" + id;
  const original = join(root, "images", source, name + ".jpg");
  const directory = join(root, "previews");
  const output = join(directory, name + ".webp");
  if (pending.has(output)) return pending.get(output);
  const job = async () => {
    const input = await stat(original);
    const cached = await stat(output).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (cached && Math.abs(cached.mtimeMs - input.mtimeMs) < 1) return output;
    await mkdir(directory, { recursive: true });
    const temp = output + "." + process.pid + ".tmp";
    try {
      await sharp(original).autoOrient()
        .resize(512, 512, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82, effort: 2 }).toFile(temp);
      await utimes(temp, new Date(), input.mtime);
      await rename(temp, output);
    } finally {
      await rm(temp, { force: true });
    }
    return output;
  };
  const task = job().finally(() => pending.delete(output));
  pending.set(output, task);
  return task;
}

export async function buildPreviews(root, data) {
  const sources = { inside: data.inside.EVENTS, outside: data.outside.DOCS };
  const files = new Set();
  for (const [source, records] of Object.entries(sources)) {
    for (const record of records) {
      const id = String(record.id).padStart(3, "0");
      try {
        await ensurePreview(root, source, id);
        files.add(source + "-" + id + ".webp");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
  }
  const directory = join(root, "previews");
  await mkdir(directory, { recursive: true });
  for (const name of await readdir(directory)) {
    if (/^(inside|outside)-\d+\.webp$/.test(name) && !files.has(name)) await rm(join(directory, name));
  }
}
