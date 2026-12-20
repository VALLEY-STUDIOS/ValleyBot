// commands/core/plugins.js
// Lista plugins carregados e permite recarregar tudo (dono).

import { botao, cartao } from "../../src/core/cartao.js";

export default {
  name: "plugins",
  aliases: ["plug"],
  category: "core",
  description: "Lista os plugins carregados.",
  usage: "plugins [reload]",
  permission: "user",

  async execute(ctx) {
    const { plugins, bot } = ctx.services;

    if (ctx.args[0] === "reload") {
      if (!ctx.sender.isOwner) {
        return cartao(ctx, {
          icone: "👑",
          titulo: "só o dono",
          linhas: [{ icone: "⚠️", texto: "_recarregar plugins é do dono_" }]
        });
      }

      const status = await bot.reload();

      return cartao(ctx, {
        icone: "♻️",
        titulo: "recarregado",
        linhas: [
          { icone: "🧩", texto: `*${status.commands}* comandos` },
          { icone: "🔌", texto: `*${status.plugins.length}* plugins` }
        ],
        botoes: [botao("📋 ver plugins", `${ctx.prefix}plugins`)]
      });
    }

    const list = plugins.list();

    if (!list.length) {
      return cartao(ctx, { icone: "🔌", titulo: "plugins", linhas: [{ texto: "_nenhum carregado_" }] });
    }

    return cartao(ctx, {
      icone: "🔌",
      titulo: "plugins",
      linhas: list.slice(0, 10).map((plugin) => ({
        icone: "▫️",
        texto: `*${plugin.name}* v${plugin.version} — _${plugin.description || "sem descrição"}_`
      })),
      campos: [{ icone: "📊", rotulo: "total", valor: String(list.length) }],
      botoes: ctx.sender.isOwner ? [botao("♻️ recarregar", `${ctx.prefix}plugins reload`)] : []
    });
  }
};
