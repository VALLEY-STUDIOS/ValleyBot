// src/services/ia2Ponte.js
// Ponte HTTP entre o bot e um agente externo (eu). O bot empilha o que chega;
// o agente busca por long-poll e devolve o que responder. Sem modelo no meio.

import fsp from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import path from "node:path";

import { relayInterativo } from "../core/actions.js";
import { downloadMedia } from "../core/context.js";
import { enviarCarrossel } from "./rich/carrossel.js";
import { chaveDia, montarResumo } from "./resumoDia.js";

const MAX_FILA = 400;
const MAX_CORPO = 200 * 1024;

const agora = () => Date.now();

const portaEmUso = (porta) =>
  new Promise((resolver) => {
    const teste = net.connect({ host: "127.0.0.1", port: porta }, () => {
      teste.destroy();
      resolver(true);
    });

    teste.on("error", () => resolver(false));
    teste.setTimeout(1500, () => {
      teste.destroy();
      resolver(false);
    });
  });

export class PonteIa2 {
  #servidor = null;
  #fila = [];
  #seq = 0;
  #ids = new Set();
  #esperando = new Set();
  #ultimaLeitura = 0;
  #respondidas = 0;
  #ultimoResumo = null;

  constructor({ porta = 6702, token, dataDir, logger, sock, ativos = [], permitidos = [] } = {}) {
    this.porta = porta;
    this.token = token ?? null;
    this.dataDir = dataDir;
    this.logger = logger;
    this.sock = sock;
    this.ativos = new Set(ativos);
    this.permitidos = new Set(permitidos);
    this.arquivoFila = path.join(dataDir, "fila.jsonl");
    this.arquivoAtivos = path.join(dataDir, "ativos.json");
    this.arquivoPermitidos = path.join(dataDir, "permitidos.json");
    this.arquivoNegados = path.join(dataDir, "negados.jsonl");
  }

