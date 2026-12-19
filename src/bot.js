// src/bot.js
// Aplicação: carrega comandos (módulos + switch/case), plugins, serviços,
// conecta ao WhatsApp e despacha mensagens pelo roteador.

import path from "node:path";
import readline from "node:readline";

import loadConfig from "./core/config.js";
import { Logger } from "./core/logger.js";
import { EventBus } from "./core/events.js";
import { CommandRegistry } from "./core/registry.js";
import { Switchboard, SwitchHandler } from "./core/switchboard.js";
import { Router } from "./core/router.js";
import { Cooldowns, RateLimiter } from "./core/permissions.js";
import { Scheduler } from "./core/scheduler.js";
import { PluginManager } from "./core/plugins.js";
import { loadDirectory, asArray } from "./core/loader.js";
import { createCoreMiddlewares } from "./core/middleware.js";
import { buildContext, downloadMedia, clearGroupCache } from "./core/context.js";
import { ConnectionManager } from "./core/connection.js";
import { InstanceLock } from "./core/lock.js";
import { salvarMensagem, limparCache } from "./services/messageCache.js";
import Database from "./services/database.js";
import { relayInterativo } from "./core/actions.js";
import { PonteIa2 } from "./services/ia2Ponte.js";
import { Harness } from "./services/ai/harness/index.js";

const MAX_SEEN = 800;

export class Bot {
  constructor({ config, logger } = {}) {
    this.config = config ?? loadConfig();
    this.logger = logger ?? new Logger({
      level: this.config.logging?.level ?? "info",
      dir: this.config.logging?.dir ?? "./data/logs",
      file: this.config.logging?.file ?? true,
      maxSizeMB: this.config.logging?.maxSizeMB ?? 8,
      keep: this.config.logging?.keep ?? 5,
      scope: "runtime"
    });

    this.events = new EventBus(this.logger);
    this.registry = new CommandRegistry({ logger: this.logger });
    this.switchboard = new Switchboard({ logger: this.logger });
    this.cooldowns = new Cooldowns({ defaultSeconds: this.config.router.cooldownDefault ?? 2 });
    this.rateLimiter = new RateLimiter({ limit: 20, windowMs: 10_000 });
    this.scheduler = new Scheduler({ logger: this.logger.child("scheduler") });

    this.plugins = new PluginManager({
      logger: this.logger.child("plugins"),
      config: this.config,
      events: this.events,
      scheduler: this.scheduler,
      registry: this.registry,
      dataDir: path.resolve(this.config.root, "data/plugins")
    });
    this.plugins.bot = this;

    this.router = new Router({
      registry: this.registry,
      switchboard: this.switchboard,
      config: this.config,
      logger: this.logger.child("router"),
      events: this.events,
      cooldowns: this.cooldowns,
      rateLimiter: this.rateLimiter
    });

    this.services = {
      config: this.config,
      logger: this.logger,
      events: this.events,
      scheduler: this.scheduler,
      registry: this.registry,
      switchboard: this.switchboard,
      plugins: this.plugins,
      bot: this,
      downloadMedia,
      db: (name, options) => new Database(name, options)
    };

    this.lock = new InstanceLock(
      path.resolve(this.config.root, this.config.connection?.lockFile ?? "./data/tmp/bot.lock")
    );

    this.ia = new Harness({
      config: this.config,
      logger: this.logger.child("ia")
    });
    this.services.ia = this.ia;

    this.ia2Ponte = null;
    this.connection = null;
    this.sock = null;
    this.seen = [];
    this.seenSet = new Set();
    this.maintenance = false;
    this.startedAt = null;
    this.messageCount = 0;
    this.commandCount = 0;
  }

  get commandsDir() {
    return path.resolve(this.config.root, "src/commands");
  }

  get pluginsDir() {
    return path.resolve(this.config.root, "src/plugins");
  }

  /** Prefixos válidos: os do config + os declarados por comandos específicos. */
  getPrefixes() {
    return [...new Set([...(this.config.allPrefixes ?? this.config.prefix), ...this.registry.extraPrefixes()])];
  }

  async loadCommands() {
    this.registry.clear();
    this.switchboard.clear();

    const modules = await loadDirectory(this.commandsDir, {
      logger: this.logger.child("loader"),
      maxDepth: 4
    });

    let moduleCount = 0;
    let switchCount = 0;

    for (const { file, module, error } of modules) {
      if (error) continue;

      const definition = module.default ?? module;
      if (!definition) continue;

      for (const entry of asArray(definition)) {
        if (!entry || typeof entry !== "object") continue;

        if (typeof entry.run === "function" && Array.isArray(entry.commands)) {
          this.switchboard.register(new SwitchHandler(entry));
          switchCount += 1;
          continue;
        }

        try {
          this.registry.register(entry, { source: file });
          moduleCount += 1;
        } catch (registerError) {
          this.logger.error(`[bot] comando inválido em ${file}:`, registerError);
        }
      }
    }

    this.logger.info(
      `[bot] ${moduleCount} comandos de módulo e ${switchCount} handler(s) switch/case carregados`
    );

    return { moduleCount, switchCount };
  }

  async loadPlugins() {
    return this.plugins.loadAll(this.pluginsDir);
  }

  installMiddlewares() {
    for (const middleware of createCoreMiddlewares({
      config: this.config,
      logger: this.logger.child("middleware"),
      runtime: this
    })) {
      this.router.use(middleware.name, middleware.fn);
    }
  }

  async init() {
    await this.loadCommands();
    this.installMiddlewares();
    await this.loadPlugins();
    return this;
  }

