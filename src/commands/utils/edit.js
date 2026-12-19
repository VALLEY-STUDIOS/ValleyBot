// src/commands/utils/edit.js
// Edita uma mensagem marcada (ou envia uma nova e a edita).

import { UserError } from "../../core/errors.js";

export default {
  name: "edit",
  category: "utils",
  description: "Edita a mensagem marcada com o texto informado.",
  usage: "edit <novo texto> (marcando a mensagem)",
  permission: "owner",
  args: { min: 1 },

  async execute(ctx) {
    const sock = ctx.services.bot.sock;
    const text = ctx.input;
    const targetId = ctx.replyTo?.id;

    if (!targetId) throw new UserError("Marque a mensagem que deve ser editada.");

    const baseId =
      ctx.sender.isSelf && ctx.key?.id
        ? ctx.key.id
        : (await sock.sendMessage(ctx.chat.id, { text: "" }))?.key?.id;

    if (!baseId) throw new UserError("Não consegui obter o id da mensagem.");

    await sock.sendMessage(
      ctx.chat.id,
      { text, edit: { id: baseId } },
      { messageId: targetId }
    );

    await sock.sendMessage(ctx.chat.id, { delete: { id: targetId } }).catch(() => {});
    return undefined;
  }
};
