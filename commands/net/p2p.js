// commands/net/p2p.js
// WebView P2P: envia a oferta ou recebe o código de resposta.

import { corpo } from "../../src/core/cartao.js";
import { sendWebview } from "../../src/services/p2p/webview.js";
import { receiveAnswer } from "../../src/services/p2p/answer.js";

const SEND_ACTIONS = new Set(["", "send", "enviar", "start", "abrir"]);
const ANSWER_ACTIONS = new Set(["code", "codigo", "código", "answer", "resposta"]);

export default {
  name: "p2p",
  aliases: ["webview"],
  category: "net",
  description: "Abre a WebView P2P ou conecta usando o código de resposta.",
  usage: "p2p [send|code] [código]",
  permission: "owner",
  cooldown: 5,

  async execute(ctx) {
    const action = String(ctx.args[0] ?? "").toLowerCase();

    if (ANSWER_ACTIONS.has(action)) {
      const code = ctx.args.slice(1).join(" ").trim();

      if (!code) {
        return corpo({
          icone: "⚠️",
          titulo: "faltou o código",
          linhas: [{ icone: "⌨️", texto: `*${ctx.prefix}p2p code <código>*` }]
        });
      }

      await receiveAnswer({
        code,
        sock: ctx.sock,
        jid: ctx.chat.id,
        logger: ctx.services.logger
      });

      return;
    }

    if (!SEND_ACTIONS.has(action)) {
      return corpo({
        icone: "🕸️",
        titulo: "p2p",
        linhas: [
          { icone: "📤", texto: `*${ctx.prefix}p2p* — abre a webview` },
          { icone: "📥", texto: `*${ctx.prefix}p2p code <código>* — conecta` }
        ]
      });
    }

    await sendWebview({
      sock: ctx.sock,
      jid: ctx.chat.id,
      config: ctx.services.config,
      logger: ctx.services.logger
    });
  }
};
