// scripts/harness-test.js
// Testes da harness conversacional: orçamento de tokens, compactação,
// isolamento por escopo, ferramentas e loop com modelo simulado.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import parseMessage from "../src/core/messageParser.js";
import {
  criarCliente,
  estimarFerramentas,
  estimarMensagens,
  estimarTokens,
  ORCAMENTO_PROMPT
} from "../src/services/ai/llm.js";
import { compactar, estimarEntradas, precisaCompactar } from "../src/services/ai/harness/compact.js";
import { Harness } from "../src/services/ai/harness/index.js";
import { Progresso } from "../src/services/ai/harness/progresso.js";
import { resolverCaminho, criarEscopo } from "../src/services/ai/harness/scope.js";
import { Store } from "../src/services/ai/harness/store.js";
import { executarFerramenta, FERRAMENTAS } from "../src/services/ai/harness/tools.js";
import ia2 from "../src/commands/ai/ia2.js";
import { PonteIa2 } from "../src/services/ia2Ponte.js";

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "harness-"));
const baseDir = path.join(raiz, "grupos");

const config = {
  root: raiz,
  botName: "TesteBot",
  timezone: "America/Sao_Paulo",
  ai: {
    enabled: true,
    maxTokens: 1200,
    maxPassos: 4,
    janelaMensagens: 400,
    dataDir: baseDir,
    fsPermissao: "admin",
    ferramentas: true,
    timeoutBashMs: 4000,
    bashPermitido: ["ls", "cat", "head", "tail", "wc", "grep", "find", "date", "stat"],
    reiniciar: false
  }
};

const logger = { info() {}, warn() {}, error() {}, debug() {} };

let falhas = 0;

const teste = async (nome, fn) => {
  try {
    await fn();
    console.log(`✓ ${nome}`);
  } catch (erro) {
    falhas += 1;
    console.log(`✗ ${nome}: ${erro.message}`);
  }
};

const criarSock = () => {
  let contador = 0;
  const enviados = [];
  const chamadas = [];

  return {
    enviados,
    chamadas,
    async sendMessage(jid, payload) {
      contador += 1;
      const id = `BOTMSG${contador}`;
      enviados.push({ id, jid, payload });
      return { key: { id, remoteJid: jid } };
    },
    async relayMessage(jid, payload) {
      chamadas.push({ metodo: "relayMessage", jid, payload });
      return `RELAY${chamadas.length}`;
    },
    async profilePictureUrl() {
      return "https://exemplo/foto.jpg";
    },
    async updateProfilePicture(jid, conteudo) {
      chamadas.push({ metodo: "updateProfilePicture", jid, buffer: Buffer.isBuffer(conteudo), bytes: conteudo?.length });
    },
    async groupUpdateSubject(jid, nome) {
      chamadas.push({ metodo: "groupUpdateSubject", jid, nome });
    },
    async groupUpdateDescription(jid, descricao) {
      chamadas.push({ metodo: "groupUpdateDescription", jid, descricao });
    },
    async groupSettingUpdate(jid, ajuste) {
      chamadas.push({ metodo: "groupSettingUpdate", jid, ajuste });
    },
    async groupInviteCode() {
      return "CODIGO123";
    }
  };
};

const criarCtx = ({ jid = "120363000000000001@g.us", texto = "!ia oi", input = "oi", admin = true, owner = false } = {}) => {
  const raw = {
    key: { id: `MSG-${Math.random().toString(36).slice(2, 8)}`, remoteJid: jid, participant: "5511999998888@s.whatsapp.net" },
    message: { conversation: texto },
    pushName: "Dono",
    messageTimestamp: Math.floor(Date.now() / 1000)
  };

  return {
    id: raw.key.id,
    raw,
    parsed: parseMessage(raw),
    input,
    text: texto,
    replyTo: null,
    chat: {
      id: jid,
      jid,
      isGroup: jid.endsWith("@g.us"),
      name: "Grupo de Teste",
      members: [
        { id: "5511999998888@s.whatsapp.net", numero: "5511999998888", isAdmin: 2 },
        { id: "5511977776666@s.whatsapp.net", numero: "5511977776666", isAdmin: 0 }
      ]
    },
    sender: {
      id: "5511999998888@s.whatsapp.net",
      numero: "5511999998888",
      number: "5511999998888",
      name: "Dono",
      isAdmin: admin ? 2 : 0,
      isOwner: owner
    },
    bot: { id: "5511900000000@s.whatsapp.net", numero: "5511900000000", name: "TesteBot", isAdmin: true },
    services: { downloadMedia: async () => ({ status: false, reason: "sem mídia" }) },
    sock: criarSock()
  };
};

const fakeLlm = (roteiro = []) => {
  const chamadas = [];

  return {
    chamadas,
    async conversar({ mensagens, ferramentas = [], maxTokens }) {
      chamadas.push({
        mensagens,
        ferramentas,
        maxTokens,
        estimado: estimarMensagens(mensagens) + estimarFerramentas(ferramentas) + maxTokens
      });

      const proxima = roteiro.shift();
      const resposta = typeof proxima === "function" ? proxima({ mensagens }) : proxima;

      return resposta ?? { mensagem: { role: "assistant", content: "resposta padrão" }, uso: { total_tokens: 10 } };
    }
  };
};

