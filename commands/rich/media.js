// commands/rich/media.js
// Mídia rich: toImage e toVideo.

import { generateImageContent, generateVideoContent } from "../../src/services/rich/builders.js";
import { quotedBody, lines, relayRich } from "../../src/services/rich/relay.js";
import { UserError } from "../../src/core/errors.js";

const toImage = {
  name: "img",
  aliases: ["toimage", "imagine"],
  category: "rich",
  description: "Envia uma imagem no formato rich (linha $URL + legenda).",
  usage: "imagine (marcando o texto)",

  async execute(ctx) {
    const body = quotedBody(ctx);
    if (!body) throw new UserError("Marque a mensagem com a URL da imagem.");

    let imageUrl = "";
    let caption = "";

    for (const line of lines(body)) {
      if (line.startsWith("$")) {
        imageUrl = line.slice(1).trim();
        continue;
      }

      caption += (caption ? "\n" : "") + line;
    }

    if (!imageUrl) throw new UserError("Informe a URL da imagem na linha iniciada por $.");

    await relayRich(ctx, generateImageContent(imageUrl, caption, null));
  }
};

const toVideo = {
  name: "video",
  aliases: ["tovideo"],
  category: "rich",
  description: "Envia um vídeo no formato rich (linha $URL + legenda).",
  usage: "tovideo (marcando o texto)",

  async execute(ctx) {
    const body = quotedBody(ctx);
    if (!body) throw new UserError("Marque a mensagem com a URL do vídeo.");

    let videoUrl = "";
    let caption = "";

    for (const line of lines(body)) {
      if (line.startsWith("$")) {
        videoUrl = line.slice(1).trim();
        continue;
      }

      caption += (caption ? "\n" : "") + line;
    }

    if (!videoUrl) throw new UserError("Informe a URL do vídeo na linha iniciada por $.");

    await relayRich(ctx, generateVideoContent(videoUrl, caption, null));
  }
};

export default [toImage, toVideo];
