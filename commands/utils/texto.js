// commands/utils/texto.js
// Ferramentas de texto: caixa, contagem, cifras e conversões.

import crypto from "node:crypto";

import { UserError } from "../../src/core/errors.js";
import { cartao } from "../../src/core/cartao.js";
import { copiavel } from "../../src/services/copiavel.js";

const texto = (ctx) => String(ctx.input || ctx.replyTo?.text || "").trim();

const exigir = (ctx, minimo = 1) => {
  const alvo = texto(ctx);

  if (alvo.length < minimo) throw new UserError(`Manda o texto junto: ${ctx.prefix}${ctx.command?.name ?? "comando"} <texto>`);

  return alvo;
};

const MORSE = {
  a: ".-", b: "-...", c: "-.-.", d: "-..", e: ".", f: "..-.", g: "--.", h: "....",
  i: "..", j: ".---", k: "-.-", l: ".-..", m: "--", n: "-.", o: "---", p: ".--.",
  q: "--.-", r: ".-.", s: "...", t: "-", u: "..-", v: "...-", w: ".--", x: "-..-",
  y: "-.--", z: "--..", 0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-",
  5: ".....", 6: "-....", 7: "--...", 8: "---..", 9: "----."
};

const INVERTIDO = Object.fromEntries(Object.entries(MORSE).map(([letra, codigo]) => [codigo, letra]));

const semAcento = (valor) => String(valor).normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const responder = (ctx, icone, titulo, valor) => copiavel(ctx, { icone, titulo, valor });

const maiuscula = {
  name: "maiuscula",
  aliases: ["upper", "gritar"],
  category: "utils",
  permission: "user",
  description: "Deixa o texto em MAIÚSCULAS.",
  usage: "maiuscula <texto>",
  async execute(ctx) {
    return responder(ctx, "🔠", "maiúsculas", exigir(ctx).toUpperCase());
  }
};

const minuscula = {
  name: "minuscula",
  aliases: ["lower", "sussurrar"],
  category: "utils",
  permission: "user",
  description: "Deixa o texto em minúsculas.",
  usage: "minuscula <texto>",
  async execute(ctx) {
    return responder(ctx, "🔡", "minúsculas", exigir(ctx).toLowerCase());
  }
};

const titulo = {
  name: "titulo",
  aliases: ["titlecase", "capitalizar"],
  category: "utils",
  permission: "user",
  description: "Coloca cada palavra em maiúscula.",
  usage: "titulo <texto>",
  async execute(ctx) {
    const valor = exigir(ctx).toLowerCase().replace(/(^|\s)(\p{L})/gu, (tudo, espaco, letra) => espaco + letra.toUpperCase());

    return responder(ctx, "🔤", "título", valor);
  }
};

const inverter = {
  name: "inverter",
  aliases: ["reverse", "contrario"],
  category: "utils",
  permission: "user",
  description: "Inverte o texto.",
  usage: "inverter <texto>",
  async execute(ctx) {
    return responder(ctx, "🔄", "invertido", [...exigir(ctx)].reverse().join(""));
  }
};

const contar = {
  name: "contar",
  aliases: ["contarletras", "wc"],
  category: "utils",
  permission: "user",
  description: "Conta caracteres, palavras e linhas.",
  usage: "contar <texto>",
  async execute(ctx) {
    const valor = exigir(ctx);
    const palavras = valor.split(/\s+/).filter(Boolean).length;

    return cartao(ctx, {
      icone: "🔢",
      titulo: "contagem",
      linhas: [
        { icone: "🔤", texto: `${valor.length} caracteres` },
        { icone: "💬", texto: `${palavras} palavras` },
        { icone: "📄", texto: `${valor.split("\n").length} linhas` }
      ]
    });
  }
};

const repetir = {
  name: "repetir",
  aliases: ["repeat"],
  category: "utils",
  permission: "user",
  description: "Repete o texto N vezes.",
  usage: "repetir <vezes> <texto>",
  async execute(ctx) {
    const [vezes, ...resto] = String(ctx.input ?? "").trim().split(/\s+/);
    const quantidade = Number(vezes);
    const valor = resto.join(" ") || ctx.replyTo?.text;

    if (!Number.isFinite(quantidade) || quantidade < 1 || quantidade > 50) throw new UserError("Use de 1 a 50 repetições.");
    if (!valor) throw new UserError("Manda o texto depois do número.");

    return responder(ctx, "🔁", `${quantidade}×`, valor.repeat(quantidade));
  }
};

const limpar = {
  name: "semacento",
  aliases: ["normalizar", "limpar"],
  category: "utils",
  permission: "user",
  description: "Remove acentos do texto.",
  usage: "semacento <texto>",
  async execute(ctx) {
    return responder(ctx, "🅰️", "sem acento", semAcento(exigir(ctx)));
  }
};

const slug = {
  name: "slug",
  aliases: ["url", "linkvel"],
  category: "utils",
  permission: "user",
  description: "Transforma o texto em slug de URL.",
  usage: "slug <texto>",
  async execute(ctx) {
    const valor = semAcento(exigir(ctx))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    return responder(ctx, "🔗", "slug", valor || "—");
  }
};

