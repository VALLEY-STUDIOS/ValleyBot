// src/services/ai/harness/index.js
// Harness conversacional: contexto por grupo, memória em camadas, compactação
// incremental e ferramentas com escopo injetado pelo runtime.

import path from "node:path";

import parseMessage from "../../../core/messageParser.js";
import { normalizeJid } from "../../../core/context.js";
import { loadEnv } from "../../../core/env.js";
import { numberFromJid } from "../../../core/config.js";
import { criarCliente, estimarMensagens, estimarRequisicao, ORCAMENTO_PROMPT } from "../llm.js";
import { aliviarFerramentas, compactar, precisaCompactar } from "./compact.js";
import { extrairMidia } from "./media.js";
import { blocoAtual, blocoContexto, formatarHistorico, sistema } from "./prompt.js";
import { Progresso } from "./progresso.js";
import { criarEscopo } from "./scope.js";
import { Store } from "./store.js";
import { executarFerramenta, FERRAMENTAS } from "./tools.js";

const MAX_VISTOS = 4000;
const citacaoDe = (ctx) => {
  const citada = ctx.replyTo;
  if (!citada) return null;

  const participante = citada.participant;
  const membro = (ctx.chat?.members ?? []).find((item) =>
    [item.id, item.jid, item.lid, item.phoneNumber].filter(Boolean).includes(participante)
  );

  return {
    id: citada.id,
    autor: {
      id: participante ?? null,
      nome: membro?.name ?? membro?.nome ?? null,
      numero: membro?.number ?? (participante ? String(participante).split("@")[0] : null)
    },
    texto: citada.text,
    midia: extrairMidia({ message: citada.message, type: citada.type })
  };
};

const resumirArgs = (args = {}) => {
  const partes = [];

  for (const [chave, valor] of Object.entries(args)) {
    if (valor === null || valor === undefined || valor === "") continue;

    const texto = typeof valor === "string" ? valor : JSON.stringify(valor);
    partes.push(`${chave}=${String(texto).replace(/\s+/g, " ").slice(0, 40)}`);

    if (partes.length === 3) break;
  }

  return partes.join(" ");
};

const LIMITE_RESULTADO = 1800;
const LIMITE_MENSAGEM = 3800;

const cortar = (texto, limite) => {
  const valor = String(texto ?? "");
  return valor.length > limite ? `${valor.slice(0, limite)}…` : valor;
};

const dividir = (texto, limite) => {
  const partes = [];
  let resto = String(texto ?? "").trim();

  while (resto.length > limite) {
    let corte = resto.lastIndexOf("\n", limite);
    if (corte < limite * 0.5) corte = resto.lastIndexOf(" ", limite);
    if (corte < limite * 0.5) corte = limite;

    partes.push(resto.slice(0, corte).trim());
    resto = resto.slice(corte).trim();
  }

  if (resto) partes.push(resto);
  return partes;
};

const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const comLimite = (promessa, ms) => {
  let timer;

  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(new Error(`passei de ${Math.round(ms / 1000)}s e parei`)), ms);
    timer.unref?.();
  });

  return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
};

export class Harness {
  constructor({ config, logger, store, llm } = {}) {
    this.config = config;
    this.logger = logger;
    this.store = store ?? new Store({ logger });
    this.llm = llm ?? this.#criarLlm();
    this.escopos = new Map();
    this.filas = new Map();
    this.vistos = new Set();
    this.ordemVistos = [];
    this.timers = new Map();
  }

  #criarLlm() {
    const ai = this.config.ai ?? {};
    const nomeChave = ai.apiKeyEnv ?? "VALLEY_KEY";

    // Entradas alternativas (scripts, testes) podem não ter carregado o .env.
    if (!process.env[nomeChave]) loadEnv();

