// src/core/middleware.js
// Middlewares nativos aplicados antes de qualquer comando.

import { UserError } from "./errors.js";

export const createCoreMiddlewares = ({ config, logger, bot }) => {
  const ignored = new Set(config.router.ignoredChats ?? []);

  return [
    {
      name: "ignore-chats",
      fn: (ctx) => {
        if (ignored.has(ctx.chat.id)) {
          logger?.debug(`[middleware] chat ignorado: ${ctx.chat.id}`);
          return false;
        }
        return undefined;
      }
    },
    {
      name: "maintenance",
      fn: (ctx) => {
        if (!bot?.maintenance) return undefined;
        if (ctx.sender.isOwner) return undefined;

        throw new UserError("🛠️ O bot está em manutenção. Tente novamente mais tarde.");
      }
    },
    {
      name: "rate-limit",
      fn: (ctx) => {
        const key = `${ctx.chat.id}:${ctx.sender.id}`;
        const result = bot?.rateLimiter?.hit(key);

        if (result && !result.allowed) {
          throw new UserError("Muitos comandos em sequência. Aguarde alguns segundos.");
        }

        return undefined;
      }
    },
    {
      name: "log-command",
      fn: (ctx) => {
        logger?.debug(
          `[cmd] ${ctx.prefix}${ctx.invokedAs} | ${ctx.sender.number ?? "?"} @ ${ctx.chat.id}`
        );
        return undefined;
      }
    }
  ];
};

export default createCoreMiddlewares;