const entrada = (seq, texto, autor = "5511999998888", nome = "Dono") => ({
  seq,
  id: `H${seq}`,
  ts: Date.now() - (1000 - seq) * 60000,
  autor: { id: `${autor}@s.whatsapp.net`, numero: autor, nome },
  texto,
  tipo: "conversation",
  midia: null,
  citacao: null,
  bot: false
});

console.log("── orçamento de tokens ──");

await teste("estimativa cresce com o texto", () => {
  assert.ok(estimarTokens("a".repeat(3300)) > estimarTokens("a".repeat(330)));
  assert.ok(estimarTokens("") > 0);
});

await teste("ferramentas cabem no orçamento", () => {
  const custo = estimarFerramentas(FERRAMENTAS);
  assert.ok(custo > 0 && custo < 4000, `custo inesperado: ${custo}`);
});

await teste("precisaCompactar detecta excesso", () => {
  const mensagens = [{ role: "user", content: "x".repeat(60000) }];
  assert.equal(precisaCompactar({ mensagens, ferramentas: [], maxTokens: 1200, limite: ORCAMENTO_PROMPT }), true);
  assert.equal(
    precisaCompactar({ mensagens: [{ role: "user", content: "oi" }], ferramentas: [], maxTokens: 1200, limite: ORCAMENTO_PROMPT }),
    false
  );
});

console.log("\n── isolamento por escopo ──");

await teste("escopos diferentes usam diretórios diferentes", () => {
  const a = criarEscopo({ jid: "111@g.us", baseDir });
  const b = criarEscopo({ jid: "222@g.us", baseDir });
  assert.notEqual(a.dir, b.dir);
  assert.ok(a.filesDir.startsWith(baseDir));
});

await teste("caminho com .. é rejeitado", () => {
  const escopo = criarEscopo({ jid: "333@g.us", baseDir });
  assert.throws(() => resolverCaminho(escopo, "../fora.txt"), /fora do workspace/);
  assert.throws(() => resolverCaminho(escopo, "/etc/passwd"), /relativos/);
  assert.throws(() => resolverCaminho(escopo, "~/.ssh/id_rsa"), /home/);
});

await teste("arquivo criado em um grupo não é visível no outro", async () => {
  const a = criarEscopo({ jid: "444@g.us", baseDir });
  const b = criarEscopo({ jid: "555@g.us", baseDir });

  fs.writeFileSync(path.join(a.filesDir, "segredo.txt"), "do grupo A");

  const resultado = await executarFerramenta({
    nome: "read",
    args: { caminho: "segredo.txt" },
    escopo: b,
    ctx: criarCtx(),
    store: new Store({ logger }),
    estado: { perfis: {}, fatos: [] },
    config,
    sock: criarSock(),
    services: {},
    logger
  });

  assert.match(resultado, /erro/i);
});

console.log("\n── store e memória ──");

await teste("registrar, ler e buscar", async () => {
  const escopo = criarEscopo({ jid: "666@g.us", baseDir });
  const store = new Store({ logger });

  await store.registrar(escopo, entrada(0, "bom dia"));
  await store.registrar(escopo, entrada(0, "vamos jogar amanhã", "5511977776666", "Ana"));

  const lidas = await store.ler(escopo, { limite: 10 });
  assert.equal(lidas.length, 2);
  assert.equal(lidas[1].seq, 2);

  const achadas = await store.buscar(escopo, { texto: "jogar" });
  assert.equal(achadas.length, 1);
  assert.equal(achadas[0].autor.nome, "Ana");
});

console.log("\n── compactação ──");

await teste("compacta incrementalmente e mantém a cauda", async () => {
  const escopo = criarEscopo({ jid: "777@g.us", baseDir });
  const store = new Store({ logger });
  const estado = await store.estado(escopo);

  const entradas = Array.from({ length: 120 }, (_, indice) =>
    entrada(0, `mensagem ${indice} ` + "detalhe ".repeat(160))
  );

  for (const item of entradas) await store.registrar(escopo, item);

  const llm = fakeLlm([
    () => ({ mensagem: { role: "assistant", content: "resumo inicial do grupo" }, uso: { total_tokens: 20 } }),
    () => ({ mensagem: { role: "assistant", content: "resumo atualizado do grupo" }, uso: { total_tokens: 20 } })
  ]);

  const janela = await store.ler(escopo, { limite: 0 });
  const resultado = await compactar({
    escopo,
    store,
    estado,
    entradas: janela,
    llm,
    logger,
    ferramentas: [],
    fixo: 500,
    maxTokens: 1200,
    limite: ORCAMENTO_PROMPT
  });

  assert.ok(resultado.entradas.length < janela.length, "nada foi resumido");
  assert.ok(estado.resumidoAte > 0, "resumidoAte não avançou");
  assert.match(estado.resumo, /resumo/);
  assert.equal(estado.compactacoes, 1);
  assert.ok(estimarEntradas(resultado.entradas) < estimarEntradas(janela));

  for (const chamada of llm.chamadas) {
    assert.ok(chamada.estimado <= ORCAMENTO_PROMPT, `compactação estourou: ${chamada.estimado}`);
  }
});

