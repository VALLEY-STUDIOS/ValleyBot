// src/services/ai/harness/tools.js
// Ferramentas da harness. O escopo (grupo) é injetado pelo runtime em toda
// chamada; nenhuma ferramenta aceita identificador de outra conversa.
//
// Os nomes bash/glob/grep/read são obrigatórios no provedor usado: ele injeta
// essas quatro ferramentas quando faltam e traduz chamadas para elas. Mantendo
// as mesmas quatro (com semântica restrita), a chamada chega intacta aqui.

import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import { relayInterativo } from "../../../core/actions.js";
import { EXECUTORAS, FERRAMENTAS_EXTRAS } from "./extras.js";
import { buscarMensagem } from "../../messageCache.js";
import { baixarMidia, extensaoPorMimetype, mimetypePorExtensao } from "./media.js";
import { formatarEntrada } from "./prompt.js";
import { CODIGO_DIRS, raizCodigo, resolverCaminho, resolverCodigo } from "./scope.js";

const exec = promisify(execFile);

const CHECADOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../scripts/check-syntax.js");

const LIMITE_SAIDA = 2200;
const LIMITE_LEITURA = 8000;
const LIMITE_ARQUIVO = 200 * 1024;
const LIMITE_ESCRITA = 100 * 1024;
const LIMITE_MIDIA = 20 * 1024 * 1024;

