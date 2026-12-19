// src/services/admin/cartao.js
// Atalhos dos comandos de administração (base em core/cartao.js).

import { botao, cartao, selecao } from "../../core/cartao.js";

export { botao, cartao, selecao };

export const soGrupo = (ctx) =>
  ctx.chat.isGroup
    ? null
    : cartao(ctx, {
        icone: "🚫",
        titulo: "só em grupo",
        linhas: [{ texto: "_esse comando mexe com membros_" }]
      });
