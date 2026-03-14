import { promises as fs } from 'node:fs';
import path from 'node:path';

async function resolveWithNearestParent(targetPath) {
  const absoluteTarget = path.resolve(targetPath);
  try {
    const realTarget = await fs.realpath(absoluteTarget);
    return { ok: true, realTarget };
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      return { ok: false };
    }
  }

  const missingSegments = [];
  let cursor = absoluteTarget;

  while (true) {
    const parent = path.dirname(cursor);
    if (parent === cursor) {
      return { ok: false };
    }
    missingSegments.push(path.basename(cursor));
    cursor = parent;

    try {
      const realParent = await fs.realpath(cursor);
      return {
        ok: true,
        realTarget: path.join(realParent, ...missingSegments.reverse()),
      };
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        return { ok: false };
      }
    }
  }
}

export async function assertWithinBase(targetPath, baseDir) {
  if (!baseDir) {
    return false;
  }

  let realBase;
  try {
    realBase = await fs.realpath(path.resolve(baseDir));
  } catch {
    return false;
  }

  const resolved = await resolveWithNearestParent(targetPath);
  if (!resolved.ok) {
    return false;
  }

  const relative = path.relative(realBase, resolved.realTarget);
  if (!relative) {
    return true;
  }
  return !relative.startsWith('..') && !path.isAbsolute(relative);
}
