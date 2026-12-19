// src/core/config.js
// Carrega o config.json da raiz e completa com defaults.
// O arquivo original é preservado (contém chaves privadas); nada é reescrito.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./env.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "../..");

/** Pasta única de credenciais (não versionada). */
export const CREDENTIALS_DIR = path.join(ROOT, "credentials");

/** Arquivo de configuração em uso: `credentials/config.json` ou o legado da raiz. */
export const CONFIG_FILE = fs.existsSync(path.join(CREDENTIALS_DIR, "config.json"))
  ? path.join(CREDENTIALS_DIR, "config.json")
  : path.join(ROOT, "config.json");

export const DEFAULTS = {
  botName: "ValleyBot",
  prefix: ["&"],
  prefixAlt: [],
  dono: [],
  timezone: "America/Sao_Paulo",
  groupMetaCacheTTL: 60,

  logging: {
    level: process.env.LOG_LEVEL ?? "info",
    dir: "./data/logs",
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
    authPath: "./credentials/session",
    lockFile: "./data/tmp/bot.lock"
  },

  ia2: {
    enabled: true,
    porta: 6702,
    token: null,
    dataDir: "./data/ia2",
    ativos: [],
    permitidos: []
  },


  ai: {
    enabled: true,
    baseURL: "",
    model: "opencode-free/mimo-v2.6-flash-free",
    modelosFallback: [
      "opencode-free/big-pickle",
      "opencode-free/nemotron-3.5-lightning-free",
      "opencode-free/iceman-free",
      "opencode-free/flint-v1.1-free"
    ],
    apiKeyEnv: "VALLEY_KEY",
    maxTokens: 1200,
    temperatura: 0.7,
    maxPassos: 4,
    janelaMensagens: 120,
    dataDir: "./data/harness",
    fsPermissao: "admin",
    atrasoProgressoMs: 1200,
    intervaloEdicaoMs: 2500,
    maxEdicoes: 12,
    timeoutTotalMs: 90000,
    timeoutCodigoMs: 60000,
    ferramentas: true,
    timeoutBashMs: 10000,
    timeoutExecMs: 10000,
    bashLivreDono: true,
    bashPermitido: [
      "ls", "cat", "head", "tail", "wc", "grep", "find",
      "stat", "du", "file", "date", "sort", "uniq", "cut"
    ]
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
  // O arquivo de ambiente precisa estar aplicado antes de resolver os padrões
  // que dependem dele (ex.: AI_BASE_URL).
  loadEnv();

  let raw = {};

  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Não foi possível ler ${file}: ${error.message}`);
  }

  const config = validate(merge(DEFAULTS, raw));

  if (!config.ai.baseURL) config.ai.baseURL = process.env.AI_BASE_URL ?? "";

  config.path = file;
  config.root = ROOT;
  config.owners = new Set(config.dono.map(onlyDigits).filter(Boolean));
  config.allPrefixes = [...new Set([...config.prefix, ...config.prefixAlt])];
  config.isOwner = (numberOrJid) => config.owners.has(onlyDigits(numberOrJid));

  config.connection.authPath = resolveAuthPath(config.connection.authPath);

  return config;
}

/** Usa `credentials/session`; aceita o caminho legado `data/session` se já houver sessão lá. */
function resolveAuthPath(authPath) {
  const alvo = path.resolve(ROOT, authPath);
  const legado = path.join(ROOT, "data", "session");

  if (alvo !== legado && !fs.existsSync(path.join(alvo, "creds.json")) && fs.existsSync(path.join(legado, "creds.json"))) {
    return path.relative(ROOT, legado);
  }

  return authPath;
}

let cache = null;

/** Configuração carregada uma única vez (usada por serviços que antes liam o JSON direto). */
export const getConfig = () => {
  if (!cache) cache = loadConfig();
  return cache;
};

export const numberFromJid = (jid) => onlyDigits(String(jid ?? "").split("@")[0].split(":")[0]);

export default loadConfig;
