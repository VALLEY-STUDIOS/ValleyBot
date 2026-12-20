// src/core/config.js
// Carrega o config.json da raiz e completa com defaults.
// O arquivo original é preservado (contém chaves privadas); nada é reescrito.

import fs from "node:fs";
import path from "node:path";

import { ROOT, CONFIG_FILE } from "./paths.js";

export { ROOT };

export const DEFAULTS = {
  botName: "ValleyBot",
  prefix: ["&"],
  prefixAlt: [],
  dono: [],
  timezone: "America/Sao_Paulo",
  groupMetaCacheTTL: 60,

  logging: {
    level: process.env.LOG_LEVEL ?? "info",
    dir: "./src/data/logs",
    file: true,
    maxSizeMB: 8,
    keep: 5,
    messages: false
  },

  router: {
    allowWithoutPrefix: false,
    privateWithoutPrefix: false,
    cooldownDefault: 2,
    maxArgs: 200,
    ignoredChats: [],
    ignoredCommands: [],
    deleteUnknownInGroups: false
  },

  connection: {
    pinoLevel: "silent",
    reconnectDelayMs: 3000,
    maxReconnectDelayMs: 60000,
    authPath: "./src/data/session",
    lockFile: "./src/data/tmp/bot.lock"
  },


  plugins: {}
};

const isPlainObject = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const merge = (base, override) => {
  if (!isPlainObject(base) || !isPlainObject(override)) return override ?? base;

  const result = { ...base };

  for (const [key, value] of Object.entries(override)) {
    result[key] = isPlainObject(value) && isPlainObject(base[key])
      ? merge(base[key], value)
      : value;
  }

  return result;
};

const onlyDigits = (value) => String(value ?? "").replace(/\D+/g, "");

const validate = (config) => {
  if (!Array.isArray(config.prefix) || !config.prefix.length) {
    throw new Error("config.prefix deve ser um array com ao menos um prefixo");
  }

  if (config.prefix.some((prefix) => typeof prefix !== "string" || !prefix.length)) {
    throw new Error("config.prefix deve conter apenas strings não vazias");
  }

  if (!Array.isArray(config.dono)) {
    throw new Error("config.dono deve ser um array de números");
  }

  if (!Array.isArray(config.prefixAlt)) config.prefixAlt = [];
  return config;
};

export function loadConfig(file = CONFIG_FILE) {
  let raw = {};

  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Não foi possível ler ${file}: ${error.message}`);
  }

  const config = validate(merge(DEFAULTS, raw));

  config.path = file;
  config.root = ROOT;
  config.owners = new Set(config.dono.map(onlyDigits).filter(Boolean));
  config.allPrefixes = [...new Set([...config.prefix, ...config.prefixAlt])];
  config.isOwner = (numberOrJid) => config.owners.has(onlyDigits(numberOrJid));

  return config;
}

export const numberFromJid = (jid) => onlyDigits(String(jid ?? "").split("@")[0].split(":")[0]);

export default loadConfig;
