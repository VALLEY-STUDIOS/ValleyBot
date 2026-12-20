// commands/rich/montar.js
// Monta uma mensagem rich composta por vários blocos ([texto], [img], [tabela]...).

import { generateComposedContent } from "../../src/services/rich/builders.js";
import { quotedBody, relayRich } from "../../src/services/rich/relay.js";
import { UserError } from "../../src/core/errors.js";

const TAG_PATTERN = /^\[(\w+)\]\s*(.*)$/;

const createBlock = (type, rest) => {
  switch (type) {
    case "texto":
      return { type: "text", text: rest };
    case "md":
      return { type: "markdown", text: rest };
    case "img":
      return { type: "image", url: rest };
    case "video":
      return { type: "video", url: rest };
    case "produtos":
      return { type: "products", items: [] };
    case "pills":
      return { type: "pills", items: [] };
    case "tabela":
      return { type: "table", headers: [], rows: [] };
    case "link":
      return { type: "link", raw: rest ? [rest] : [] };
    case "cite":
      return { type: "cite", raw: rest ? [rest] : [] };
    case "fontes":
      return { type: "sources", items: [] };
    default:
      return null;
  }
};

const fillBlock = (block, line) => {
  if (!block) return;

  if (block.type === "products" && line.startsWith("*")) {
    const [title, brand, price, salePrice, url, imageUrl] = line
      .slice(1)
      .split("|")
      .map((value) => value?.trim() || "");

    if (title && url && imageUrl) block.items.push({ title, brand, price, salePrice, url, imageUrl });
    return;
  }

  if (block.type === "pills" && line.startsWith("-")) {
    block.items.push(line.slice(1).trim());
    return;
  }

  if (block.type === "table") {
    const cells = line.split("|").map((cell) => cell.trim());
    if (!block.headers.length) block.headers = cells;
    else block.rows.push(cells);
    return;
  }

  if (block.type === "link" || block.type === "cite") {
    block.raw.push(line);
    return;
  }

  if (block.type === "sources" && line.startsWith("*")) {
    const [displayName, subtitle, url] = line
      .slice(1)
      .split("|")
      .map((value) => value?.trim() || "");

    if (displayName && url) block.items.push({ displayName, subtitle, url });
  }
};

const composeLinks = (raw) => {
  const links = [];
  let index = 0;

  const text = raw.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
    const key = `IE_${index++}`;
    links.push({ key, displayName: label, url, trusted: true });
    return `{{${key}}}${label}{{/${key}}}`;
  });

  return { type: "link", text, links };
};

const composeCitations = (raw) => {
  const citations = [];
  let index = 0;

  const text = raw.replace(
    /\[([^\]]+)\]\(([^\s)]+)(?:\s+"([^"]+)")?\)/g,
    (_, label, url, source) => {
      index += 1;
      const key = `IE_${index - 1}`;
      citations.push({
        key,
        refId: index,
        refUrl: url,
        refTitle: label,
        refDisplayName: source || label,
        sourceDisplayName: source || label
      });
      return `{{${key}}}${label}{{/${key}}}`;
    }
  );

  return { type: "cite", text, citations };
};

export default {
  name: "montar",
  aliases: ["compose", "richmsg"],
  category: "rich",
  description: "Monta mensagem rich com vários blocos ([texto], [md], [img], [tabela], [produtos], [pills]...).",
  usage: "montar (marcando o texto)",
  permission: "owner",

  async execute(ctx) {
    const body = quotedBody(ctx);
    if (!body) throw new UserError("Marque a mensagem com os blocos.");

    const blocks = [];
    let current = null;

    for (const rawLine of body.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;

      const tag = line.match(TAG_PATTERN);

      if (tag) {
        if (current) blocks.push(current);
        const [, type, rest] = tag;
        current = createBlock(type, rest);
        continue;
      }

      fillBlock(current, line);
    }

    if (current) blocks.push(current);
    if (!blocks.length) throw new UserError("Nenhum bloco reconhecido.");

    const finalBlocks = blocks.map((block) => {
      if (block.type === "link") return composeLinks(block.raw.join("\n"));
      if (block.type === "cite") return composeCitations(block.raw.join("\n"));
      return block;
    });

    await relayRich(ctx, generateComposedContent(finalBlocks, null));
  }
};
