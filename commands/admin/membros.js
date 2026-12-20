// commands/admin/membros.js
// Lista de membros e admins do grupo.

import { numero } from "../../src/services/admin/alvos.js";
import { botao, cartao, soGrupo } from "../../src/services/admin/cartao.js";

const membros = {
  name: "membros",
  aliases: ["participantes", "contagem"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Mostra quantos membros e admins tem no grupo.",
  usage: "membros",
  cooldown: 3,

  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const lista = ctx.chat.members ?? [];
    const admins = lista.filter((item) => item.isAdmin);

    return cartao(ctx, {
      icone: "👥",
      titulo: "membros",
      linhas: [
        { icone: "📊", texto: `*${lista.length}* ${"pessoa(s)"}` },
        { icone: "👑", texto: `*${admins.length}* ${"admin(s)"}` }
      ],
      campos: [
        { icone: "🤖", rotulo: "eu", valor: ctx.bot.isAdmin ? "admin" : "membro" },
        { icone: "🧑", rotulo: "você", valor: ctx.sender.isAdmin ? "admin" : "membro" }
      ],
      botoes: [botao("👑 admins", `${ctx.prefix}admins`), botao("📋 banidos", `${ctx.prefix}banidos`)]
    });
  }
};

const admins = {
  name: "admins",
  aliases: ["administradores"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Lista os admins do grupo.",
  usage: "admins",
  cooldown: 3,

  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const lista = (ctx.chat.members ?? []).filter((item) => item.isAdmin);

    return cartao(ctx, {
      icone: "👑",
      titulo: "admins",
      linhas: lista.slice(0, 10).map((item) => ({
        icone: item.admin === "superadmin" ? "⭐" : "👑",
        texto: `*${numero(item.jid)}*${item.admin === "superadmin" ? " — _dono_" : ""}`
      })),
      campos: [{ icone: "📊", rotulo: "total", valor: String(lista.length) }],
      botoes: [botao("👥 membros", `${ctx.prefix}membros`), botao("🔒 fechar", `${ctx.prefix}fechar`)]
    });
  }
};

export default [membros, admins];
