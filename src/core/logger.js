// src/core/logger.js
// Logger com níveis, escopos e rotação de arquivo por tamanho.
// Substitui o append infinito em more/logs/logs.json (que chegou a 267 MB).

import fs from "node:fs";
import path from "node:path";

const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, silent: 100 };

const COLORS = {
  trace: "\x1b[90m",
  debug: "\x1b[36m",
  info: "\x1b[32m",
  warn: "\x1b[33m",
  error: "\x1b[31m",
  reset: "\x1b[0m"
};

const formatValue = (value) => {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.stack || `${value.name}: ${value.message}`;
  try {
    return JSON.stringify(value, (_key, val) => (typeof val === "bigint" ? val.toString() : val));
  } catch {
    return String(value);
  }
};

const timestamp = () => new Date().toISOString();

export class Logger {
  constructor(options = {}) {
    this.level = options.level ?? "info";
    this.scope = options.scope ?? "bot";
    this.useColor = options.color ?? Boolean(process.stdout.isTTY);
    this.file = options.file ?? true;
    this.dir = options.dir ?? "./src/data/logs";
    this.maxSize = (options.maxSizeMB ?? 8) * 1024 * 1024;
    this.keep = options.keep ?? 5;
    this.stream = null;
    this.streamDay = null;
  }

  get threshold() {
    return LEVELS[this.level] ?? LEVELS.info;
  }

  child(scope) {
    const child = new Logger({
      level: this.level,
      scope,
      color: this.useColor,
      file: false,
      dir: this.dir,
      maxSizeMB: this.maxSize / (1024 * 1024),
      keep: this.keep
    });
    child.parent = this;
    return child;
  }

  setLevel(level) {
    if (level in LEVELS) this.level = level;
  }

  trace(...args) { this.#log("trace", args); }
  debug(...args) { this.#log("debug", args); }
  info(...args) { this.#log("info", args); }
  warn(...args) { this.#log("warn", args); }
  error(...args) { this.#log("error", args); }

  #log(level, args) {
    if ((LEVELS[level] ?? 0) < this.threshold) return;

    const line = `${timestamp()} [${level.toUpperCase()}] [${this.scope}] ${args.map(formatValue).join(" ")}`;
    const color = this.useColor ? COLORS[level] ?? "" : "";
    const reset = this.useColor ? COLORS.reset : "";
    const stream = level === "error" || level === "warn" ? process.stderr : process.stdout;

    stream.write(`${color}${line}${reset}\n`);
    this.#writeFile(line);
  }

  #writeFile(line) {
    const target = this.parent ?? this;
    if (!target.file) return;

    try {
      const day = new Date().toISOString().slice(0, 10);

      if (!target.stream || target.streamDay !== day) {
        target.stream?.end();
        fs.mkdirSync(target.dir, { recursive: true });
        target.stream = fs.createWriteStream(path.join(target.dir, `bot-${day}.log`), { flags: "a" });
        target.streamDay = day;
      }

      target.stream.write(`${line}\n`);
      target.#maybeRotate();
    } catch {
      // Falha de log nunca deve derrubar o bot.
    }
  }

  #maybeRotate() {
    const target = this.parent ?? this;
    if (!target.stream || target.stream.bytesWritten < target.maxSize) return;

    const current = path.join(target.dir, `bot-${target.streamDay}.log`);
    target.stream.end();
    target.stream = null;

    try {
      fs.renameSync(current, path.join(target.dir, `bot-${target.streamDay}.${Date.now()}.log`));

      const files = fs
        .readdirSync(target.dir)
        .filter((name) => name.startsWith(`bot-${target.streamDay}.`) && name.endsWith(".log"))
        .sort();

      for (const name of files.slice(0, Math.max(0, files.length - target.keep))) {
        fs.rmSync(path.join(target.dir, name), { force: true });
      }
    } catch {
      // rotação é best-effort
    }
  }

  close() {
    const target = this.parent ?? this;
    target.stream?.end();
    target.stream = null;
  }
}

export const createLogger = (options) => new Logger(options);
export const logger = new Logger({ level: process.env.LOG_LEVEL ?? "info" });
export { LEVELS };
export default logger;
