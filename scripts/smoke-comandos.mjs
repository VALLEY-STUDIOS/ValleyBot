#!/usr/bin/env node
// Roda cada comando com um contexto falso e diz o que quebra.
// Não toca no WhatsApp: o socket é um stub que guarda o que seria enviado.

import path from "node:path";
import { pathToFileURL } from "node:url";

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const enviadas = [];

const sock = {
  user: { id: "5511999999999:1@s.whatsapp.net", lid: "100000000000000:1@lid" },
  ws: { isOpen: true },
  sendMessage: async (jid, conteudo) => {
    enviadas.push({ jid, conteudo });

    return { key: { id: `stub-${enviadas.length}` } };
  },
  profilePictureUrl: async () => "https://example.com/foto.jpg",
  groupParticipantsUpdate: async () => [{ status: "200" }],
  groupSettingUpdate: async () => {},
  groupMetadata: async () => ({
    subject: "grupo teste",
    desc: "grupo de teste",
    creation: 1600000000,
    participants: [
      { id: "5511999999999@s.whatsapp.net", admin: "admin", name: "Bot" },
      { id: "5527999999999@s.whatsapp.net", admin: null, name: "Fulano" }
    ]
  })
};

const criarCtx = ({ comando, entrada = "", grupo = true }) => {
  const [primeiro, ...resto] = String(entrada).trim().split(/\s+/).filter(Boolean);
  const temArgumento = resto.length > 0 || (primeiro && !entrada.includes(" ") && /[\d/.|,-]/.test(primeiro));
  const args = entrada ? (temArgumento ? entrada.split(/\s+/) : [entrada]) : [];
  const input = entrada;

  const ctx = {
    id: "stub",
    key: { id: "stub" },
    raw: { message: { conversation: `${comando} ${entrada}`.trim() } },
    text: `${comando} ${entrada}`.trim(),
    command: { name: comando },
    invokedAs: comando,
    prefix: "&",
    args,
    input,
    flags: {},
    parsed: {},
    chat: {
      id: "120363414931121993@g.us",
      jid: "120363414931121993@g.us",
      isGroup: grupo,
      isPrivate: !grupo,
      isNewsletter: false,
      name: "grupo teste",
      members: [
        { jid: "5511999999999@s.whatsapp.net", id: "5511999999999@s.whatsapp.net", name: "Bot", isAdmin: true },
        { jid: "5527999999999@s.whatsapp.net", id: "5527999999999@s.whatsapp.net", name: "Fulano", isAdmin: false }
      ],
      metadata: null
    },
    sender: {
      jid: "5527988887777@s.whatsapp.net",
      id: "5527988887777@s.whatsapp.net",
      number: "5527988887777",
      name: "Tester",
      isOwner: true,
      isAdmin: true,
      isSelf: false
    },
    bot: { id: "5511999999999@s.whatsapp.net", lid: "100000000000000@lid", name: "ValleyBot" },
    replyTo: null,
    actions: {
      codeblock: (titulo, codigo, rodape, linguagem) => ({
        send: async () => {
          enviadas.push({ jid: "120363414931121993@g.us", conteudo: { bloco: { titulo, codigo, rodape, linguagem } } });
        }
      })
    },
    services: { config: { botName: "ValleyBot", ia2: { dataDir: "data/ia2" } } },
    state: {},
    sock,
    group: grupo
      ? { subject: "grupo teste", desc: "grupo de teste", creation: 1600000000, participants: [{ id: "5511999999999@s.whatsapp.net", admin: "admin" }, { id: "5527999999999@s.whatsapp.net", admin: null }] }
      : null,
    reply: async (valor) => {
      enviadas.push({ jid: "120363414931121993@g.us", conteudo: { text: String(valor) } });
    },
    react: async () => {},
    sendText: async (valor) => {
      enviadas.push({ jid: "120363414931121993@g.us", conteudo: { text: String(valor) } });
    },
    sendImage: async () => {},
    sendVideo: async () => {},
    sendAudio: async () => {},
    sendDocument: async () => {},
    deleteMessage: async () => {},
    downloadMedia: async () => null,
    getGroupMetadata: async () => ({})
  };

  return ctx;
};

const arquivos = [
  ...(process.argv.includes("--rede") ? ["src/commands/utils/internet.js", "src/commands/utils/youtube.js"] : []),
  "src/commands/media/baixar.js",
  "src/commands/media/pesquisar.js",
  "src/commands/tools/nav.js",
  "src/commands/utils/texto.js",
  "src/commands/utils/numeros.js",
  "src/commands/utils/tempo.js",
  "src/commands/utils/random.js",
  "src/commands/fun/jogos.js",
  "src/commands/admin/grupo2.js",
  "src/commands/owner/sistema.js"
];