console.log("\n── ferramentas ──");

const ambiente = (escopo) => ({
  escopo,
  ctx: criarCtx(),
  store: new Store({ logger }),
  estado: { perfis: {}, fatos: [] },
  config,
  sock: criarSock(),
  services: {},
  logger
});

await teste("bash aceita comando permitido", async () => {
  const escopo = criarEscopo({ jid: "888@g.us", baseDir });
  fs.writeFileSync(path.join(escopo.filesDir, "nota.txt"), "linha um\nlinha dois");

  const saida = await executarFerramenta({ nome: "bash", args: { comando: "ls -la" }, ...ambiente(escopo) });
  assert.match(saida, /nota\.txt/);
});

await teste("bash recusa comandos perigosos", async () => {
  const escopo = criarEscopo({ jid: "889@g.us", baseDir });
  const amb = ambiente(escopo);

  for (const comando of ["rm -rf /", "ls; rm -rf /", "cat /etc/passwd", "curl http://x", "ls | wc -l"]) {
    const saida = await executarFerramenta({ nome: "bash", args: { comando }, ...amb });
    assert.match(saida, /erro/i, `aceitou: ${comando}`);
  }
});

await teste("escrever + read + glob", async () => {
  const escopo = criarEscopo({ jid: "890@g.us", baseDir });
  const amb = ambiente(escopo);

  await executarFerramenta({ nome: "escrever", args: { caminho: "notas/dia.txt", conteudo: "oi grupo" }, ...amb });

  const lido = await executarFerramenta({ nome: "read", args: { caminho: "notas/dia.txt" }, ...amb });
  assert.equal(lido.trim(), "oi grupo");

  const lista = await executarFerramenta({ nome: "glob", args: { padrao: "**/*.txt" }, ...amb });
  assert.match(lista, /notas\/dia\.txt/);
});

await teste("membro sem permissão não usa filesystem", async () => {
  const escopo = criarEscopo({ jid: "891@g.us", baseDir });
  const ctx = criarCtx({ admin: false });

  const saida = await executarFerramenta({
    nome: "bash",
    args: { comando: "ls" },
    ...ambiente(escopo),
    ctx
  });

  assert.match(saida, /sem permissão/i);
});

await teste("lembrar e esquecer fatos", async () => {
  const escopo = criarEscopo({ jid: "892@g.us", baseDir });
  const store = new Store({ logger });
  const estado = await store.estado(escopo);
  const amb = { ...ambiente(escopo), store, estado };

  await executarFerramenta({ nome: "lembrar", args: { texto: "o grupo joga às sextas" }, ...amb });
  assert.equal(estado.fatos.length, 1);

  const removido = await executarFerramenta({ nome: "esquecer", args: { trecho: "sextas" }, ...amb });
  assert.match(removido, /1 fato/);
  assert.equal(estado.fatos.length, 0);
});

await teste("dono executa código js", async () => {
  const escopo = criarEscopo({ jid: "893@g.us", baseDir });
  const ctx = criarCtx({ owner: true });

  const saida = await executarFerramenta({
    nome: "executar",
    args: { codigo: "console.log(2 + 2)" },
    ...ambiente(escopo),
    ctx
  });

  assert.match(saida, /4/);
});

await teste("admin comum não executa código", async () => {
  const escopo = criarEscopo({ jid: "894@g.us", baseDir });
  const ctx = criarCtx({ admin: true, owner: false });

  const saida = await executarFerramenta({
    nome: "executar",
    args: { codigo: "console.log(1)" },
    ...ambiente(escopo),
    ctx
  });

  assert.match(saida, /sem permissão/i);
});

await teste("dono usa shell completo no bash", async () => {
  const escopo = criarEscopo({ jid: "895@g.us", baseDir });
  const ctx = criarCtx({ owner: true });

  const saida = await executarFerramenta({
    nome: "bash",
    args: { comando: "echo oi && echo tchau" },
    ...ambiente(escopo),
    ctx
  });

  assert.match(saida, /oi[\s\S]*tchau/);
});

await teste("grupo troca nome quando o bot é admin", async () => {
  const escopo = criarEscopo({ jid: "896@g.us", baseDir });
  const ctx = criarCtx({ admin: true });
  const sock = criarSock();

  const saida = await executarFerramenta({
    nome: "grupo",
    args: { acao: "nome", valor: "teste 123" },
    ...ambiente(escopo),
    ctx,
    sock
  });

  assert.match(saida, /teste 123/);
  assert.equal(sock.chamadas[0].metodo, "groupUpdateSubject");
});

