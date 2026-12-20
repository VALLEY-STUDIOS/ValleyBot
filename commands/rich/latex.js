// commands/rich/latex.js
// LaTeX rich: toLatex (expressões), urllatex (imagens por URL) e
// imglatex (converte a imagem marcada em PNG e envia como LaTeX).

import { generateLatexContent } from "../../src/services/rich/builders.js";
import { uploadImage } from "../../src/services/rich/upload.js";
import { quotedBody, lines, relayRich, sendCaption } from "../../src/services/rich/relay.js";
import { UserError } from "../../src/core/errors.js";

const parseHeader = (body) => {
  const state = { headerText: "", footer: "", text: "", width: 328, height: 111 };
  const rest = [];

  for (const line of lines(body)) {
    if (line.startsWith("#")) {
      state.headerText = line.slice(1).trim();
      continue;
    }
    if (line.startsWith(">")) {
      state.footer = line.slice(1).trim();
      continue;
    }
    if (line.startsWith("$")) {
      state.text = line.slice(1).trim();
      continue;
    }
    if (line.startsWith("!")) {
      for (const pair of line.slice(1).split(",")) {
        const [key, value] = pair.trim().split("=");
        if (key === "width") state.width = parseInt(value, 10) || state.width;
        if (key === "height") state.height = parseInt(value, 10) || state.height;
      }
      continue;
    }
    rest.push(line);
  }

  return { state, rest };
};

const toLatex = {
  name: "latex",
  aliases: ["tolatex"],
  category: "rich",
  description: "Transforma linhas em expressões LaTeX rich.",
  usage: "latex (marcando o texto)",

  async execute(ctx) {
    const body = quotedBody(ctx);
    if (!body) throw new UserError("Marque a mensagem com as expressões.");

    const { state, rest } = parseHeader(body);

    const expressions = rest.map((line) => ({
      latexExpression: line,
      url: `https://latex.codecogs.com/png.image?${encodeURIComponent(`\\dpi{180} ${line}`)}`,
      width: 328,
      height: 111
    }));

    if (!expressions.length) throw new UserError("Nenhuma expressão LaTeX encontrada.");

    const built = await relayRich(
      ctx,
      generateLatexContent(null, {
        text: state.text,
        expressions,
        headerText: state.headerText,
        footer: state.footer
      })
    );

    await sendCaption(
      ctx,
      built,
      [state.headerText, state.text, state.footer].filter(Boolean).join("\n"),
      expressions.map((expression) => expression.latexExpression).join("\n")
    );
  }
};

const urllatex = {
  name: "urllatex",
  aliases: ["urltex"],
  category: "rich",
  description: "Envia imagens por URL no formato LaTeX rich.",
  usage: "urllatex (marcando o texto com URLs)",

  async execute(ctx) {
    const body = quotedBody(ctx);
    if (!body) throw new UserError("Marque a mensagem com as URLs.");

    const { state, rest } = parseHeader(body);

    const expressions = rest
      .filter((line) => /^https?:\/\//i.test(line))
      .map((url) => ({
        latexExpression: url,
        url,
        width: state.width,
        height: state.height
      }));

    if (!expressions.length) {
      throw new UserError(
        "Informe ao menos uma URL http(s).\n\nUso:\n# título\nhttps://exemplo.com/img.png\n$ legenda\n> rodapé\n!width=400,height=200"
      );
    }

    const built = await relayRich(
      ctx,
      generateLatexContent(null, {
        text: state.text,
        expressions,
        headerText: state.headerText,
        footer: state.footer
      })
    );

    await sendCaption(
      ctx,
      built,
      [state.headerText, state.text, state.footer].filter(Boolean).join("\n"),
      expressions.map((expression) => expression.latexExpression).join("\n")
    );
  }
};

const imglatex = {
  name: "imglatex",
  aliases: ["imgLatex", "quotedlatex"],
  category: "rich",
  description: "Converte a imagem marcada em PNG e envia no formato LaTeX rich.",
  usage: "imglatex (marcando uma imagem)",

  async execute(ctx) {
    const quoted = ctx.replyTo?.message;

    if (!quoted) throw new UserError("Marque (responda) uma imagem para usar este comando.");

    const { state, rest } = parseHeader(quotedBody(ctx));
    const text = state.text || rest[0] || "imagem";

    const media = await ctx.downloadMedia({ message: quoted });
    if (!media?.status) throw new UserError(`Erro ao baixar a imagem: ${media?.reason ?? "desconhecido"}`);

    const sharp = (await import("sharp")).default;

    let pngBuffer;

    try {
      const image = sharp(media.buffer).affine([[1.8, 0], [0, 1]]);
      const { data } = await image.clone().grayscale().raw().toBuffer({ resolveWithObject: true });

      let dark = 0;
      let light = 0;

      for (const pixel of data) {
        if (pixel < 128) dark += 1;
        else light += 1;
      }

      const lightBackground = light > dark;
      const alpha = await image
        .clone()
        .grayscale()
        .threshold(128)
        [lightBackground ? "negate" : "clone"]()
        .toBuffer();

      pngBuffer = await image
        .grayscale()
        .normalise()
        .modulate({ brightness: 1.1 })
        .linear(1.15, -10)
        .threshold(128)
        .ensureAlpha()
        .joinChannel(alpha)
        .png()
        .toBuffer();
    } catch (error) {
      throw new UserError(`Erro ao converter a imagem: ${error.message}`);
    }

    let directLink;

    try {
      const result = await uploadImage(pngBuffer, "png.png");
      directLink = result.directLink;
    } catch (error) {
      throw new UserError(`Erro ao hospedar a imagem: ${error.message}`);
    }

    const expressions = [
      { latexExpression: text, url: directLink, width: state.width, height: state.height }
    ];

    const built = await relayRich(
      ctx,
      generateLatexContent(null, {
        text: state.text,
        expressions,
        headerText: state.headerText,
        footer: state.footer
      })
    );

    await sendCaption(
      ctx,
      built,
      [state.headerText, state.text, state.footer].filter(Boolean).join("\n"),
      text
    );
  }
};

export default [toLatex, urllatex, imglatex];
