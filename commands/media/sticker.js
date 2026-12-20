// commands/media/sticker.js
// Comandos de figurinha (s) e montagem por slots (ss).

import {
  executarSticker,
  executarSelecao,
  acaoDoAlias
} from "../../src/services/sticker/index.js";

const sticker = {
  name: "fig",
  aliases: ["sticker", "s", "figurinha", "stk"],
  category: "media",
  description: "Cria figurinha de imagem, vídeo, GIF ou sticker.",
  usage: "sticker (marcando mídia)",
  cooldown: 3,

  async execute(ctx) {
    await executarSticker(ctx, ctx.prefix ?? "&");
  }
};

const selection = {
  name: "figsel",
  aliases: ["ss", "fsel", "stk2", "selecionar", "sbuild"],
  category: "media",
  description: "Seleciona áudio/mídia por slot e monta a figurinha.",
  usage: "ss [1|2|build|buildjson]",
  cooldown: 2,

  async execute(ctx) {
    await executarSelecao(ctx, ctx.prefix ?? "&", acaoDoAlias(ctx.command));
  }
};

export default [sticker, selection];
