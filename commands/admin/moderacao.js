// commands/admin/moderacao.js
// Promover e rebaixar membros do grupo.

import { alvos, numero, separar, status } from "../../src/services/admin/alvos.js";
import { botao, cartao, soGrupo } from "../../src/services/admin/cartao.js";

const criar = (nome, aliases, acao, descricao, inverso, rotuloInverso) => ({
  name: nome,
  aliases,
  category: "admin",
  permission: "admin",
  scope: "group",
  description: descricao,
  usage: `${nome} @membro (ou responda a mensagem dele)`,
  cooldown: 3,

  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const lista = alvos(ctx);

    if (!lista.length) {
      return cartao(ctx, {
        icone: "🚫",
        titulo: "quem?",
        linhas: [{ texto: `_marque a pessoa, responda a mensagem dela ou mande o número_` }]
      });
    }

    const { livres, protegidos } = separar(ctx, lista);
    const feitos = [];
    const falhas = [];

    for (const jid of livres) {
      const [resposta] = await ctx.sock.groupParticipantsUpdate(ctx.chat.id, [jid], acao).catch((error) => [{ status: error.message }]);
      const resultado = status(resposta);

      if (resultado === "ok") feitos.push(jid);
      else falhas.push({ jid, resultado });
    }

    return cartao(ctx, {
      icone: nome === "promover" ? "⬆️" : "⬇️",
      titulo: feitos.length ? descricao : "nada feito",
      linhas: [
        ...feitos.map((jid) => ({ icone: "✅", texto: `*${numero(jid)}*` })),
        ...falhas.map((item) => ({ icone: "⚠️", texto: `*${numero(item.jid)}* — _${item.resultado}_` })),
        ...protegidos.map((item) => ({ icone: "🛡️", texto: `*${numero(item.jid)}* — _${item.motivo}_` }))
      ],
      botoes: feitos.length
        ? [botao(rotuloInverso, `${ctx.prefix}${inverso} ${numero(feitos[0])}`), botao("👥 membros", `${ctx.prefix}membros`)]
        : [botao("👥 membros", `${ctx.prefix}membros`)]
    });
  }
});

const promover = criar(
  "promover",
  ["promote", "adm"],
  "promote",
  "virou admin",
  "rebaixar",
  "⬇️ rebaixar"
);

const rebaixar = criar(
  "rebaixar",
  ["demote", "tiraradmin"],
  "demote",
  "não é mais admin",
  "promover",
  "⬆️ promover"
);

export default [promover, rebaixar];
