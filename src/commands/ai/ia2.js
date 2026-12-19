// src/commands/ai/ia2.js
// Canal direto no socket da baileys: sem modelo, sem fila, sem harness.
// Serve para o dono mandar comandos literais (e js cru) em nome do bot.

import { corpo } from "../../core/cartao.js";

import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { relayInterativo } from "../../core/actions.js";
import { UserError } from "../../core/errors.js";
import { mimetypePorExtensao } from "../../services/ai/harness/media.js";
import { buscarMensagem, listarMensagens } from "../../services/messageCache.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const LIMITE = 1500;
const ultimos = new Map();
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

const cortar = (texto, limite = LIMITE) => {
  const valor = String(texto ?? "");
  return valor.length > limite ? `${valor.slice(0, limite)}\n… (cortado)` : valor;
};

const AJUDA = [
  "*!ia2 — canal direto*",
  "",
  "permitir · bloquear · chats · on · off · status · fila [n]",
  "qualquer outra coisa vai pra ponte (eu respondo)",
  "",
  "*socket:*",
  "send <texto> · send <jid> | <texto>",
  "edit <texto> · edit <id> <texto>",
  "react <emoji> [id] · del <id>",
  "poll <pergunta> | <op1> | <op2>",
  "btn <texto> | <b1> | <b2> | <b3>",
  "media <url|caminho> [legenda]",
  "typing on|off · info · hist [n]",
  "raw <json> · js <código>",
  "",
  "js roda com sock, ctx, chat, msg, api no escopo."
].join("\n");

const guardar = (ctx, id) => {
  const lista = ultimos.get(ctx.chat.id) ?? [];
  lista.push(id);
  ultimos.set(ctx.chat.id, lista.slice(-40));

  // mantém o que o ia2 manda fora da memória do !ia
  if (id) ctx.services?.ia?.ignorar?.(id);

  return id;
};

const registrar = async (ctx, entrada) => {
  const dir = path.resolve(RAIZ, ctx.services?.config?.ia2?.dataDir ?? "data/ia2");
  const arquivo = path.join(dir, `${ctx.chat.id.replace(/[^\w@.-]/g, "_")}.jsonl`);

  await fsp.mkdir(dir, { recursive: true });
  await fsp.appendFile(arquivo, `${JSON.stringify({ ts: Date.now(), ...entrada })}\n`, "utf8").catch(() => {});
};

const historico = async (ctx, limite) => {
  const dir = path.resolve(RAIZ, ctx.services?.config?.ia2?.dataDir ?? "data/ia2");
  const arquivo = path.join(dir, `${ctx.chat.id.replace(/[^\w@.-]/g, "_")}.jsonl`);

  let bruto;

  try {
    bruto = await fsp.readFile(arquivo, "utf8");
  } catch {
    return corpo({
      icone: "🗂️",
      titulo: "sem histórico",
      linhas: [{ icone: "🕳️", texto: "_não tem conversa guardada aqui_" }]
    });
  }

  const linhas = bruto.trim().split("\n").slice(-limite);

  return linhas
    .map((linha) => {
      try {
        const item = JSON.parse(linha);
        const hora = new Date(item.ts).toISOString().slice(11, 19);
        return `${hora} ${item.autor ?? "?"} ${item.comando ?? ""} ${cortar(item.texto ?? "", 60)} → ${cortar(item.resultado ?? "", 120)}`;
      } catch {
        return linha.slice(0, 120);
      }
    })
    .join("\n");
};

const separar = (texto) => String(texto ?? "").split("|").map((item) => item.trim()).filter(Boolean);

const chaveDe = (ctx, id) => {
  if (!id || id === "atual") return ctx.raw?.key ?? null;

  const achada = buscarMensagem({ id, jid: ctx.chat.id });
  if (achada?.key) return achada.key;

  const conhecidos = ultimos.get(ctx.chat.id) ?? [];

  if (conhecidos.includes(id)) return { id, remoteJid: ctx.chat.id, fromMe: true };

  return { id, remoteJid: ctx.chat.id, fromMe: false, participant: ctx.sender.id };
};

const enviarTexto = async (ctx, destino, texto) => {
  if (!texto) throw new UserError("texto vazio");

  if (destino && destino !== ctx.chat.id && destino.includes("@")) {
    const enviada = await ctx.sock.sendMessage(destino, { text: texto });
    return `enviado para ${destino} (id ${enviada?.key?.id})`;
  }

  const enviada = await ctx.sock.sendMessage(ctx.chat.id, { text: texto });

  guardar(ctx, enviada?.key?.id);

  return `enviado (id ${enviada?.key?.id})`;
};