await teste("membro comum não administra o grupo", async () => {
  const escopo = criarEscopo({ jid: "897@g.us", baseDir });
  const ctx = criarCtx({ admin: false });

  const saida = await executarFerramenta({
    nome: "grupo",
    args: { acao: "nome", valor: "x" },
    ...ambiente(escopo),
    ctx
  });

  assert.match(saida, /sem permissão/i);
});

await teste("envia botões interativos", async () => {
  const escopo = criarEscopo({ jid: "898@g.us", baseDir });
  const ctx = criarCtx();
  const sock = criarSock();

  const saida = await executarFerramenta({
    nome: "enviar_botoes",
    args: { texto: "escolhe", botoes: [{ texto: "menu", id: "!menu" }, { texto: "status", id: "!ia status" }] },
    ...ambiente(escopo),
    ctx,
    sock
  });

  assert.match(saida, /botões/i);
  assert.equal(sock.chamadas[0].metodo, "relayMessage");
  assert.equal(sock.chamadas[0].payload.interactiveMessage.nativeFlowMessage.buttons.length, 2);
});

await teste("info_mensagem aceita 'atual'", async () => {
  const escopo = criarEscopo({ jid: "899@g.us", baseDir });
  const store = new Store({ logger });
  const ctx = criarCtx();

  await store.registrar(escopo, { ...entrada(0, "oi"), id: ctx.id });

  const saida = await executarFerramenta({
    nome: "info_mensagem",
    args: { id: "atual" },
    ...ambiente(escopo),
    ctx,
    store
  });

  assert.match(saida, /oi/);
});

await teste("baixa a mídia da mensagem atual", async () => {
  const escopo = criarEscopo({ jid: "901@g.us", baseDir });
  const ctx = criarCtx();
  ctx.raw.message = { imageMessage: { mimetype: "image/jpeg", fileLength: 12 } };

  const saida = await executarFerramenta({
    nome: "baixar_midia",
    args: {},
    ...ambiente(escopo),
    ctx,
    services: { downloadMedia: async () => ({ status: true, buffer: Buffer.from("fake-jpeg"), mimetype: "image/jpeg" }) }
  });

  assert.match(saida, /salvo em/);
  assert.ok(fs.existsSync(path.join(escopo.filesDir, `${ctx.id}.jpg`)));
});

await teste("troca a foto do grupo com a imagem atual", async () => {
  const escopo = criarEscopo({ jid: "902@g.us", baseDir });
  const ctx = criarCtx();
  const sock = criarSock();
  ctx.raw.message = { imageMessage: { mimetype: "image/jpeg", fileLength: 12 } };

  const saida = await executarFerramenta({
    nome: "foto_grupo",
    args: {},
    ...ambiente(escopo),
    ctx,
    sock,
    services: { downloadMedia: async () => ({ status: true, buffer: Buffer.from("fake-jpeg"), mimetype: "image/jpeg" }) }
  });

  assert.match(saida, /atualizada/);
  assert.equal(sock.chamadas[0].metodo, "updateProfilePicture");
  assert.equal(sock.chamadas[0].buffer, true);
});

await teste("progresso edita a mensagem e vira a resposta final", async () => {
  const enviados = [];
  const sock = {
    async sendMessage(jid, payload) {
      if (payload.edit) {
        enviados.push({ edicao: true, texto: payload.text });
        return { key: payload.edit };
      }

      enviados.push({ edicao: false, texto: payload.text });
      return { key: { id: "PROG1", remoteJid: jid } };
    }
  };

  const progresso = new Progresso({ sock, jid: "1@g.us", intervalo: 0 });
  await progresso.iniciar();

  progresso.etapa("⚙️ executar", "codigo=print(2)");
  progresso.anexar("↳ 2");
  progresso.raciocinio("preciso rodar o código antes de responder ao dono com o resultado");
  await new Promise((resolve) => setTimeout(resolve, 30));

  const final = await progresso.finalizar("O resultado é *2*.");

  assert.equal(final.key.id, "PROG1");
  assert.equal(enviados.at(-1).texto, "O resultado é *2*.");
  assert.ok(enviados.some((item) => item.edicao && /executar/.test(item.texto)));
  assert.ok(enviados.some((item) => item.edicao && /2s|⏳/.test(item.texto)));
});

await teste("cliente monta a cadeia de modelos sem repetir", async () => {
  const cliente = criarCliente({
    apiKey: "x",
    baseURL: "http://127.0.0.1:1/v1",
    model: "a",
    modelos: ["b", "a", null]
  });

  assert.deepEqual(cliente.modelos, ["a", "b"]);
  assert.equal(cliente.model, "a");
});


await teste("caminho absoluto dentro do workspace é aceito", async () => {
  const escopo = criarEscopo({ jid: "900@g.us", baseDir });
  const dentro = path.join(escopo.filesDir, "nota.txt");

  assert.equal(resolverCaminho(escopo, dentro).relativo, "nota.txt");
  assert.throws(() => resolverCaminho(escopo, "/etc/passwd"));
  assert.throws(() => resolverCaminho(escopo, "~/segredo"));
});

