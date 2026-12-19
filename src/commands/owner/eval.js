// src/commands/owner/eval.js
// Executa JavaScript arbitrário (prefixo "-", apenas dono).
// console.log/warn/error dentro do eval são enviados no chat.

import { AsyncLocalStorage } from "node:async_hooks";

import { UserError } from "../../core/errors.js";

const storage = new AsyncLocalStorage();
const originals = { log: console.log, error: console.error, warn: console.warn };

const safeJson = (value) => {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
};

const format = (args) =>
  args.map((arg) => (typeof arg === "object" && arg !== null ? safeJson(arg) : String(arg))).join(" ");

for (const level of ["log", "error", "warn"]) {
  console[level] = (...args) => {
    const current = storage.getStore();

    if (!current) {
      originals[level](...args);
      return;
    }

    current.queue = current.queue
      .then(() => current.ctx.reply(format(args)))
      .catch(() => {});
  };
}

export default {
  name: "eval",
  aliases: ["_", "exec"],
  prefix: "-",
  category: "owner",
  description: "Executa código JavaScript no contexto do bot.",
  usage: "-eval <código>",
  permission: "owner",

  async execute(ctx) {
    const code = ctx.input;

    if (!code) throw new UserError("Informe o código. Ex.: -eval 1 + 1");

    const store = { ctx, queue: Promise.resolve() };
    let result;

    try {
      result = await storage.run(store, async () => {
        try {
          return await eval(code);
        } catch (error) {
          // código com top-level await só compila dentro de um async IIFE
          if (error instanceof SyntaxError) {
            return await eval(`(async () => {\n${code}\n})()`);
          }
          throw error;
        }
      });
    } catch (error) {
      await store.queue.catch(() => {});
      throw new UserError(`Erro:\n${error.name}: ${error.message}\n${error.stack ?? ""}`);
    }

    await store.queue.catch(() => {});

    if (result !== undefined) {
      await ctx.reply(
        `Resultado:\n${typeof result === "object" ? safeJson(result) : String(result)}`
      );
    }

    return undefined;
  }
};
