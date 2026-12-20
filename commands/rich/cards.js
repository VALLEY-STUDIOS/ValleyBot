// commands/rich/cards.js
// Cards rich: pills, posts, produtos e reels.

import {
  generatePillsContent,
  generatePostsContent,
  generateProductsContent,
  generateReelsContentFull
} from "../../src/services/rich/builders.js";
import { quotedBody, lines, relayRich } from "../../src/services/rich/relay.js";
import { UserError } from "../../src/core/errors.js";

const toPills = {
  name: "pills",
  aliases: ["topills", "tags"],
  category: "rich",
  description: "Transforma linhas iniciadas por - em sugestões (pills).",
  usage: "tags (marcando o texto)",

  async execute(ctx) {
    const prompts = lines(quotedBody(ctx))
      .filter((line) => line.startsWith("-"))
      .map((line) => line.slice(1).trim());

    if (!prompts.length) throw new UserError("Envie linhas iniciadas por - para virar pills.");

    await relayRich(ctx, generatePillsContent(prompts, null));
  }
};

const toPosts = {
  name: "posts",
  aliases: ["toposts", "post"],
  category: "rich",
  description: "Transforma linhas * em cards de post/canal.",
  usage: "post (marcando o texto)",

  async execute(ctx) {
    let headerText = "";
    const posts = [];

    for (const line of lines(quotedBody(ctx))) {
      if (line.startsWith("#")) {
        headerText = line.slice(1).trim();
        continue;
      }

      if (!line.startsWith("*")) continue;

      const [title, subtitle, username, avatarUrl, thumbnailUrl, postUrl, verified] =
        line.slice(1).split("|").map((value) => value?.trim() || "");

      if (!title || !username || !thumbnailUrl || !postUrl) continue;

      posts.push({
        title,
        subtitle,
        username,
        avatarUrl,
        thumbnailUrl,
        postUrl,
        verified: verified === "1"
      });
    }

    if (!posts.length) throw new UserError("Nenhum post válido encontrado.");

    await relayRich(ctx, generatePostsContent(posts, headerText, null));
  }
};

const toProdutos = {
  name: "toProdutos",
  aliases: ["toproducts", "produtos"],
  category: "rich",
  description: "Transforma linhas * em cards de produto.",
  usage: "produtos (marcando o texto)",

  async execute(ctx) {
    let headerText = "";
    const products = [];

    for (const line of lines(quotedBody(ctx))) {
      if (line.startsWith("#")) {
        headerText = line.slice(1).trim();
        continue;
      }

      if (!line.startsWith("*")) continue;

      const [title, brand, price, salePrice, url, imageUrl] =
        line.slice(1).split("|").map((value) => value?.trim() || "");

      if (!title || !url || !imageUrl) continue;

      products.push({ title, brand, price, salePrice, url, imageUrl });
    }

    if (!products.length) throw new UserError("Nenhum produto válido encontrado.");

    await relayRich(ctx, generateProductsContent(products, headerText, null));
  }
};

const reels = {
  name: "reels",
  category: "rich",
  description: "Transforma linhas URL;título;ícone;thumb em reels.",
  usage: "reels (marcando o texto)",

  async execute(ctx) {
    let headerText = "";
    let footer = "";
    const reelLines = [];

    for (const line of lines(quotedBody(ctx))) {
      if (line.startsWith("#")) {
        headerText = line.slice(1).trim();
        continue;
      }
      if (line.startsWith(">")) {
        footer = line.slice(1).trim();
        continue;
      }
      reelLines.push(line);
    }

    const reelsData = reelLines.map((line) => {
      const [videoUrl, title, profileIconUrl, thumbnailUrl] = line
        .split(";")
        .map((value) => value.trim());

      return {
        title,
        profileIconUrl,
        thumbnailUrl,
        videoUrl,
        likesCount: 999,
        sharesCount: 999,
        viewCount: 999,
        reelSource: "Valley Studios",
        isVerified: true
      };
    });

    if (!reelsData.length) throw new UserError("Nenhum reel válido encontrado.");

    await relayRich(
      ctx,
      generateReelsContentFull(reelsData, null, { headerText, footer, contentType: 1 })
    );
  }
};

export default [toPills, toPosts, toProdutos, reels];
