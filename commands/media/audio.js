// commands/media/audio.js
// Manda o áudio junto do card de preview (capa, canal, números e link do original).

import { readFile, stat, unlink } from "node:fs/promises";

import { botao, cartao, link as botaoLink } from "../../src/core/cartao.js";
import { UserError } from "../../src/core/errors.js";
import { quotedBody } from "../../src/services/rich/relay.js";
import { enfileirar } from "../../src/services/social/fila.js";
import { numeroCurto } from "../../src/services/social/numeros.js";
import * as social from "../../src/services/social/index.js";

const LIMITE_ENVIO = 60 * 1024 * 1024;
const LINK = /https?:\/\/[^\s]+/i;

const cardDe = (ctx, info) =>
  cartao(ctx, {
    icone: "🎵",
    titulo: info.titulo || "áudio",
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
      botao("baixar vídeo ⇩", `${ctx.prefix}baixar ${info.url}`)
    ]
  });

const audioAgora = async (ctx, link) => {
  await ctx.react("⏳").catch(() => {});

  let arquivo = null;

  try {
    const dados = await social.detalhes(link).catch(() => null);
    const info = {
      ...(dados ?? {}),
      plataforma: dados?.plataforma ?? social.identificar(link),
      url: dados?.url ?? link
    };

    const conteudo = await social.baixarAudio(link).then(async (baixado) => {
      arquivo = baixado.arquivo;

      const { size } = await stat(arquivo);

      if (size > LIMITE_ENVIO) throw new UserError("O áudio passou de 60 MB — nem o WhatsApp aceita.");

      return readFile(arquivo);
    });

    await ctx.sock.sendMessage(ctx.chat.id, { audio: conteudo, mimetype: "audio/mpeg" });

    await cardDe(ctx, info).catch((erro) =>
      (ctx.logger ?? ctx.services?.logger)?.warn?.("[audio] card falhou:", erro.message)
    );

    await ctx.react("✅").catch(() => {});
  } catch (erro) {
    (ctx.logger ?? ctx.services?.logger)?.warn?.("[audio] falhou:", erro.message);

    await ctx.react("❌").catch(() => {});
    await ctx
      .reply(erro instanceof UserError ? `❌ ${erro.message}` : "❌ Não consegui tirar o áudio agora.")
      .catch(() => {});
  } finally {
    if (arquivo) await unlink(arquivo).catch(() => {});
  }
};

const audio = {
  name: "audio",
  aliases: ["mp3", "musica", "som"],
  category: "media",
  permission: "user",
  cooldown: 0,
  description: "Baixa só o áudio (mp3) com card de preview: capa, canal, views e link do original.",
  usage: "audio <link>",

  async execute(ctx) {
    const link = LINK.exec(`${ctx.input ?? ""} ${quotedBody(ctx)}`)?.[0];

    if (!link) {
      await cartao(ctx, {
        icone: "🎵",
        titulo: "baixar áudio",
        linhas: [
          { icone: "🔗", texto: "_manda o link junto do comando_" },
          { icone: "🎯", texto: "*YouTube · Instagram · TikTok · Kwai*" },
          { icone: "💡", texto: `_${ctx.prefix}audio https://..._` }
        ],
        botoes: [botao("buscar no yt ⌕", `${ctx.prefix}p yt`)]
      });

      return null;
    }

    if (!social.identificar(link)) throw new UserError("Só tiro áudio do YouTube, Instagram, TikTok e Kwai.");

    const posicao = enfileirar(ctx.chat.id, () => audioAgora(ctx, link));

    return posicao > 1 ? `🎵 na fila — ${posicao}º` : null;
  }
};

export default [audio];
