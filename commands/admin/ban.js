// commands/admin/ban.js
// Banir, desbanir e listar banidos do grupo.

import { alvos, jidDe, membro, numero, separar, status } from "../../src/services/admin/alvos.js";
import { banidosDe } from "../../src/services/admin/banidos.js";
import { botao, cartao, selecao, soGrupo } from "../../src/services/admin/cartao.js";

const ban = {
  name: "ban",
  aliases: ["banir", "kick", "expulsar"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Remove do grupo quem for marcado, citado ou informado.",
  usage: "ban @membro (ou responda a mensagem dele)",
  cooldown: 3,

  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const lista = alvos(ctx);

    if (!lista.length) {
      return cartao(ctx, {
        icone: "🚫",
        titulo: "quem eu tiro?",
        linhas: [{ texto: `_marque a pessoa, responda a mensagem dela ou mande o número: ${ctx.prefix}ban 5527…_` }]
      });
    }

    const { livres, protegidos } = separar(ctx, lista);
    const banidos = banidosDe(ctx);
    const removidos = [];
    const falhas = [];

    for (const jid of livres) {
      const [resposta] = await ctx.sock
        .groupParticipantsUpdate(ctx.chat.id, [jidDe(ctx, jid)], "remove")
        .catch((error) => [{ status: error.message }]);
      const resultado = status(resposta);

      if (resultado === "ok") {
        removidos.push(jid);
        banidos.adicionar({ jid, nome: membro(ctx, jid)?.nome ?? null, por: ctx.sender.jid });
      } else {
        falhas.push({ jid, resultado });
      }
    }

    const botoes = [];

    if (removidos.length) botoes.push(botao("🔓 desbanir", `${ctx.prefix}desbanir ${numero(removidos[0])}`));
    botoes.push(botao("📋 banidos", `${ctx.prefix}banidos`), botao("🔒 fechar grupo", `${ctx.prefix}fechar`));

    return cartao(ctx, {
      icone: "🔨",
      titulo: removidos.length ? "fora do grupo" : "nada feito",
      linhas: [
        ...removidos.map((jid) => ({ icone: "✅", texto: `*${numero(jid)}*` })),
        ...falhas.map((item) => ({ icone: "⚠️", texto: `*${numero(item.jid)}* — _${item.resultado}_` })),
        ...protegidos.map((item) => ({ icone: "🛡️", texto: `*${numero(item.jid)}* — _${item.motivo}_` }))
      ],
      campos: [{ icone: "📊", rotulo: "na lista", valor: `${banidos.lista().length} banido(s)` }],
      botoes
    });
  }
};

const desbanir = {
  name: "desbanir",
  aliases: ["unban"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Tira alguém da lista de banidos.",
  usage: "desbanir @membro | número",
  cooldown: 2,

  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const banidos = banidosDe(ctx);
    const lista = alvos(ctx);

    if (!lista.length) {
      return cartao(ctx, {
        icone: "🔓",
        titulo: "quem eu solto?",
        linhas: [{ texto: `_use ${ctx.prefix}desbanir 5527… ou ${ctx.prefix}banidos pra ver a lista_` }]
      });
    }

    const soltos = lista.filter((jid) => banidos.remover(jid));

    return cartao(ctx, {
      icone: "🔓",
      titulo: soltos.length ? "liberado" : "não estava na lista",
      linhas: (soltos.length ? soltos : lista).map((jid) => ({ icone: soltos.length ? "✅" : "⚠️", texto: `*${numero(jid)}*` })),
      campos: [{ icone: "📊", rotulo: "na lista", valor: `${banidos.lista().length} banido(s)` }],
      botoes: [botao("🔨 banir", `${ctx.prefix}ban ${numero(lista[0])}`), botao("📋 banidos", `${ctx.prefix}banidos`)]
    });
  }
};

const banidos = {
  name: "banidos",
  aliases: ["listaban"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Lista quem está banido do grupo.",
  usage: "banidos",
  cooldown: 2,

  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const lista = banidosDe(ctx).lista();

    if (!lista.length) {
      return cartao(ctx, {
        icone: "📋",
        titulo: "lista vazia",
        linhas: [{ texto: `_ninguém banido · use ${ctx.prefix}ban @membro_` }]
      });
    }

    return cartao(ctx, {
      icone: "📋",
      titulo: "banidos",
      linhas: lista.slice(0, 10).map((item) => ({
        icone: "🚫",
        texto: `*${numero(item.jid)}*${item.nome ? ` — _${item.nome}_` : ""}`
      })),
      campos: [{ icone: "📊", rotulo: "total", valor: String(lista.length) }],
      botoes: [
        selecao(
          "🔓 desbanir",
          lista.slice(0, 10).map((item) => ({
            header: "",
            title: numero(item.jid),
            description: item.nome ?? "banido",
            id: `${ctx.prefix}desbanir ${numero(item.jid)}`
          }))
        )
      ]
    });
  }
};

export default [ban, desbanir, banidos];
