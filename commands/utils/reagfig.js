// commands/utils/reagfig.js
// setfig salva a figurinha marcada; reagfig reage a uma mensagem com ela.

import fs from "node:fs/promises";
import path from "node:path";

import { UserError } from "../../src/core/errors.js";

import { dataPath } from "../../src/core/paths.js";

const storeFile = (ctx) => dataPath("fig.json");

const setfig = {
  name: "figsave",
  aliases: ["setfig", "salvarfig"],
  category: "utils",
  description: "Salva a figurinha da mensagem marcada.",
  usage: "figsave (marcando uma figurinha)",
  permission: "owner",

  async execute(ctx) {
    const quoted = ctx.replyTo?.message;
    if (!quoted) throw new UserError("Marque uma figurinha.");

    const sticker = quoted.stickerMessage ?? quoted.lottieStickerMessage?.message?.stickerMessage;
    if (!sticker) throw new UserError("A mensagem marcada não é uma figurinha.");

    const file = storeFile(ctx);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(sticker, null, 2), "utf8");

    return "✅ Figurinha salva com sucesso!";
  }
};

const reagfig = {
  name: "figreact",
  aliases: ["reagfig", "reagirfig"],
  category: "utils",
  description: "Reage à mensagem marcada com a figurinha salva.",
  usage: "reagfig (marcando uma mensagem)",
  permission: "owner",

  async execute(ctx) {
    const quoted = ctx.replyTo;
    if (!quoted?.id) throw new UserError("Marque uma mensagem primeiro.");

    let sticker;

    try {
      sticker = JSON.parse(await fs.readFile(storeFile(ctx), "utf8"));
    } catch (error) {
      throw new UserError(
        error.code === "ENOENT"
          ? "Nenhuma figurinha foi salva ainda (use setfig)."
          : "Erro ao ler a figurinha salva."
      );
    }

    const payload = {
      messageContextInfo: {
        messageAssociation: {
          associationType: 11,
          parentMessageKey: {
            id: quoted.id,
            participant: quoted.participant,
            remoteJid: ctx.chat.id,
            addressingMode: "lid",
            fromMe: false
          }
        }
      },
      stickerMessage: sticker
    };

    await ctx.services.bot.sock.relayMessage(ctx.chat.id, payload, {});
  }
};

export default [reagfig, setfig];
