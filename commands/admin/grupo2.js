// commands/admin/grupo2.js
// Promover, marcar todos, regras, ranking e informações do grupo.

import fsp from "node:fs/promises";
import path from "node:path";

import { UserError } from "../../src/core/errors.js";
import { dataPath } from "../../src/core/paths.js";
import { alvos, membro, numero, participantes, separar, status } from "../../src/services/admin/alvos.js";
import { botao, cartao, soGrupo } from "../../src/services/admin/cartao.js";

const REGRAS = dataPath("grupo", "regras.json");

const lerRegras = async () => {
  try {
    return JSON.parse(await fsp.readFile(REGRAS, "utf8"));
  } catch {
    return {};
  }
};

const promover = {
  name: "promover",
  aliases: ["promote", "daradmin"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Promove quem for marcado a admin.",
  usage: "promover @membro",
  cooldown: 3,
  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const lista = alvos(ctx);

    if (!lista.length) throw new UserError("Marque quem vira admin (ou responda a mensagem dele).");

    const { livres, protegidos } = separar(ctx, lista);
    const feitos = [];
    const falhas = [];

    for (const jid of livres) {
      const [resposta] = await ctx.sock.groupParticipantsUpdate(ctx.chat.id, [jid], "promote").catch((erro) => [{ status: erro.message }]);

      if (status(resposta) === "ok") feitos.push(jid);
      else falhas.push(jid);
    }

    return cartao(ctx, {
      icone: "⭐",
      titulo: feitos.length ? "agora é admin" : "nada feito",
      linhas: [
        ...feitos.map((jid) => ({ icone: "✅", texto: `*${membro(ctx, jid)?.nome ?? numero(jid)}*` })),
        ...falhas.map((jid) => ({ icone: "⚠️", texto: `*${numero(jid)}* — _não deu_` })),
        ...protegidos.map((item) => ({ icone: "🛡️", texto: `*${numero(item.jid)}* — _${item.motivo}_` }))
      ],
      botoes: [botao("👥 membros", `${ctx.prefix}membros`)]
    });
  }
};

const marcar = {
  name: "marcar",
  aliases: ["marcartodos", "todos", "hidetag"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Marca todo mundo no grupo.",
  usage: "marcar [mensagem]",
  cooldown: 10,
  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const jids = participantes(ctx).map((item) => item.lid || item.jid).filter(Boolean);

    if (!jids.length) throw new UserError("Não consegui ler os participantes.");

    const texto = String(ctx.input ?? "").trim() || "📣 atenção, pessoal";

    await ctx.sock.sendMessage(ctx.chat.id, { text: texto, mentions: jids });

    return cartao(ctx, { icone: "📣", titulo: "todos marcados", linhas: [{ icone: "👥", texto: `${jids.length} pessoas` }] });
  }
};

const regras = {
  name: "regras",
  aliases: ["regradogrupo", "rules"],
  category: "admin",
  permission: "user",
  scope: "group",
  description: "Mostra as regras do grupo.",
  usage: "regras",
  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const todas = await lerRegras();
    const texto = todas[ctx.chat.id];

    if (!texto) {
      return cartao(ctx, {
        icone: "📜",
        titulo: "sem regras",
        linhas: [{ icone: "✍️", texto: `_um admin define com ${ctx.prefix}setregras ..._` }]
      });
    }

    return cartao(ctx, { icone: "📜", titulo: "regras do grupo", linhas: [{ icone: "📋", texto }] });
  }
};

const setregras = {
  name: "setregras",
  aliases: ["definirregras"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Define as regras do grupo.",
  usage: "setregras <texto>",
  cooldown: 5,
  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const texto = String(ctx.input ?? "").trim();

    if (!texto) throw new UserError("Escreva as regras depois do comando.");

    const todas = await lerRegras();
    todas[ctx.chat.id] = texto.slice(0, 3000);

    await fsp.mkdir(path.dirname(REGRAS), { recursive: true });
    await fsp.writeFile(REGRAS, `${JSON.stringify(todas, null, 2)}\n`, "utf8");

    return cartao(ctx, {
      icone: "📜",
      titulo: "regras salvas",
      linhas: [{ icone: "📋", texto: texto.slice(0, 200) }],
      botoes: [botao("📖 ver regras", `${ctx.prefix}regras`)]
    });
  }
};

const foto = {
  name: "foto",
  aliases: ["fotogrupo", "avatar"],
  category: "admin",
  permission: "user",
  scope: "any",
  description: "Foto do grupo (ou de quem for marcado).",
  usage: "foto [@membro]",
  cooldown: 5,
  async execute(ctx) {
    const alvo = alvos(ctx)[0] ?? ctx.chat.id;
    const url = await ctx.sock.profilePictureUrl(alvo, "image").catch(() => null);

    if (!url) throw new UserError("Sem foto pública.");

    await ctx.sock.sendMessage(ctx.chat.id, { image: { url }, caption: "📸 foto" });

    return null;
  }
};


const apagar = {
  name: "apagar",
  aliases: ["deletar", "del"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Apaga a mensagem marcada.",
  usage: "apagar (respondendo a mensagem)",
  cooldown: 3,
  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const chave = ctx.replyTo?.key ?? ctx.replyTo?.raw?.key;

    if (!chave) throw new UserError("Responda a mensagem que eu apago.");

    await ctx.sock.sendMessage(ctx.chat.id, { delete: chave });

    return cartao(ctx, { icone: "🧹", titulo: "apagada", linhas: [{ icone: "✅", texto: "_mensagem removida_" }] });
  }
};

const infogrupo = {
  name: "infogrupo",
  aliases: ["dadosgrupo", "grupinfo"],
  category: "admin",
  permission: "user",
  scope: "group",
  description: "Informações do grupo.",
  usage: "infogrupo",
  cooldown: 5,
  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const meta = ctx.chat.metadata ?? (await ctx.getGroupMetadata());
    const lista = meta?.participants ?? [];
    const admins = lista.filter((item) => item.admin);
    const criado = meta?.creation ? new Date(Number(meta.creation) * 1000).toLocaleDateString("pt-BR") : "—";

    return cartao(ctx, {
      icone: "👥",
      titulo: String(meta?.subject ?? "grupo").slice(0, 40),
      linhas: [
        { icone: "🔢", texto: `${lista.length} membros · ${admins.length} admins` },
        { icone: "📅", texto: `criado em ${criado}` },
        { icone: "📝", texto: `_${String(meta?.desc ?? "sem descrição").slice(0, 120)}_` }
      ]
    });
  }
};

const sorteiomembro = {
  name: "sorteiomembro",
  aliases: ["sorteapessoa", "randommembro"],
  category: "admin",
  permission: "admin",
  scope: "group",
  description: "Sorteia um membro do grupo.",
  usage: "sorteiomembro",
  cooldown: 5,
  async execute(ctx) {
    const fora = await soGrupo(ctx);
    if (fora !== null) return fora;

    const lista = participantes(ctx).filter((item) => item.jid && !item.jid.includes("broadcast"));

    if (!lista.length) throw new UserError("Não consegui ler os participantes.");

    const sorteado = lista[Math.floor(Math.random() * lista.length)];

    return cartao(ctx, {
      icone: "🎯",
      titulo: sorteado.nome ?? numero(sorteado.jid),
      linhas: [{ icone: "👥", texto: `_entre ${lista.length} membros_` }]
    });
  }
};

export default [promover, marcar, regras, setregras, foto, apagar, infogrupo, sorteiomembro];
