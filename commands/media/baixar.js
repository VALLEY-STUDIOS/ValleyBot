// commands/media/baixar.js
// Baixa vídeo do YouTube, Instagram, TikTok ou Kwai a partir do link.

import { readFile, stat, unlink } from "node:fs/promises";

import { botao, cartao, link as botaoLink } from "../../src/core/cartao.js";
import { UserError } from "../../src/core/errors.js";
import { quotedBody } from "../../src/services/rich/relay.js";
import { enfileirar } from "../../src/services/social/fila.js";
import { numeroCurto } from "../../src/services/social/numeros.js";
import * as social from "../../src/services/social/index.js";

const LIMITE_ENVIO = 60 * 1024 * 1024;
const LINK = /https?:\/\/[^\s]+/i;

const baixarAgora = async (ctx, link) => {
  await ctx.react("⏳").catch(() => {});

  let arquivo = null;

  try {
    const dados = await social.baixar(link);

    arquivo = dados.arquivo;

    const { size } = await stat(arquivo);
    const conteudo = await readFile(arquivo);

    await ctx.react("📤").catch(() => {});

    if (size > LIMITE_ENVIO) {
      await ctx.sendDocument(conteudo, `video-${dados.plataforma.chave}.mp4`, "video/mp4");
    } else {
      await ctx.sendVideo(conteudo);
    }

    await cardDe(ctx, { ...(await social.detalhes(link).catch(() => null)), ...dados, url: link });

    await ctx.react("✅").catch(() => {});
  } catch (erro) {
    await ctx.react("❌").catch(() => {});
    await ctx
      .reply(erro instanceof UserError ? `❌ ${erro.message}` : "❌ Não consegui baixar esse vídeo agora.")
      .catch(() => {});
  } finally {
    if (arquivo) await unlink(arquivo).catch(() => {});
  }
};

const cardDe = (ctx, info) =>
  cartao(ctx, {
    icone: "🎬",
    titulo: info.titulo || "vídeo",
    linhas: [
      { icone: "📺", texto: info.autor || "—" },
      { icone: "👁", texto: info.views ? numeroCurto(info.views) : "—" },
      { icone: "❤️", texto: info.likes ? numeroCurto(info.likes) : "—" },
      {
        icone: info.plataforma?.icone ?? "▶️",
        texto: [info.plataforma?.nome ?? "YouTube", info.duracao].filter(Boolean).join(" · ")
      }
    ],
    botoes: [
      botaoLink("abrir no yt", info.url),
      botao("só o áudio 𝄞", `${ctx.prefix}audio ${info.url}`)
    ]
  });

const baixar = {
  name: "baixar",
  aliases: ["dl", "download", "baixa"],
  category: "media",
  permission: "user",
  cooldown: 0,
  description: "Baixa o vídeo de um link do YouTube, Instagram, TikTok ou Kwai.",
  usage: "baixar <link>",

  async execute(ctx) {
    const link = LINK.exec(`${ctx.input ?? ""} ${quotedBody(ctx)}`)?.[0];

    if (!link) {
      await cartao(ctx, {
        icone: "📥",
        titulo: "baixar vídeo",
        linhas: [
          { icone: "🔗", texto: "_manda o link junto do comando_" },
          { icone: "🎯", texto: "*YouTube · Instagram · TikTok · Kwai*" },
          { icone: "💡", texto: `_${ctx.prefix}baixar https://..._` }
        ],
        botoes: [
          botao("buscar no yt ⌕", `${ctx.prefix}pesquisar yt`),
          botao("buscar no ig ⌕", `${ctx.prefix}pesquisar ig`)
        ]
      });

      return null;
    }

    if (!social.identificar(link)) throw new UserError("Só baixo do YouTube, Instagram, TikTok e Kwai.");

    const posicao = enfileirar(ctx.chat.id, () => baixarAgora(ctx, link));

    return posicao > 1 ? `📥 na fila — ${posicao}º` : null;
  }
};

export default [baixar];
