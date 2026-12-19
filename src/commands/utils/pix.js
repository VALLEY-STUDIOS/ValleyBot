// src/commands/utils/pix.js
// PIX: envio simples (pix), fixado no chat (fix) e citado (quoted).

import { cartao, selecao } from "../../core/cartao.js";
import { UserError } from "../../core/errors.js";
import { PRESETS, sendPixButton, sendQuotedPix, pinMessage } from "../../services/pix.js";

const resolvePreset = (name) => {
  const key = String(name ?? "pix").toLowerCase();
  return PRESETS[key] ? key : null;
};

const pix = {
  name: "pix",
  aliases: ["pagamento"],
  category: "utils",
  description: "Envia botão de pagamento PIX (presets: pix, peste).",
  usage: "pix [pix|peste]",
  cooldown: 5,

  async execute(ctx) {
    const preset = resolvePreset(ctx.args[0]);

    if (!preset) {
      const chaves = Object.keys(PRESETS);

      return cartao(ctx, {
        icone: "💳",
        titulo: "pix",
        linhas: [{ icone: "💠", texto: "_escolhe um preset pra enviar_" }],
        campos: [{ icone: "📋", rotulo: "presets", valor: chaves.join(", ") }],
        botoes: [
          selecao(
            "💠 enviar pix",
            chaves.slice(0, 10).map((chave) => ({
              header: "",
              title: chave,
              description: "preset de pagamento",
              id: `${ctx.prefix}pix ${chave}`
            }))
          )
        ]
      });
    }

    const dados = PRESETS[preset]();

    if (!dados.key) {
      throw new UserError("Chave PIX não configurada: defina `pix.chave` no config.json.");
    }

    await sendPixButton(ctx.sock, ctx.chat.id, dados);
    await ctx.react("✅");
  }
};

const fix = {
  name: "fix",
  aliases: ["pixfix"],
  category: "utils",
  description: "Envia o PIX e fixa a mensagem no chat por 30 dias.",
  usage: "fix",
  cooldown: 5,

  async execute(ctx) {
    const sent = await sendPixButton(ctx.sock, ctx.chat.id, PRESETS.fix());

    if (sent?.key) {
      await pinMessage(ctx.sock, ctx.chat.id, sent.key).catch((error) =>
        ctx.services.logger.warn("[fix] falha ao fixar:", error.message)
      );
    }

    await ctx.react("✅");
  }
};

const quoted = {
  name: "quoted",
  aliases: ["pixquote"],
  category: "utils",
  description: "Envia um PIX no formato de citação (estilo status).",
  usage: "quoted",
  cooldown: 5,

  async execute(ctx) {
    await sendQuotedPix(ctx.sock, ctx.chat.id);
    await ctx.react("✅");
  }
};

export default [pix, fix, quoted];
