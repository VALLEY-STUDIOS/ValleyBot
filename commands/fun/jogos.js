// commands/fun/jogos.js
// Dados, sorteios e brincadeiras rápidas.

import { UserError } from "../../src/core/errors.js";
import { cartao } from "../../src/core/cartao.js";

const escolher = (lista) => lista[Math.floor(Math.random() * lista.length)];

const TAROT = [
  "O Louco", "O Mago", "A Sacerdotisa", "A Imperatriz", "O Imperador", "O Papa",
  "Os Enamorados", "O Carro", "A Justiça", "O Eremita", "A Roda da Fortuna",
  "A Força", "O Enforcado", "A Morte", "A Temperança", "O Diabo", "A Torre",
  "A Estrela", "A Lua", "O Sol", "O Julgamento", "O Mundo"
];

const PIADAS = [
  "Por que o café foi ao médico? Porque estava passando mal de tanto coar.",
  "O que o zero disse para o oito? Que cinto maneiro!",
  "Sabe por que o livro de matemática vive triste? Porque tem muitos problemas.",
  "O que o pato disse para a pata? Vem quá!",
  "Como o café terminou o namoro? Ele disse que precisava de um tempo... de coador.",
  "Por que o computador foi ao dentista? Porque estava com dor de byte."
];

const CURIOSIDADES = [
  "O Brasil é o maior produtor de café do mundo há mais de 150 anos.",
  "Uma saca de café pesa 60 kg.",
  "O conilon é a espécie mais resistente à seca entre os cafés cultivados.",
  "O Espírito Santo é o maior produtor de café conilon do Brasil.",
  "Café arábica e conilon juntos fazem o blend mais comum das cafeterias.",
  "O grão de café é uma semente, não uma leguminosa."
];

const dado = {
  name: "dado",
  aliases: ["dice", "rolar"],
  category: "fun",
  permission: "user",
  description: "Rola um dado (6 lados, ou o número informado).",
  usage: "dado [lados]",
  async execute(ctx) {
    const lados = Math.min(1000, Math.max(2, Number(ctx.args?.[0]) || 6));
    const valor = 1 + Math.floor(Math.random() * lados);

    return cartao(ctx, { icone: "🎲", titulo: `d${lados}`, linhas: [{ icone: "🔢", texto: `*${valor}*` }] });
  }
};

const moeda = {
  name: "moeda",
  aliases: ["caraoucoroa", "flip"],
  category: "fun",
  permission: "user",
  description: "Joga uma moeda.",
  usage: "moeda",
  async execute(ctx) {
    const cara = Math.random() < 0.5;

    return cartao(ctx, { icone: cara ? "🪙" : "🔁", titulo: cara ? "cara" : "coroa", linhas: [{ icone: "🎯", texto: "_joga de novo?_" }] });
  }
};

const roleta = {
  name: "roleta",
  aliases: ["sorte", "decidir"],
  category: "fun",
  permission: "user",
  description: "Escolhe uma opção (separe por | ou vírgula).",
  usage: "roleta pizza|lasanha|churrasco",
  async execute(ctx) {
    const opcoes = String(ctx.input ?? "").split(/[|,]/).map((item) => item.trim()).filter(Boolean);

    if (opcoes.length < 2) throw new UserError("Manda pelo menos duas opções separadas por |");

    return cartao(ctx, {
      icone: "🎡",
      titulo: escolher(opcoes),
      linhas: [{ icone: "📋", texto: `_entre ${opcoes.length}: ${opcoes.join(" · ")}_` }]
    });
  }
};

const bola8 = {
  name: "bola8",
  aliases: ["8ball", "oraculo"],
  category: "fun",
  permission: "user",
  description: "Responde uma pergunta de sim ou não.",
  usage: "bola8 <pergunta>",
  async execute(ctx) {
    const pergunta = String(ctx.input ?? "").trim();

    if (!pergunta) throw new UserError("Faz a pergunta primeiro.");

    const respostas = ["com certeza", "sim", "provavelmente sim", "talvez", "melhor não contar com isso", "provavelmente não", "não", "nem pensar", "pergunta de novo depois", "os astros dizem que sim"];
    const resposta = escolher(respostas);

    return cartao(ctx, {
      icone: "🎱",
      titulo: resposta,
      linhas: [{ icone: "❓", texto: `_${pergunta.slice(0, 120)}_` }]
    });
  }
};

