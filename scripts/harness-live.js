// scripts/harness-live.js
// Smoke real contra o provedor configurado, em diretório temporário:
//   1. pergunta direta com ferramentas
//   2. conversa simulada do grupo + compactação + pergunta que depende da memória

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import loadEnv from "../src/core/env.js";
import parseMessage from "../src/core/messageParser.js";
import loadConfig from "../src/core/config.js";
import { estimarFerramentas, estimarMensagens, ORCAMENTO_PROMPT } from "../src/services/ai/llm.js";
import { compactar } from "../src/services/ai/harness/compact.js";
import { Harness } from "../src/services/ai/harness/index.js";

loadEnv();

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "harness-live-"));
const base = loadConfig();
const config = { ...base, root: raiz, ai: { ...base.ai, dataDir: path.join(raiz, "grupos"), maxPassos: 4 } };
const logger = {
  info: (...args) => console.log("[info]", ...args),
  warn: (...args) => console.log("[warn]", ...args),
  error: (...args) => console.log("[erro]", ...args),
  debug: () => {}
};

const GRUPO = "120363000000000777@g.us";
let enviados = 0;
const respostas = [];

const sock = {
  async sendMessage(jid, payload) {
    enviados += 1;
    if (payload.text) {
      respostas.push(payload.text);
      console.log(`\n🤖 ${payload.text}`);
    }
    return { key: { id: `LIVE${enviados}`, remoteJid: jid } };
  },
  async profilePictureUrl() {
    return "https://exemplo/foto.jpg";
  },
  async updateProfilePicture() {}
};

const membros = [
  { id: "5511999998888@s.whatsapp.net", nome: "Dono", admin: 2, dono: true },
  { id: "5511977776666@s.whatsapp.net", nome: "Ana", admin: 0 },
  { id: "5511955554444@s.whatsapp.net", nome: "Bruno", admin: 0 }
];

const criarCtx = ({ id, texto, autor = membros[0], input = texto }) => {
  const raw = {
    key: { id, remoteJid: GRUPO, participant: autor.id },
    message: { conversation: texto },
    pushName: autor.nome,
    messageTimestamp: Math.floor(Date.now() / 1000)
  };

  return {
    id,
    raw,
    parsed: parseMessage(raw),
    input,
    chat: {
      id: GRUPO,
      jid: GRUPO,
      isGroup: true,
      name: "Grupo de Teste",
      members: membros.map((membro) => ({
        id: membro.id,
        numero: membro.id.split("@")[0],
        isAdmin: membro.admin
      }))
    },
    sender: {
      id: autor.id,
      numero: autor.id.split("@")[0],
      number: autor.id.split("@")[0],
      name: autor.nome,
      isAdmin: autor.admin ?? 0,
      isOwner: Boolean(autor.dono)
    },
    bot: { id: "5511900000000@s.whatsapp.net", numero: "5511900000000", name: base.botName, isAdmin: true },
    services: { downloadMedia: async () => ({ status: false }) },
    sock,
    replyTo: null
  };
};

const harness = new Harness({ config, logger });
const medicoes = [];
const original = harness.llm.conversar.bind(harness.llm);

harness.llm.conversar = async (pedido) => {
  medicoes.push({
    tokens: estimarMensagens(pedido.mensagens) + estimarFerramentas(pedido.ferramentas ?? []) + (pedido.maxTokens ?? 0),
    ferramentas: (pedido.ferramentas ?? []).length
  });

  return original(pedido);
};

const estourou = () => medicoes.some((medicao) => medicao.tokens > ORCAMENTO_PROMPT);

console.log("── fase 1: pergunta direta ──");
const fase1 = await harness.handle(
  criarCtx({ id: "F1", texto: "!ia quem somos nós aqui no grupo?", input: "quem somos nós aqui no grupo?" })
);
console.log(`ok=${fase1.ok} passos=${fase1.passos} tokens=${fase1.uso}`);

console.log("\n── fase 2: conversa do grupo + compactação ──");
const conversa = [
  ["Ana", "gente, sábado vai ter churrasco na casa do Bruno"],
  ["Bruno", "isso, começa umas 15h e é melhor levar cadeira"],
  ["Dono", "eu levo o carvão e o gelo"],
  ["Ana", "o pagode fica por minha conta, levo a caixa de som"],
  ["Bruno", "ah, e a piscina vai estar liberada"],
  ["Ana", "então lembrem de levar toalha"],
  ["Dono", "fechado, sábado 15h então"],
  ["Bruno", "quem puder chegar antes me ajuda com a churrasqueira"]
];

for (const [indice, [nome, texto]] of conversa.entries()) {
  const autor = membros.find((membro) => membro.nome === nome);
  const ctxMensagem = criarCtx({ id: `C${indice}`, texto, autor });

  await harness.observar(ctxMensagem.raw, ctxMensagem);
}

const escopo = harness.escopoDe(criarCtx({ id: "X", texto: "x" }));
const estado = await harness.store.estado(escopo);
const entradas = await harness.store.ler(escopo, { desde: estado.resumidoAte, limite: 400 });

console.log(`histórico: ${entradas.length} mensagens de ${new Set(entradas.map((item) => item.autor.nome)).size} autores`);

const compactado = await compactar({
  escopo,
  store: harness.store,
  estado,
  entradas,
  llm: harness.llm,
  logger,
  ferramentas: [],
  fixo: 0,
  maxTokens: 400,
  limite: 120
});

console.log(`\nresumo gerado (${compactado.resumo.length} chars):\n${compactado.resumo}`);
console.log(`entradas mantidas verbatim: ${compactado.entradas.length} de ${entradas.length}`);

const fase2 = await harness.handle(
  criarCtx({ id: "F2", texto: "!ia quem vai levar o quê no churrasco?", input: "quem vai levar o quê no churrasco?" })
);

const resposta2 = respostas.join("\n");
const lembra = /carv|pagode|caixa de som|toalha|cadeira|gelo/i.test(resposta2 + compactado.resumo);

console.log("\n── resultado ──");
console.log("fase1 ok:", fase1.ok, "| fase2 ok:", fase2.ok);
console.log("memória preservada:", lembra ? "sim" : "NÃO");
console.log("requisições:", medicoes.length, "| estourou 20k:", estourou() ? "SIM" : "não");

for (const [indice, medicao] of medicoes.entries()) {
  console.log(`  #${indice + 1}: ~${medicao.tokens} tokens · ${medicao.ferramentas} ferramentas`);
}

harness.fechar();
fs.rmSync(raiz, { recursive: true, force: true });

process.exit(fase1.ok && fase2.ok && lembra && !estourou() ? 0 : 1);
