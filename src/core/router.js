// src/core/router.js
// Roteador central: resolve comandos de módulo (registry) e comandos
// switch/case (switchboard), aplica middlewares, permissão, cooldown e
// validação de argumentos, e normaliza o resultado em resposta no chat.

import { PermissionError, ValidationError, isUserFacing } from "./errors.js";
import { assertPermission, assertCooldown, LEVELS } from "./permissions.js";

const STOP = Symbol("stop");

export class Router {
  constructor({
    registry,
    switchboard,
    config,
    logger,
    events,
    cooldowns,
    rateLimiter,
    hooks = {}
  } = {}) {
    this.registry = registry;
    this.switchboard = switchboard;
    this.config = config;
    this.logger = logger;
    this.events = events;
    this.cooldowns = cooldowns;
    this.rateLimiter = rateLimiter;
    this.middlewares = [];
    this.hooks = hooks;
    this.stats = { handled: 0, unknown: 0, errors: 0, blocked: 0 };
  }

  use(name, fn) {
    if (typeof name === "function") {
      fn = name;
      name = fn.name || `middleware_${this.middlewares.length}`;
    }

    this.middlewares.push({ name, fn });
    return () => this.remove(name);
  }

  remove(name) {
    const index = this.middlewares.findIndex((middleware) => middleware.name === name);
    if (index === -1) return false;
    this.middlewares.splice(index, 1);
    return true;
  }

  resolve(command) {
    const module = this.registry.resolve(command);
    if (module && module.enabled) return { kind: "module", command: module };

    const switchHandler = this.switchboard.resolve(command);
    if (switchHandler) return { kind: "switch", handler: switchHandler };

    return null;
  }

  /** Comando com prefixo próprio só roda se o prefixo usado estiver na lista. */
  #prefixAllowed(ctx, command) {
    if (!command?.prefix?.length) return true;
    return command.prefix.includes(ctx.prefix);
  }

  async #runMiddlewares(ctx) {
    let index = 0;

    const next = async () => {
      const middleware = this.middlewares[index++];
      if (!middleware) return true;

      let advanced = false;
      const proceed = async () => {
        advanced = true;
        return next();
      };

      const result = await middleware.fn(ctx, proceed);

      if (result === false) return false;
      if (advanced) return result === undefined ? true : result;
      return next();
    };

    return next();
  }

  #validate(ctx, command) {
    if (command.scope === "group" && !ctx.chat.isGroup) {
      throw new ValidationError("Este comando só funciona em grupos.");
    }

    if (command.scope === "private" && ctx.chat.isGroup) {
      throw new ValidationError("Este comando só funciona no privado.");
    }

    const rule = command.args;
    if (!rule) return true;

    const count = ctx.args.length;

    if (rule.min !== undefined && count < rule.min) {
      throw new ValidationError(
        `Faltam argumentos.\n\nUso: ${command.usage}`
      );
    }

    if (rule.max !== undefined && count > rule.max) {
      throw new ValidationError(
        `Argumentos demais (${count}).\n\nUso: ${command.usage}`
      );
    }

    if (typeof rule.validate === "function") {
      const result = rule.validate(ctx);
      if (result !== true && result !== undefined) {
        throw new ValidationError(typeof result === "string" ? result : "Argumentos inválidos.");
      }
    }

    return true;
  }

  async #execute(ctx, resolved) {
    if (resolved.kind === "module") {
      const { command } = resolved;

      assertPermission(ctx, command.permission);
      assertCooldown(this.cooldowns, ctx, command.cooldown || this.config.router.cooldownDefault);
      this.#validate(ctx, command);

      ctx.commandDefinition = command;
      return command.execute(ctx);
    }

    const { handler } = resolved;
    return handler.run(ctx);
  }

  async #normalizeResult(ctx, result) {
    if (result === undefined || result === null || result === false) return null;
    if (typeof result === "string") return ctx.reply(result);
    if (typeof result === "object" && typeof result.text === "string") return ctx.reply(result.text);
    if (typeof result === "object" && typeof result.react === "string") return ctx.react(result.react);
    return null;
  }

  async dispatch(ctx) {
    const startedAt = Date.now();

    try {
      const before = await this.events.emit("message:before", ctx);
      if (before.includes(false) || ctx.stopped) {
        this.stats.blocked += 1;
        return { status: "blocked" };
      }

      if (!ctx.command) {
        await this.events.emit("message:plain", ctx);
        return { status: "no-command" };
      }

      if (this.config.router.ignoredCommands.includes(ctx.command)) {
        return { status: "ignored" };
      }

      const resolved = this.resolve(ctx.command);

      if (!resolved || (resolved.kind === "module" && !this.#prefixAllowed(ctx, resolved.command))) {
        this.stats.unknown += 1;
        await this.events.emit("command:unknown", ctx);

        if (this.config.router.deleteUnknownInGroups && ctx.chat.isGroup) {
          await ctx.deleteMessage().catch(() => {});
        }

        return { status: "unknown" };
      }

      const gate = await this.events.emit("command:before", { ctx, resolved });
      if (gate.includes(false) || ctx.stopped) {
        this.stats.blocked += 1;
        return { status: "blocked" };
      }

      const passed = await this.#runMiddlewares(ctx);
      if (passed === false || ctx.stopped) {
        this.stats.blocked += 1;
        return { status: "blocked" };
      }

      const result = await this.#execute(ctx, resolved);
      await this.#normalizeResult(ctx, result);

      const durationMs = Date.now() - startedAt;
      this.stats.handled += 1;

      await this.events.emit("command:after", {
        ctx,
        resolved,
        result,
        durationMs
      });

      return { status: "ok", durationMs, kind: resolved.kind };
    } catch (error) {
      this.stats.errors += 1;
      await this.events.emit("command:error", { ctx, error });

      if (error instanceof PermissionError) {
        this.logger?.warn(
          `[router] negado "${ctx.command}" · quem=${ctx.sender.id} lid=${ctx.sender.lid} admin=${ctx.sender.isAdmin} membros=${ctx.chat.members?.length ?? 0} metadata=${Boolean(ctx.chat.metadata)}`
        );
      }

      if (isUserFacing(error)) {
        await ctx.reply(error.message).catch(() => {});
        return { status: "user-error", error };
      }

      this.logger?.error(`[router] falha em "${ctx.command}":`, error);
      await ctx.reply("❌ Ocorreu um erro interno ao executar o comando.").catch(() => {});
      return { status: "error", error };
    }
  }

  describe() {
    return {
      modules: this.registry.size,
      switches: this.switchboard.list(),
      middlewares: this.middlewares.map((middleware) => middleware.name),
      stats: { ...this.stats },
      levels: Object.keys(LEVELS)
    };
  }
}

export { STOP };
export default Router;
