// src/core/env.js
// Carrega variáveis de um arquivo .env sem dependência externa.
// Variáveis já definidas no ambiente têm prioridade.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Arquivos procurados, em ordem: `credentials/env`, `.env` da raiz. */
export const envCandidates = () => [
  path.join(RAIZ, "credentials", "env"),
  path.join(RAIZ, ".env")
];

export const envFile = () => envCandidates().find((caminho) => fs.existsSync(caminho)) ?? envCandidates()[0];

export function loadEnv(file = envFile()) {
  let content;

  try {
    content = fs.readFileSync(file, "utf8");
  } catch {
    return {};
  }

  const loaded = {};

  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const index = trimmed.indexOf("=");
    if (index === -1) continue;

    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    loaded[key] = value;
    if (process.env[key] === undefined) process.env[key] = value;
  }

  return loaded;
}

export default loadEnv;
