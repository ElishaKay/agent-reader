import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_ROOT = path.join(os.tmpdir(), 'agent-reader');

function sanitizeName(name) {
  const value = String(name || 'output').trim();
  return value.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'output';
}

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

export function getOutputRoot(outDir) {
  return outDir ? path.resolve(outDir) : DEFAULT_ROOT;
}

export async function createOutputDir(name = 'output', outDir) {
  const rootDir = getOutputRoot(outDir);
  await ensureDir(rootDir);

  const shortId = randomUUID().slice(0, 8);
  const dirName = `${sanitizeName(path.parse(name).name)}-${shortId}`;
  const finalDir = path.join(rootDir, dirName);
  await ensureDir(finalDir);

  return finalDir;
}

async function getDirSize(targetPath) {
  const stat = await fs.stat(targetPath);
  if (!stat.isDirectory()) {
    return stat.size;
  }

  let total = 0;
  const entries = await fs.readdir(targetPath, { withFileTypes: true });
  for (const entry of entries) {
    const entryPath = path.join(targetPath, entry.name);
    if (entry.isDirectory()) {
      total += await getDirSize(entryPath);
    } else if (entry.isFile()) {
      const fileStat = await fs.stat(entryPath);
      total += fileStat.size;
    }
  }

  return total;
}

export async function cleanOldOutputs(maxAgeDays = 7, outDir) {
  const rootDir = getOutputRoot(outDir);
  await ensureDir(rootDir);

  const cutoffMs = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
  const entries = await fs.readdir(rootDir, { withFileTypes: true });

  let deletedCount = 0;
  let reclaimedBytes = 0;

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const fullPath = path.join(rootDir, entry.name);
    const stat = await fs.stat(fullPath);
    if (stat.mtimeMs > cutoffMs) {
      continue;
    }

    reclaimedBytes += await getDirSize(fullPath);
    await fs.rm(fullPath, { recursive: true, force: true });
    deletedCount += 1;
  }

  return {
    deletedCount,
    reclaimedBytes,
    rootDir,
  };
}
