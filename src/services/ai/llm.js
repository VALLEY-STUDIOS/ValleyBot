// src/services/ai/llm.js
// Cliente do provedor compatível com OpenAI + orçamento conservador de tokens.
// O provedor usado pelo bot anuncia 20k de contexto; toda requisição (inclusive
// as auxiliares de compactação) precisa caber nesse limite.

import OpenAI from "openai";

export const CONTEXTO_MAX = 20000;
export const RESERVA_RESPOSTA = 1200;
export const MARGEM_SEGURANCA = 600;
export const ORCAMENTO_PROMPT = CONTEXTO_MAX - RESERVA_RESPOSTA - MARGEM_SEGURANCA;

// ~3.3 caracteres por token em português: erra para cima, nunca para baixo.
export const estimarTokens = (texto = "") => Math.ceil(String(texto).length / 3.3) + 2;

export const estimarConteudo = (conteudo) => {
  if (typeof conteudo === "string") return estimarTokens(conteudo);
  if (!Array.isArray(conteudo)) return 0;

  return conteudo.reduce((total, parte) => {
    if (parte?.type === "text") return total + estimarTokens(parte.text);
    return total + 800;
  }, 0);
};

export const estimarMensagens = (mensagens = []) =>
  mensagens.reduce(
    (total, mensagem) =>
      total +
      estimarConteudo(mensagem?.content) +
      estimarTokens(mensagem?.reasoning_content ?? "") +
      6,
    0
  );

export const estimarFerramentas = (ferramentas = []) =>
  ferramentas.length ? estimarTokens(JSON.stringify(ferramentas)) : 0;

export const estimarRequisicao = ({ mensagens = [], ferramentas = [], maxTokens = RESERVA_RESPOSTA } = {}) =>
  estimarMensagens(mensagens) + estimarFerramentas(ferramentas) + maxTokens;

const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const recuperavel = (erro) => {
  const status = erro?.status ?? 0;
  const texto = String(erro?.message ?? "");

  return (
    status === 429 ||
    status === 408 ||
    status >= 500 ||
    /timed out|timeout|rate.?limit|freeusagelimit|upstream error/i.test(texto)
  );
};

export class LlmError extends Error {
  constructor(mensagem, { status = 0, causa } = {}) {
    super(mensagem);
    this.name = "LlmError";
    this.status = status;
    this.causa = causa;
  }
}

const cabecalho = (erro, nome) => {
  const bruto = erro?.headers?.[nome] ?? erro?.headers?.get?.(nome);
  return bruto ?? null;
};

/** Espera pedida pelo provedor (Retry-After / reset de cota) ou backoff exponencial. */
const esperaDoErro = (erro, tentativa) => {
  const segundos = Number(cabecalho(erro, "retry-after"));

  if (Number.isFinite(segundos) && segundos > 0) {
    return Math.min(segundos * 1000, 15000);
  }

  const reset = cabecalho(erro, "x-opencode-quota-reset");
  const restante = reset ? Date.parse(reset) - Date.now() : 0;

  if (Number.isFinite(restante) && restante > 0) {
    return Math.min(restante, 15000);
  }

  return Math.min(6000, 1200 * 2 ** tentativa) + Math.round(Math.random() * 500);
};