await teste("progresso com atraso não envia nada se a resposta é rápida", async () => {
  const enviados = [];
  const sock = {
    async sendMessage(jid, payload) {
      enviados.push(payload);
      return { key: { id: "P2", remoteJid: jid } };
    }
  };

  const progresso = new Progresso({ sock, jid: "1@g.us", atraso: 400 });
  progresso.iniciar();

  const final = await progresso.finalizar("direto ao ponto");

  assert.equal(final.editada, false);
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].text, "direto ao ponto");
  assert.equal(enviados[0].edit, undefined);
});

await teste("enquete publica votação com as opções", async () => {
  const escopo = criarEscopo({ jid: "901@g.us", baseDir });
  const sock = criarSock();

  const saida = await executarFerramenta({
    nome: "enquete",
    args: { pergunta: "Sábado ou domingo?", opcoes: ["Sábado", "Domingo"] },
    ...ambiente(escopo),
    ctx: criarCtx(),
    sock
  });

  assert.match(saida, /enquete/i);
  assert.equal(sock.enviados[0].payload.poll.values.length, 2);
  assert.equal(sock.enviados[0].payload.poll.selectableCount, 1);
});

await teste("reagir usa o id da mensagem atual", async () => {
  const escopo = criarEscopo({ jid: "902@g.us", baseDir });
  const ctx = criarCtx();
  const sock = criarSock();

  const saida = await executarFerramenta({
    nome: "reagir",
    args: { emoji: "🔥" },
    ...ambiente(escopo),
    ctx,
    sock
  });

  assert.match(saida, /🔥/);
  assert.equal(sock.enviados[0].payload.react.key.id, ctx.raw.key.id);
});

await teste("apagar exige admin", async () => {
  const escopo = criarEscopo({ jid: "903@g.us", baseDir });
  const ctx = criarCtx({ admin: false });

  const saida = await executarFerramenta({
    nome: "apagar",
    args: { id: "ALHEIA" },
    ...ambiente(escopo),
    ctx,
    sock: criarSock()
  });

  assert.match(saida, /sem permissão/);
});

await teste("ler_link extrai o texto da página", async () => {
  const http = await import("node:http");
  const servidor = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end("<html><head><title>Teste</title><style>x{}</style></head><body><h1>Oi</h1><script>alert(1)</script><p>corpo do texto</p></body></html>");
  });

  await new Promise((resolve) => servidor.listen(0, "127.0.0.1", resolve));
  const porta = servidor.address().port;

  try {
    const saida = await executarFerramenta({
      nome: "ler_link",
      args: { url: `http://127.0.0.1:${porta}/` },
      ...ambiente(criarEscopo({ jid: "904@g.us", baseDir }))
    });

    assert.match(saida, /corpo do texto/);
    assert.doesNotMatch(saida, /alert\(1\)/);
  } finally {
    servidor.close();
  }
});

await teste("lembrete cria, lista e cancela", async () => {
  const escopo = criarEscopo({ jid: "905@g.us", baseDir });
  const store = new Store({ logger });
  const ctx = criarCtx();

  const criado = await executarFerramenta({
    nome: "lembrete",
    args: { minutos: 30, texto: "tirar a carne" },
    ...ambiente(escopo),
    ctx,
    store
  });

  const id = (criado.match(/lembrete (\w+)/) ?? [])[1];
  assert.ok(id, criado);

  const lista = await executarFerramenta({
    nome: "lembrete",
    args: { acao: "listar" },
    ...ambiente(escopo),
    ctx,
    store
  });
  assert.match(lista, /tirar a carne/);

  const cancelado = await executarFerramenta({
    nome: "lembrete",
    args: { acao: "cancelar", id },
    ...ambiente(escopo),
    ctx,
    store
  });
  assert.match(cancelado, /cancelado/);
});

await teste("lembrete vencido é entregue e marcado como enviado", async () => {
  const jid = "906@g.us";
  const harness = new Harness({ config, logger, llm: fakeLlm([]) });
  const ctx = criarCtx({ jid });
  const escopo = harness.escopoDe(ctx);

  await harness.store.atualizar(escopo, (estado) => {
    estado.lembretes = [
      { id: "L1", quando: Date.now() + 80, texto: "beber água", autor: { nome: "Dono" }, enviado: false }
    ];
  });

  await harness.handle(ctx);
  await new Promise((resolve) => setTimeout(resolve, 300));

  assert.ok(ctx.sock.enviados.some((item) => /beber água/.test(item.payload.text ?? "")));

  const estado = await harness.store.estado(escopo);
  assert.equal(estado.lembretes[0].enviado, true);

  harness.fechar();
});

await teste("grupo adiciona membro pelo número", async () => {
  const escopo = criarEscopo({ jid: "907@g.us", baseDir });
  const sock = criarSock();
  const chamadas = [];

  sock.groupParticipantsUpdate = async (jid, alvos, acao) => {
    chamadas.push({ jid, alvos, acao });
    return [{ status: "200" }];
  };

  const saida = await executarFerramenta({
    nome: "grupo",
    args: { acao: "adicionar", numero: "5511988887777" },
    ...ambiente(escopo),
    ctx: criarCtx(),
    sock
  });

  assert.match(saida, /adicionar: 200/);
  assert.equal(chamadas[0].alvos[0], "5511988887777@s.whatsapp.net");
  assert.equal(chamadas[0].acao, "add");
});