const enviarMidia = async (ctx, origem, legenda) => {
  if (!origem) throw new UserError("informe uma url ou caminho");

  let buffer;
  let nome;

  if (/^https?:\/\//i.test(origem)) {
    const resposta = await fetch(origem, { signal: AbortSignal.timeout(20000) });

    if (!resposta.ok) throw new UserError(`download falhou: HTTP ${resposta.status}`);

    buffer = Buffer.from(await resposta.arrayBuffer());
    nome = new URL(origem).pathname.split("/").pop() || "arquivo";
  } else {
    const absoluto = path.resolve(RAIZ, origem);
    buffer = await fsp.readFile(absoluto);
    nome = path.basename(absoluto);
  }

  if (buffer.length > 30 * 1024 * 1024) throw new UserError("arquivo grande demais (30MB)");

  const mimetype = mimetypePorExtensao(nome);
  const tipo = mimetype.startsWith("image/")
    ? "image"
    : mimetype.startsWith("video/")
      ? "video"
      : mimetype.startsWith("audio/")
        ? "audio"
        : "document";

  const enviada = await ctx.sock.sendMessage(ctx.chat.id, {
    [tipo]: buffer,
    mimetype,
    fileName: nome,
    caption: legenda || undefined
  });

  guardar(ctx, enviada?.key?.id);

  return `${tipo} enviado: ${nome} (${Math.round(buffer.length / 1024)}KB)`;
};

const informacoes = (ctx) => {
  const mensagens = listarMensagens()
    .filter((raw) => raw?.key?.remoteJid === ctx.chat.id)
    .slice(-8)
    .map((raw, indice) => {
      const texto = raw.message?.conversation ?? raw.message?.extendedTextMessage?.text ?? "(mídia)";
      const autor = raw.key.fromMe ? "eu" : raw.key.participant?.split("@")[0] ?? raw.key.remoteJid;
      return `${indice + 1}. ${raw.key.id} · ${autor}: ${cortar(texto, 60)}`;
    });

  return [
    `chat: ${ctx.chat.id} (${ctx.chat.isGroup ? "grupo" : "privado"}) ${ctx.chat.name ?? ""}`,
    `eu: ${ctx.bot?.number ?? "?"} (${ctx.bot?.id ?? "?"})`,
    `atual: ${ctx.id}`,
    `autor: ${ctx.sender.name} (${ctx.sender.number ?? ctx.sender.numero})${ctx.sender.isOwner ? " · dono" : ""}`,
    mensagens.length ? `últimas:\n${mensagens.join("\n")}` : "últimas: nenhuma em cache"
  ].join("\n");
};

