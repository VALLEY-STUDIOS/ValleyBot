// commands/fun/cafe.js
// Histórico mensal do café, em abas.

import { relayInterativo } from "../../src/core/actions.js";
import { botao } from "../../src/core/cartao.js";
import { base, linha, pequenas, topo } from "../../src/core/estilo.js";
import { ABAS_CAFE, relatorioCafe } from "../../src/services/cafe.js";

const executar = async (ctx, aba) => {
  const texto = [topo("☕"), linha("🩵", `*${pequenas("histórico do café")}*`), base(), "", await relatorioCafe(aba)].join("\n");

  const botoes = [
    botao("🔄 atualizar", `${ctx.prefix}cafe ${aba === "resumo" ? "" : aba}`.trim()),
    ...ABAS_CAFE.filter((item) => item.chave !== aba)
      .slice(0, 2)
      .map((item) => botao(item.rotulo, `${ctx.prefix}cafe ${item.chave}`))
  ];

  try {
    await relayInterativo(ctx.sock, ctx.chat.id, {
      text: texto,
      buttons: botoes,
      header: {
        title: ctx.services.config.botName,
        subtitle: pequenas("café"),
        footer: `${pequenas(ctx.services.config.botName)} · ${pequenas("cafe")}`
      }
    });

    return null;
  } catch {
    return texto;
  }
};

export default {
  name: "cafe",
  aliases: ["cafehistorico", "café", "melhormescafe"],
  category: "fun",
  description: "Médias mensais do café por tipo, com melhor mês e top 3.",
  usage: "cafe [dura|rio|conilon|tudo]",
  cooldown: 15,

  async execute(ctx) {
    const aba = String(ctx.args[0] ?? "").toLowerCase().replace(/^[^\w]+/, "");

    if (aba === "tudo") return ctx.reply(await relatorioCafe("tudo"));

    const valida = ABAS_CAFE.some((item) => item.chave === aba) ? aba : "resumo";

    return executar(ctx, valida);
  }
};