const morse = {
  name: "morse",
  aliases: ["codigomorse"],
  category: "utils",
  permission: "user",
  description: "Converte texto para código morse.",
  usage: "morse <texto>",
  async execute(ctx) {
    const valor = semAcento(exigir(ctx))
      .toLowerCase()
      .split("")
      .map((letra) => MORSE[letra] ?? (letra === " " ? "/" : ""))
      .filter(Boolean)
      .join(" ");

    return responder(ctx, "📡", "morse", valor);
  }
};

const desmorse = {
  name: "desmorse",
  aliases: ["morsetexto"],
  category: "utils",
  permission: "user",
  description: "Converte código morse de volta para texto.",
  usage: "desmorse <codigo>",
  async execute(ctx) {
    const valor = exigir(ctx)
      .split(" ")
      .map((codigo) => (codigo === "/" ? " " : INVERTIDO[codigo] ?? ""))
      .join("");

    return responder(ctx, "📡", "morse → texto", valor || "—");
  }
};

const binario = {
  name: "binario",
  aliases: ["binary", "bin"],
  category: "utils",
  permission: "user",
  description: "Texto para binário (ou binário para texto).",
  usage: "binario <texto|01001000...>",
  async execute(ctx) {
    const valor = exigir(ctx);
    const ehBinario = /^[01\s]+$/.test(valor) && valor.replace(/\s/g, "").length % 8 === 0;

    const saida = ehBinario
      ? valor.replace(/\s/g, "").match(/.{8}/g).map((byte) => String.fromCharCode(parseInt(byte, 2))).join("")
      : [...valor].map((caractere) => caractere.charCodeAt(0).toString(2).padStart(8, "0")).join(" ");

    return responder(ctx, "💻", ehBinario ? "binário → texto" : "texto → binário", saida);
  }
};

const base64 = {
  name: "base64",
  aliases: ["b64"],
  category: "utils",
  permission: "user",
  description: "Codifica ou decodifica base64.",
  usage: "base64 [decodificar] <texto>",
  async execute(ctx) {
    const partes = String(ctx.input ?? "").trim();
    const decodificar = /^d(ecodificar)?\b/i.test(partes);
    const valor = decodificar ? partes.replace(/^d(ecodificar)?\s+/i, "") : partes;

    if (!valor) throw new UserError("Manda o texto.");

    try {
      const saida = decodificar
        ? Buffer.from(valor, "base64").toString("utf8")
        : Buffer.from(valor, "utf8").toString("base64");

      return responder(ctx, "🧬", decodificar ? "base64 → texto" : "texto → base64", saida);
    } catch {
      throw new UserError("Não consegui converter esse valor.");
    }
  }
};

const hash = {
  name: "hash",
  aliases: ["sha256", "md5"],
  category: "utils",
  permission: "user",
  description: "Gera sha256 (ou md5 com \"md5\").",
  usage: "hash [md5] <texto>",
  async execute(ctx) {
    const partes = String(ctx.input ?? "").trim();
    const usarMd5 = /^md5\b/i.test(partes);
    const valor = usarMd5 ? partes.replace(/^md5\s+/i, "") : partes;

    if (!valor) throw new UserError("Manda o texto.");

    const saida = crypto.createHash(usarMd5 ? "md5" : "sha256").update(valor).digest("hex");

    return responder(ctx, "🔐", usarMd5 ? "md5" : "sha256", saida);
  }
};

const cesar = {
  name: "cesar",
  aliases: ["rot", "cifra"],
  category: "utils",
  permission: "user",
  description: "Cifra de César (padrão 3).",
  usage: "cesar [passos] <texto>",
  async execute(ctx) {
    const partes = String(ctx.input ?? "").trim();
    const achado = partes.match(/^(-?\d{1,2})\s+([\s\S]+)$/);
    const passos = achado ? Number(achado[1]) : 3;
    const valor = achado ? achado[2] : partes;

    if (!valor) throw new UserError("Manda o texto.");

    const saida = valor.replace(/[a-z]/gi, (letra) => {
      const base = letra === letra.toLowerCase() ? 97 : 65;
      const codigo = (letra.charCodeAt(0) - base + passos + 26 * 10) % 26;

      return String.fromCharCode(base + codigo);
    });

    return responder(ctx, "🗿", `césar ${passos}`, saida);
  }
};

const lorem = {
  name: "lorem",
  aliases: ["loremipsum", "textofalso"],
  category: "utils",
  permission: "user",
  description: "Gera texto de preenchimento.",
  usage: "lorem [palavras]",
  async execute(ctx) {
    const palavras = ["lorem", "ipsum", "dolor", "sit", "amet", "consectetur", "adipiscing", "elit", "sed", "do", "eiusmod", "tempor", "incididunt", "ut", "labore", "et", "dolore", "magna", "aliqua", "enim", "ad", "minim", "veniam", "quis", "nostrud", "exercitation"];
    const quantidade = Math.min(120, Math.max(5, Number(ctx.args?.[0]) || 24));
    const saida = Array.from({ length: quantidade }, (_, indice) => palavras[indice % palavras.length]).join(" ");

    return responder(ctx, "📃", "lorem", `${saida}.`);
  }
};

export default [maiuscula, minuscula, titulo, inverter, contar, repetir, limpar, slug, morse, desmorse, binario, base64, hash, cesar, lorem];
