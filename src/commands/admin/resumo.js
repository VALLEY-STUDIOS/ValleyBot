// src/commands/admin/resumo.js
// Resumo do que passou no chat hoje (ou num dia específico).

import path from "node:path";

import { cartao } from "../../services/admin/cartao.js";
import { chaveDia, montarResumo } from "../../services/resumoDia.js";

const RAIZ = process.cwd();

const dataDoArgumento = (argumento) => {
  const hoje = chaveDia();

  if (!argumento || argumento === "hoje") return hoje;

  if (argumento === "ontem") {
    const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000);
    return chaveDia(ontem);
  }

  return /^\d{4}-\d{2}-\d{2}$/.test(argumento) ? argumento : null;
};

const resumo = {
  name: "resumo",
  aliases: ["diario", "resumododia"],
  category: "admin",
  permission: "admin",
  scope: "any",
  description: "Resumo do que passou no chat no dia.",
  usage: "resumo [hoje|ontem|AAAA-MM-DD]",
  cooldown: 10,

  async execute(ctx) {
    const dia = dataDoArgumento(String(ctx.args?.[0] ?? "").trim().toLowerCase());

    if (!dia) return cartao(ctx, { icone: "⚠️", titulo: "dia inválido", linhas: [{ icone: "📅", texto: "use `ontem` ou `2026-12-18`" }] });

    const dir = path.resolve(RAIZ, ctx.services?.config?.ia2?.dataDir ?? "data/ia2");
    const resultado = await montarResumo({ dataDir: dir, dia });

    if (!resultado.total) {
      return cartao(ctx, { icone: "📊", titulo: `resumo ${dia}`, linhas: [{ icone: "💬", texto: "_nada registrado_" }] });
    }

    return resultado.texto;
  }
};

export default [resumo];
