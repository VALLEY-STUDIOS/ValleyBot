// src/core/paths.js
// Caminhos do projeto num só lugar: raiz, configuração e estado de execução.
// O estado de execução vive em `src/data` (sessão, banco, logs, backups, anexos).

import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const DATA = path.join(ROOT, "src", "data");
export const CONFIG_DIR = path.join(ROOT, "config");
export const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");

/** Caminho dentro de `src/data` (use a raiz do config quando ela for outra). */
export const dataPath = (...partes) => path.join(DATA, ...partes);
export const dataPathIn = (root, ...partes) => path.join(root ?? ROOT, "src", "data", ...partes);
