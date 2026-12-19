// src/commands/admin/grupo2.js
// Promover, marcar todos, regras, ranking e informações do grupo.

import fsp from "node:fs/promises";
import path from "node:path";

import { UserError } from "../../core/errors.js";
import { alvos, membro, numero, participantes, separar, status } from "../../services/admin/alvos.js";
import { botao, cartao, soGrupo } from "../../services/admin/cartao.js";
import { chaveDia } from "../../services/resumoDia.js";

const RAIZ = process.cwd();
const REGRAS = path.join(RAIZ, "data", "grupo", "regras.json");

const lerRegras = async () => {
  try {
    return JSON.parse(await fsp.readFile(REGRAS, "utf8"));
  } catch {
    return {};
  }
};

const filaDoDia = async (dataDir) => {
  try {
    const bruto = await fsp.readFile(path.join(dataDir, "fila.jsonl"), "utf8");

    return bruto
      .split("\n")
      .filter(Boolean)
      .map((linha) => {
        try {
          return JSON.parse(linha);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .filter((item) => chaveDia(new Date(Number(item.ts) || 0)) === chaveDia());
  } catch {
    return [];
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

const ranking = {
  name: "ranking",
  aliases: ["topmensagens", "maisativos"],
  category: "admin",
  permission: "user",
  scope: "any",
  description: "Quem mais falou hoje.",
  usage: "ranking",
  cooldown: 10,
  async execute(ctx) {
    const dataDir = path.resolve(RAIZ, ctx.services?.config?.ia2?.dataDir ?? "data/ia2");
    const itens = await filaDoDia(dataDir);

    if (!itens.length) {
      return cartao(ctx, { icone: "📊", titulo: "ranking de hoje", linhas: [{ icone: "💬", texto: "_ninguém falou ainda_" }] });
    }

    const contagem = new Map();

    for (const item of itens) {
      const nome = item.autor?.nome ?? "?";
      contagem.set(nome, (contagem.get(nome) ?? 0) + 1);
    }

    const medalhas = ["🥇", "🥈", "🥉"];

    return cartao(ctx, {
      icone: "🏆",
      titulo: "ranking de hoje",
      linhas: [...contagem]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([nome, quantidade], indice) => ({
          icone: medalhas[indice] ?? "▫️",
          texto: `*${nome.slice(0, 14)}* ${quantidade}`
        }))
    });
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

const meustats = {
  name: "meustats",
  aliases: ["minhasmsgs", "eustats"],
  category: "admin",
  permission: "user",
  scope: "any",
  description: "Quantas mensagens você mandou hoje.",
  usage: "meustats",
  cooldown: 10,
  async execute(ctx) {
    const dataDir = path.resolve(RAIZ, ctx.services?.config?.ia2?.dataDir ?? "data/ia2");
    const itens = await filaDoDia(dataDir);
    const meu = String(ctx.sender?.number ?? ctx.sender?.jid ?? "").split("@")[0].split(":")[0];
    const minhas = itens.filter((item) => String(item.autor?.numero ?? item.autor?.id ?? "").includes(meu));

    return cartao(ctx, {
      icone: "📊",
      titulo: "suas mensagens hoje",
      linhas: [
        { icone: "💬", texto: `*${minhas.length}* de ${itens.length}` },
        { icone: "📈", texto: itens.length ? `_${Math.round((minhas.length / itens.length) * 100)}% do chat_` : "_sem dados_" }
      ]
    });
  }
};

export default [promover, marcar, regras, setregras, foto, ranking, apagar, infogrupo, sorteiomembro, meustats];
