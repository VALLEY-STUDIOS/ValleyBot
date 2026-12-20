// commands/utils/random.js
// Geradores: senha, uuid, cor, emoji e afins.

import crypto from "node:crypto";

import { cartao } from "../../src/core/cartao.js";
import { copiavel } from "../../src/services/copiavel.js";

const escolher = (lista) => lista[crypto.randomInt(lista.length)];

const CORES = ["vermelho", "azul", "verde", "amarelo", "roxo", "laranja", "rosa", "ciano", "dourado", "prata"];
const EMOJIS = ["🐺", "☕", "🌱", "🔥", "✨", "🎯", "🚀", "🌊", "🍀", "🦊", "🐝", "🌵", "🎲", "🪙", "🧭", "🌙"];
const FRASES = [
  "Quem planta café, colhe história.",
  "Devagar se vai ao longe.",
  "O que não mata, fortalece.",
  "Água mole em pedra dura, tanto bate até que fura.",
  "Melhor feito do que perfeito.",
  "Quem tem pressa come cru.",
  "A sorte ajuda quem cedo madruga."
];

const senha = {
  name: "senha",
  aliases: ["password", "gerarsenha"],
  category: "utils",
  permission: "user",
  description: "Gera uma senha aleatória.",
  usage: "senha [tamanho]",
  async execute(ctx) {
    const tamanho = Math.min(64, Math.max(8, Number(ctx.args?.[0]) || 16));
    const alfabeto = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*";
    const valor = Array.from({ length: tamanho }, () => alfabeto[crypto.randomInt(alfabeto.length)]).join("");

    return copiavel(ctx, { icone: "🔑", titulo: `senha de ${tamanho}`, valor, rodape: "não compartilhe em grupo" });
  }
};

const uuid = {
  name: "uuid",
  aliases: ["guid"],
  category: "utils",
  permission: "user",
  description: "Gera um UUID v4.",
  usage: "uuid",
  async execute(ctx) {
    return copiavel(ctx, { icone: "🆔", titulo: "uuid", valor: crypto.randomUUID() });
  }
};

const cor = {
  name: "cor",
  aliases: ["coraleatoria", "rgb"],
  category: "utils",
  permission: "user",
  description: "Cor aleatória em hexadecimal.",
  usage: "cor",
  async execute(ctx) {
    const hex = `#${crypto.randomInt(0xffffff + 1).toString(16).padStart(6, "0").toUpperCase()}`;

    return cartao(ctx, {
      icone: "🎨",
      titulo: hex,
      linhas: [{ icone: "🌈", texto: `_${escolher(CORES)}_` }]
    });
  }
};

const emoji = {
  name: "emoji",
  aliases: ["emoji aleatorio", "sorteemoji"],
  category: "utils",
  permission: "user",
  description: "Sorteia um emoji.",
  usage: "emoji",
  async execute(ctx) {
    return cartao(ctx, { icone: "🎰", titulo: escolher(EMOJIS), linhas: [{ icone: "🎲", texto: "_de novo?_" }] });
  }
};

const embaralhar = {
  name: "embaralhar",
  aliases: ["shuffle", "misturar"],
  category: "utils",
  permission: "user",
  description: "Embaralha as palavras do texto.",
  usage: "embaralhar <texto>",
  async execute(ctx) {
    const palavras = String(ctx.input || ctx.replyTo?.text || "").trim().split(/\s+/).filter(Boolean);

    if (palavras.length < 2) throw new Error("Manda pelo menos duas palavras.");

    const misturadas = [...palavras];

    for (let i = misturadas.length - 1; i > 0; i -= 1) {
      const j = crypto.randomInt(i + 1);
      [misturadas[i], misturadas[j]] = [misturadas[j], misturadas[i]];
    }

    return cartao(ctx, { icone: "🔀", titulo: "embaralhado", linhas: [{ icone: "📝", texto: misturadas.join(" ") }] });
  }
};

const frase = {
  name: "frase",
  aliases: ["motivacao", "pensamento"],
  category: "utils",
  permission: "user",
  description: "Uma frase para o dia.",
  usage: "frase",
  async execute(ctx) {
    return cartao(ctx, { icone: "✨", titulo: "frase do dia", linhas: [{ icone: "💬", texto: `_${escolher(FRASES)}_` }] });
  }
};

const dado = {
  name: "numeroaleatorio",
  aliases: ["randnum"],
  category: "utils",
  permission: "user",
  description: "Número aleatório de 0 a 1000.",
  usage: "numeroaleatorio",
  async execute(ctx) {
    return cartao(ctx, { icone: "🔢", titulo: `${crypto.randomInt(1001)}`, linhas: [{ icone: "🎲", texto: "_0 a 1000_" }] });
  }
};

const apelido = {
  name: "apelido",
  aliases: ["nick", "apelidos"],
  category: "utils",
  permission: "user",
  description: "Gera um apelido aleatório.",
  usage: "apelido",
  async execute(ctx) {
    const primeiro = ["Café", "Conilon", "Robusta", "Doce", "Forte", "Serra", "Vale", "Grão"];
    const segundo = ["Bravo", "Ligeiro", "Noturno", "Dourado", "Selvagem", "Mineiro", "Capixaba", "Solar"];

    return cartao(ctx, { icone: "🏷️", titulo: `${escolher(primeiro)} ${escolher(segundo)}`, linhas: [{ icone: "🎲", texto: "_apelido sorteado_" }] });
  }
};

export default [senha, uuid, cor, emoji, embaralhar, frase, dado, apelido];
