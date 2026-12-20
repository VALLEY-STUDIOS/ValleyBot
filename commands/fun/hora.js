// commands/fun/hora.js
// Painel de horário, mercado, café, progresso temporal e astronomia.

import { relayInterativo } from "../../src/core/actions.js";
import { base, campo, linha, pequenas, topo } from "../../src/core/estilo.js";
import { painel } from "../../src/services/hora.js";

const ABAS = [
  { chave: "tempo", rotulo: "⏰ tempo" },
  { chave: "mercado", rotulo: "💰 mercado" },
  { chave: "moedas", rotulo: "💱 moedas" },
  { chave: "progresso", rotulo: "📊 progresso" },
  { chave: "cosmos", rotulo: "🌌 cosmos" },
  { chave: "fato", rotulo: "💡 fato" }
];

const botao = (texto, id) => ({
  name: "quick_reply",
  buttonParamsJson: JSON.stringify({ display_text: String(texto).slice(0, 20), id: String(id).slice(0, 200) })
});

const montar = async (ctx, aba) => {
  const corpo = [topo("🌌"), linha("🩵", `*${pequenas("galáxia suprema")}*`), base(), "", await painel(aba)].join("\n");

  const botoes = [
    botao("🔄 atualizar", `${ctx.prefix}hora ${aba}`),
    ...ABAS.filter((item) => item.chave !== aba)
      .slice(0, 2)
      .map((item) => botao(item.rotulo, `${ctx.prefix}hora ${item.chave}`))
  ];

  try {
    await relayInterativo(ctx.sock, ctx.chat.id, {
      text: corpo,
      buttons: botoes,
      header: {
        title: ctx.services.config.botName,
        subtitle: pequenas("hora e cosmos"),
        footer: `${pequenas(ctx.services.config.botName)} · ${pequenas("hora")}`
      }
    });

    return null;
  } catch {
    return corpo;
  }
};

export default {
  name: "hora",
  aliases: ["time", "horario", "astro", "universo", "cosmos", "painel"],
  category: "fun",
  description: "Painel de horário, mercado, café, progresso e astronomia, em abas.",
  usage: "hora [tempo|mercado|moedas|progresso|cosmos|fato|tudo]",
  cooldown: 10,

  async execute(ctx) {
    const aba = String(ctx.args[0] ?? "").toLowerCase().replace(/^[^\w]+/, "");

    if (aba === "tudo") return ctx.reply(await painel("tudo"));

    const valida = ABAS.some((item) => item.chave === aba) ? aba : "resumo";

    return montar(ctx, valida);
  }
};
