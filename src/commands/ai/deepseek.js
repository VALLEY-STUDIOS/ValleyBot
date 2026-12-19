// src/commands/ai/deepseek.js
// Comando de conversa: delega tudo para a harness (contexto por grupo,
// memória, compactação e ferramentas). Prefixo "!".

import { corpo } from "../../core/cartao.js";

import { UserError } from "../../core/errors.js";

const formatarStatus = (status) =>
  corpo({
    icone: "🧠",
    titulo: `ia · ${status.escopo}`,
    linhas: [
      { icone: "💬", texto: `*${status.mensagens}* mensagens _(${status.resumidas} resumidas)_` },
      { icone: "🗜️", texto: `*${status.compactacoes}* compactações` },
      { icone: "🧷", texto: `fatos *${status.fatos}* · perfis *${status.perfis}* · lembretes *${status.lembretes ?? 0}*` },
      ...(status.resumo ? [{ icone: "📝", texto: `_${status.resumo.slice(0, 400)}_` }] : [])
    ],
    campos: [
      { icone: "📦", rotulo: "prompt", valor: `~${status.tokensPrompt} / ${status.orcamento}` },
      { icone: "🤖", rotulo: "modelo", valor: status.modelo ?? "?" }
    ]
  });

export default {
  name: "ia",
  aliases: ["deepseek", "ds", "gpt"],
  prefix: "!",
  category: "ai",
  description: "Conversa com a IA que acompanha o grupo.",
  usage: "!ia <mensagem> | !ia status | !ia reset",
  cooldown: 2,

  async execute(ctx) {
    const harness = ctx.services.ia;

    if (!harness) throw new UserError("❌ A IA não está disponível neste runtime.");

    const entrada = String(ctx.input ?? "").trim();
    const [primeiro, ...resto] = entrada.split(/\s+/);
    const subcomando = resto.length === 0 ? primeiro?.toLowerCase() : null;
    const podeAdministrar = Boolean(ctx.sender?.isOwner || ctx.sender?.isAdmin);

    if (subcomando === "status") {
      const status = await harness.status(ctx);
      return ctx.reply(formatarStatus(status));
    }

    if (subcomando === "reset") {
      if (!podeAdministrar) throw new UserError("Só admin do grupo pode apagar a memória.");

      const id = await harness.reset(ctx);
      await ctx.react("🧹");

      return ctx.reply(
        corpo({
          icone: "🧹",
          titulo: "memória apagada",
          linhas: [{ icone: "🪪", texto: `_escopo ${id}_` }]
        })
      );
    }

    const resultado = await harness.handle(ctx);

    if (!resultado.ok) {
      // erros já foram entregues na mensagem de progresso
      if (resultado.motivo !== "erro" && resultado.texto) await ctx.reply(resultado.texto);
    }
  }
};
