// commands/admin/proto.js
// Atualiza o WAProto do valley-baileys a partir do upstream.

import { botao, cartao } from "../../src/services/admin/cartao.js";
import { updateProto } from "../../src/services/proto/protoUpdater.js";

const proto = {
  name: "proto",
  aliases: ["atualizarproto", "upgradeproto"],
  category: "admin",
  permission: "owner",
  scope: "any",
  description: "Atualiza o WAProto do baileys (com backup).",
  usage: "proto [forcar]",
  cooldown: 60,

  async execute(ctx) {
    const forcar = String(ctx.args?.[0] ?? "").toLowerCase() === "forcar";

    await ctx.reply("⏳ conferindo a proto com o upstream...");

    const resultado = await updateProto({ force: forcar });

    return cartao(ctx, {
      icone: resultado.ok ? (resultado.changed ? "✅" : "👌") : "⚠️",
      titulo: resultado.ok ? "proto" : "proto falhou",
      linhas: [
        { icone: "📦", texto: resultado.message },
        resultado.resumo ? { icone: "🔍", texto: resultado.resumo } : null,
        resultado.backupDir ? { icone: "💾", texto: `_backup_ \`${resultado.backupDir.split("/").pop()}\`` } : null
      ].filter(Boolean),
      botoes: [botao("🔄 verificar de novo", `${ctx.prefix}proto`)]
    });
  }
};

export default [proto];