await teste("argumentos com nome do provedor são traduzidos", async () => {
  const escopo = criarEscopo({ jid: "913@g.us", baseDir });
  const ctx = criarCtx({ owner: true });

  const saida = await executarFerramenta({
    nome: "bash",
    args: { command: "ls" },
    ...ambiente(escopo),
    ctx
  });

  assert.doesNotMatch(saida, /comando vazio/);

  const escrito = await executarFerramenta({
    nome: "escrever",
    args: { path: "alias.txt", content: "veio do provedor" },
    ...ambiente(escopo),
    ctx
  });

  assert.match(escrito, /alias\.txt/);
  assert.equal(fs.readFileSync(path.join(escopo.filesDir, "alias.txt"), "utf8"), "veio do provedor");
});

await teste("dono lê e edita o código do bot com onde=bot", async () => {
  fs.mkdirSync(path.join(raiz, "src", "commands"), { recursive: true });
  fs.writeFileSync(path.join(raiz, "src", "commands", "menu.js"), "export const menu = 1;\n");
  fs.writeFileSync(path.join(raiz, "bot.js"), "console.log('ok');\n");

  const escopo = criarEscopo({ jid: "910@g.us", baseDir });
  const ctx = criarCtx({ owner: true });

  const leitura = await executarFerramenta({
    nome: "read",
    args: { onde: "bot", caminho: "src/commands/menu.js" },
    ...ambiente(escopo),
    ctx
  });

  assert.match(leitura, /export const menu = 1/);

  const escrita = await executarFerramenta({
    nome: "escrever",
    args: { onde: "bot", caminho: "src/commands/menu.js", conteudo: "export const menu = 2;\n" },
    ...ambiente(escopo),
    ctx
  });

  assert.match(escrita, /gravado/);
  assert.equal(fs.readFileSync(path.join(raiz, "src", "commands", "menu.js"), "utf8"), "export const menu = 2;\n");
});

await teste("onde=bot é só do dono e não sai do código", async () => {
  const escopo = criarEscopo({ jid: "911@g.us", baseDir });

  const semPermissao = await executarFerramenta({
    nome: "escrever",
    args: { onde: "bot", caminho: "src/x.js", conteudo: "x" },
    ...ambiente(escopo),
    ctx: criarCtx({ admin: true })
  });

  assert.match(semPermissao, /sem permissão/);

  const foraDoCodigo = await executarFerramenta({
    nome: "escrever",
    args: { onde: "bot", caminho: "data/session/creds.json", conteudo: "x" },
    ...ambiente(escopo),
    ctx: criarCtx({ owner: true })
  });

  assert.match(foraDoCodigo, /só mexo em/);
});

await teste("reiniciar confere a sintaxe antes de sair", async () => {
  const escopo = criarEscopo({ jid: "912@g.us", baseDir });
  const configTeste = { ...config, reiniciarPedido: 0 };

  const ok = await executarFerramenta({
    nome: "reiniciar",
    args: {},
    ...ambiente(escopo),
    config: configTeste,
    ctx: criarCtx({ owner: true })
  });

  assert.match(ok, /sintaxe ok/);
  assert.ok(configTeste.reiniciarPedido > 0);

  fs.writeFileSync(path.join(raiz, "src", "quebrado.js"), "export const = ;\n");

  const quebrado = await executarFerramenta({
    nome: "reiniciar",
    args: {},
    ...ambiente(escopo),
    config: { ...config, reiniciarPedido: 0 },
    ctx: criarCtx({ owner: true })
  });

  assert.match(quebrado, /sintaxe quebrada/);
  assert.match(quebrado, /quebrado\.js/);
  fs.unlinkSync(path.join(raiz, "src", "quebrado.js"));
});

await teste("ferramenta que falha sempre não é repetida à toa", async () => {
  const chamada = {
    id: "call-1",
    type: "function",
    function: { name: "bash", arguments: JSON.stringify({ comando: "" }) }
  };

  const llm = fakeLlm([
    { mensagem: { role: "assistant", content: null, tool_calls: [chamada] }, uso: { total_tokens: 5 } },
    { mensagem: { role: "assistant", content: null, tool_calls: [{ ...chamada, id: "call-2" }] }, uso: { total_tokens: 5 } },
    { mensagem: { role: "assistant", content: null, tool_calls: [{ ...chamada, id: "call-3" }] }, uso: { total_tokens: 5 } },
    { mensagem: { role: "assistant", content: "não deu, comando vazio" }, uso: { total_tokens: 5 } }
  ]);

  const harness = new Harness({ config, logger, llm });
  const resultado = await harness.handle(criarCtx({ jid: "908@g.us" }));

  assert.equal(resultado.ok, true);
  assert.match(resultado.texto, /não deu/);

  const ultima = llm.chamadas.at(-1).mensagens.at(-1);
  assert.match(String(ultima.content), /já tentou bash/);

  harness.fechar();
});

