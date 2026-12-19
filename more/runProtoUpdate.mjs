#!/usr/bin/env node
// Roda a atualização da proto fora do bot (cron, manual).

import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

process.chdir(root);

const { updateProto } = await import("./protoUpdater.js");
const resultado = await updateProto();

console.log(`[runProtoUpdate] ${JSON.stringify(resultado)}`);
process.exit(resultado.ok ? 0 : 1);
