// commands/core/menu.js
// Menu em abas: "ver comandos" (envia o comando) e "ajuda" (ensina a usar).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { relayInterativo } from "../../src/core/actions.js";
import { base, bloco, campo, linha, pequenas, topo } from "../../src/core/estilo.js";

const ORDER = ["core", "admin", "utils", "tools", "media", "rich", "fun", "net", "ai", "owner", "general"];
const LIMITE_TEXTO = 3000;
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const IMAGEM = path.join(RAIZ, "assets/menu.jpg");

const banner = () => {
  try {
    return fs.readFileSync(IMAGEM);
  } catch {
    return null;
  }
};
const POR_SECAO = 10;

const ICONE = {
  core: "🧩",
  admin: "🛡️",
  utils: "🛠️",
  media: "🎨",
  rich: "✨",
  fun: "🎲",
  ai: "🤖",
  tools: "🧰",
  net: "🛰️",
  owner: "👑",
  general: "📦",
  essenciais: "📦"
};

const visivel = (comando, ctx) => {
  if (comando.hidden) return false;
  if (comando.permission === "owner" && !ctx.sender.isOwner) return false;
  if (comando.permission === "admin" && !ctx.sender.isOwner && !ctx.sender.isAdmin) return false;
  return true;
};

const essenciais = (ctx) =>
  [
    ...new Set(
      (ctx.services.switchboard?.list?.() ?? [])
        .flatMap((handler) => handler.commands ?? [])
        .filter((nome) => !ctx.services.registry.has(nome))
    )
  ].sort();

const abas = (ctx) => {
  const categorias = ctx.services.registry.categories();

  const lista = ORDER.map((categoria) => ({
    categoria,
    icone: ICONE[categoria] ?? ICONE.general,
    comandos: (categorias.get(categoria) ?? [])
      .filter((comando) => visivel(comando, ctx))
      .sort((a, b) => a.name.localeCompare(b.name)),
    extras: []
  })).filter((aba) => aba.comandos.length);

  const diretos = essenciais(ctx);

  if (diretos.length) lista.push({ categoria: "essenciais", icone: ICONE.essenciais, comandos: [], extras: diretos });

  return lista;
};

const tamanho = (aba) => aba.comandos.length + aba.extras.length;

/** Divide em seções de até 10 linhas (limite do single_select). */
const secoes = (titulo, linhas) => {
  const blocos = [];

  for (let indice = 0; indice < linhas.length; indice += POR_SECAO) {
    blocos.push({ title: blocos.length ? `${titulo} ${blocos.length + 1}` : titulo, rows: linhas.slice(indice, indice + POR_SECAO) });
  }

  return blocos;
};

const linhasDeAbas = (disponiveis, ctx, modo) =>
  disponiveis.map((aba) => ({
    header: "",
    title: `${aba.icone} ${pequenas(aba.categoria)}`,
    description: `${tamanho(aba)} ${pequenas("comandos")}`,
    id: `${ctx.prefix}${modo} ${aba.categoria}`
  }));

const linhasDeComandos = (aba, ctx, modo) => {
  const linhas = aba.comandos.map((comando) => ({
    header: "",
    title: comando.name,
    description: comando.description.slice(0, 60),
    id: modo === "ajuda" ? `${ctx.prefix}menu ${comando.name}` : `${ctx.prefix}${comando.name}`
  }));

  for (const nome of aba.extras) {
    linhas.push({
      header: "",
      title: nome,
      description: modo === "ajuda" ? pequenas("ver como usa") : pequenas("enviar"),
      id: modo === "ajuda" ? `${ctx.prefix}menu ${nome}` : `${ctx.prefix}${nome}`
    });
  }

  return linhas;
};

const ficha = (comando, ctx) => {
  const linhas = [
    topo("📖"),
    linha("🩵", `*${pequenas(comando.name)}*`),
    linha("❓", `_${pequenas(comando.description)}_`),
    base(),
    campo("⚙️", "uso", `${ctx.prefix}${comando.usage}`)
  ];

  if (comando.aliases.length) linhas.push(campo("🔗", "também", comando.aliases.join(" · ")));
  linhas.push(campo("🏷️", "aba", comando.category));
  linhas.push(campo("🔑", "acesso", comando.permission));
  if (comando.cooldown) linhas.push(campo("⏱️", "espera", `${comando.cooldown}s`));

  return linhas.join("\n");
};

const corpoDaAba = (aba, ctx, modo) => {
  const linhas = [
    topo(aba.icone),
    linha("🩵", `*${pequenas(aba.categoria)}*`),
    linha("📊", `_${tamanho(aba)} ${pequenas("comandos")}_`),
    base(),
    ""
  ];

  for (const comando of aba.comandos) linhas.push(linha("▫️", `*${pequenas(comando.name)}* — _${comando.description}_`));
  for (const nome of aba.extras) linhas.push(linha("▫️", `*${pequenas(nome)}*`));

  linhas.push("", linha(modo === "ajuda" ? "📖" : "▶️", `_${pequenas(modo === "ajuda" ? "toque num comando pra aprender" : "toque num comando pra enviar")}_`));

  return linhas.join("\n");
};