export function criarCliente({
  apiKey,
  baseURL,
  model,
  modelos = [],
  maxTokens = RESERVA_RESPOSTA,
  temperatura = 0.7,
  timeoutMs = 60000,
  tentativas = 1,
  logger
} = {}) {
  if (!apiKey) throw new LlmError("chave de API ausente (VALLEY_KEY)");

  const client = new OpenAI({ apiKey, baseURL, maxRetries: 0 });
  const cadeia = [...new Set([model, ...modelos].filter(Boolean))];
  let atual = 0;

  return {
    get model() {
      return cadeia[atual];
    },
    get modelos() {
      return [...cadeia];
    },
    maxTokens,

    async conversar({ mensagens, ferramentas = [], maxTokens: limite = maxTokens, aoDelta } = {}) {
      let ultimoErro;

      for (let salto = 0; salto < cadeia.length; salto += 1) {
        const indice = (atual + salto) % cadeia.length;
        const modelo = cadeia[indice];

        const payload = {
          model: modelo,
          messages: mensagens,
          max_tokens: limite,
          temperature: temperatura
        };

        if (ferramentas.length) {
          payload.tools = ferramentas;
          payload.tool_choice = "auto";
        }

        for (let tentativa = 0; tentativa <= tentativas; tentativa += 1) {
          try {
            const resposta =
              typeof aoDelta === "function"
                ? await conversarComStream({ client, payload, aoDelta, timeoutMs })
                : await conversarSemStream({ client, payload, timeoutMs });

            atual = indice;
            return resposta;
          } catch (erro) {
            ultimoErro = erro;

            if (!recuperavel(erro)) {
              throw new LlmError(erro?.error?.message ?? erro?.message ?? "falha ao consultar o modelo", {
                status: erro?.status ?? 0,
                causa: erro
              });
            }

            if (tentativa < tentativas) {
              await dormir(esperaDoErro(erro, tentativa));
            }
          }
        }

        if (cadeia.length > 1) {
          const proximo = cadeia[(indice + 1) % cadeia.length];
          logger?.warn?.(`[ia] modelo ${modelo} indisponível (${ultimoErro?.status ?? "?"}); tentando ${proximo}`);
        }
      }

      throw new LlmError(
        ultimoErro?.error?.message ?? ultimoErro?.message ?? "falha ao consultar o modelo",
        { status: ultimoErro?.status ?? 0, causa: ultimoErro }
      );
    }
  };
}

async function conversarSemStream({ client, payload, timeoutMs }) {
  const resposta = await client.chat.completions.create(payload, { timeout: timeoutMs });
  const escolha = resposta.choices?.[0];

  return {
    mensagem: escolha?.message ?? { role: "assistant", content: "" },
    motivo: escolha?.finish_reason ?? null,
    uso: resposta.usage ?? null
  };
}

/** Consome o SSE acumulando texto, raciocínio e tool_calls. */
async function conversarComStream({ client, payload, aoDelta, timeoutMs }) {
  const stream = await client.chat.completions.create(
    { ...payload, stream: true, stream_options: { include_usage: true } },
    { timeout: timeoutMs }
  );

  let conteudo = "";
  let raciocinio = "";
  let motivo = null;
  let uso = null;
  const chamadas = [];

  for await (const chunk of stream) {
    if (chunk.usage) uso = chunk.usage;

    const escolha = chunk.choices?.[0];
    if (!escolha) continue;

    motivo = escolha.finish_reason ?? motivo;

    const delta = escolha.delta ?? {};

    if (delta.reasoning_content) {
      raciocinio += delta.reasoning_content;
      aoDelta({ tipo: "raciocinio", texto: delta.reasoning_content });
    }

    if (delta.content) {
      conteudo += delta.content;
      aoDelta({ tipo: "texto", texto: delta.content });
    }

    for (const [posicao, pedaco] of (delta.tool_calls ?? []).entries()) {
      const indice = Number.isInteger(pedaco.index) ? pedaco.index : posicao;
      const atual = (chamadas[indice] ??= {
        id: "",
        type: "function",
        function: { name: "", arguments: "" }
      });

      if (pedaco.id) atual.id = pedaco.id;
      if (pedaco.function?.name) atual.function.name += pedaco.function.name;
      if (pedaco.function?.arguments) atual.function.arguments += pedaco.function.arguments;
    }
  }

  const toolCalls = chamadas.filter(Boolean).map((chamada, indice) => ({
    ...chamada,
    id: chamada.id || `call_${Date.now()}_${indice}`
  }));

  return {
    mensagem: {
      role: "assistant",
      content: conteudo || null,
      ...(toolCalls.length ? { tool_calls: toolCalls } : {})
    },
    motivo,
    uso,
    raciocinio
  };
}

export default criarCliente;
