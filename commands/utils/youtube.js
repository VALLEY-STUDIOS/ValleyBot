// commands/utils/youtube.js
// Prévia de vídeo do YouTube: título, canal, duração da thumbnail e link.

import axios from "axios";

import { UserError } from "../../src/core/errors.js";
import { cartao } from "../../src/core/cartao.js";
import { quotedBody } from "../../src/services/rich/relay.js";

const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; ValleyBot/2.0)" };

const IDS = [
  /(?:youtube\.com\/watch\?(?:.*&)?v=)([\w-]{11})/,
  /(?:youtu\.be\/)([\w-]{11})/,
  /(?:youtube\.com\/shorts\/)([\w-]{11})/,
  /(?:youtube\.com\/live\/)([\w-]{11})/,
  /^([\w-]{11})$/
];

const extrairId = (texto) => {
  for (const padrao of IDS) {
    const achado = String(texto ?? "").match(padrao);

    if (achado) return achado[1];
  }

  return null;
};

const yt = {
  name: "yt",
  aliases: ["youtube", "videoinfo"],
  category: "utils",
  permission: "user",
  cooldown: 5,
  description: "Mostra título, canal e capa de um vídeo do YouTube.",
  usage: "yt <link>",

  async execute(ctx) {
    const fonte = `${ctx.input ?? ""} ${ctx.replyTo?.text ?? quotedBody(ctx)}`.trim();
    const id = extrairId(fonte);

    if (!id) throw new UserError("Manda o link do vídeo (ou marque a mensagem com ele).");

    const link = `https://www.youtube.com/watch?v=${id}`;
    const { data } = await axios
      .get(`https://www.youtube.com/oembed?url=${encodeURIComponent(link)}&format=json`, {
        timeout: 12000,
        headers: HEADERS
      })
      .catch(() => {
        throw new UserError("Não consegui ler esse vídeo (pode ser privado ou não existir).");
      });

    const capa = await axios
      .get(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, { responseType: "arraybuffer", timeout: 12000, headers: HEADERS })
      .then((resposta) => Buffer.from(resposta.data))
      .catch(() => null);

    const legenda = cartao(ctx, {
      icone: "▶️",
      titulo: data.title,
      linhas: [
        { icone: "📺", texto: `*${data.author_name}*` },
        { icone: "🔗", texto: link }
      ]
    });

    if (capa) {
      await ctx.sock.sendMessage(ctx.chat.id, { image: capa, caption: legenda });

      return null;
    }

    return legenda;
  }
};

export default [yt];
