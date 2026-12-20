// src/core/loader.js
// Descoberta e importação de módulos (.js) em diretórios, com cache-busting
// para permitir hot reload.

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const listFiles = (dir, depth, maxDepth) => {
  if (depth > maxDepth) return [];

  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const files = [];

  for (const entry of entries) {
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      // pastas com "." ou "_" no inicio ficam de fora: sao helpers, nao modulos
      if (entry.name.startsWith(".") || entry.name.startsWith("_") || entry.name === "node_modules") continue;
      files.push(...listFiles(full, depth + 1, maxDepth));
      continue;
    }

    // arquivos "_algo.js" sao auxiliares do comando e nao entram no registro
    if (entry.isFile() && entry.name.endsWith(".js") && !entry.name.startsWith("_")) {
      files.push(full);
    }
  }

  return files;
};

export async function importFresh(file) {
  const url = pathToFileURL(file);
  url.searchParams.set("v", String(Date.now()));
  return import(url.href);
}

export async function loadDirectory(dir, { maxDepth = 3, logger, skip = [] } = {}) {
  const files = listFiles(path.resolve(dir), 0, maxDepth);
  const loaded = [];

  for (const file of files) {
    if (skip.some((pattern) => file.includes(pattern))) continue;

    try {
      const module = await importFresh(file);
      loaded.push({ file, module });
    } catch (error) {
      logger?.error(`[loader] falha ao importar ${file}:`, error);
      loaded.push({ file, error });
    }
  }

  return loaded;
}

export const asArray = (value) => {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
};

export default loadDirectory;