const criarCtxIa2 = (input, configIa2) => {
  const chamadas = [];
  const respostas = [];
  const sock = {
    async sendMessage(jid, payload) {
      chamadas.push({ jid, payload });
      return { key: { id: `IA2-${chamadas.length}`, remoteJid: jid } };
    },
    async relayMessage(jid, payload, opcoes) {
      chamadas.push({ jid, payload, opcoes });
      return "RELAY-IA2";
    },
    async sendPresenceUpdate(estado, jid) {
      chamadas.push({ presenca: estado, jid });
    }
  };

  const ctx = {
    input,
    id: "ATUAL1",
    raw: { key: { id: "ATUAL1", remoteJid: "120363000000000001@g.us" } },
    chat: { id: "120363000000000001@g.us", isGroup: true, name: "Teste" },
    sender: { id: "5511999999999@s.whatsapp.net", number: "5511999999999", name: "Dono", isOwner: true },
    bot: { id: "5511900000000@s.whatsapp.net", number: "5511900000000" },
    sock,
    services: { config: { ...config, ia2: configIa2 } },
    reply: async (texto) => {
      respostas.push(texto);
      return { key: { id: "RESPOSTA" } };
    }
  };

  return { ctx, chamadas, respostas };
};

const dirIa2 = path.join(raiz, "ia2");

await teste("ia2 envia, edita, reage e faz enquete direto no socket", async () => {
  assert.equal(ia2.permission, "owner");

  const envio = criarCtxIa2("send oi pessoal", { dataDir: dirIa2 });
  await ia2.execute(envio.ctx);
  assert.equal(envio.chamadas[0].payload.text, "oi pessoal");

  const edicao = criarCtxIa2("edit texto novo", { dataDir: dirIa2 });
  await ia2.execute(edicao.ctx);
  assert.equal(edicao.chamadas[0].payload.text, "texto novo");
  assert.equal(edicao.chamadas[0].payload.edit.id, "IA2-1");

  const reacao = criarCtxIa2("react 🔥", { dataDir: dirIa2 });
  await ia2.execute(reacao.ctx);
  assert.equal(reacao.chamadas[0].payload.react.text, "🔥");
  assert.equal(reacao.chamadas[0].payload.react.key.id, "ATUAL1");

  const enquete = criarCtxIa2("poll vai chover? | sim | não", { dataDir: dirIa2 });
  await ia2.execute(enquete.ctx);
  assert.deepEqual(enquete.chamadas[0].payload.poll.values, ["sim", "não"]);

  const botoes = criarCtxIa2("btn escolhe | um | dois", { dataDir: dirIa2 });
  await ia2.execute(botoes.ctx);
  assert.equal(botoes.chamadas[0].payload.interactiveMessage.nativeFlowMessage.buttons.length, 2);

  const info = criarCtxIa2("info", { dataDir: dirIa2 });
  await ia2.execute(info.ctx);
  assert.match(info.respostas[0], /120363000000000001@g.us/);
  assert.match(info.respostas[0], /5511900000000/);
});

await teste("ia2 guarda histórico próprio e o !ia não vê o comando", async () => {
  const hist = criarCtxIa2("hist 30", { dataDir: dirIa2 });
  await ia2.execute(hist.ctx);

  assert.match(hist.respostas[0], /send oi pessoal/);

  const harness = new Harness({ config, logger, llm: fakeLlm([]) });
  const raw = {
    key: { id: "IA2CMD1", remoteJid: "120363000000000001@g.us", participant: "5511999999999@s.whatsapp.net" },
    message: { conversation: "!ia2 send oi" },
    pushName: "Dono",
    messageTimestamp: Math.floor(Date.now() / 1000)
  };

  assert.equal(await harness.observar(raw), null);

  harness.fechar();
});

const criarCtxPonte = (id, texto) => ({
  id,
  input: texto,
  chat: { id: "120363000000000009@g.us", name: "Grupo", isGroup: true },
  sender: { id: "5511999999999@s.whatsapp.net", number: "5511999999999", name: "Dono", isOwner: true },
  parsed: { body: texto, type: "conversation" },
  command: null
});

