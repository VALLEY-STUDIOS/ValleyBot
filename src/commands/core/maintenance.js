// src/commands/core/maintenance.js
// Alterna o modo manutenção (apenas donos executam comandos).

import { corpo } from "../../core/cartao.js";

export default {
  name: "manut",
  aliases: ["manutencao", "maintenance"],
  category: "owner",
  description: "Liga/desliga o modo manutenção do bot.",
  usage: "manut [on|off]",
  permission: "owner",

  async execute(ctx) {
    const bot = ctx.services.bot;
    const option = ctx.args[0];

    if (option === "on" || option === "ligar") bot.maintenance = true;
    else if (option === "off" || option === "desligar") bot.maintenance = false;
    else
      return corpo({
        icone: "🛠️",
        titulo: "manutenção",
        linhas: [{ icone: bot.maintenance ? "🔴" : "🟢", texto: `_${bot.maintenance ? "ligada" : "desligada"}_` }],
        campos: [{ icone: "⚙️", rotulo: "uso", valor: `${ctx.prefix}manutencao on|off` }]
      });

    return corpo({
      icone: "🛠️",
      titulo: "manutenção",
      linhas: [{ icone: bot.maintenance ? "🔴" : "🟢", texto: `*${bot.maintenance ? "ativada" : "desativada"}*` }]
    });
  }
};
