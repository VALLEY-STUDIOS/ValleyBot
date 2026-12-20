// commands/owner/restart.js
// Reinicia o processo (o start.sh reergue o bot em 3s).

import { corpo } from "../../src/core/cartao.js";

export default {
  name: "restart",
  aliases: ["reiniciar", "reload", "reset"],
  category: "owner",
  description: "Reinicia o bot.",
  usage: "restart",
  permission: "owner",

  async execute(ctx) {
    await ctx.reply(
      corpo({
        icone: "♻️",
        titulo: "reiniciando",
        linhas: [{ icone: "⏳", texto: "_volto em alguns segundos_" }]
      })
    );
    ctx.services.logger.warn("[restart] solicitado pelo dono");

    setTimeout(() => process.exit(0), 700);
    return undefined;
  }
};