await teste("ponte ia2 enfileira, espera e responde pelo socket", async () => {
  const chamadas = [];
  const sock = {
    async sendMessage(jid, payload, opcoes) {
      chamadas.push({ jid, payload, opcoes });
      return { key: { id: "PONTE1" } };
    }
  };

  const ponte = new PonteIa2({
    porta: 0,
    token: "segredo",
    dataDir: path.join(raiz, "ponte"),
    logger,
    sock: () => sock
  });

  await ponte.iniciar();

  assert.equal(await ponte.enfileirar(criarCtxPonte("M1", "oi")), null, "chat desligado não enfileira");

  ponte.permitir("120363000000000009@g.us");
  ponte.ativar("120363000000000009@g.us");
  assert.equal((await ponte.enfileirar(criarCtxPonte("M1", "oi"))).seq, 1);
  assert.equal((await ponte.enfileirar(criarCtxPonte("M1", "oi"))).seq, 1, "mesmo id não duplica");

  const espera = ponte.esperar(1, 4000);
  const pendente = ponte.enfileirar(criarCtxPonte("M2", "segunda"));
  const recebidas = await espera;

  await pendente;

  assert.equal(recebidas.length, 1);
  assert.equal(recebidas[0].texto, "segunda");

  const envio = await ponte.responder({ jid: "120363000000000009@g.us", texto: "respondi", responder_a: 2 });

  assert.equal(envio.ok, true);
  assert.equal(chamadas[0].payload.text, "respondi");
  assert.equal(chamadas[0].opcoes.quoted.key.id, "M2");

  assert.equal(ponte.estaPermitido("outro@g.us"), false);
  await assert.rejects(ponte.responder({ jid: "outro@g.us", texto: "oi" }), /fora da lista/);

  const porta = ponte.portaAtual;
  const semToken = await fetch(`http://127.0.0.1:${porta}/estado`);
  assert.equal(semToken.status, 401);

  const estado = await (await fetch(`http://127.0.0.1:${porta}/estado?token=segredo`)).json();
  assert.equal(estado.seq, 2);

  const lista = await (await fetch(`http://127.0.0.1:${porta}/pendentes?desde=0&token=segredo`)).json();
  assert.equal(lista.itens.length, 2);

  ponte.parar();
});

console.log("\n── loop da harness ──");

await teste("executa ferramenta e devolve a resposta final", async () => {
  const jid = "120363000000000099@g.us";
  const llm = fakeLlm([
    () => ({
      mensagem: {
        role: "assistant",
        content: null,
        tool_calls: [
          { id: "call1", type: "function", function: { name: "membros", arguments: "{}" } }
        ]
      },
      uso: { total_tokens: 30 }
    }),
    ({ mensagens }) => {
      const resultado = mensagens.filter((m) => m.role === "tool").pop();
      assert.match(resultado.content, /5511999998888/, "resultado da ferramenta não voltou ao modelo");
      return { mensagem: { role: "assistant", content: "somos dois por aqui" }, uso: { total_tokens: 25 } };
    }
  ]);

  const harness = new Harness({ config, logger, llm });
  const ctx = criarCtx({ jid });

  const resultado = await harness.handle(ctx);

  assert.equal(resultado.ok, true);
  assert.equal(resultado.texto, "somos dois por aqui");
  assert.equal(llm.chamadas.length, 2);
  assert.ok(ctx.sock.enviados.length >= 1, "nada foi enviado ao WhatsApp");

  for (const chamada of llm.chamadas) {
    assert.ok(chamada.estimado <= ORCAMENTO_PROMPT, `requisição estourou: ${chamada.estimado}`);
  }
});

await teste("prompt nunca passa de 20k com histórico enorme", async () => {
  const jid = "120363000000000100@g.us";
  const harness = new Harness({ config, logger, llm: fakeLlm([]) });
  const escopo = harness.escopoDe(criarCtx({ jid }));

  for (let indice = 0; indice < 300; indice += 1) {
    await harness.store.registrar(escopo, entrada(0, `linha ${indice} ` + "conteúdo ".repeat(90)));
  }

  const llm = fakeLlm([
    () => ({ mensagem: { role: "assistant", content: "resumo acumulado do grupo" }, uso: { total_tokens: 15 } }),
    () => ({ mensagem: { role: "assistant", content: "resumo acumulado do grupo" }, uso: { total_tokens: 15 } }),
    () => ({ mensagem: { role: "assistant", content: "beleza" }, uso: { total_tokens: 15 } })
  ]);

  const harness2 = new Harness({ config, logger, llm });
  const resultado = await harness2.handle(criarCtx({ jid, input: "e aí, resumo?" }));

  assert.equal(resultado.ok, true);

  for (const chamada of llm.chamadas) {
    assert.ok(chamada.estimado <= ORCAMENTO_PROMPT, `requisição estourou: ${chamada.estimado}`);
  }

  const estado = await harness2.store.estado(harness2.escopoDe(criarCtx({ jid })));
  assert.ok(estado.compactacoes > 0, "não compactou");
});

await teste("resposta longa é dividida em partes", async () => {
  const jid = "120363000000000101@g.us";
  const longo = "palavra ".repeat(1500);
  const llm = fakeLlm([{ mensagem: { role: "assistant", content: longo }, uso: { total_tokens: 10 } }]);
  const harness = new Harness({ config, logger, llm });
  const ctx = criarCtx({ jid });

  const resultado = await harness.handle(ctx);
  assert.equal(resultado.ok, true);

  const textos = ctx.sock.enviados.filter((item) => item.payload.text);
  assert.ok(textos.length >= 2, "não dividiu a resposta");
  assert.ok(textos.every((item) => item.payload.text.length <= 3900));
});

console.log(`\n${falhas ? `${falhas} falha(s)` : "tudo ok"}`);

fs.rmSync(raiz, { recursive: true, force: true });
process.exit(falhas ? 1 : 0);
