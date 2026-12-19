// src/services/copiavel.js
// Manda o valor num bloco de código nativo (o que tem botão de copiar).

import { cartao } from "../core/cartao.js";

export const copiavel = async (ctx, { icone = "📋", titulo = "valor", valor, rodape = "", linguagem = "javascript" } = {}) => {
  const texto = String(valor ?? "");

  if (!texto) return null;

  if (typeof ctx.actions?.codeblock === "function") {
    try {
      await ctx.actions.codeblock(titulo, texto, rodape, linguagem).send();

      return null;
    } catch {
      // cliente sem suporte a rich response: cai no cartão
    }
  }

  return cartao(ctx, {
    icone,
    titulo,
    linhas: [{ icone: "📝", texto: `\`\`\`\n${texto}\n\`\`\`` }],
    ...(rodape ? { campos: [{ icone: "💡", rotulo: "dica", valor: rodape }] } : {})
  });
};
