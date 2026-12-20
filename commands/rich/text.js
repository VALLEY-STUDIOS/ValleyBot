// commands/rich/text.js
// Comandos rich baseados em texto: markdown, code, table, citations, links.

import {
  generateMarkdownContent,
  generateCodeBlockContent,
  generateTableContent,
  generateCitationsContent,
  generateHyperlinksContent
} from "../../src/services/rich/builders.js";
import { quotedBody, lines, relayRich } from "../../src/services/rich/relay.js";
import { UserError } from "../../src/core/errors.js";

const toMarkdown = {
  name: "md",
  aliases: ["tomarkdown", "tomd"],
  category: "rich",
  description: "Envia o texto marcado como markdown rich.",
  usage: "md (marcando o texto)",

  async execute(ctx) {
    const text = quotedBody(ctx).trim();
    if (!text) throw new UserError("Marque a mensagem com o texto.");

    await relayRich(ctx, generateMarkdownContent(text, null));
  }
};

const toCode = {
  name: "codigo",
  aliases: ["tocode", "code"],
  category: "rich",
  description: "Envia o texto marcado como bloco de código rich.",
  usage: "code (marcando o código)",

  async execute(ctx) {
    const code = ctx.replyTo?.text ?? ctx.parsed?.extendedMessage?.body;
    if (!code) throw new UserError("Marque a mensagem com o código.");

    await relayRich(
      ctx,
      generateCodeBlockContent(code, null, { title: "", language: "javascript", footer: "" })
    );
  }
};

const toTable = {
  name: "toTable",
  aliases: ["totable", "table"],
  category: "rich",
  description: "Transforma texto em tabela rich (cabeçalho;colunas).",
  usage: "table (marcando o texto)",

  async execute(ctx) {
    const body = quotedBody(ctx);
    if (!body) throw new UserError("Marque a mensagem com a tabela.");

    let title = "";
    let footer = "";
    const tableLines = [];

    for (const line of lines(body)) {
      if (line.startsWith("#")) {
        title = line.slice(1).trim();
        continue;
      }
      if (line.startsWith(">")) {
        footer = line.slice(1).trim();
        continue;
      }
      tableLines.push(line);
    }

    if (tableLines.length < 2) throw new UserError("Envie ao menos cabeçalho e uma linha.");

    const headers = tableLines[0].split(";").map((cell) => cell.trim());
    const rows = tableLines.slice(1).map((line) => line.split(";").map((cell) => cell.trim()));

    await relayRich(ctx, generateTableContent(title, headers, rows, null, { footer }));
  }
};

const toCitations = {
  name: "toCitations",
  aliases: ["tocitations", "cite"],
  category: "rich",
  description: "Transforma [texto](url \"Fonte\") em citações rich.",
  usage: "cite (marcando o texto)",

  async execute(ctx) {
    const body = quotedBody(ctx);
    if (!body) throw new UserError("Marque a mensagem com o texto.");

    const citations = [];
    let index = 0;

    const text = body.replace(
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

    if (!citations.length) throw new UserError("Nenhum link no formato [texto](url) encontrado.");

    await relayRich(ctx, generateCitationsContent(text, citations, null));
  }
};

const toLinks = {
  name: "toLinks",
  aliases: ["tolinks"],
  category: "rich",
  description: "Transforma [texto](url) em links clicáveis rich.",
  usage: "link (marcando o texto)",

  async execute(ctx) {
    const body = quotedBody(ctx);
    if (!body) throw new UserError("Marque a mensagem com o texto.");

    const links = [];
    let index = 0;

    const text = body.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
      const key = `IE_${index++}`;
      links.push({ key, displayName: label, url, trusted: true });
      return `{{${key}}}${label}{{/${key}}}`;
    });

    if (!links.length) throw new UserError("Nenhum link no formato [texto](url) encontrado.");

    await relayRich(ctx, generateHyperlinksContent(text, links, null));
  }
};

export default [toMarkdown, toCode, toTable, toCitations, toLinks];