export default {
  name: "ia2",
  aliases: ["socket", "baileys", "direto"],
  prefix: "!",
  category: "ai",
  permission: "owner",
  description: "Canal direto no socket: envia, edita, reage, apaga, enquete, botões, mídia, js cru.",
  usage: "!ia2 help",
  cooldown: 0,

  async execute(ctx) {
    const entrada = String(ctx.input ?? "").trim();
    const [comandoBruto, ...resto] = entrada.split(/\s+/);
    const comando = (comandoBruto ?? "").toLowerCase();
    const corpo = entrada.slice(comandoBruto?.length ?? 0).trim();
    const sock = ctx.sock;

    if (!sock) throw new UserError("socket indisponível");

    let resultado;

    try {
      switch (comando) {
        case "":
        case "help":
        case "ajuda":
          resultado = AJUDA;
          break;

        case "permitir":
        case "autorizar": {
          const ponte = ctx.services?.ia2Ponte;

          if (!ponte) throw new UserError("ponte ia2 desligada no config");

          ponte.permitir(ctx.chat.id);
          ponte.ativar(ctx.chat.id);
          resultado = `chat ${ctx.chat.id} autorizado e ligado. Fora destes, eu não respondo nada.`;
          break;
        }

        case "bloquear":
        case "revogar": {
          const ponte = ctx.services?.ia2Ponte;

          if (!ponte) throw new UserError("ponte ia2 desligada no config");

          ponte.bloquear(ctx.chat.id);
          resultado = `chat ${ctx.chat.id} bloqueado: não respondo mais aqui.`;
          break;
        }

        case "chats":
        case "lista": {
          const ponte = ctx.services?.ia2Ponte;

          if (!ponte) throw new UserError("ponte ia2 desligada no config");

          const permitidos = ponte.estado.permitidos;

          resultado = permitidos.length ? permitidos.join("\n") : "nenhum chat autorizado";
          break;
        }

        case "on":
        case "ligar": {
          const ponte = ctx.services?.ia2Ponte;

          if (!ponte) throw new UserError("ponte ia2 desligada no config");
          if (!ponte.estaPermitido(ctx.chat.id)) {
            throw new UserError("este chat não está autorizado. Manda !ia2 permitir primeiro.");
          }

          ponte.ativar(ctx.chat.id);
          resultado = `ponte ligada neste chat (${ctx.chat.id}). Tudo que chegar vai pra fila.`;
          break;
        }

        case "off":
        case "desligar": {
          const ponte = ctx.services?.ia2Ponte;

          if (!ponte) throw new UserError("ponte ia2 desligada no config");

          ponte.desativar(ctx.chat.id);
          resultado = `ponte desligada neste chat (${ctx.chat.id}).`;
          break;
        }

        case "status": {
          const ponte = ctx.services?.ia2Ponte;

          if (!ponte) throw new UserError("ponte ia2 desligada no config");

          const estado = ponte.estado;
          const leitor = estado.ultimaLeitura
            ? `há ${Math.round((Date.now() - estado.ultimaLeitura) / 1000)}s`
            : "nunca";

          resultado = [
            `fila: seq ${estado.seq} (${estado.fila} guardadas)`,
            `respondidas: ${estado.respondidas}`,
            `última leitura: ${leitor}`,
            `socket: ${estado.conectado ? "conectado" : "fora"}`,
            `chats ligados: ${estado.ativos.join(", ") || "nenhum"}`
          ].join("\n");
          break;
        }

        case "fila": {
          const ponte = ctx.services?.ia2Ponte;

          if (!ponte) throw new UserError("ponte ia2 desligada no config");

          const limite = Math.min(20, Number(corpo) || 5);
          const itens = ponte.pendentes(0, 400).slice(-limite);

          resultado = itens.length
            ? itens
                .map((item) => `#${item.seq} ${item.autor.nome ?? item.autor.numero ?? "?"}: ${cortar(item.texto, 80)}`)
                .join("\n")
            : "fila vazia";
          break;
        }

        case "send":
        case "enviar": {
          const partes = corpo.split("|");
          const primeiro = partes[0]?.trim() ?? "";
          const destino = primeiro.includes("@") && partes.length > 1 ? primeiro : null;
          const texto = destino ? partes.slice(1).join("|").trim() : corpo;
          const ponte = ctx.services?.ia2Ponte;

          if (destino && ponte && !ponte.estaPermitido(destino)) {
            throw new UserError(`${destino} não está na lista da valley`);
          }

          resultado = await enviarTexto(ctx, destino, texto);
          break;
        }

        case "edit":
        case "editar": {
          const [talvezId, ...restoTexto] = corpo.split(/\s+/);
          const temId = restoTexto.length && /^[A-Z0-9]{6,}$/i.test(talvezId ?? "");
          const id = temId ? talvezId : null;
          const texto = (temId ? restoTexto.join(" ") : corpo).trim();
          const key = chaveDe(ctx, id ?? (ultimos.get(ctx.chat.id) ?? []).at(-1));

          if (!key) throw new UserError("não achei a mensagem para editar");

          const enviada = await sock.sendMessage(ctx.chat.id, { text: texto, edit: key });

          guardar(ctx, enviada?.key?.id ?? key.id);
          resultado = `editado (id ${key.id})`;
          break;
        }

        case "react":
        case "reagir": {
          const [emoji, id] = corpo.split(/\s+/);
          const key = chaveDe(ctx, id);

          if (!key) throw new UserError("não achei a mensagem para reagir");

          await sock.sendMessage(ctx.chat.id, { react: { text: emoji ?? "👍", key } });
          resultado = `reagido ${emoji ?? "👍"} em ${key.id}`;
          break;
        }

        case "del":
        case "apagar": {
          const key = chaveDe(ctx, corpo || "atual");

          if (!key) throw new UserError("não achei a mensagem para apagar");

          await sock.sendMessage(ctx.chat.id, { delete: key });
          resultado = `apagado (id ${key.id})`;
          break;
        }

        case "poll":
        case "enquete": {
          const [pergunta, ...opcoes] = separar(corpo);

          if (!pergunta || opcoes.length < 2) throw new UserError("use: poll pergunta | opção1 | opção2");

          const enviada = await sock.sendMessage(ctx.chat.id, {
            poll: { name: pergunta, values: opcoes.slice(0, 12), selectableCount: 1 }
          });

          guardar(ctx, enviada?.key?.id);
          resultado = `enquete criada com ${opcoes.length} opções`;
          break;
        }

        case "btn":
        case "botoes": {
          const [texto, ...rotulos] = separar(corpo);

          if (!texto || !rotulos.length) throw new UserError("use: btn texto | botão1 | botão2");

          const buttons = rotulos.slice(0, 3).map((rotulo) => ({
            name: "quick_reply",
            buttonParamsJson: JSON.stringify({ display_text: rotulo.slice(0, 20), id: rotulo.slice(0, 200) })
          }));

          const id = await relayInterativo(sock, ctx.chat.id, { text: texto, buttons });

          guardar(ctx, id);
          resultado = `botões enviados (id ${id})`;
          break;
        }

        case "media":
        case "midia": {
          const [origem, ...legenda] = corpo.split(/\s+/);
          resultado = await enviarMidia(ctx, origem, legenda.join(" "));
          break;
        }

        case "typing":
        case "digitando": {
          const estado = corpo.trim().toLowerCase();
          const valor = estado === "off" || estado === "parar" ? "paused" : "composing";

          await sock.sendPresenceUpdate(valor, ctx.chat.id);
          resultado = `presença: ${valor}`;
          break;
        }

        case "info":
          resultado = informacoes(ctx);
          break;

        case "hist":
          resultado = await historico(ctx, Math.min(30, Number(corpo) || 10));
          break;

        case "raw": {
          const payload = JSON.parse(corpo);
          const id = await sock.relayMessage(ctx.chat.id, payload, { messageId: `IA2${Date.now()}` });

          guardar(ctx, id);
          resultado = `relayMessage ok (id ${id})`;
          break;
        }

        case "js": {
          if (ctx.services?.config?.ia2?.jsLigado === false) throw new UserError("js desligado no config (ia2.jsLigado)");

          const api = {
            enviar: (texto) => enviarTexto(ctx, null, texto),
            editar: (id, texto) => sock.sendMessage(ctx.chat.id, { text: texto, edit: chaveDe(ctx, id) }),
            reagir: (emoji, id) => sock.sendMessage(ctx.chat.id, { react: { text: emoji, key: chaveDe(ctx, id) } }),
            midia: (origem, legenda) => enviarMidia(ctx, origem, legenda),
            cortar
          };

          const fn = new AsyncFunction("sock", "ctx", "chat", "msg", "api", corpo);
          const saida = await Promise.race([
            fn(sock, ctx, ctx.chat.id, ctx.raw, api),
            new Promise((_, rejeitar) => setTimeout(() => rejeitar(new Error("js passou de 20s")), 20000))
          ]);

          resultado = `js ok: ${cortar(typeof saida === "string" ? saida : JSON.stringify(saida ?? null))}`;
          break;
        }

        default: {
          const ponte = ctx.services?.ia2Ponte;

          if (!ponte) throw new UserError("ponte ia2 desligada no config");

          if (!ponte.estaPermitido(ctx.chat.id)) {
            throw new UserError("este chat não está na lista da valley. Manda !ia2 permitir aqui se for pra eu atender.");
          }

          const item = await ponte.enfileirar(ctx, { forcar: true, texto: entrada });
          const estado = ponte.estado;
          const semLeitor = !estado.ultimaLeitura || Date.now() - estado.ultimaLeitura > 90000;

          await ctx.react?.("👀");

          resultado = `fila #${item?.seq ?? "?"}${semLeitor ? " · sem ninguém lendo agora" : ""}`;
          break;
        }
      }
    } catch (erro) {
      resultado = `erro: ${erro.message}`;
      await registrar(ctx, { autor: ctx.sender.name, comando, texto: corpo, resultado });
      throw new UserError(cortar(resultado));
    }

    await registrar(ctx, { autor: ctx.sender.name, comando, texto: corpo, resultado });

    const enviada = await ctx.reply(cortar(resultado));

    if (enviada?.key?.id) ctx.services?.ia?.ignorar?.(enviada.key.id);

    return enviada;
  }
};
