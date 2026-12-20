// src/core/env.js
// Carrega variáveis de um arquivo .env sem dependência externa.
// Variáveis já definidas no ambiente têm prioridade.

import fs from "node:fs";

export function loadEnv(file = ".env") {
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
