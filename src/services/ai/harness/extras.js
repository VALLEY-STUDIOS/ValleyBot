// src/services/ai/harness/extras.js
// Ferramentas que mexem no chat e no tempo: enquete, reação, apagar, ler link e
// lembrete. Ficam separadas de tools.js para não inchar o arquivo principal.

import { buscarMensagem } from "../../messageCache.js";

const LIMITE_LINK = 5000;
const LIMITE_BYTES_LINK = 400 * 1024;
const ATALHOS = new Set(["", "atual", "minha", "esta", "essa", "isso", "aqui", "ultima", "última"]);
const LIMITE_LEMBRETES = 10;
const MAX_MINUTOS = 7 * 24 * 60;

const cortar = (texto, limite = LIMITE_LINK) => {
  const valor = String(texto ?? "").trim();
  return valor.length > limite ? `${valor.slice(0, limite)}\n[truncado]` : valor;
};

export const FERRAMENTAS_EXTRAS = [
  {
    type: "function",
    function: {
      name: "enquete",
      description: "Cria enquete no grupo. Use quando a decisão precisa ser votada.",
      parameters: {
        type: "object",
        properties: {
          pergunta: { type: "string" },
          opcoes: { type: "array", items: { type: "string" }, description: "2 a 12 opções" },
          multipla: { type: "boolean", description: "permitir votar em mais de uma" }
        },
        required: ["pergunta", "opcoes"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "reagir",
      description: "Reage com um emoji a uma mensagem (padrão: a atual).",
      parameters: {
        type: "object",
        properties: {
          emoji: { type: "string" },
          id: { type: "string", description: "id ou prefixo; padrão: mensagem atual" }
        },
        required: ["emoji"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "apagar",
      description: "Apaga uma mensagem do chat (mensagem dos outros exige admin).",
      parameters: {
        type: "object",
        properties: { id: { type: "string", description: "id ou prefixo; padrão: a atual" } }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "ler_link",
      description: "Abre um link e devolve o texto da página (sem imagens nem scripts).",
      parameters: {
        type: "object",
        properties: { url: { type: "string" } },
        required: ["url"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "lembrete",
      description:
        "Agenda um aviso neste chat. Para 'às 18h', calcule os minutos a partir do horário atual que aparece no contexto.",
      parameters: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["criar", "listar", "cancelar"] },
          minutos: { type: "integer", description: "daqui a quantos minutos (1 a 10080)" },
          texto: { type: "string" },
          id: { type: "string", description: "id do lembrete (cancelar)" }
        }
      }
    }
  }
];

/** Resolve uma mensagem do chat por atalho ou prefixo de id. */
export async function resolverMensagem({ ctx, store, escopo, pedido }) {
  const termo = String(pedido ?? "").trim().toLowerCase();

  if (ATALHOS.has(termo)) return ctx.raw;

  const entradas = await store.ler(escopo, { limite: 0 });
  const achada = entradas.find((item) => item.id === termo || String(item.id).startsWith(termo));
  const id = achada?.id ?? termo;

  if (ctx.id && ctx.id === id) return ctx.raw;

  return buscarMensagem({ id, jid: ctx.chat.id });
}

const limparHtml = (html) =>
  String(html ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

async function ferramentaEnquete({ ctx, args, sock }) {
  const pergunta = String(args?.pergunta ?? "").trim();
  const opcoes = (Array.isArray(args?.opcoes) ? args.opcoes : [])
    .map((opcao) => String(opcao ?? "").trim())
    .filter(Boolean)
    .slice(0, 12);

  if (!pergunta) throw new Error("informe a pergunta");
  if (opcoes.length < 2) throw new Error("precisa de pelo menos 2 opções");

  await sock.sendMessage(
    ctx.chat.id,
    {
      poll: {
        name: pergunta.slice(0, 200),
        values: opcoes,
        selectableCount: args?.multipla ? opcoes.length : 1
      }
    },
    { quoted: ctx.raw }
  );

  return "enquete criada";
}

async function ferramentaReagir({ ctx, args, sock, store, escopo }) {
  const emoji = String(args?.emoji ?? "").trim().slice(0, 8);
  if (!emoji) throw new Error("informe o emoji");

  const alvo = await resolverMensagem({ ctx, store, escopo, pedido: args?.id });
  if (!alvo?.key) return "não achei essa mensagem";

  await sock.sendMessage(ctx.chat.id, {
    react: {
      text: emoji,
      key: {
        remoteJid: ctx.chat.id,
        id: alvo.key.id,
        fromMe: Boolean(alvo.key.fromMe),
        participant: alvo.key.participant
      }
    }
  });

  return `reagi com ${emoji}`;
}

async function ferramentaApagar({ ctx, args, sock, store, escopo }) {
  const alvo = await resolverMensagem({ ctx, store, escopo, pedido: args?.id });
  if (!alvo?.key) return "não achei essa mensagem";

  if (!alvo.key.fromMe && !ctx.bot?.isAdmin) {
    throw new Error("só admin apaga mensagem dos outros");
  }

  await sock.sendMessage(ctx.chat.id, { delete: alvo.key });

  return "mensagem apagada";
}

async function ferramentaLerLink({ args }) {
  const bruto = String(args?.url ?? "").trim();
  if (!bruto) throw new Error("informe a url");

  let url;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(bruto) ? bruto : `https://${bruto}`);
  } catch {
    throw new Error("url inválida");
  }

  if (!/^https?:$/.test(url.protocol)) throw new Error("só http e https");

  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), 9000);

  try {
    const resposta = await fetch(url, {
      signal: controle.signal,
      redirect: "follow",
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; ValleyBot/1.0)",
        "accept-language": "pt-BR,pt;q=0.9,en;q=0.8"
      }
    });

    if (!resposta.ok) return `o site respondeu ${resposta.status}`;

    const tipo = String(resposta.headers.get("content-type") ?? "");
    const corpo = (await resposta.text()).slice(0, LIMITE_BYTES_LINK);

    if (!/html|xml/i.test(tipo)) return cortar(corpo);

    const titulo = (corpo.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1];
    const texto = limparHtml(corpo);

    return cortar(titulo ? `${limparHtml(titulo)}\n\n${texto}` : texto);
  } catch (erro) {
    return `não consegui abrir: ${erro.message}`;
  } finally {
    clearTimeout(timer);
  }
}