  #markSeen(id) {
    if (!id) return false;
    if (this.seenSet.has(id)) return true;

    this.seenSet.add(id);
    this.seen.push(id);

    while (this.seen.length > MAX_SEEN) {
      this.seenSet.delete(this.seen.shift());
    }

    return false;
  }

  async handleMessages(messages = []) {
    for (const raw of messages) {
      if (!raw?.message) continue;
      if (this.#markSeen(raw.key?.id)) continue;

      salvarMensagem(raw);

      this.ia?.observar(raw).catch((error) =>
        this.logger.warn("[bot] observador da IA falhou:", error.message)
      );

      if (this.config.logging?.messages) {
        this.logger.debug("[message]", { id: raw.key?.id, from: raw.key?.remoteJid });
      }

      this.messageCount += 1;
      await this.events.emit("message:received", { raw, sock: this.sock });

      try {
        const ctx = await buildContext({
          raw,
          all: messages,
          sock: this.sock,
          config: this.config,
          logger: this.logger.child("context"),
          services: this.services,
          state: null,
          prefixes: this.getPrefixes()
        });

        await this.ia2Ponte?.enfileirar(ctx).catch((error) =>
          this.logger.warn("[ia2] falha ao enfileirar:", error.message)
        );

        await this.events.emit("message:before", { raw, sock: this.sock, ctx });
        await this.router.dispatch(ctx);
        this.commandCount += 1;
      } catch (error) {
        this.logger.error("[bot] falha ao processar mensagem:", error);
      }
    }
  }

  #wireSocket(sock) {
    sock.ev.on("messages.upsert", ({ messages }) => {
      this.handleMessages(messages).catch((error) =>
        this.logger.error("[bot] messages.upsert falhou:", error)
      );
    });

    sock.ev.on("group-participants.update", (update) => {
      clearGroupCache(update?.id);
      this.events
        .emit("group:participants", { ...update, sock })
        .catch((error) => this.logger.error("[bot] participants falhou:", error));
    });

    sock.ev.on("groups.update", (updates) => {
      for (const update of asArray(updates)) clearGroupCache(update?.id);
    });
  }

  async #askNumber() {
    if (!process.stdin.isTTY) return this.config.pairingNumber ?? "";

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

    return new Promise((resolve) => {
      rl.question("😃 Informe seu número (DDI+DDD+número): ", (answer) => {
        rl.close();
        resolve(answer);
      });
    });
  }

  async connect() {
    this.connection = new ConnectionManager({
      authPath: path.resolve(this.config.root, this.config.connection?.authPath ?? "./data/session"),
      pinoLevel: this.config.connection?.pinoLevel ?? "silent",
      logger: this.logger.child("connection"),
      events: this.events,
      config: this.config,
      askNumber: () => this.#askNumber(),
      onPairingCode: (code) => {
        this.logger.info(`[bot] código de pareamento: ${code}`);
      }
    });

    const sock = await this.connection.connect();
    this.sock = sock;
    this.#wireSocket(sock);
    this.events.on("connection:open", ({ sock: openSock }) => {
      this.sock = openSock;
      this.#wireSocket(openSock);
    });

    return sock;
  }

  async #createPonte() {
    const ia2 = this.config.ia2 ?? {};

    if (ia2.enabled === false) return null;

    const ponte = new PonteIa2({
      porta: ia2.porta ?? 6702,
      token: ia2.token ?? process.env.IA2_TOKEN ?? null,
      dataDir: path.resolve(this.config.root, ia2.dataDir ?? "data/ia2"),
      logger: this.logger.child("ia2"),
      sock: () => this.sock,
      ativos: ia2.ativos ?? [],
      permitidos: ia2.permitidos ?? []
    });

    await ponte.iniciar().catch((erro) => this.logger.error("[ia2] ponte não subiu:", erro.message));

    return ponte;
  }

  /** Envia um cartão interativo (texto + botões) para qualquer JID. */
  async sendInteractive(jid, { text, buttons = [], header = {} } = {}) {
    if (!this.sock || !jid) return null;

    return relayInterativo(this.sock, jid, { text, buttons, header });
  }

  async start({ connect = true } = {}) {
    const lock = this.lock.acquire();

    if (!lock.acquired) {
      throw new Error(
        `Já existe uma instância rodando (pid ${lock.pid}, desde ${lock.startedAt}). ` +
        `Encerre-a ou remova ${this.lock.file}.`
      );
    }

    await this.init();
    this.startedAt = Date.now();

    if (connect) {
      await this.connect();
    }

    this.ia2Ponte = await this.#createPonte();
    this.services.ia2Ponte = this.ia2Ponte;

    return this;
  }

  async reload() {
    this.logger.info("[bot] recarregando comandos e plugins...");
    await this.plugins.stop();
    await this.loadCommands();
    await this.loadPlugins();
    limparCache();
    return this.status();
  }

  async stop() {
    this.logger.info("[bot] encerrando...");
    this.ia?.fechar();
    this.ia2Ponte?.parar();
    this.scheduler.stopAll();
    await this.plugins.stop();
    await this.connection?.stop();
    this.lock.release();
    this.logger.close();
  }

  status() {
    return {
      bot: this.config.botName,
      uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      connected: Boolean(this.connection?.isOpen),
      maintenance: this.maintenance,
      commands: this.registry.size,
      switches: this.switchboard.list(),
      plugins: this.plugins.list(),
      messages: this.messageCount,
      commandsRun: this.commandCount,
      router: this.router.describe(),
      scheduler: this.scheduler.list(),
      memoryMB: Math.round(process.memoryUsage().rss / 1024 / 1024)
    };
  }
}

export default Bot;