const casos = {
  maiuscula: "oi", minuscula: "OI", titulo: "oi mundo", inverter: "abc", contar: "a b c",
  repetir: "3 x", semacento: "ação", slug: "Ação Já", morse: "abc", desmorse: ".- -... -.-.",
  binario: "abc", base64: "abc", hash: "abc", cesar: "3 abc", lorem: "10",
  calc: "2+3*4", primo: "17", tabuada: "7", fatorial: "5", mdc: "12 18", mmc: "4 6",
  aleatorio: "1 10", porcentagem: "10 200", regra3: "2 4 8", romanos: "1987", raiz: "16", media: "7 8 9",
  agora: "", data: "", semana: "", timestamp: "", idade: "25/12/1990", faltam: "25/12/2026",
  fuso: "tokyo", calendario: "12/2026", contagem: "08:30", diasentre: "01/01/2026 31/12/2026",
  senha: "", uuid: "", cor: "", emoji: "", embaralhar: "a b c", frase: "", numeroaleatorio: "", apelido: "",
  dado: "20", moeda: "", roleta: "a|b", bola8: "vai chover?", ship: "ana joao", sorteio: "a|b",
  parimpar: "impar", tarot: "", bingo: "", piada: "", curiosidade: "",
  promover: "", marcar: "oi", regras: "", setregras: "regra 1", ranking: "", infogrupo: "",
  sorteiomembro: "", meustats: "", foto: "",
  latencia: "", uptime: "", memoria: "", disco: "", cpu: "", versao: "", gitlog: "", processos: "", rede: "",
  cep: "01310100", cnpj: "00000000000191", ddd: "27", feriados: "", bancos: "1", estados: "",
  municipios: "ES", ip: "", dns: "google.com", wiki: "café", dicionario: "casa", clima: "Vitória",
  cripto: "bitcoin", taxas: "",
  yt: "https://youtube.com/shorts/9qZfkNcqeC8", cronometro: "08:30", nav: "status",
  baixar: "https://example.com/video", pesquisar: "yt"
};

const resultados = [];

for (const arquivo of arquivos) {
  const modulo = await import(pathToFileURL(path.join(RAIZ, arquivo)).href);
  const comandos = modulo.default;

  for (const comando of Array.isArray(comandos) ? comandos : [comandos]) {
    const entrada = casos[comando.name] ?? "";
    const antes = enviadas.length;

    try {
      await comando.execute(criarCtx({ comando: comando.name, entrada }));
      resultados.push({ comando: comando.name, arquivo, ok: true, enviou: enviadas.length - antes, saidas: enviadas.slice(antes) });
    } catch (erro) {
      resultados.push({ comando: comando.name, arquivo, ok: false, erro: erro.message, esperado: erro.name === "UserError" });
    }
  }
}

if (process.argv.includes("--menu")) {
  const fsp = await import("node:fs/promises");
  const { CommandRegistry } = await import(pathToFileURL(path.join(RAIZ, "src/core/registry.js")).href);
  const registro = new CommandRegistry({});
  const pastas = await fsp.readdir(path.join(RAIZ, "src/commands"), { withFileTypes: true });

  for (const pasta of pastas.filter((item) => item.isDirectory())) {
    const arquivos = await fsp.readdir(path.join(RAIZ, "src/commands", pasta.name));

    for (const arquivo of arquivos.filter((item) => item.endsWith(".js"))) {
      const modulo = await import(pathToFileURL(path.join(RAIZ, "src/commands", pasta.name, arquivo)).href);

      for (const definicao of Array.isArray(modulo.default) ? modulo.default : [modulo.default]) {
        if (definicao?.name) registro.register(definicao);
      }
    }
  }

  const menuModulo = await import(pathToFileURL(path.join(RAIZ, "src/commands/core/menu.js")).href);
  const menu = Array.isArray(menuModulo.default) ? menuModulo.default[0] : menuModulo.default;

  for (const entrada of ["", "utils", "admin", "fun", "owner"]) {
    const ctx = criarCtx({ comando: "menu", entrada });
    ctx.services.registry = registro;
    ctx.services.switchboard = { list: () => [] };
    const antes = enviadas.length;

    try {
      await menu.execute(ctx);
      const saidas = enviadas.slice(antes).map((item) => JSON.stringify(item.conteudo).length);
      console.log(`menu "${entrada || "raiz"}": ${saidas.length} envio(s), tamanhos ${saidas.join(", ")}`);
    } catch (erro) {
      console.log(`menu "${entrada}": FALHOU — ${erro.message}`);
    }
  }
}

const falhas = resultados.filter((item) => !item.ok && !item.esperado);
const esperadas = resultados.filter((item) => !item.ok && item.esperado);

const ver = process.argv.find((item) => item.startsWith("--ver="))?.slice(6);

if (ver) {
  const alvo = resultados.find((item) => item.comando === ver);

  for (const saida of alvo?.saidas ?? []) {
    const conteudo = saida.conteudo ?? {};
    const texto = conteudo.text ?? conteudo.bloco?.codigo ?? JSON.stringify(conteudo);

    console.log(`--- ${ver} (${texto.length} chars) ---\n${texto.slice(0, 2500)}\n`);
  }
}

for (const item of falhas) console.log(`❌ ${item.comando.padEnd(16)} ${item.arquivo} → ${item.erro}`);
for (const item of esperadas) console.log(`⚠️  ${item.comando.padEnd(16)} recusou (UserError): ${item.erro}`);

console.log(`\n${resultados.filter((item) => item.ok).length} ok · ${esperadas.length} recusas esperadas · ${falhas.length} falhas · ${resultados.length} comandos testados`);
process.exit(falhas.length ? 1 : 0);
