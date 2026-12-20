// src/services/rich/carrossel.js
// Carrossel de cards (interactiveMessage.carouselMessage): imagem no topo,
// texto no corpo e botões que voltam como comando.

import { contextoCanal } from "../../core/actions.js";
import * as baileys from "valley-baileys";

const LIMITE = 10;
const LINHAS_CORPO = 3;
const TAMANHO_TITULO = 30;
const TAMANHO_SUBTITULO = 22;
const TAMANHO_LINHA = 32;

const limpar = (texto, tamanho) =>
  String(texto ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, tamanho);

// Altura do card acompanha o texto: fixar a quantidade de linhas deixa todos iguais.
const corpoFixo = (texto, linhas = LINHAS_CORPO) => {
  const partes = String(texto ?? "")
    .split("\n")
    .map((linha) => limpar(linha, TAMANHO_LINHA))
    .filter(Boolean);

  while (partes.length < linhas) partes.push("—");

  return partes.slice(0, linhas).join("\n");
};

const subirImagem = async (sock, url) => {
  if (!url) return null;

  try {
    const pronto = await baileys.prepareWAMessageMedia({ image: { url } }, { upload: sock.waUploadToServer });

    return pronto?.imageMessage ?? null;
  } catch {
    return null;
  }
};

const montarBotao = (botao) =>
  botao.url
    ? {
        name: "cta_url",
        buttonParamsJson: JSON.stringify({
          display_text: String(botao.texto).slice(0, 20),
          url: botao.url,
          merchant_url: botao.url
        })
      }
    : {
        name: "quick_reply",
        buttonParamsJson: JSON.stringify({
          display_text: String(botao.texto).slice(0, 20),
          id: String(botao.id).slice(0, 200)
        })
      };

export async function montarCards(sock, itens = []) {
  const cards = [];

  for (const item of itens.slice(0, LIMITE)) {
    const imagem = await subirImagem(sock, item.capa);

    cards.push({
      header: {
        title: limpar(item.titulo, TAMANHO_TITULO),
        subtitle: limpar(item.subtitulo, TAMANHO_SUBTITULO),
        hasMediaAttachment: Boolean(imagem),
        ...(imagem ? { imageMessage: imagem } : {})
      },
      body: { text: corpoFixo(item.texto) },
      footer: { text: String(item.rodape ?? "").slice(0, 60) },
      nativeFlowMessage: {
        buttons: (item.botoes ?? []).filter((botao) => botao.url || botao.id).map(montarBotao),
        messageParamsJson: "{}"
      }
    });
  }

  return cards;
}

export async function enviarCarrossel(ctx, { intro = "", itens = [], quoted = null } = {}) {
  const cards = await montarCards(ctx.sock, itens);

  if (!cards.length) return 0;

  await ctx.sock.relayMessage(
    ctx.chat.id,
    { interactiveMessage: { body: { text: intro }, footer: { text: "" }, carouselMessage: { cards }, contextInfo: contextoCanal() } },
    quoted ? { quoted } : {}
  );

  return cards.length;
}

export default { montarCards, enviarCarrossel };
