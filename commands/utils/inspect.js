// commands/utils/inspect.js
// Inspeção de mensagens: msg [json|full|type|mine].

import { corpo } from "../../src/core/cartao.js";

import { buscarMensagem } from "../../src/services/messageCache.js";
import { UserError } from "../../src/core/errors.js";

const serialize = (value, seen = new WeakSet()) => {
  if (value === null || value === undefined) return value;
  if (typeof value === "bigint") return value.toString();

  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return Buffer.from(value).toString("base64");
  }

  if (typeof value === "object" && typeof value.low === "number" && typeof value.high === "number") {
    return value.toString();
  }

  if (typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]";

  seen.add(value);

  if (Array.isArray(value)) return value.map((item) => serialize(item, seen));

  const result = {};

  for (const key of Object.keys(value)) {
    if (key.startsWith("_")) continue;
    result[key] = serialize(value[key], seen);
  }

  return result;
};

const quotedId = (ctx) => ctx.replyTo?.id ?? ctx.parsed?.stanzaId ?? null;

const resolveQuotedMessage = (ctx) => {
  const id = quotedId(ctx);

  if (id) {
    const cached = buscarMensagem({ id, jid: ctx.chat.id });
    if (cached?.message && Object.keys(cached.message).length) return { message: cached.message, cached: true };
  }

  if (ctx.replyTo?.message) return { message: ctx.replyTo.message, cached: false };

  return null;
};

const ACTIONS = {
  json: "json",
  get: "json",
  full: "full",
  completo: "full",
  type: "type",
  tipo: "type",
  mine: "mine",
  minha: "mine"
};

export default {
  name: "msg",
  aliases: ["inspect", "get"],
  category: "utils",
  description: "Mostra dados da mensagem marcada (json, envelope, tipo) ou da mensagem atual.",
  usage: "msg [json|full|type|mine]",
  cooldown: 2,

  async execute(ctx) {
    const action = ACTIONS[String(ctx.args[0] ?? "json").toLowerCase()] ?? "json";

    if (action === "mine") {
      return JSON.stringify(serialize(ctx.raw), null, 2);
    }

    const found = resolveQuotedMessage(ctx);

    if (!found) {
      throw new UserError("Marque uma mensagem para eu mostrar o conteúdo.");
    }

    if (action === "type") {
      const type = ctx.replyTo?.type ?? ctx.parsed?.extendedMessage?.type ?? ctx.parsed?.type;
      return corpo({
        icone: "📄",
        titulo: "mensagem",
        linhas: [{ icone: "🧬", texto: `*${type ?? "desconhecido"}*` }]
      });
    }

    if (action === "full") {
      const id = quotedId(ctx);
      const cached = id ? buscarMensagem({ id, jid: ctx.chat.id }) : null;

      if (!cached) throw new UserError("Essa mensagem não está mais no cache (últimas 50).");

      return JSON.stringify(serialize(cached), null, 2);
    }

    return JSON.stringify(serialize(found.message), null, 2);
  }
};
