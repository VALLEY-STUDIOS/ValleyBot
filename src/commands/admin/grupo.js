// src/commands/admin/grupo.js
// Fechar, abrir, link e sair do grupo.

import { botao, cartao, soGrupo } from "../../services/admin/cartao.js";

const fechar = {
  name: "fechar",
  aliases: ["trancar", "somenteadm"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Só admins podem falar no grupo.",
  usage: "fechar",
  cooldown: 3,

  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    await ctx.sock.groupSettingUpdate(ctx.chat.id, "announcement");

    return cartao(ctx, {
      icone: "🔒",
      titulo: "grupo fechado",
      linhas: [{ icone: "🗣️", texto: "_agora só admin fala_" }],
      botoes: [botao("🔓 abrir", `${ctx.prefix}abrir`), botao("👥 membros", `${ctx.prefix}membros`)]
    });
  }
};

const abrir = {
  name: "abrir",
  aliases: ["destrancar", "todosfalam"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Todos podem falar no grupo.",
  usage: "abrir",
  cooldown: 3,

  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    await ctx.sock.groupSettingUpdate(ctx.chat.id, "not_announcement");

    return cartao(ctx, {
      icone: "🔓",
      titulo: "grupo aberto",
      linhas: [{ icone: "🗣️", texto: "_todo mundo pode falar_" }],
      botoes: [botao("🔒 fechar", `${ctx.prefix}fechar`), botao("👥 membros", `${ctx.prefix}membros`)]
    });
  }
};

const link = {
  name: "link",
  aliases: ["convite", "invite"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Mostra o link de convite do grupo (ou revoga e cria outro).",
  usage: "link [revogar]",
  cooldown: 3,

  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const revogar = String(ctx.args[0] ?? "").toLowerCase().startsWith("revog");
    const codigo = revogar ? await ctx.sock.groupRevokeInvite(ctx.chat.id) : await ctx.sock.groupInviteCode(ctx.chat.id);

    return cartao(ctx, {
      icone: "🔗",
      titulo: revogar ? "link novo" : "link do grupo",
      linhas: [{ icone: "📎", texto: `https://chat.whatsapp.com/${codigo}` }],
      campos: [{ icone: "⚠️", rotulo: "cuidado", valor: "quem tiver o link entra" }],
      botoes: [
        botao("🔄 revogar", `${ctx.prefix}link revogar`),
        botao("🔒 fechar", `${ctx.prefix}fechar`),
        botao("👥 membros", `${ctx.prefix}membros`)
      ]
    });
  }
};

const sair = {
  name: "sair",
  aliases: ["partir", "leave"],
  category: "admin",
  permission: "owner",
  scope: "group",
  description: "Faz o bot sair do grupo.",
  usage: "sair",
  cooldown: 5,

  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    await ctx.sendText("_falou, foi bom enquanto durou_");
    await ctx.sock.groupLeave(ctx.chat.id);

    return null;
  }
};

export default [fechar, abrir, link, sair];
