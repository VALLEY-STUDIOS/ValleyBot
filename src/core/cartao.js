// src/core/cartao.js
// Cartão padrão de resposta: moldura, versalete, linhas e botões.

import { relayInterativo } from "./actions.js";
import { base, campo, linha, pequenas, topo } from "./estilo.js";

export const botao = (texto, id) => ({
  name: "quick_reply",
  buttonParamsJson: JSON.stringify({
    display_text: String(texto).slice(0, 20),
    id: String(id).slice(0, 200)
  })
});

export const link = (texto, url) => ({
  name: "cta_url",
  buttonParamsJson: JSON.stringify({
    display_text: String(texto).slice(0, 20),
    url: String(url),
    merchant_url: String(url)
  })
});

export const selecao = (titulo, linhas) => ({
  name: "single_select",
  buttonParamsJson: JSON.stringify({
    title: String(titulo).slice(0, 24),
    sections: [{ title: pequenas("opções"), rows: linhas.slice(0, 10) }]
  })
});

/** Monta o texto do cartão sem enviar. */
export const corpo = ({ icone = "🐺", titulo = "", linhas = [], campos = [] } = {}) =>
  [
    topo(icone),
    titulo ? linha("🩵", `*${pequenas(titulo)}*`) : null,
    ...linhas.map((item) => linha(item.icone ?? "▫️", item.texto)),
    base(),
    ...campos.map((item) => campo(item.icone ?? "⚙️", item.rotulo, item.valor))
  ]
    .filter((item) => item !== null)
    .join("\n");

/** Envia o cartão com botões; se o interativo falhar, cai no texto puro. */
export const cartao = async (ctx, opcoes = {}) => {
  const texto = corpo(opcoes);
  const botoes = (opcoes.botoes ?? []).slice(0, 3);

  if (!botoes.length) {
    await ctx.sendText(texto);
    return null;
  }

  try {
    await relayInterativo(ctx.sock, ctx.chat.id, {
      text: texto,
      buttons: botoes,
      header: {
        title: "",
        subtitle: "",
        footer: pequenas(opcoes.rodape ?? ctx.services?.config?.botName ?? "ValleyBot")
      }
    });

    return null;
  } catch {
    return texto;
  }
};

export const erro = (ctx, texto, icone = "🚫") =>
  cartao(ctx, { icone, titulo: "ops", linhas: [{ icone: "⚠️", texto }] });