    try {
      return criarCliente({
        apiKey: process.env[nomeChave],
        baseURL: ai.baseURL,
        model: ai.model,
        modelos: ai.modelosFallback ?? [],
        maxTokens: ai.maxTokens,
        temperatura: ai.temperatura,
        logger: this.logger
      });
    } catch (erro) {
      this.logger?.warn("[harness] IA desativada:", erro.message);
      return null;
    }
  }

  get ativa() {
    return Boolean(this.llm) && this.config.ai?.enabled !== false;
  }

  get ferramentas() {
    return this.config.ai?.ferramentas === false ? [] : FERRAMENTAS;
  }

  escopoDe(ctx) {
    const jid = ctx.chat?.id ?? ctx.chat?.jid;
    if (!jid) throw new Error("conversa sem identificador");

    if (!this.escopos.has(jid)) {
      this.escopos.set(
        jid,
        criarEscopo({
          jid,
          tipo: ctx.chat?.isGroup ? "grupo" : "privado",
          baseDir: path.resolve(this.config.root, this.config.ai?.dataDir ?? "data/harness")
        })
      );
    }

    return this.escopos.get(jid);
  }

  #marcarVisto(id) {
    if (this.vistos.has(id)) return false;

    this.vistos.add(id);
    this.ordemVistos.push(id);

    while (this.ordemVistos.length > MAX_VISTOS) this.vistos.delete(this.ordemVistos.shift());

    return true;
  }

  #enfileirar(escopo, tarefa) {
    const atual = this.filas.get(escopo.id) ?? Promise.resolve();
    const proxima = atual.then(tarefa).catch((erro) => {
      this.logger?.warn(`[harness] fila de ${escopo.id} falhou:`, erro.message);
    });

    this.filas.set(escopo.id, proxima);
    return proxima;
  }

  /** Registra uma mensagem no histórico do escopo dela (consciência do grupo). */
  ignorar(id) {
    return this.#marcarVisto(id);
  }

  async observar(raw, ctx = null) {
    const jid = normalizeJid(raw?.key?.remoteJid ?? raw?.key?.remoteJidAlt);
    const id = raw?.key?.id;

    if (!jid || !id) return null;
    if (jid === "status@broadcast" || jid.endsWith("@newsletter")) return null;
    if (!this.#marcarVisto(id)) return null;

    const parsed = parseMessage(raw);
    const midia = extrairMidia(parsed);
    const texto = String(parsed.body ?? "").trim();

    if (!texto && !midia) return null;

    // O canal direto (!ia2) tem histórico próprio e não entra na memória do !ia.
    const prefixosIa2 = this.config.ia2?.prefixos ?? ["!ia2"];

    if (prefixosIa2.some((prefixo) => texto.toLowerCase().startsWith(String(prefixo).toLowerCase()))) return null;

    const tipo = parsed.type;
    const info =
      parsed.message?.[tipo]?.contextInfo ??
      parsed.message?.extendedTextMessage?.contextInfo ??
      null;

    let citacao = null;

    if (info?.quotedMessage) {
      const citado = parseMessage({ message: info.quotedMessage });

      citacao = {
        id: info.stanzaId ?? null,
        autor: {
          id: normalizeJid(info.participant ?? ""),
          numero: numberFromJid(info.participant ?? "")
        },
        texto: String(citado.body ?? "").slice(0, 300),
        midia: extrairMidia(citado)
      };
    }

    const deMim = Boolean(raw.key.fromMe);
    const autorJid = deMim ? null : normalizeJid(raw.key.participant ?? raw.key.participantAlt ?? jid);
    const escopo = ctx ? this.escopoDe(ctx) : criarEscopo({
      jid,
      tipo: jid.endsWith("@g.us") ? "grupo" : "privado",
      baseDir: path.resolve(this.config.root, this.config.ai?.dataDir ?? "data/harness")
    });

    const entrada = {
      id,
      ts: Number(raw.messageTimestamp ?? 0) * 1000 || Date.now(),
      autor: deMim
        ? { id: null, numero: null, nome: this.config.botName }
        : { id: autorJid, numero: numberFromJid(autorJid), nome: raw.pushName ?? null },
      // saída do próprio bot (menu, painéis) não precisa ocupar contexto
      texto: cortar(texto, deMim ? 300 : 1200),
      tipo,
      midia,
      citacao,
      bot: deMim
    };

    await this.#enfileirar(escopo, async () => {
      const estado = await this.store.estado(escopo);
      const perfil = estado.perfis[autorJid];

      if (!deMim && entrada.autor.nome && perfil?.nome !== entrada.autor.nome) {
        await this.store.atualizar(escopo, (atual) => {
          atual.perfis[autorJid] = {
            nome: entrada.autor.nome,
            numero: entrada.autor.numero,
            notas: atual.perfis[autorJid]?.notas ?? [],
            vistoEm: Date.now()
          };
        });
      }

      await this.store.registrar(escopo, entrada);
    });

    return entrada;
  }

  #montarMensagens({ ctx, estado, entradas, midia, pergunta, escopo }) {
    const mensagens = [
      { role: "system", content: sistema({ botName: this.config.botName, tipo: ctx.chat.isGroup ? "grupo" : "privado" }) },
      {
        role: "system",
        content: blocoContexto({
          grupo: { nome: ctx.chat.name },
          participantes: ctx.chat.members ?? [],
          estado,
          agora: Date.now(),
          timezone: this.config.timezone,
          workspace: escopo ? `${this.config.ai?.dataDir ?? "./data/harness"}/${escopo.id}/files` : undefined,
          bot: ctx.bot
        })
      }
    ];

    if (entradas.length) {
      mensagens.push({
        role: "user",
        content: `Histórico recente (mais antigo primeiro):\n${formatarHistorico(entradas)}`
      });
    }

    mensagens.push({
      role: "user",
      content: blocoAtual({ ctx, midia, pergunta, citacao: citacaoDe(ctx) })
    });

    return mensagens;
  }

  async #ajustar({ escopo, estado, entradas, ctx, midia, pergunta, maxTokens }) {
    const montar = (lista) => this.#montarMensagens({ ctx, estado, entradas: lista, midia, pergunta, escopo });
    let lista = entradas;
    let mensagens = montar(lista);

    if (
      precisaCompactar({
        mensagens,
        ferramentas: this.ferramentas,
        maxTokens,
        limite: ORCAMENTO_PROMPT
      })
    ) {
      const fixo = estimarMensagens(mensagens.slice(0, 2)) + estimarMensagens(mensagens.slice(-1));

      const resultado = await compactar({
        escopo,
        store: this.store,
        estado,
        entradas: lista,
        llm: this.llm,
        logger: this.logger,
        ferramentas: this.ferramentas,
        fixo,
        maxTokens,
        limite: ORCAMENTO_PROMPT
      });

      lista = resultado.entradas;
      mensagens = montar(lista);
    }

    return { mensagens, entradas: lista };
  }

  async #loop({ escopo, estado, entradas, ctx, midia, pergunta, progresso }) {
    const maxPassos = this.config.ai?.maxPassos ?? 6;
    const maxTokens = this.config.ai?.maxTokens ?? 1200;
    const ferramentas = this.ferramentas;

    let { mensagens, entradas: janela } = await this.#ajustar({
      escopo,
      estado,
      entradas,
      ctx,
      midia,
      pergunta,
      maxTokens
    });

    const repetidas = new Map();
    let uso = 0;

    for (let passo = 0; passo < maxPassos; passo += 1) {
      if (precisaCompactar({ mensagens, ferramentas, maxTokens, limite: ORCAMENTO_PROMPT })) {
        mensagens = aliviarFerramentas(mensagens, { limite: ORCAMENTO_PROMPT, ferramentas, maxTokens });
      }

      progresso?.etapa(passo === 0 ? "🤔 analisando" : `🤔 passo ${passo + 1}`);

      const { mensagem, uso: consumo } = await this.llm.conversar({
        mensagens,
        ferramentas,
        maxTokens,
        aoDelta: progresso
          ? ({ tipo, texto: pedaco }) => (tipo === "raciocinio" ? progresso.raciocinio(pedaco) : progresso.texto(pedaco))
          : undefined
      });

      uso += consumo?.total_tokens ?? 0;

      const chamadas = mensagem?.tool_calls ?? [];

      if (!chamadas.length) {
        return { texto: String(mensagem?.content ?? "").trim(), uso, passos: passo + 1 };
      }

      mensagens.push({
        role: "assistant",
        content: mensagem?.content ?? null,
        tool_calls: chamadas
      });

      for (const chamada of chamadas.slice(0, 4)) {
        let argumentos = {};

        try {
          argumentos = JSON.parse(chamada.function?.arguments || "{}");
        } catch {
          argumentos = {};
        }

        const nomeFerramenta = chamada.function?.name ?? "ferramenta";
        const assinatura = `${nomeFerramenta}:${JSON.stringify(argumentos)}`;
        const falhas = repetidas.get(assinatura) ?? 0;

        progresso?.etapa(`⚙️ ${nomeFerramenta}`, resumirArgs(argumentos));

        if (falhas >= 2) {
          const aviso = `você já tentou ${nomeFerramenta} com esses mesmos argumentos ${falhas} vezes e falhou. Não repita: use outra ferramenta ou responda com o que já sabe.`;

          progresso?.anexar("↳ repetida, ignorada");
          mensagens.push({ role: "tool", tool_call_id: chamada.id, content: aviso });
          continue;
        }

        const resultado = await executarFerramenta({
          nome: chamada.function?.name,
          args: argumentos,
          escopo,
          ctx,
          store: this.store,
          estado,
          config: this.config,
          sock: ctx.sock,
          services: ctx.services,
          logger: this.logger
        });

        if (/^sem permissão|falhou|^erro|^não consegui|^informe |^comando vazio|^caminho inválido|^use caminhos/i.test(String(resultado ?? ""))) {
          repetidas.set(assinatura, falhas + 1);
        }

        progresso?.anexar(`↳ ${String(resultado ?? "").replace(/\s+/g, " ").slice(0, 80)}`);

        mensagens.push({
          role: "tool",
          tool_call_id: chamada.id,
          content: cortar(resultado, LIMITE_RESULTADO)
        });
      }
    }

    // Estourou o limite de passos: pede a resposta final sem ferramentas.
    progresso?.etapa("✍️ fechando a resposta");

    const final = await this.llm.conversar({
      mensagens: [
        ...mensagens,
        { role: "user", content: "Responda agora, em texto, sem usar ferramentas." }
      ],
      ferramentas: [],
      maxTokens,
      aoDelta: progresso
        ? ({ tipo, texto: pedaco }) => (tipo === "raciocinio" ? progresso.raciocinio(pedaco) : progresso.texto(pedaco))
        : undefined
    });

    return { texto: String(final.mensagem?.content ?? "").trim(), uso, passos: maxPassos };
  }

  async #armarLembretes(escopo, ctx) {
    let estado;

    try {
      estado = await this.store.estado(escopo);
    } catch {
      return;
    }

    for (const lembrete of estado.lembretes ?? []) {
      if (lembrete.enviado) continue;

      const chave = `${escopo.id}:${lembrete.id}`;
      if (this.timers.has(chave)) continue;

      const restante = Number(lembrete.quando) - Date.now();
      if (!Number.isFinite(restante) || restante > 8 * 24 * 60 * 60 * 1000) continue;

      const timer = setTimeout(() => {
        void this.#dispararLembrete(escopo, ctx, lembrete, chave);
      }, Math.max(0, restante));

      timer.unref?.();
      this.timers.set(chave, timer);
    }
  }

  async #dispararLembrete(escopo, ctx, lembrete, chave) {
    this.timers.delete(chave);

    try {
      await ctx.sock.sendMessage(escopo.id, { text: `⏰ ${lembrete.texto}` });
    } catch (erro) {
      this.logger?.warn("[harness] lembrete não entregue:", erro.message);
    }

    try {
      await this.store.atualizar(escopo, (estado) => {
        const alvo = (estado.lembretes ?? []).find((item) => item.id === lembrete.id);
        if (alvo) alvo.enviado = true;
      });
    } catch (erro) {
      this.logger?.warn("[harness] falha ao marcar lembrete:", erro.message);
    }
  }

  async #renderizar(ctx, texto, progresso) {
    const partes = dividir(texto, LIMITE_MENSAGEM);
    let primeira = null;

    for (const [indice, parte] of partes.entries()) {
      const citacao = indice === 0 ? { quoted: ctx.raw } : undefined;

      if (indice === 0 && progresso) {
        const entregue = await progresso.finalizar(parte);

        primeira = entregue?.key
          ? entregue
          : await ctx.sock.sendMessage(ctx.chat.id, { text: parte }, citacao);

        this.#marcarVisto(primeira?.key?.id);
      } else if (indice === 0 && parte.length > 260) {
        primeira = await ctx.sock.sendMessage(ctx.chat.id, { text: cortar(parte, 120) }, citacao);
        this.#marcarVisto(primeira?.key?.id);

        const passos = 3;

        for (let passo = 1; passo <= passos; passo += 1) {
          await espera(600);
          const tamanho = Math.floor((parte.length * passo) / (passos + 1));

          await ctx.sock
            .sendMessage(ctx.chat.id, { text: parte.slice(0, tamanho), edit: primeira.key })
            .catch(() => null);
        }

        await ctx.sock
          .sendMessage(ctx.chat.id, { text: parte, edit: primeira.key })
          .catch(() => null);
      } else {
        const enviada = await ctx.sock.sendMessage(ctx.chat.id, { text: parte }, citacao);
        this.#marcarVisto(enviada?.key?.id);
        primeira = primeira ?? enviada;
      }
    }

    return primeira;
  }

  async handle(ctx, { pergunta } = {}) {
    if (!this.ativa) {
      return { ok: false, motivo: "ia-desativada", texto: "A IA está desativada (sem chave ou desabilitada no config)." };
    }

    const escopo = this.escopoDe(ctx);
    const texto = String(pergunta ?? ctx.input ?? "").trim();
    const citado = ctx.replyTo?.text ? String(ctx.replyTo.text).trim() : "";
    const midia = extrairMidia(ctx.parsed ?? {});

    if (!texto && !citado && !midia) {
      return {
        ok: false,
        motivo: "vazio",
        texto: [
          "Manda o que você quer junto do comando. Exemplos:",
          "!ia resume as últimas 20 mensagens",
          "!ia muda o nome do grupo pra *Churrasco*",
          "!ia me lembra em 30 min de tirar a carne",
          "!ia faz uma enquete de sábado ou domingo",
          "!ia status / !ia reset"
        ].join("\n")
      };
    }

    await this.observar(ctx.raw, ctx);
    await this.#enfileirar(escopo, () => {});
    await this.#armarLembretes(escopo, ctx).catch(() => null);

    const estado = await this.store.estado(escopo);
    const limiteJanela = this.config.ai?.janelaMensagens ?? 120;

    const janela = (await this.store.ler(escopo, { desde: estado.resumidoAte, limite: limiteJanela }))
      .filter((entrada) => entrada.id !== ctx.id);

    const pedido = texto || `(o que você acha desta mensagem que eu marquei?) ${citado}`;

    const progresso = new Progresso({
      sock: ctx.sock,
      jid: ctx.chat.id,
      quoted: ctx.raw,
      logger: this.logger,
      atraso: this.config.ai?.atrasoProgressoMs ?? 1200,
      intervalo: this.config.ai?.intervaloEdicaoMs ?? 2500,
      maxEdicoes: this.config.ai?.maxEdicoes ?? 12
    });

    const reagir = (emoji) => Promise.resolve(ctx.react?.(emoji)).catch(() => null);
    const mostrarDigitando = () => Promise.resolve(ctx.sock?.sendPresenceUpdate?.("composing", ctx.chat.id)).catch(() => null);

    let presenca = null;

    try {
      await reagir("⏳");
      await mostrarDigitando();

      presenca = setInterval(() => void mostrarDigitando(), 8000);
      presenca.unref?.();

      await progresso.iniciar("pensando…");

      const resultado = await comLimite(
        this.#loop({
          escopo,
          estado,
          entradas: janela,
          ctx,
          midia,
          pergunta: pedido,
          progresso
        }),
        this.config.ai?.timeoutTotalMs ?? 90000
      );

      const resposta = resultado.texto || "não consegui pensar em nada agora";

      const enviada = await this.#renderizar(ctx, resposta, progresso);

      if (enviada?.key?.id) {
        this.#marcarVisto(enviada.key.id);
        await this.store.registrar(escopo, {
          id: enviada.key.id,
          ts: Date.now(),
          autor: {
            id: ctx.bot?.id ?? null,
            numero: ctx.bot?.number ?? null,
            nome: this.config.botName
          },
          texto: cortar(resposta, 1200),
          tipo: "conversation",
          midia: null,
          citacao: null,
          bot: true
        });
      }

      await reagir("✅");

      return { ok: true, texto: resposta, passos: resultado.passos, uso: resultado.uso, escopo: escopo.id };
    } catch (erro) {
      this.logger?.error(`[harness] falha em ${escopo.id}:`, erro);
      await reagir("⚠️");

      const motivo = /429|rate.?limit|freeusagelimit/i.test(erro.message)
        ? "o provedor do modelo recusou por limite agora. Tenta de novo em alguns segundos."
        : `deu erro aqui: ${cortar(erro.message, 200)}`;

      await progresso.desistir(motivo);

      return { ok: false, motivo: "erro", texto: motivo };
    } finally {
      if (presenca) clearInterval(presenca);

      if (this.config.reiniciarPedido && this.config.ai?.reiniciar !== false) {
        this.logger?.warn?.("[harness] reinício pedido pelo dono; saindo para o start.sh subir de novo");
        setTimeout(() => process.exit(0), 1500);
      }
    }
  }

  async status(ctx) {
    const escopo = this.escopoDe(ctx);
    const estado = await this.store.estado(escopo);
    const entradas = await this.store.ler(escopo, {
      desde: estado.resumidoAte,
      limite: this.config.ai?.janelaMensagens ?? 120
    });
    const mensagens = this.#montarMensagens({
      ctx,
      estado,
      entradas,
      midia: null,
      pergunta: "(status)",
      escopo
    });

    return {
      escopo: escopo.id,
      mensagens: estado.seq,
      resumidas: estado.resumidoAte,
      compactacoes: estado.compactacoes,
      fatos: estado.fatos.length,
      perfis: Object.keys(estado.perfis).length,
      lembretes: (estado.lembretes ?? []).filter((item) => !item.enviado).length,
      modelo: this.llm?.model ?? null,
      tokensPrompt: estimarRequisicao({
        mensagens,
        ferramentas: this.ferramentas,
        maxTokens: this.config.ai?.maxTokens ?? 1200
      }),
      orcamento: ORCAMENTO_PROMPT,
      resumo: estado.resumo
    };
  }

  async reset(ctx) {
    const escopo = this.escopoDe(ctx);
    await this.store.limpar(escopo);
    this.escopos.delete(ctx.chat.id);
    return escopo.id;
  }

  fechar() {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.store.descarregar();
    this.escopos.clear();
    this.filas.clear();
  }
}

export default Harness;
