// src/core/switchboard.js
// Suporte a comandos escritos no estilo switch/case.
//
// Um handler declara quais nomes atende (commands) e expõe run(ctx), que
// normalmente contém um switch (ctx.command) { case ... } literal.
// O roteador consulta os handlers quando não encontra um módulo com o nome.

export class SwitchHandler {
  constructor({ name, commands = [], priority = 100, run, description = "" } = {}) {
    if (!name) throw new Error("SwitchHandler precisa de name");
    if (typeof run !== "function") throw new Error(`SwitchHandler ${name} precisa de run(ctx)`);

    this.name = name;
    this.commands = commands.map((command) => String(command).toLowerCase());
    this.priority = priority;
    this.description = description;
    this.run = run;
  }

  handles(command) {
    return this.commands.includes(String(command ?? "").toLowerCase());
  }
}

export class Switchboard {
  constructor({ logger } = {}) {
    this.logger = logger;
    this.handlers = [];
  }

  register(handler) {
    if (!(handler instanceof SwitchHandler)) {
      handler = new SwitchHandler(handler);
    }

    const conflict = this.handlers.find((existing) =>
      existing.commands.some((command) => handler.commands.includes(command))
    );

    if (conflict) {
      this.logger?.warn(
        `[switchboard] ${handler.name} redefine comandos de ${conflict.name}`
      );
    }

    this.handlers.push(handler);
    this.handlers.sort((a, b) => a.priority - b.priority);
    return handler;
  }

  resolve(command) {
    const normalized = String(command ?? "").toLowerCase();
    return this.handlers.find((handler) => handler.handles(normalized)) ?? null;
  }

  async dispatch(ctx) {
    const handler = this.resolve(ctx.command);
    if (!handler) return { handled: false };

    const result = await handler.run(ctx);
    return { handled: true, handler: handler.name, result };
  }

  list() {
    return this.handlers.map((handler) => ({
      name: handler.name,
      commands: [...handler.commands],
      priority: handler.priority,
      description: handler.description
    }));
  }

  clear() {
    this.handlers = [];
  }
}

export default Switchboard;