const listaCompleta = (ctx) => {
  const partes = [
    topo("📜"),
    linha("🩵", `*${pequenas(ctx.services.config.botName)}*`),
    linha("📊", `_${pequenas("todos os comandos")}_`),
    base()
  ];

  for (const aba of abas(ctx)) {
    partes.push("", linha(aba.icone, `*${pequenas(aba.categoria)}*`));
    for (const comando of aba.comandos) partes.push(`> ˙ ${ctx.prefix}${comando.name} — ${comando.description}`);
    for (const nome of aba.extras) partes.push(`> ˙ ${ctx.prefix}${nome}`);
  }

  return partes.join("\n");
};

const enviarLongo = async (ctx, texto) => {
  const pedacos = [];

  for (const linha of texto.split("\n")) {
    const atual = pedacos[pedacos.length - 1];

    if (!atual || atual.length + linha.length + 1 > LIMITE_TEXTO) pedacos.push(linha);
    else pedacos[pedacos.length - 1] = `${atual}\n${linha}`;
  }

  for (const pedaco of pedacos) await ctx.sendText(pedaco);

  return null;
};

const enviar = async (ctx, texto, botoes) => {
  try {
    await relayInterativo(ctx.sock, ctx.chat.id, {
      text: texto,
      buttons: botoes,
      imagem: banner(),
      header: {
        title: ctx.services.config.botName,
        subtitle: pequenas("menu de comandos"),
        footer: `${pequenas(ctx.services.config.botName)} · ${pequenas("menu")}`
      }
    });

    return null;
  } catch {
    return enviarLongo(ctx, texto);
  }
};

const raiz = async (ctx) => {
  const disponiveis = abas(ctx);
  const total = disponiveis.reduce((soma, aba) => soma + tamanho(aba), 0);

  const corpo = [
    bloco("🐺", [
      linha("🩵", `*${pequenas(ctx.services.config.botName)}*`),
      linha("📊", `_${total} ${pequenas("comandos")} · ${disponiveis.length} ${pequenas("abas")}_`)
    ]),
    "",
    linha("📚", `*${pequenas("ver comandos")}* — _${pequenas("escolhe a aba e envia direto")}_`),
    linha("❓", `*${pequenas("ajuda")}* — _${pequenas("escolhe a aba e ensina a usar")}_`),
    "",
    linha("💡", `_${ctx.prefix}menu <aba> · ${ctx.prefix}menu <comando> · ${ctx.prefix}menu tudo_`)
  ].join("\n");

  return enviar(ctx, corpo, [
    {
      name: "single_select",
      buttonParamsJson: JSON.stringify({
        title: `📚 ${pequenas("ver comandos")}`,
        sections: secoes(pequenas("abas"), linhasDeAbas(disponiveis, ctx, "menu"))
      })
    },
    {
      name: "single_select",
      buttonParamsJson: JSON.stringify({
        title: `❓ ${pequenas("ajuda")}`,
        sections: secoes(pequenas("abas"), linhasDeAbas(disponiveis, ctx, "ajuda"))
      })
    },
    {
      name: "quick_reply",
      buttonParamsJson: JSON.stringify({ display_text: `📜 ${pequenas("ver tudo")}`.slice(0, 20), id: `${ctx.prefix}menu tudo` })
    }
  ]);
};

const abaDe = (ctx, modo, aba) => {
  const botoes = [
    {
      name: "single_select",
      buttonParamsJson: JSON.stringify({
        title: modo === "ajuda" ? `📖 ${pequenas("ensinar")}` : `▶️ ${pequenas("executar")}`,
        sections: secoes(pequenas(aba.categoria), linhasDeComandos(aba, ctx, modo))
      })
    },
    {
      name: "quick_reply",
      buttonParamsJson: JSON.stringify({ display_text: `◀ ${pequenas("menu")}`.slice(0, 20), id: `${ctx.prefix}menu` })
    }
  ];

  return enviar(ctx, corpoDaAba(aba, ctx, modo), botoes);
};

export default {
  name: "menu",
  aliases: ["help", "ajuda", "comandos"],
  category: "core",
  description: "Menu em abas: ver comandos pra enviar e ajuda pra aprender.",
  usage: "menu [aba|comando|tudo]",
  cooldown: 3,

  async execute(ctx) {
    const pedacos = ctx.args.map((arg) => String(arg).toLowerCase().replace(/^[^\w]+/, ""));
    const primeiro = pedacos[0] ?? "";
    const modo = primeiro === "ajuda" || primeiro === "help" ? "ajuda" : "menu";
    const alvo = modo === "ajuda" ? (pedacos[1] ?? "") : primeiro;

    if (!alvo) return raiz(ctx);

    if (alvo === "tudo" || alvo === "all" || alvo === "full") return enviarLongo(ctx, listaCompleta(ctx));

    const aba = abas(ctx).find((item) => item.categoria === alvo);

    if (aba) return abaDe(ctx, modo, aba);

    const comando = ctx.services.registry.resolve(alvo);

    if (comando && visivel(comando, ctx)) return ficha(comando, ctx);

    return [topo("🚫"), linha("❓", `*${pequenas("não achei")}* 「 ${alvo} 」`), base()].join("\n");
  }
};
