// commands/media/pesquisar.js
// Busca vídeos e devolve um carrossel de cards, com botão pra baixar cada um.

import { botao, cartao, selecao } from "../../src/core/cartao.js";
import { UserError } from "../../src/core/errors.js";
import { enviarCarrossel } from "../../src/services/rich/carrossel.js";
import { numeroCurto } from "../../src/services/social/numeros.js";
import * as social from "../../src/services/social/index.js";

const MAXIMO = 10;

const pesquisar = {
  name: "pesquisar",
  aliases: ["p", "pesq", "buscar", "search", "pesquisa"],
  category: "media",
  permission: "user",
  cooldown: 8,
  description: "Pesquisa vídeos no YouTube, Instagram, TikTok ou Kwai e mostra em carrossel.",
  usage: "pesquisar <yt|ig|tt|kwai> <termo>",

  async execute(ctx) {
    const [primeiro, ...resto] = String(ctx.input ?? "").trim().split(/\s+/).filter(Boolean);
    const plataforma = social.resolver(primeiro);
    const termo = resto.join(" ").trim();

    if (!plataforma) {
      const busca = String(ctx.input ?? "").trim();
      const botoes = social
        .plataformas()
        .map((item) => botao(`${item.nome} ⌕`, `${ctx.prefix}pesquisar ${item.aliases[0]} ${busca}`.trim()));

      await cartao(ctx, {
        icone: "🔎",
        titulo: busca ? `pesquisar: ${busca.slice(0, 40)}` : "pesquisar",
        linhas: [{ icone: "🎯", texto: "_escolhe onde buscar_" }],
        botoes
      });

      return null;
    }

    if (!termo) throw new UserError(`Diz o que buscar: ${ctx.prefix}pesquisar ${plataforma.aliases[0]} gato`);

    await ctx.react("🔎").catch(() => {});

    const resultados = await social.pesquisar(plataforma, termo, MAXIMO);

    if (!resultados.length) throw new UserError(`Não achei nada pra "${termo}" no ${plataforma.nome}.`);

    await enviarCarrossel(ctx, {
      intro: `${plataforma.icone} *${plataforma.nome}* · _${termo}_ — ${resultados.length} resultados`,
      itens: resultados.map((item) => ({
        titulo: item.titulo || "sem título",
        subtitulo: item.autor ? `📺 ${item.autor}` : plataforma.nome,
        texto: [
          `👁 ${item.views ? numeroCurto(item.views) : "—"}`,
          `❤️ ${item.likes ? numeroCurto(item.likes) : "—"}`,
          `${plataforma.icone} ${plataforma.nome}${item.duracao ? ` · ${item.duracao}` : ""}`
        ].join("\n"),
        rodape: "VALLEY BOT",
        capa: item.capa ?? "",
        botoes: [
          { texto: "baixar ⇩", id: `${ctx.prefix}baixar ${item.url}` },
          { texto: "áudio 𝄞", id: `${ctx.prefix}audio ${item.url}` },
          { texto: "abrir", url: item.url }
        ]
      }))
    });

    const linhas = resultados.map((item, indice) => ({
      title: `${indice + 1}. ${(item.titulo || "sem título").slice(0, 26)}`,
      description: [item.autor, item.views].filter(Boolean).join(" · ").slice(0, 50) || plataforma.nome,
      id: `${ctx.prefix}baixar ${item.url}`
    }));

    await cartao(ctx, {
      icone: "📥",
      titulo: "baixar algum",
      linhas: [{ icone: "🎯", texto: `_${resultados.length} resultados · toca num número_` }],
      botoes: [selecao("📥 baixar", linhas)]
    });

    await ctx.react("✅").catch(() => {});

    return null;
  }
};

export default [pesquisar];
