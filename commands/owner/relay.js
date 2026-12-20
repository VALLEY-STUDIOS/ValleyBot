// commands/owner/relay.js
// Envia um payload cru (relayMessage) no chat atual ou no JID informado.

import { UserError } from "../../src/core/errors.js";

const readPayload = (ctx) => {
  const raw = ctx.replyTo?.text ?? ctx.input;
  if (!raw) throw new UserError("Marque a mensagem com o JSON ou informe o payload.");

  try {
    return JSON.parse(raw);
  } catch {
    throw new UserError("JSON inválido.");
  }
};

export default {
  name: "relay",
  aliases: ["payload"],
  category: "owner",
  description: "Envia um payload JSON cru no chat atual ou no JID informado.",
  usage: "relay [jid] (marcando a mensagem com o JSON)",
  permission: "owner",
  cooldown: 2,

  async execute(ctx) {
    const target = ctx.args[0]?.includes("@") ? ctx.args[0] : ctx.chat.id;
    const payload = readPayload(ctx);

    await ctx.services.bot.sock.relayMessage(target, payload, {});
    await ctx.react("✅");
  }
};