  async iniciar() {
    if (await portaEmUso(this.porta)) {
      this.logger?.error?.(`[ia2] outra instância já usa a porta ${this.porta} — encerrando`);

      process.exit(1);
    }

    await fsp.mkdir(this.dataDir, { recursive: true });
    await this.#carregar();

    this.#servidor = http.createServer((req, res) => {
      this.#atender(req, res).catch((erro) => {
        this.logger?.warn?.("[ia2] falha ao atender:", erro.message);
        this.#json(res, 500, { ok: false, erro: erro.message });
      });
    });

    this.#servidor.listen(this.porta, "0.0.0.0", () =>
      this.logger?.info?.(`[ia2] ponte ouvindo na porta ${this.porta}`)
    );

    this.#agendarResumo();

    return this;
  }

  /** Manda o resumo do dia nos chats ativos, uma vez por dia. */
  #agendarResumo() {
    const [hora, minuto] = String(process.env.RESUMO_HORA ?? "23:50").split(":").map(Number);

    if (!Number.isFinite(hora) || !Number.isFinite(minuto)) return;

    const relogio = setInterval(async () => {
      const agora = new Date();
      const local = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).format(agora);

      if (local !== `${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`) return;

      const dia = chaveDia(agora);

      if (this.#ultimoResumo === dia) return;

      this.#ultimoResumo = dia;

      const { texto, total } = await montarResumo({ dataDir: this.dataDir, dia });

      this.logger?.info?.(`[ia2] resumo diário de ${dia} (${total} mensagens) → ${[...this.ativos].join(", ") || "nenhum chat ativo"}`);

      for (const jid of this.ativos) {
        await this.responder({ jid, texto }).catch((erro) =>
          this.logger?.warn?.("[ia2] resumo não enviado:", erro.message)
        );
      }
    }, 60_000);

    relogio.unref?.();
  }

  parar() {
    this.#servidor?.close();
    this.#servidor = null;

    for (const espera of this.#esperando) espera.cancelar();
    this.#esperando.clear();
  }

  get portaAtual() {
    return this.#servidor?.address()?.port ?? this.porta;
  }

  get estado() {
    return {
      seq: this.#seq,
      fila: this.#fila.length,
      ativos: [...this.ativos],
      permitidos: [...this.permitidos],
      ultimaLeitura: this.#ultimaLeitura,
      respondidas: this.#respondidas,
      conectado: Boolean(this.sock?.())
    };
  }

  ativar(jid) {
    if (jid) this.ativos.add(jid);
    this.#salvarAtivos();
    return [...this.ativos];
  }

  desativar(jid) {
    this.ativos.delete(jid);
    this.#salvarAtivos();
    return [...this.ativos];
  }

  estaAtivo(jid) {
    return this.ativos.has(jid);
  }

  /** Só chats explicitamente autorizados: nada fora da valley. */
  estaPermitido(jid) {
    return Boolean(jid) && this.permitidos.has(jid);
  }

  permitir(jid) {
    if (jid) this.permitidos.add(jid);
    this.#salvarPermitidos();
    return [...this.permitidos];
  }

  bloquear(jid) {
    this.permitidos.delete(jid);
    this.ativos.delete(jid);
    this.#salvarPermitidos();
    this.#salvarAtivos();
    return [...this.permitidos];
  }

  async registrarNegado(jid, motivo, texto) {
    await fsp
      .appendFile(
        this.arquivoNegados,
        `${JSON.stringify({ ts: agora(), jid, motivo, texto: String(texto ?? "").slice(0, 120) })}\n`,
        "utf8"
      )
      .catch(() => {});
  }

  /** Empilha a mensagem que chegou. Idempotente pelo id do WhatsApp. */
  #brutos = new Map();

  async enfileirar(ctx, { forcar = false, texto: textoForcado } = {}) {
    const jid = ctx?.chat?.id;
    const id = ctx?.id;
    const texto = String(ctx?.parsed?.body ?? ctx?.input ?? "").trim();

    if (!jid || !id) return null;
    if (jid === "status@broadcast" || jid.endsWith("@newsletter")) return null;
    if (!this.estaPermitido(jid)) {
      await this.registrarNegado(jid, "fora da lista", texto);
      return null;
    }

    if (!forcar && !this.estaAtivo(jid)) return null;
    if (!forcar && ctx.sender?.isSelf) return null;
    if (this.#ids.has(id)) {
      const existente = this.#fila.find((item) => item.id === id) ?? null;

      if (existente && textoForcado) existente.texto = String(textoForcado);

      return existente;
    }

    const entrada = {
      seq: ++this.#seq,
      ts: agora(),
      id,
      jid,
      chat: ctx.chat.name ?? null,
      grupo: Boolean(ctx.chat.isGroup),
      deMim: Boolean(ctx.sender?.isSelf),
      autor: {
        id: ctx.sender?.id ?? null,
        numero: ctx.sender?.number ?? ctx.sender?.numero ?? null,
        nome: ctx.sender?.name ?? null,
        dono: Boolean(ctx.sender?.isOwner)
      },
      texto: textoForcado ? String(textoForcado) : texto,
      midia: ctx.parsed?.type && ctx.parsed.type !== "conversation" ? ctx.parsed.type : null,
      comando: Boolean(ctx.command),
      citado: this.#citadoDe(ctx),
      paraAgente: this.#falaramComigo(ctx, texto)
    };

    this.#brutos.set(id, ctx.raw);

    if (this.#brutos.size > 200) {
      const [maisAntigo] = this.#brutos.keys();
      this.#brutos.delete(maisAntigo);
    }

    this.#ids.add(id);
    this.#fila.push(entrada);

    if (this.#fila.length > MAX_FILA) {
      const saiu = this.#fila.shift();
      this.#ids.delete(saiu.id);
    }

    await fsp.appendFile(this.arquivoFila, `${JSON.stringify(entrada)}\n`, "utf8").catch(() => {});
    this.#avisar(entrada);
    await this.#sinalizar(ctx, jid, entrada.texto).catch(() => {});

    return entrada;
  }

  /** Quem foi citado na mensagem (para separar resposta ao agente de conversa). */
  #citadoDe(ctx) {
    const info =
      ctx?.raw?.message?.extendedTextMessage?.contextInfo ??
      ctx?.raw?.message?.imageMessage?.contextInfo ??
      ctx?.raw?.message?.videoMessage?.contextInfo ??
      ctx?.raw?.message?.audioMessage?.contextInfo;

    const bruto = String(info?.participant ?? info?.remoteJid ?? "").split("@")[0].split(":")[0];

    return bruto || null;
  }

  /** Marcaram o número do bot ou responderam uma mensagem dele. */
  #falaramComigo(ctx, texto) {
    const numeros = [this.sock?.()?.user?.id, this.sock?.()?.user?.lid]
      .map((valor) => String(valor ?? "").split("@")[0].split(":")[0])
      .filter(Boolean);

    if (!numeros.length) return false;

    return numeros.some((numero) => String(texto ?? "").includes(numero)) || numeros.includes(this.#citadoDe(ctx));
  }

  /** Marca com 👀 quando falam direto com o agente. */
  async #sinalizar(ctx, jid, texto) {
    const sock = ctx?.sock;

    if (!sock) return;

    const numeros = [sock.user?.id, sock.user?.lid]
      .map((valor) => String(valor ?? "").split("@")[0].split(":")[0])
      .filter(Boolean);

    if (!numeros.length) return;

    const info =
      ctx.raw?.message?.extendedTextMessage?.contextInfo ??
      ctx.raw?.message?.imageMessage?.contextInfo ??
      ctx.raw?.message?.videoMessage?.contextInfo;

    const citado = String(info?.participant ?? "").split("@")[0].split(":")[0];
    const chamaram = numeros.some((numero) => texto.includes(numero)) || numeros.includes(citado);

    if (!chamaram) return;

    await sock.sendMessage(jid, { react: { text: "👀", key: ctx.raw.key } }).catch(() => {});
  }

  pendentes(desde = 0, limite = 20) {
    return this.#fila.filter((item) => item.seq > Number(desde)).slice(0, Math.min(100, Number(limite) || 20));
  }

  esperar(desde = 0, timeoutMs = 25000) {
    const atual = this.pendentes(desde, 100);

    if (atual.length) return Promise.resolve(atual);

    return new Promise((resolver) => {
      const espera = {
        desde: Number(desde),
        resolver: (itens) => {
          clearTimeout(espera.timer);
          this.#esperando.delete(espera);
          resolver(itens);
        },
        cancelar: () => {
          clearTimeout(espera.timer);
          this.#esperando.delete(espera);
          resolver([]);
        }
      };

      espera.timer = setTimeout(() => espera.resolver([]), Math.min(60000, Math.max(1000, timeoutMs)));
      this.#esperando.add(espera);
    });
  }

  async responder({ jid, texto, responder_a, midia, legenda } = {}) {
    const sock = this.sock?.();

    if (!sock) throw new Error("socket indisponível");
    if (!jid) throw new Error("informe jid");

    if (!this.estaPermitido(jid)) {
      await this.registrarNegado(jid, "responder fora da lista");
      throw new Error("chat fora da lista da valley");
    }

    const alvo = responder_a
      ? this.#fila.find((item) => item.id === responder_a || item.seq === Number(responder_a))
      : null;

    const citado = alvo ? this.#citacao(alvo) : undefined;

    await sock.sendPresenceUpdate?.("composing", jid).catch(() => {});

    let enviada;

    if (midia) {
      enviada = await sock.sendMessage(jid, { ...midia, caption: texto || undefined }, { quoted: citado });
    } else {
      if (!texto) throw new Error("texto vazio");
      enviada = await sock.sendMessage(jid, { text: String(texto) }, { quoted: citado });
    }

    this.#respondidas += 1;

    return { ok: true, id: enviada?.key?.id ?? null, respondendo: alvo?.seq ?? null };
  }

  #citacao(alvo) {
    return {
      key: { id: alvo.id, remoteJid: alvo.jid, fromMe: false, participant: alvo.autor.id },
      message: { conversation: String(alvo.texto ?? "") }
    };
  }

  async acao({ jid, acao, id, emoji, texto, pergunta, opcoes, botoes, caminho, tipo, titulo, codigo, linguagem, rodape, cartao } = {}) {
    const sock = this.sock?.();

    if (!sock) throw new Error("socket indisponível");
    if (!jid) throw new Error("informe jid");

    if (!this.estaPermitido(jid)) {
      await this.registrarNegado(jid, `ação ${acao} fora da lista`);
      throw new Error("chat fora da lista da valley");
    }

    const alvo = id ? this.#fila.find((item) => item.id === id || item.seq === Number(id)) : null;
    const chave = alvo
      ? { id: alvo.id, remoteJid: alvo.jid, fromMe: false, participant: alvo.autor.id }
      : { id, remoteJid: jid, fromMe: true };

    switch (acao) {
      case "texto": {
        const enviada = await sock.sendMessage(jid, { text: String(texto ?? "") });
        return { ok: true, id: enviada?.key?.id ?? null };
      }

      case "react": {
        await sock.sendMessage(jid, { react: { text: emoji ?? "👍", key: chave } });
        return { ok: true };
      }

      case "editar": {
        await sock.sendMessage(jid, { text: String(texto ?? ""), edit: chave });
        return { ok: true };
      }

      case "apagar": {
        await sock.sendMessage(jid, { delete: chave });
        return { ok: true };
      }

      case "enquete": {
        const enviada = await sock.sendMessage(jid, {
          poll: { name: String(pergunta ?? "?"), values: (opcoes ?? []).slice(0, 12), selectableCount: 1 }
        });

        return { ok: true, id: enviada?.key?.id ?? null };
      }

      case "botoes": {
        const lista = (Array.isArray(botoes) ? botoes : []).slice(0, 3).map((botao) =>
          botao?.name
            ? {
                name: String(botao.name),
                buttonParamsJson:
                  typeof botao.buttonParamsJson === "string"
                    ? botao.buttonParamsJson
                    : JSON.stringify(botao.buttonParamsJson ?? {})
              }
            : {
                name: "quick_reply",
                buttonParamsJson: JSON.stringify({
                  display_text: String(botao?.texto ?? "opção").slice(0, 20),
                  id: String(botao?.id ?? botao?.texto ?? "").slice(0, 200)
                })
              }
        );

        const imagem = caminho ? await fsp.readFile(path.resolve(caminho)).catch(() => null) : null;

        await relayInterativo(sock, jid, { text: String(texto ?? ""), buttons: lista, imagem });

        return { ok: true, botoes: lista.length };
      }

      case "bloco": {
        const { generateCodeBlockContent } = await import("./rich/builders.js");
        const conteudo = String(codigo ?? texto ?? "");

        if (!conteudo) throw new Error("informe o codigo");

        const { message, messageId } = generateCodeBlockContent(conteudo, alvo ? this.#citacao(alvo) : null, {
          title: String(titulo ?? ""),
          language: String(linguagem ?? "javascript"),
          footer: String(rodape ?? "")
        });

        await sock.relayMessage(jid, message, { messageId });

        return { ok: true };
      }

      case "renomear": {
        await sock.groupUpdateSubject(jid, String(texto ?? "").trim());
        return { ok: true, nome: String(texto ?? "").trim() };
      }

      case "descricao": {
        await sock.groupUpdateDescription(jid, String(texto ?? ""));
        return { ok: true };
      }

      case "presenca": {
        await sock.sendPresenceUpdate(String(texto ?? "composing"), jid);
        return { ok: true };
      }

      case "reels": {
        const itens = (Array.isArray(cartao) ? cartao : []).slice(0, 10);

        if (!itens.length) throw new Error("informe os itens do carrossel");

        const enviados = await enviarCarrossel(
          { sock, chat: { id: jid } },
          {
            intro: texto ?? "",
            itens: itens.map((item) => ({
              titulo: item.titulo ?? "",
              subtitulo: item.autor ?? "",
              texto: item.texto ?? "",
              rodape: item.fonte ?? "Valley",
              capa: item.capa ?? "",
              botoes: [{ texto: "📥 baixar", id: `&baixar ${item.url}` }, { texto: "🔗 abrir", url: item.url }]
            }))
          }
        );

        return { ok: true, cards: enviados };
      }

      case "midia": {
        if (!caminho) throw new Error("informe caminho");

        const buffer = await fsp.readFile(path.resolve(caminho));
        const envio =
          tipo === "image"
            ? { image: buffer, caption: texto }
            : tipo === "video"
              ? { video: buffer, caption: texto }
              : tipo === "audio"
                ? { audio: buffer, mimetype: "audio/mp4" }
                : { document: buffer, fileName: path.basename(caminho), caption: texto };

        const enviada = await sock.sendMessage(jid, envio);

        return { ok: true, id: enviada?.key?.id ?? null };
      }

      default:
        throw new Error(`ação desconhecida: ${acao}`);
    }
  }

  #avisar() {
    for (const espera of [...this.#esperando]) {
      const itens = this.pendentes(espera.desde, 100);
      if (itens.length) espera.resolver(itens);
    }
  }

  async #carregar() {
    try {
      const bruto = await fsp.readFile(this.arquivoFila, "utf8");
      const linhas = bruto.trim().split("\n").slice(-MAX_FILA);

      for (const linha of linhas) {
        try {
          const item = JSON.parse(linha);
          this.#fila.push(item);
          this.#ids.add(item.id);
          this.#seq = Math.max(this.#seq, Number(item.seq) || 0);
        } catch {
          /* linha corrompida: ignora */
        }
      }
    } catch {
      /* primeira execução */
    }

    try {
      const lista = JSON.parse(await fsp.readFile(this.arquivoPermitidos, "utf8"));
      if (Array.isArray(lista)) for (const jid of lista) this.permitidos.add(jid);
    } catch {
      /* primeira execução */
    }

    try {
      const ativos = JSON.parse(await fsp.readFile(this.arquivoAtivos, "utf8"));
      if (Array.isArray(ativos)) for (const jid of ativos) this.ativos.add(jid);
    } catch {
      /* sem lista ainda */
    }
  }

  async #salvarPermitidos() {
    await fsp
      .writeFile(this.arquivoPermitidos, JSON.stringify([...this.permitidos], null, 2), "utf8")
      .catch(() => {});
  }

  async #salvarAtivos() {
    await fsp
      .writeFile(this.arquivoAtivos, JSON.stringify([...this.ativos], null, 2), "utf8")
      .catch(() => {});
  }

  #json(res, codigo, dados) {
    const corpo = JSON.stringify(dados);
    res.writeHead(codigo, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(corpo) });
    res.end(corpo);
  }

  #autorizado(req, url) {
    if (!this.token) return true;

    const cabecalho = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    return cabecalho === this.token || url.searchParams.get("token") === this.token;
  }

  async #corpo(req) {
    let total = 0;
    const partes = [];

    for await (const parte of req) {
      total += parte.length;
      if (total > MAX_CORPO) throw new Error("corpo grande demais");
      partes.push(parte);
    }

    if (!partes.length) return {};

    return JSON.parse(Buffer.concat(partes).toString("utf8"));
  }

  async #atender(req, res) {
    const url = new URL(req.url ?? "/", "http://localhost");
    const rota = url.pathname.replace(/\/+$/, "") || "/";

    if (rota === "/") return this.#json(res, 200, { ok: true, ponte: "ia2", ...this.estado });

    if (!this.#autorizado(req, url)) return this.#json(res, 401, { ok: false, erro: "token inválido" });

    if (rota === "/estado" && req.method === "GET") return this.#json(res, 200, { ok: true, ...this.estado });

    if (rota === "/midia" && req.method === "GET") {
      const id = url.searchParams.get("id") ?? "";
      const bruto = this.#brutos.get(id);

      if (!bruto) return this.#json(res, 404, { ok: false, erro: "mensagem não está na memória" });

      const baixado = await downloadMedia(bruto);

      if (!baixado.status) return this.#json(res, 422, { ok: false, erro: baixado.reason });

      return this.#json(res, 200, {
        ok: true,
        mimetype: baixado.mimetype ?? "application/octet-stream",
        base64: baixado.buffer.toString("base64")
      });
    }

    if (rota === "/pendentes" && req.method === "GET") {
      const desde = Number(url.searchParams.get("desde") ?? 0);
      const limite = Number(url.searchParams.get("limite") ?? 20);

      this.#ultimaLeitura = agora();
      return this.#json(res, 200, { ok: true, seq: this.#seq, itens: this.pendentes(desde, limite) });
    }

    if (rota === "/esperar" && req.method === "GET") {
      const desde = Number(url.searchParams.get("desde") ?? 0);
      const timeout = Number(url.searchParams.get("timeout") ?? 25) * 1000;

      this.#ultimaLeitura = agora();

      const itens = await this.esperar(desde, timeout);

      this.#ultimaLeitura = agora();
      return this.#json(res, 200, { ok: true, seq: this.#seq, itens });
    }

    if (rota === "/responder" && req.method === "POST") {
      const dados = await this.#corpo(req);
      const saida = await this.responder(dados);

      return this.#json(res, 200, saida);
    }

    if (rota === "/digitando" && req.method === "POST") {
      const dados = await this.#corpo(req);
      const sock = this.sock?.();

      if (!sock || !dados.jid) return this.#json(res, 400, { ok: false, erro: "informe jid" });

      await sock.sendPresenceUpdate?.("composing", dados.jid).catch(() => {});
      return this.#json(res, 200, { ok: true });
    }

    if (rota === "/acao" && req.method === "POST") {
      const dados = await this.#corpo(req);
      const saida = await this.acao(dados);

      return this.#json(res, 200, saida);
    }

    if (rota === "/permitir" && req.method === "POST") {
      const dados = await this.#corpo(req);
      return this.#json(res, 200, { ok: true, permitidos: this.permitir(dados.jid) });
    }

    if (rota === "/bloquear" && req.method === "POST") {
      const dados = await this.#corpo(req);
      return this.#json(res, 200, { ok: true, permitidos: this.bloquear(dados.jid) });
    }

    if (rota === "/ativar" && req.method === "POST") {
      const dados = await this.#corpo(req);
      return this.#json(res, 200, { ok: true, ativos: this.ativar(dados.jid) });
    }

    if (rota === "/desativar" && req.method === "POST") {
      const dados = await this.#corpo(req);
      return this.#json(res, 200, { ok: true, ativos: this.desativar(dados.jid) });
    }

    return this.#json(res, 404, { ok: false, erro: "rota desconhecida" });
  }
}

export default PonteIa2;