const METACARACTERES = /[;&|<>`$(){}\[\]\\\n\r*?~]/;

const cortar = (texto, limite = LIMITE_SAIDA) => {
  const valor = String(texto ?? "");
  return valor.length > limite ? `${valor.slice(0, limite)}\n[truncado]` : valor;
};

export const FERRAMENTAS = [
  {
    type: "function",
    function: {
      name: "read",
      description: "Lê um arquivo de texto. `onde: \"bot\"` lê o código do bot (só dono).",
      parameters: {
        type: "object",
        properties: {
          caminho: { type: "string", description: "caminho relativo" },
          onde: { type: "string", enum: ["grupo", "bot"], description: "grupo (padrão) ou bot" },
          inicio: { type: "integer", description: "linha inicial (1)" },
          limite: { type: "integer", description: "quantidade de linhas" }
        },
        required: ["caminho"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "glob",
      description: "Lista arquivos que casam com um padrão. `onde: \"bot\"` lista o código do bot (só dono).",
      parameters: {
        type: "object",
        properties: {
          padrao: { type: "string", description: "ex: **/*.txt" },
          onde: { type: "string", enum: ["grupo", "bot"] }
        },
        required: ["padrao"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "grep",
      description: "Busca texto nos arquivos. `onde: \"bot\"` busca no código do bot (só dono).",
      parameters: {
        type: "object",
        properties: {
          padrao: { type: "string", description: "texto ou regex" },
          caminho: { type: "string", description: "subpasta opcional" },
          onde: { type: "string", enum: ["grupo", "bot"] }
        },
        required: ["padrao"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "bash",
      description: "Shell. Sem `onde`, só comandos da allowlist. Com `onde: \"bot\"` (só dono) roda shell completo no código do bot: git, node, npm, testes.",
      parameters: {
        type: "object",
        properties: {
          comando: { type: "string", description: "ex: ls -la" },
          onde: { type: "string", enum: ["grupo", "bot"] }
        },
        required: ["comando"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "escrever",
      description: "Cria ou sobrescreve um arquivo de texto. `onde: \"bot\"` edita o código do bot (só dono).",
      parameters: {
        type: "object",
        properties: {
          caminho: { type: "string" },
          conteudo: { type: "string" },
          onde: { type: "string", enum: ["grupo", "bot"] }
        },
        required: ["caminho", "conteudo"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "enviar_midia",
      description: "Envia um arquivo do workspace como imagem, vídeo, áudio ou documento.",
      parameters: {
        type: "object",
        properties: {
          caminho: { type: "string" },
          legenda: { type: "string" }
        },
        required: ["caminho"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "membros",
      description: "Lista os participantes deste grupo.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "perfil",
      description: "Mostra informações de um participante do grupo.",
      parameters: {
        type: "object",
        properties: { membro: { type: "string", description: "nome ou número" } },
        required: ["membro"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "foto_grupo",
      description: "Consulta ou troca a foto do grupo. Sem argumento só consulta; usa a imagem da mensagem atual/citada ou um arquivo do workspace.",
      parameters: {
        type: "object",
        properties: {
          caminho: { type: "string", description: "arquivo de imagem no workspace" },
          id: { type: "string", description: "id da mensagem com a imagem (padrão: a atual)" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "historico",
      description: "Busca mensagens antigas deste grupo.",
      parameters: {
        type: "object",
        properties: {
          busca: { type: "string" },
          autor: { type: "string" },
          limite: { type: "integer" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "info_mensagem",
      description: "Detalhes de uma mensagem pelo id.",
      parameters: {
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "baixar_midia",
      description: "Baixa a mídia de uma mensagem para o workspace.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string" },
          caminho: { type: "string", description: "nome do arquivo de destino" }
        },
        required: ["id"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "lembrar",
      description: "Guarda um fato importante na memória permanente do grupo.",
      parameters: {
        type: "object",
        properties: { texto: { type: "string" } },
        required: ["texto"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "executar",
      description: "Executa código (js, bash ou python) no workspace do grupo. Só donos.",
      parameters: {
        type: "object",
        properties: {
          codigo: { type: "string" },
          linguagem: { type: "string", enum: ["js", "bash", "python"] }
        },
        required: ["codigo"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "grupo",
      description: "Administra o grupo: nome, descricao, link, fechar, abrir, bloqueado, liberado.",
      parameters: {
        type: "object",
        properties: {
          acao: {
            type: "string",
            enum: ["nome", "descricao", "link", "fechar", "abrir", "bloqueado", "liberado"]
          },
          valor: { type: "string", description: "novo nome/descrição" }
        },
        required: ["acao"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "enviar_botoes",
      description: "Envia mensagem com até 3 botões de resposta rápida.",
      parameters: {
        type: "object",
        properties: {
          texto: { type: "string" },
          botoes: {
            type: "array",
            items: {
              type: "object",
              properties: {
                texto: { type: "string", description: "rótulo (até 20 chars)" },
                id: { type: "string", description: "o que é enviado ao clicar; pode ser um comando" }
              },
              required: ["texto"]
            }
          }
        },
        required: ["texto", "botoes"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "esquecer",
      description: "Remove um fato da memória (por índice ou trecho).",
      parameters: {
        type: "object",
        properties: {
          indice: { type: "integer" },
          trecho: { type: "string" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "reiniciar",
      description: "Reinicia o bot depois de responder, conferindo a sintaxe de todo o código antes. Só donos.",
      parameters: { type: "object", properties: {} }
    }
  },
  ...FERRAMENTAS_EXTRAS
];

/** "fs" = restrito a dono/admin; "todos" = qualquer membro do grupo. */
export const PERMISSOES = {
  read: "fs",
  glob: "fs",
  grep: "fs",
  bash: "fs",
  escrever: "fs",
  esquecer: "admin",
  grupo: "admin",
  apagar: "admin",
  executar: "dono",
  reiniciar: "dono"
};

// O provedor injeta as próprias versões de bash/read/glob/grep e às vezes manda os
// argumentos com o nome do schema dele (command, path, pattern...). Traduzimos.
const ALIASES = {
  caminho: ["path", "file", "arquivo", "filepath", "file_path", "filename"],
  comando: ["command", "cmd", "script", "shell"],
  padrao: ["pattern", "query", "regex", "q"],
  conteudo: ["content", "text", "texto", "body", "data"],
  id: ["messageId", "message_id", "msgId", "msg_id", "message"],
  inicio: ["start", "offset", "from", "linha"],
  limite: ["limit", "count", "max", "quantidade"],
  numero: ["number", "phone", "telefone", "participante"],
  url: ["link", "href", "uri"],
  emoji: ["reaction", "reagir"],
  pergunta: ["question", "titulo", "title"],
  opcoes: ["options", "alternativas", "choices", "itens"]
};

const vazio = (valor) => valor === undefined || valor === null || valor === "";

const normalizarArgs = (args) => {
  if (!args || typeof args !== "object" || Array.isArray(args)) return {};

  const saida = { ...args };

  for (const [canonico, apelidos] of Object.entries(ALIASES)) {
    if (!vazio(saida[canonico])) continue;

    for (const apelido of apelidos) {
      if (!vazio(saida[apelido])) {
        saida[canonico] = saida[apelido];
        break;
      }
    }
  }

  return saida;
};

const permitido = ({ nome, ctx, config }) => {
  const regra = PERMISSOES[nome];
  if (!regra) return true;

  if (regra === "dono") return Boolean(ctx.sender?.isOwner);

  const exigeAdmin = regra === "fs" ? (config.ai?.fsPermissao ?? "admin") !== "todos" : true;

  if (!exigeAdmin) return true;

  return Boolean(ctx.sender?.isOwner || ctx.sender?.isAdmin);
};

const tokenizar = (comando) => {
  const tokens = [];
  let atual = "";
  let aspas = null;

  for (const caractere of comando) {
    if (aspas) {
      if (caractere === aspas) aspas = null;
      else atual += caractere;
      continue;
    }

    if (caractere === '"' || caractere === "'") {
      aspas = caractere;
      continue;
    }

    if (/\s/.test(caractere)) {
      if (atual) {
        tokens.push(atual);
        atual = "";
      }
      continue;
    }

    atual += caractere;
  }

  if (aspas) throw new Error("aspas não fechadas");
  if (atual) tokens.push(atual);

  return tokens;
};

const executarProcesso = async (bin, argv, escopo, timeout) => {
  try {
    const { stdout, stderr } = await exec(bin, argv, {
      cwd: escopo.filesDir,
      timeout,
      maxBuffer: 128 * 1024,
      env: {
        PATH: "/usr/local/bin:/usr/bin:/bin",
        LANG: "C.UTF-8",
        HOME: escopo.filesDir,
        TERM: "dumb"
      }
    });

    return cortar([stdout, stderr].filter(Boolean).join("\n")) || "(sem saída)";
  } catch (erro) {
    if (erro.killed || erro.signal) throw new Error("comando excedeu o tempo limite");

    return cortar(`saída: ${erro.stdout ?? ""}\nerro: ${erro.stderr ?? erro.message}`);
  }
};

const IGNORAR = new Set(["node_modules", "data", "backups", "mails", ".git"]);

const percorrer = async (dir, { profundidade = 3, limite = 400 } = {}) => {
  const encontrados = [];

  const visitar = async (atual, nivel) => {
    if (encontrados.length >= limite || nivel > profundidade) return;

    let itens;

    try {
      itens = await fsp.readdir(atual, { withFileTypes: true });
    } catch {
      return;
    }

    for (const item of itens) {
      if (encontrados.length >= limite) return;
      if (IGNORAR.has(item.name) || item.name.startsWith(".")) continue;

      const completo = path.join(atual, item.name);

      if (item.isDirectory()) await visitar(completo, nivel + 1);
      else if (item.isFile()) encontrados.push(completo);
    }
  };

  await visitar(dir, 0);
  return encontrados;
};

const paraPadrao = (padrao) => {
  const escapado = String(padrao ?? "*").replace(/[.+^${}()|[\]\\]/g, "\\$&");
  const regex = escapado.replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\?/g, ".").replace(/\u0000/g, ".*");

  return new RegExp(`^${regex}$`);
};

const noCodigo = (args) => args?.onde === "bot";

const resolverDe = (escopo, args, config) =>
  noCodigo(args) ? resolverCodigo(config, args?.caminho) : resolverCaminho(escopo, args?.caminho);

const raizDe = (escopo, args, config) => (noCodigo(args) ? raizCodigo(config) : escopo.filesDir);

async function ferramentaRead({ escopo, args, config }) {
  const { absoluto, relativo } = resolverDe(escopo, args, config);
  const info = await fsp.stat(absoluto);

  if (info.isDirectory()) {
    const itens = await fsp.readdir(absoluto, { withFileTypes: true });
    return itens.map((item) => `${item.isDirectory() ? "dir " : "arq "}${item.name}`).join("\n") || "(vazio)";
  }

  if (info.size > LIMITE_ARQUIVO) throw new Error("arquivo grande demais (use grep ou bash)");

  const bruto = await fsp.readFile(absoluto, "utf8");

  if (bruto.includes("\u0000")) throw new Error("arquivo binário");

  const linhas = bruto.split("\n");
  const inicio = Math.max(1, Number(args?.inicio) || 1);
  const limite = Math.min(400, Number(args?.limite) || 200);

  return cortar(linhas.slice(inicio - 1, inicio - 1 + limite).join("\n")) || `(${relativo} vazio)`;
}

async function ferramentaGlob({ escopo, args, config }) {
  const regex = paraPadrao(args?.padrao ?? "*");
  const raiz = raizDe(escopo, args, config);
  const arquivos = await percorrer(raiz);
  const achados = arquivos
    .map((arquivo) => path.relative(raiz, arquivo))
    .filter((relativo) => regex.test(relativo));

  return achados.length ? achados.slice(0, 120).join("\n") : "nenhum arquivo encontrado";
}

async function ferramentaGrep({ escopo, args, config }) {
  const raiz = raizDe(escopo, args, config);
  const base = args?.caminho
    ? (noCodigo(args) ? resolverCodigo(config, args.caminho) : resolverCaminho(escopo, args.caminho)).absoluto
    : raiz;
  const regex = new RegExp(String(args?.padrao ?? ""), "i");
  const arquivos = await percorrer(base);
  const achados = [];

  for (const arquivo of arquivos) {
    if (achados.length >= 40) break;

    let info;

    try {
      info = await fsp.stat(arquivo);
    } catch {
      continue;
    }

    if (info.size > LIMITE_ARQUIVO) continue;

    let conteudo;

    try {
      conteudo = await fsp.readFile(arquivo, "utf8");
    } catch {
      continue;
    }

    if (conteudo.includes("\u0000")) continue;

    const relativo = path.relative(raiz, arquivo);

    conteudo.split("\n").forEach((linha, indice) => {
      if (achados.length >= 40) return;
      if (regex.test(linha)) achados.push(`${relativo}:${indice + 1}: ${linha.trim().slice(0, 160)}`);
    });
  }

  return achados.length ? cortar(achados.join("\n")) : "nenhuma ocorrência";
}

const PROIBIDO_CODIGO = /\b(rm\s+-rf\s+[~/]|mkfs|dd\s+if=|shutdown|reboot|sudo\b|curl[^|]*\|\s*(ba)?sh|wget[^|]*\|\s*(ba)?sh|chmod\s+-R\s+777\s+\/)/;

async function ferramentaBash({ escopo, args, config, ctx }) {
  const comando = String(args?.comando ?? "").trim();

  if (!comando) throw new Error("comando vazio");

  if (noCodigo(args)) {
    if (!ctx.sender?.isOwner) throw new Error("só o dono roda shell no código do bot");
    if (PROIBIDO_CODIGO.test(comando)) throw new Error("comando bloqueado no código do bot");

    const raiz = raizCodigo(config);
    return executarProcesso("bash", ["-lc", comando], { filesDir: raiz }, config.ai?.timeoutCodigoMs ?? 60000);
  }

  // Dono tem shell de verdade dentro do workspace; admin fica na allowlist.
  if (ctx.sender?.isOwner && config.ai?.bashLivreDono !== false) {
    return executarProcesso("bash", ["-lc", comando], escopo, config.ai?.timeoutBashMs ?? 10000);
  }

  if (METACARACTERES.test(comando)) throw new Error("caracteres de shell não são permitidos");

  const tokens = tokenizar(comando);
  const bin = tokens.shift();
  const permitidos = config.ai?.bashPermitido ?? [];

  if (!permitidos.includes(bin)) {
    throw new Error(`comando não permitido (use: ${permitidos.join(", ")})`);
  }

  for (const token of tokens) {
    if (token.startsWith("-")) {
      if (!/^-[a-zA-Z0-9]+$/.test(token)) throw new Error(`flag inválida: ${token}`);
      continue;
    }

    resolverCaminho(escopo, token);
  }

  try {
    const { stdout, stderr } = await exec(bin, tokens, {
      cwd: escopo.filesDir,
      timeout: config.ai?.timeoutBashMs ?? 4000,
      maxBuffer: 64 * 1024,
      env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" }
    });

    return cortar([stdout, stderr].filter(Boolean).join("\n")) || "(sem saída)";
  } catch (erro) {
    if (erro.killed || erro.signal) throw new Error("comando excedeu o tempo limite");
    return cortar(`saída: ${erro.stdout ?? ""}\nerro: ${erro.stderr ?? erro.message}`);
  }
}

async function ferramentaEscrever({ escopo, args, config }) {
  const { absoluto, relativo } = resolverDe(escopo, args, config);
  const conteudo = String(args?.conteudo ?? "");

  if (conteudo.length > LIMITE_ESCRITA) throw new Error("conteúdo grande demais (100KB)");

  await fsp.mkdir(path.dirname(absoluto), { recursive: true });
  await fsp.writeFile(absoluto, conteudo, "utf8");

  return `gravado ${relativo} (${conteudo.length} bytes)`;
}

async function ferramentaEnviarMidia({ escopo, args, sock, ctx }) {
  const { absoluto, relativo } = resolverCaminho(escopo, args?.caminho);
  const info = await fsp.stat(absoluto);

  if (!info.isFile()) throw new Error("caminho não é um arquivo");
  if (info.size > LIMITE_MIDIA) throw new Error("arquivo maior que 20MB");

  const mimetype = mimetypePorExtensao(relativo);
  const buffer = await fsp.readFile(absoluto);
  const legenda = args?.legenda ? String(args.legenda).slice(0, 900) : undefined;

  const chave = mimetype.startsWith("image/")
    ? "image"
    : mimetype.startsWith("video/")
      ? "video"
      : mimetype.startsWith("audio/")
        ? "audio"
        : "document";

  const payload =
    chave === "document"
      ? { document: buffer, fileName: path.basename(relativo), mimetype, ...(legenda ? { caption: legenda } : {}) }
      : { [chave]: buffer, mimetype, ...(legenda ? { caption: legenda } : {}) };

  await sock.sendMessage(ctx.chat.id, payload, { quoted: ctx.raw });

  return `mídia enviada (${chave})`;
}

const nomeMembro = (membro, perfis = {}) =>
  perfis[membro.id]?.nome ?? perfis[membro.lid]?.nome ?? membro.nome ?? null;

function ferramentaMembros({ ctx, estado }) {
  const membros = ctx.chat.members ?? [];

  if (!membros.length) return "não consegui obter a lista de participantes";

  const linhas = membros.slice(0, 80).map((membro) => {
    const nome = nomeMembro(membro, estado?.perfis) ?? "sem nome";
    const numero = String(membro.id ?? "").split("@")[0];
    const papeis = [];

    if (membro.isAdmin === 2) papeis.push("dono do grupo");
    else if (membro.isAdmin) papeis.push("admin");
    if (ctx.sender?.id === membro.id) papeis.push("quem falou agora");
    if (ctx.bot?.id === membro.id) papeis.push("você (bot)");

    return `${nome} · ${numero}${papeis.length ? ` · ${papeis.join(", ")}` : ""}`;
  });

  return linhas.join("\n");
}

async function ferramentaPerfil({ ctx, estado, args, sock }) {
  const busca = String(args?.membro ?? "").toLowerCase().trim();
  if (!busca) throw new Error("informe o membro");

  const membros = ctx.chat.members ?? [];
  const perfis = estado?.perfis ?? {};

  const alvo = membros.find((membro) => {
    const nome = String(nomeMembro(membro, perfis) ?? "").toLowerCase();
    const numero = String(membro.id ?? "").split("@")[0];

    return nome.includes(busca) || numero.includes(busca.replace(/\D/g, "")) || String(membro.id).includes(busca);
  });

  if (!alvo) return "não encontrei esse membro no grupo";

  const nome = nomeMembro(alvo, perfis) ?? "sem nome";
  const numero = String(alvo.id ?? "").split("@")[0];
  const foto = await sock.profilePictureUrl(alvo.id, "image").catch(() => null);
  const notas = perfis[alvo.id]?.notas ?? [];
  const linhas = [
    `nome: ${nome}`,
    `número: ${numero}`,
    `admin: ${alvo.isAdmin ? "sim" : "não"}`,
    `foto: ${foto ?? "sem foto ou privada"}`
  ];

  if (notas.length) linhas.push(`notas: ${notas.slice(-5).join(" | ")}`);

  return linhas.join("\n");
}

async function ferramentaFotoGrupo({ ctx, escopo, args, sock, store, services }) {
  if (!ctx.chat.isGroup) return "isto não é um grupo";

  const temPedido = Boolean(args?.caminho) || Boolean(args?.id) || temMidia(ctx.raw) || Boolean(midiaCitada(ctx.raw));

  if (!temPedido) {
    const url = await sock.profilePictureUrl(ctx.chat.id, "image").catch(() => null);
    return url ? `foto atual: ${url}` : "o grupo não tem foto";
  }

  if (!ctx.sender?.isOwner && !ctx.sender?.isAdmin) throw new Error("só admin do grupo pode trocar a foto");
  if (!ctx.bot?.isAdmin) throw new Error("eu não sou admin deste grupo");

  let buffer;

  if (args?.caminho) {
    buffer = await fsp.readFile(resolverCaminho(escopo, args.caminho).absoluto);
  } else {
    const raw = await resolverRaw({ ctx, store, escopo, pedido: args?.id });
    if (!raw) throw new Error("não achei a imagem; manda a foto junto com o pedido");

    const resultado = await baixarMidia(raw, services.downloadMedia);
    if (!resultado.ok) throw new Error(`não consegui baixar a imagem: ${resultado.motivo}`);

    buffer = resultado.buffer;
  }

  await sock.updateProfilePicture(ctx.chat.id, buffer);

  return "foto do grupo atualizada";
}

async function ferramentaHistorico({ escopo, store, args }) {
  const achadas = await store.buscar(escopo, {
    texto: args?.busca,
    autor: args?.autor,
    limite: Math.min(30, Number(args?.limite) || 15)
  });

  if (achadas.length) return cortar(achadas.map(formatarEntrada).join("\n"));

  const total = await store.contar?.(escopo);
  const desde = await store.desde?.(escopo);

  return [
    "nada encontrado no histórico",
    total ? `(tenho ${total} mensagens, desde ${desde ?? "hoje"})` : "(não tenho nenhuma mensagem anterior: só vejo o que passa daqui pra frente)",
    "se marcar uma mensagem eu leio o conteúdo dela com info_mensagem"
  ].join(" ");
}

async function ferramentaInfoMensagem({ escopo, store, args, ctx }) {
  const pedido = String(args?.id ?? "").trim();
  if (!pedido) throw new Error("informe o id");

  const atalhos = ["atual", "minha", "última", "ultima", "ultima mensagem"];
  const entradas = await store.ler(escopo, { limite: 0 });

  let id = pedido;

  if (atalhos.includes(pedido.toLowerCase())) {
    const ultima = [...entradas].reverse().find((item) => !item.bot);
    id = pedido.toLowerCase() === "atual" || pedido.toLowerCase() === "minha" ? ctx.id : ultima?.id ?? ctx.id;
  }

  const entrada = entradas.find((item) => item.id === id || item.id.startsWith(id));
  const raw = buscarMensagem({ id, jid: ctx.chat.id });

  if (!entrada && !raw) return "mensagem não encontrada neste grupo";

  const linhas = [];

  if (entrada) {
    linhas.push(formatarEntrada(entrada));
    linhas.push(`autor: ${entrada.autor?.nome ?? entrada.autor?.numero ?? "?"} (${entrada.autor?.numero ?? "?"})`);
    if (entrada.midia) linhas.push(`mídia: ${entrada.midia.tipo} ${entrada.midia.mimetype ?? ""}`);
  } else {
    linhas.push(`mensagem ${id} ainda no cache, sem registro no histórico`);
  }

  linhas.push(raw ? "conteúdo completo disponível para download" : "conteúdo completo indisponível");

  return linhas.join("\n");
}

const TIPOS_MIDIA = [
  "imageMessage",
  "videoMessage",
  "audioMessage",
  "stickerMessage",
  "documentMessage",
  "ptvMessage"
];

const temMidia = (raw) => Boolean(raw?.message && TIPOS_MIDIA.some((tipo) => raw.message[tipo]));

const midiaCitada = (raw) => {
  const mensagem = raw?.message;
  if (!mensagem) return null;

  const info =
    mensagem.extendedTextMessage?.contextInfo ??
    mensagem.imageMessage?.contextInfo ??
    mensagem.videoMessage?.contextInfo ??
    mensagem.audioMessage?.contextInfo ??
    null;

  const citada = info?.quotedMessage;
  if (!citada) return null;

  return { message: citada, key: { id: info.stanzaId, remoteJid: raw.key?.remoteJid } };
};

const ATALHOS_ATUAIS = new Set([
  "",
  "atual",
  "minha",
  "esta",
  "essa",
  "isso",
  "aqui",
  "ultima",
  "última",
  "essa mesma"
]);

/** Resolve a mensagem-alvo de uma mídia: atual, citada ou id (com prefixo). */
async function resolverRaw({ ctx, store, escopo, pedido }) {
  const termo = String(pedido ?? "").trim().toLowerCase();

  if (ATALHOS_ATUAIS.has(termo)) {
    if (temMidia(ctx.raw)) return ctx.raw;
    return midiaCitada(ctx.raw);
  }

  const entradas = await store.ler(escopo, { limite: 0 });
  const achada = entradas.find((item) => item.id === termo || item.id.startsWith(termo));
  const id = achada?.id ?? termo;

  return buscarMensagem({ id, jid: ctx.chat.id });
}

async function ferramentaBaixarMidia({ escopo, ctx, args, services, store }) {
  const raw = await resolverRaw({ ctx, store, escopo, pedido: args?.id });
  if (!raw) return "não achei mídia nessa mensagem; marca a foto/vídeo e pede de novo";

  const resultado = await baixarMidia(raw, services.downloadMedia);
  if (!resultado.ok) return `falhou: ${resultado.motivo}`;

  const extensao = extensaoPorMimetype(resultado.mimetype);
  const nome = raw.key?.id ?? `midia-${Date.now()}`;
  const destino = args?.caminho
    ? resolverCaminho(escopo, args.caminho).absoluto
    : path.join(escopo.filesDir, `${nome}.${extensao}`);

  await fsp.mkdir(path.dirname(destino), { recursive: true });
  await fsp.writeFile(destino, resultado.buffer);

  return `salvo em ${path.relative(escopo.filesDir, destino)} (${resultado.buffer.length} bytes)`;
}

async function ferramentaLembrar({ escopo, store, ctx, args }) {
  const texto = String(args?.texto ?? "").trim();
  if (!texto) throw new Error("texto vazio");

  await store.atualizar(escopo, (estado) => {
    estado.fatos.push({
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      texto: texto.slice(0, 400),
      autor: { id: ctx.sender?.id ?? null, nome: ctx.sender?.name ?? null, numero: ctx.sender?.number ?? null },
      ts: Date.now()
    });

    if (estado.fatos.length > 120) estado.fatos.splice(0, estado.fatos.length - 120);
  });

  return "fato guardado";
}

async function ferramentaExecutar({ escopo, args, config }) {
  const codigo = String(args?.codigo ?? "").trim();

  if (!codigo) throw new Error("código vazio");
  if (codigo.length > 20000) throw new Error("código grande demais (20KB)");

  const linguagem = ["js", "bash", "python"].includes(args?.linguagem) ? args.linguagem : "js";
  const timeout = config.ai?.timeoutExecMs ?? 10000;

  if (linguagem === "bash") return executarProcesso("bash", ["-lc", codigo], escopo, timeout);
  if (linguagem === "python") return executarProcesso("python3", ["-c", codigo], escopo, timeout);

  return executarProcesso("node", ["--input-type=module", "-e", codigo], escopo, timeout);
}

async function ferramentaGrupo({ ctx, args, sock }) {
  if (!ctx.chat?.isGroup) return "isto não é um grupo";

  const acao = String(args?.acao ?? "").toLowerCase();
  const valor = args?.valor === undefined ? null : String(args.valor);

  if (!ctx.bot?.isAdmin) throw new Error("eu não sou admin deste grupo");

  switch (acao) {
    case "nome":
      if (!valor) throw new Error("informe o novo nome em valor");
      await sock.groupUpdateSubject(ctx.chat.id, valor.slice(0, 100));
      return `nome do grupo alterado para "${valor.slice(0, 100)}"`;
    case "descricao":
      await sock.groupUpdateDescription(ctx.chat.id, valor ? valor.slice(0, 500) : undefined);
      return valor ? "descrição atualizada" : "descrição removida";
    case "link": {
      const codigo = await sock.groupInviteCode(ctx.chat.id);
      return codigo ? `https://chat.whatsapp.com/${codigo}` : "não consegui pegar o link";
    }
    case "fechar":
      await sock.groupSettingUpdate(ctx.chat.id, "announcement");
      return "grupo fechado: só admins falam";
    case "abrir":
      await sock.groupSettingUpdate(ctx.chat.id, "not_announcement");
      return "grupo aberto para todos falarem";
    case "bloqueado":
      await sock.groupSettingUpdate(ctx.chat.id, "locked");
      return "edição de dados do grupo restrita a admins";
    case "liberado":
      await sock.groupSettingUpdate(ctx.chat.id, "unlocked");
      return "edição de dados do grupo liberada";
    case "adicionar":
    case "remover":
    case "promover":
    case "rebaixar": {
      const numero = String(args?.numero ?? "").replace(/\D/g, "");

      if (numero.length < 10) throw new Error("informe o número com DDI em numero");

      const mapa = { adicionar: "add", remover: "remove", promover: "promote", rebaixar: "demote" };
      const resultado = await sock.groupParticipantsUpdate(ctx.chat.id, [`${numero}@s.whatsapp.net`], mapa[acao]);
      const status = Array.isArray(resultado) ? resultado.map((item) => item.status ?? item).join(",") : "ok";

      return `${acao}: ${status}`;
    }
    default:
      return `ação desconhecida: ${acao}`;
  }
}

async function ferramentaEnviarBotoes({ ctx, args, sock }) {
  const texto = String(args?.texto ?? "").trim();
  const botoes = (Array.isArray(args?.botoes) ? args.botoes : []).slice(0, 3);

  if (!texto) throw new Error("texto vazio");
  if (!botoes.length) throw new Error("informe ao menos um botão");

  const buttons = botoes.map((botao) => ({
    name: "quick_reply",
    buttonParamsJson: JSON.stringify({
      display_text: String(botao?.texto ?? "opção").slice(0, 20),
      id: String(botao?.id ?? botao?.texto ?? "").slice(0, 200)
    })
  }));

  await relayInterativo(sock, ctx.chat.id, { text: texto, buttons });

  return "botões enviados";
}

async function ferramentaReiniciar({ config, ctx }) {
  if (!ctx.sender?.isOwner) return "só o dono reinicia o bot";

  const base = raizCodigo(config);
  const arquivos = [path.join(base, "bot.js")];

  for (const dir of CODIGO_DIRS) {
    arquivos.push(...(await percorrer(path.join(base, dir), { profundidade: 8, limite: 2000 })));
  }

  const js = arquivos.filter((arquivo) => arquivo.endsWith(".js"));

  try {
    await exec(
      process.execPath,
      ["--experimental-vm-modules", CHECADOR, ...js],
      { cwd: base, timeout: 30000, maxBuffer: 128 * 1024 }
    );
  } catch (erro) {
    const detalhe = String(erro.stdout || erro.stderr || erro.message || "").trim();

    return `não reiniciei: sintaxe quebrada\n${cortar(detalhe.split("\n").slice(0, 6).join("\n"), 600)}`;
  }

  config.reiniciarPedido = Date.now();

  return `sintaxe ok em ${js.length} arquivos; reinicio assim que eu terminar de responder`;
}

async function ferramentaEsquecer({ escopo, store, args }) {
  const indice = Number(args?.indice);
  const trecho = String(args?.trecho ?? "").toLowerCase().trim();

  const removidos = await store.atualizar(escopo, (estado) => {
    const antes = estado.fatos.length;

    if (Number.isInteger(indice) && indice > 0) {
      estado.fatos.splice(indice - 1, 1);
    } else if (trecho) {
      estado.fatos = estado.fatos.filter((fato) => !fato.texto.toLowerCase().includes(trecho));
    }

    return antes - estado.fatos.length;
  });

  return removidos ? `${removidos} fato(s) removido(s)` : "nada removido";
}

export async function executarFerramenta({ nome, args, escopo, ctx, store, estado, config, sock, services, logger }) {
  args = normalizarArgs(args);
  if (!permitido({ nome, ctx, config })) {
    return "sem permissão: esta ação é restrita a administradores do grupo";
  }

  if (args?.onde === "bot" && !ctx?.sender?.isOwner) {
    return "sem permissão: mexer no meu código é só para o dono";
  }

  const ambiente = { escopo, ctx, args, store, estado, config, sock, services };

  try {
    switch (nome) {
      case "read":
        return await ferramentaRead(ambiente);
      case "glob":
        return await ferramentaGlob(ambiente);
      case "grep":
        return await ferramentaGrep(ambiente);
      case "bash":
        return await ferramentaBash(ambiente);
      case "escrever":
        return await ferramentaEscrever(ambiente);
      case "enviar_midia":
        return await ferramentaEnviarMidia(ambiente);
      case "membros":
        return ferramentaMembros(ambiente);
      case "perfil":
        return await ferramentaPerfil(ambiente);
      case "foto_grupo":
        return await ferramentaFotoGrupo(ambiente);
      case "historico":
        return await ferramentaHistorico(ambiente);
      case "info_mensagem":
        return await ferramentaInfoMensagem(ambiente);
      case "baixar_midia":
        return await ferramentaBaixarMidia(ambiente);
      case "lembrar":
        return await ferramentaLembrar(ambiente);
      case "esquecer":
        return await ferramentaEsquecer(ambiente);
      case "reiniciar":
        return await ferramentaReiniciar(ambiente);
      case "executar":
        return await ferramentaExecutar(ambiente);
      case "grupo":
        return await ferramentaGrupo(ambiente);
      case "enviar_botoes":
        return await ferramentaEnviarBotoes(ambiente);
      default:
        if (EXECUTORAS[nome]) return await EXECUTORAS[nome](ambiente);
        return `ferramenta desconhecida: ${nome}`;
    }
  } catch (erro) {
    logger?.warn(`[harness] ferramenta ${nome} falhou:`, erro.message);
    return `erro: ${erro.message}`;
  }
}

export default executarFerramenta;
