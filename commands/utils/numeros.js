// commands/utils/numeros.js
// Contas, conversões e curiosidades numéricas.

import { UserError } from "../../src/core/errors.js";
import { cartao } from "../../src/core/cartao.js";
import { copiavel } from "../../src/services/copiavel.js";

const numero = (valor) => {
  const limpo = String(valor ?? "").replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
  const n = Number(limpo);

  return Number.isFinite(n) ? n : null;
};

const fmt = (valor) => Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: 6 });

const exigirNumero = (ctx, posicao = 0, nome = "número") => {
  const n = numero(ctx.args?.[posicao]);

  if (n === null) throw new UserError(`Informe um ${nome} válido.`);

  return n;
};

const ROMANOS = [
  [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
  [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]
];

const paraRomano = (valor) => {
  let resto = Math.floor(valor);
  let saida = "";

  for (const [numero, simbolo] of ROMANOS) {
    while (resto >= numero) {
      saida += simbolo;
      resto -= numero;
    }
  }

  return saida;
};

const deRomano = (texto) => {
  const mapa = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  const letras = String(texto ?? "").toUpperCase().split("");
  let total = 0;

  for (let i = 0; i < letras.length; i += 1) {
    const atual = mapa[letras[i]];
    const proximo = mapa[letras[i + 1]] ?? 0;

    if (!atual) return null;

    total += atual < proximo ? -atual : atual;
  }

  return total || null;
};

const calc = {
  name: "calc",
  aliases: ["calcular", "matematica", "conta2"],
  category: "utils",
  permission: "user",
  description: "Calcula uma expressão (ex: (2+3)*4).",
  usage: "calc <expressão>",
  async execute(ctx) {
    const expressao = String(ctx.input ?? "").trim();

    if (!expressao) throw new UserError("Manda a conta. Ex: 12*(3+4)");

    if (!/^[0-9+\-*/().,%^ ]+$/.test(expressao)) throw new UserError("Só números e + - * / ( ) % ^ . ,");

    const pronta = expressao.replace(/,/g, ".").replace(/\^/g, "**");

    let resultado;

    try {
      resultado = Function(`"use strict"; return (${pronta});`)();
    } catch {
      throw new UserError("Não consegui calcular essa expressão.");
    }

    if (typeof resultado !== "number" || !Number.isFinite(resultado)) throw new UserError("Resultado inválido (divisão por zero?).");

    return copiavel(ctx, { icone: "🧮", titulo: "resultado", valor: fmt(resultado), rodape: expressao });
  }
};

const primo = {
  name: "primo",
  aliases: ["ehprimo"],
  category: "utils",
  permission: "user",
  description: "Diz se o número é primo.",
  usage: "primo <número>",
  async execute(ctx) {
    const n = exigirNumero(ctx);

    if (n < 2 || !Number.isInteger(n)) {
      return cartao(ctx, { icone: "🚫", titulo: `${fmt(n)} não é primo`, linhas: [{ icone: "ℹ️", texto: "só inteiros ≥ 2" }] });
    }

    let primo = true;

    for (let divisor = 2; divisor * divisor <= n; divisor += 1) {
      if (n % divisor === 0) {
        primo = false;
        break;
      }
    }

    return cartao(ctx, {
      icone: primo ? "✅" : "🚫",
      titulo: `${fmt(n)} ${primo ? "é primo" : "não é primo"}`,
      linhas: [{ icone: "🔢", texto: primo ? "_só divide por 1 e por ele mesmo_" : `_divide por ${Array.from({ length: 100 }, (_, i) => i + 2).find((d) => n % d === 0)}_` }]
    });
  }
};

const tabuada = {
  name: "tabuada",
  aliases: ["tab"],
  category: "utils",
  permission: "user",
  description: "Tabuada do número (até 10).",
  usage: "tabuada <número>",
  async execute(ctx) {
    const n = exigirNumero(ctx);
    const linhas = Array.from({ length: 10 }, (_, indice) => `${n} × ${indice + 1} = ${fmt(n * (indice + 1))}`);

    return cartao(ctx, { icone: "✖️", titulo: `tabuada do ${fmt(n)}`, linhas: [{ icone: "🔢", texto: `\`\`\`\n${linhas.join("\n")}\n\`\`\`` }] });
  }
};

const fatorial = {
  name: "fatorial",
  aliases: ["fat"],
  category: "utils",
  permission: "user",
  description: "Fatorial do número (até 170).",
  usage: "fatorial <número>",
  async execute(ctx) {
    const n = exigirNumero(ctx);

    if (!Number.isInteger(n) || n < 0 || n > 170) throw new UserError("Use inteiro entre 0 e 170.");

    let total = 1;

    for (let i = 2; i <= n; i += 1) total *= i;

    return cartao(ctx, { icone: "❗", titulo: `${n}!`, linhas: [{ icone: "🟰", texto: `*${fmt(total)}*` }] });
  }
};

const mdc = {
  name: "mdc",
  aliases: ["maximodivisor"],
  category: "utils",
  permission: "user",
  description: "Máximo divisor comum entre dois números.",
  usage: "mdc <a> <b>",
  async execute(ctx) {
    let a = Math.abs(exigirNumero(ctx, 0, "primeiro número"));
    let b = Math.abs(exigirNumero(ctx, 1, "segundo número"));

    if (!Number.isInteger(a) || !Number.isInteger(b)) throw new UserError("Use inteiros.");

    while (b) [a, b] = [b, a % b];

    return cartao(ctx, { icone: "🔗", titulo: `mdc = ${fmt(a)}`, linhas: [{ icone: "🧮", texto: "_maior número que divide os dois_" }] });
  }
};

const mmc = {
  name: "mmc",
  aliases: ["minimomultiplo"],
  category: "utils",
  permission: "user",
  description: "Mínimo múltiplo comum entre dois números.",
  usage: "mmc <a> <b>",
  async execute(ctx) {
    const a = Math.abs(exigirNumero(ctx, 0, "primeiro número"));
    const b = Math.abs(exigirNumero(ctx, 1, "segundo número"));

    if (!Number.isInteger(a) || !Number.isInteger(b) || !a || !b) throw new UserError("Use inteiros maiores que zero.");

    let x = a;
    let y = b;

    while (y) [x, y] = [y, x % y];

    return cartao(ctx, { icone: "🔗", titulo: `mmc = ${fmt((a * b) / x)}`, linhas: [{ icone: "🧮", texto: "_menor múltiplo comum_" }] });
  }
};

const aleatorio = {
  name: "aleatorio",
  aliases: ["random", "sorteionumero"],
  category: "utils",
  permission: "user",
  description: "Número aleatório entre dois valores.",
  usage: "aleatorio [min] [max]",
  async execute(ctx) {
    const minimo = Math.ceil(numero(ctx.args?.[0]) ?? 1);
    const maximo = Math.floor(numero(ctx.args?.[1]) ?? 100);

    if (maximo < minimo) throw new UserError("O máximo precisa ser maior que o mínimo.");

    const sorteado = Math.floor(Math.random() * (maximo - minimo + 1)) + minimo;

    return cartao(ctx, { icone: "🎲", titulo: `número sorteado`, linhas: [{ icone: "🔢", texto: `*${fmt(sorteado)}*  _(${minimo}–${maximo})_` }] });
  }
};

const porcentagem = {
  name: "porcentagem",
  aliases: ["porcento", "pct"],
  category: "utils",
  permission: "user",
  description: "Quanto é X% de Y.",
  usage: "porcentagem <x> <y>",
  async execute(ctx) {
    const parte = exigirNumero(ctx, 0, "percentual");
    const total = exigirNumero(ctx, 1, "valor");

    return cartao(ctx, {
      icone: "％",
      titulo: `${fmt(parte)}% de ${fmt(total)}`,
      linhas: [{ icone: "🟰", texto: `*${fmt((parte / 100) * total)}*` }]
    });
  }
};

const regra3 = {
  name: "regra3",
  aliases: ["regradetres"],
  category: "utils",
  permission: "user",
  description: "Regra de três: a/b = c/x.",
  usage: "regra3 <a> <b> <c>",
  async execute(ctx) {
    const a = exigirNumero(ctx, 0, "a");
    const b = exigirNumero(ctx, 1, "b");
    const c = exigirNumero(ctx, 2, "c");

    if (!a) throw new UserError("O primeiro valor não pode ser zero.");

    return cartao(ctx, {
      icone: "📐",
      titulo: "regra de três",
      linhas: [
        { icone: "➗", texto: `${fmt(a)}/${fmt(b)} = ${fmt(c)}/x` },
        { icone: "🟰", texto: `x = *${fmt((b * c) / a)}*` }
      ]
    });
  }
};

const romanos = {
  name: "romanos",
  aliases: ["romano", "algarismos"],
  category: "utils",
  permission: "user",
  description: "Converte número para romano (ou romano para número).",
  usage: "romanos <número|XIV>",
  async execute(ctx) {
    const entrada = String(ctx.args?.[0] ?? "").trim();

    if (!entrada) throw new UserError("Manda um número ou um romano. Ex: 1987 ou MCMLXXXVII");

    if (/^\d+$/.test(entrada)) {
      const valor = Number(entrada);

      if (valor < 1 || valor > 3999) throw new UserError("Use de 1 a 3999.");

      return cartao(ctx, { icone: "🏛️", titulo: `${fmt(valor)} → romano`, linhas: [{ icone: "🔤", texto: `*${paraRomano(valor)}*` }] });
    }

    const valor = deRomano(entrada);

    if (valor === null) throw new UserError("Isso não parece um número romano.");

    return cartao(ctx, { icone: "🏛️", titulo: `${entrada.toUpperCase()} → número`, linhas: [{ icone: "🔢", texto: `*${fmt(valor)}*` }] });
  }
};

const raiz = {
  name: "raiz",
  aliases: ["sqrt"],
  category: "utils",
  permission: "user",
  description: "Raiz quadrada.",
  usage: "raiz <número>",
  async execute(ctx) {
    const n = exigirNumero(ctx);

    if (n < 0) throw new UserError("Não existe raiz real de número negativo.");

    return cartao(ctx, { icone: "√", titulo: `raiz de ${fmt(n)}`, linhas: [{ icone: "🟰", texto: `*${fmt(Math.sqrt(n))}*` }] });
  }
};

const media = {
  name: "media",
  aliases: ["average", "mediasimples"],
  category: "utils",
  permission: "user",
  description: "Média dos números informados.",
  usage: "media <n1> <n2> ...",
  async execute(ctx) {
    const valores = (ctx.args ?? []).map(numero).filter((valor) => valor !== null);

    if (!valores.length) throw new UserError("Manda os números. Ex: media 7 8 9");

    const soma = valores.reduce((total, valor) => total + valor, 0);

    return cartao(ctx, {
      icone: "📊",
      titulo: "média",
      linhas: [
        { icone: "🔢", texto: `${valores.length} valores · soma ${fmt(soma)}` },
        { icone: "🟰", texto: `*${fmt(soma / valores.length)}*` }
      ]
    });
  }
};

export default [calc, primo, tabuada, fatorial, mdc, mmc, aleatorio, porcentagem, regra3, romanos, raiz, media];