const ship = {
  name: "ship",
  aliases: ["shippar", "casal"],
  category: "fun",
  permission: "user",
  description: "Mede a compatibilidade de dois nomes.",
  usage: "ship <nome1> <nome2>",
  async execute(ctx) {
    const [primeiro, segundo] = [ctx.args?.[0], ctx.args?.[1]];

    if (!primeiro || !segundo) throw new UserError("Manda dois nomes. Ex: ship ana joao");

    const soma = [...`${primeiro}${segundo}`.toLowerCase()].reduce((total, letra) => total + letra.charCodeAt(0), 0);
    const porcentagem = soma % 101;
    const barra = "█".repeat(Math.round(porcentagem / 10)).padEnd(10, "░");

    return cartao(ctx, {
      icone: "💞",
      titulo: `${primeiro} + ${segundo}`,
      linhas: [
        { icone: "📊", texto: `${barra} *${porcentagem}%*` },
        { icone: "💡", texto: `_${porcentagem > 80 ? "casal do ano" : porcentagem > 50 ? "tem futuro" : porcentagem > 25 ? "amizade colorida" : "melhor nem tentar"}_` }
      ]
    });
  }
};

const sorteio = {
  name: "sorteio",
  aliases: ["sortear", "randomnome"],
  category: "fun",
  permission: "user",
  description: "Sorteia um item da lista (| ou vírgula).",
  usage: "sorteio a|b|c",
  async execute(ctx) {
    const itens = String(ctx.input ?? "").split(/[|,]/).map((item) => item.trim()).filter(Boolean);

    if (itens.length < 2) throw new UserError("Manda pelo menos dois itens separados por |");

    return cartao(ctx, { icone: "🎁", titulo: escolher(itens), linhas: [{ icone: "🔢", texto: `_${itens.length} participantes_` }] });
  }
};

const parimpar = {
  name: "parimpar",
  aliases: ["parouimpar"],
  category: "fun",
  permission: "user",
  description: "Par ou ímpar com número aleatório.",
  usage: "parimpar [par|impar]",
  async execute(ctx) {
    const escolha = String(ctx.args?.[0] ?? "par").toLowerCase().startsWith("i") ? "ímpar" : "par";
    const numero = 1 + Math.floor(Math.random() * 10);
    const resultado = numero % 2 === 0 ? "par" : "ímpar";

    return cartao(ctx, {
      icone: resultado === escolha ? "✅" : "❌",
      titulo: `deu ${numero} (${resultado})`,
      linhas: [{ icone: "🎯", texto: `_você escolheu ${escolha}_` }]
    });
  }
};

const tarot = {
  name: "tarot",
  aliases: ["carta", "oraculocarta"],
  category: "fun",
  permission: "user",
  description: "Tira uma carta de tarô.",
  usage: "tarot",
  async execute(ctx) {
    return cartao(ctx, {
      icone: "🔮",
      titulo: escolher(TAROT),
      linhas: [{ icone: "🃏", texto: `_${escolher(["invertida", "normal"])}_` }]
    });
  }
};

const bingo = {
  name: "bingo",
  aliases: ["numerobingo"],
  category: "fun",
  permission: "user",
  description: "Sorteia um número de bingo (1 a 75).",
  usage: "bingo",
  async execute(ctx) {
    const numero = 1 + Math.floor(Math.random() * 75);
    const letra = "BINGO"[Math.min(4, Math.floor((numero - 1) / 15))];

    return cartao(ctx, { icone: "🎟️", titulo: `${letra}-${numero}`, linhas: [{ icone: "🔢", texto: "_1 a 75_" }] });
  }
};

const piada = {
  name: "piada",
  aliases: ["humor", "contapiada"],
  category: "fun",
  permission: "user",
  description: "Conta uma piada.",
  usage: "piada",
  async execute(ctx) {
    return cartao(ctx, { icone: "😂", titulo: "piada", linhas: [{ icone: "🗣️", texto: escolher(PIADAS) }] });
  }
};

const curiosidade = {
  name: "curiosidade",
  aliases: ["sabia", "fato"],
  category: "fun",
  permission: "user",
  description: "Uma curiosidade aleatória.",
  usage: "curiosidade",
  async execute(ctx) {
    return cartao(ctx, { icone: "💡", titulo: "curiosidade", linhas: [{ icone: "📚", texto: escolher(CURIOSIDADES) }] });
  }
};

export default [dado, moeda, roleta, bola8, ship, sorteio, parimpar, tarot, bingo, piada, curiosidade];
