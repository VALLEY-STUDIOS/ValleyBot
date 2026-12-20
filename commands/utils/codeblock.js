// commands/utils/codeblock.js
// Envia um bloco de código rich (o código vem da mensagem marcada).

import { UserError } from "../../src/core/errors.js";

export default {
  name: "bloco",
  aliases: ["codeblock"],
  category: "utils",
  description: "Envia o texto marcado como bloco de código (título|rodapé).",
  usage: "bloco <título|rodapé> (marcando o código)",
  permission: "owner",

  async execute(ctx) {
    const code = ctx.replyTo?.text ?? ctx.parsed?.extendedMessage?.body;

    if (!code) throw new UserError("Marque a mensagem com o código.");

    const parts = ctx.input.split("|");

    if (parts.length > 2) {
      throw new UserError("Use no máximo 1 separador | (título|rodapé).");
    }

    const [title = "", footer = ""] = parts;

    await ctx.actions.codeblock(title.trim(), code, footer.trim()).send();
  }
};
