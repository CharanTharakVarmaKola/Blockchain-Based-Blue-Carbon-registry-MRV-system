import { createHash } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const projectDirectory = path.resolve(backendDirectory, "..");
const evidenceDirectory = path.join(backendDirectory, "evidence");

async function firstReadablePath(paths) {
  for (const candidate of paths) {
    try {
      await access(candidate);
      return candidate;
    } catch {}
  }

  throw new Error("Evidence file reference could not be found.");
}

async function readEvidenceFile(file) {
  if (typeof file === "string") {
    const sourcePath = await firstReadablePath([
      path.resolve(backendDirectory, file),
      path.resolve(projectDirectory, file),
      path.resolve(projectDirectory, "data-pipeline", file),
      path.resolve(projectDirectory, "data-pipeline", "sample_data", path.basename(file)),
    ]);
    return { contents: await readFile(sourcePath), originalName: path.basename(sourcePath) };
  }

  if (file?.buffer) {
    return {
      contents: Buffer.from(file.buffer),
      originalName: path.basename(file.originalname || "upload.bin"),
    };
  }

  if (file?.path) {
    const sourcePath = path.resolve(file.path);
    return {
      contents: await readFile(sourcePath),
      originalName: path.basename(file.originalname || sourcePath),
    };
  }

  throw new TypeError("Evidence must be a file path or an uploaded-file object.");
}

export async function storeEvidence(file) {
  const { contents, originalName } = await readEvidenceFile(file);
  const hash = createHash("sha256").update(contents).digest("hex");
  const localFileName = `${hash}${path.extname(originalName)}`;
  const destinationPath = path.join(evidenceDirectory, localFileName);

  await mkdir(evidenceDirectory, { recursive: true });
  try {
    await access(destinationPath);
  } catch {
    await writeFile(destinationPath, contents);
  }

  return {
    localPath: path.posix.join("evidence", localFileName),
    hash,
  };
}