async function ferramentaLembrete({ ctx, store, escopo, args }) {
  const acao = String(args?.acao ?? "criar").toLowerCase();

  if (acao === "listar") {
    const pendentes = ((await store.estado(escopo)).lembretes ?? []).filter((item) => !item.enviado);

    if (!pendentes.length) return "nenhum lembrete agendado";

    return pendentes
      .map((item) => `${item.id} · ${new Date(item.quando).toLocaleString("pt-BR")} · ${item.texto}`)
      .join("\n");
  }

  if (acao === "cancelar") {
    const id = String(args?.id ?? "").trim();
    if (!id) throw new Error("informe o id do lembrete");

    let removido = false;

    await store.atualizar(escopo, (estado) => {
      const lista = estado.lembretes ?? [];
      estado.lembretes = lista.filter((item) => item.id !== id && !item.id.startsWith(id));
      removido = estado.lembretes.length !== lista.length;
    });

    return removido ? "lembrete cancelado" : "não achei esse lembrete";
  }

  const minutos = Math.round(Number(args?.minutos));
  const texto = String(args?.texto ?? "").trim();

  if (!Number.isFinite(minutos) || minutos < 1 || minutos > MAX_MINUTOS) {
    throw new Error(`minutos precisa estar entre 1 e ${MAX_MINUTOS}`);
  }

  if (!texto) throw new Error("informe o texto do lembrete");

  const lembrete = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    quando: Date.now() + minutos * 60 * 1000,
    texto: texto.slice(0, 300),
    autor: { id: ctx.sender?.id ?? null, nome: ctx.sender?.name ?? null },
    criado: Date.now(),
    enviado: false
  };

  await store.atualizar(escopo, (estado) => {
    estado.lembretes = [...(estado.lembretes ?? []).filter((item) => !item.enviado), lembrete].slice(
      -LIMITE_LEMBRETES
    );
  });

  const quando = new Date(lembrete.quando).toLocaleString("pt-BR");
  return `lembrete ${lembrete.id} agendado para ${quando}`;
}

export const EXECUTORAS = {
  enquete: ferramentaEnquete,
  reagir: ferramentaReagir,
  apagar: ferramentaApagar,
  ler_link: ferramentaLerLink,
  lembrete: ferramentaLembrete
};

export default EXECUTORAS;
