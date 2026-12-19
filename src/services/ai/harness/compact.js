// src/services/ai/harness/compact.js
// Compactação incremental: resume só o trecho antigo ainda não resumido,
// atualiza a memória do grupo e mantém o histórico recente intacto.
// A própria chamada de compactação respeita o teto de 20k tokens.

import { estimarFerramentas, estimarMensagens, estimarTokens } from "../llm.js";
import { formatarEntrada } from "./prompt.js";

const TETO_COMPACTACAO = 12000;
const MAX_TOKENS_RESUMO = 420;
const CHUNK_MINIMO = 1200;

export const estimarEntradas = (entradas = []) =>
  entradas.reduce((total, entrada) => total + estimarTokens(formatarEntrada(entrada)) + 4, 0);

export const precisaCompactar = ({ mensagens, ferramentas, maxTokens, limite }) =>
  estimarMensagens(mensagens) + estimarFerramentas(ferramentas) + maxTokens > limite;

const instrucao = `Você mantém a memória de um grupo de WhatsApp. Recebe o resumo atual e mensagens novas.
Reescreva o resumo de forma cumulativa, em português, no máximo 14 linhas curtas.
Preserve: quem fez/falou o quê, decisões, combinados, apelidos, relações e assuntos ainda abertos.
Descarte: cumprimentos, ruído, repetições e o que já está no resumo e não mudou.
Não invente. Não use listas numeradas. Não chame ferramentas: responda só com o resumo novo.`;

/** Divide as entradas antigas em blocos que cabem no orçamento da compactação. */
const emBlocos = (entradas, orcamentoTokens) => {
  const blocos = [];
  let atual = [];
  let tamanho = 0;

  for (const entrada of entradas) {
    const custo = estimarTokens(formatarEntrada(entrada)) + 4;

    if (atual.length && tamanho + custo > orcamentoTokens) {
      blocos.push(atual);
      atual = [];
      tamanho = 0;
    }

    atual.push(entrada);
    tamanho += custo;
  }

  if (atual.length) blocos.push(atual);

  return blocos;
};

/**
 * Resume as entradas indicadas e devolve o novo resumo.
 * Qualquer falha (exceção, resposta vazia, modelo tentando usar ferramenta)
 * devolve `falhou: true` — quem chama não pode descartar histórico nesse caso.
 */
async function resumirBlocos({ blocos, resumoInicial, llm, logger, escopo }) {
  let resumo = resumoInicial ?? "";

  for (const bloco of blocos) {
    const base = [
      { role: "system", content: instrucao },
      {
        role: "user",
        content: `Resumo atual:\n${resumo || "(vazio)"}\n\nMensagens novas:\n${bloco
          .map(formatarEntrada)
          .join("\n")}`
      }
    ];

    if (estimarMensagens(base) + MAX_TOKENS_RESUMO > TETO_COMPACTACAO) {
      logger?.warn(`[harness] bloco de compactação grande em ${escopo.id}, cortando metade`);
      bloco.splice(0, Math.ceil(bloco.length / 2));
    }

    let texto = "";

    for (let tentativa = 0; tentativa < 2 && !texto; tentativa += 1) {
      const mensagens =
        tentativa === 0
          ? base
          : [...base, { role: "user", content: "Responda apenas com o texto do resumo. Não use ferramentas." }];

      try {
        const { mensagem } = await llm.conversar({
          mensagens,
          ferramentas: [],
          maxTokens: MAX_TOKENS_RESUMO
        });

        texto = String(mensagem?.content ?? "").trim();
      } catch (erro) {
        logger?.warn(`[harness] compactação falhou em ${escopo.id}:`, erro.message);
        return { resumo, falhou: true };
      }
    }

    if (!texto) return { resumo, falhou: true };

    resumo = texto;
  }

  return { resumo, falhou: false };
}

/** Mantém as entradas mais novas que cabem no orçamento (sem perder o disco). */
const manterNoOrcamento = (entradas, disponivel) => {
  const mantidas = [];
  let total = 0;

  for (let indice = entradas.length - 1; indice >= 0; indice -= 1) {
    const custo = estimarTokens(formatarEntrada(entradas[indice])) + 4;
    if (total + custo > disponivel && mantidas.length >= 3) break;

    mantidas.unshift(entradas[indice]);
    total += custo;
  }

  return mantidas;
};

/**
 * Compacta o histórico do escopo até o prompt caber no orçamento.
 * Retorna as entradas que continuam verbatim.
 */
export async function compactar({
  escopo,
  store,
  estado,
  entradas,
  llm,
  logger,
  ferramentas = [],
  fixo = 0,
  maxTokens,
  limite,
  alvo = 0.6
}) {
  if (!entradas.length) return { entradas, resumo: estado.resumo };

  const custoAtual = estimarEntradas(entradas);
  const disponivel = limite - maxTokens - estimarFerramentas(ferramentas) - fixo;
  const excesso = custoAtual - disponivel;

  if (excesso <= 0) return { entradas, resumo: estado.resumo };

  const precisaLiberar = Math.ceil(excesso + custoAtual * (1 - alvo) * 0.25);
  const corte = [];
  let liberado = 0;

  for (const entrada of entradas) {
    if (liberado >= precisaLiberar) break;
    corte.push(entrada);
    liberado += estimarTokens(formatarEntrada(entrada)) + 4;
  }

  if (!corte.length) return { entradas, resumo: estado.resumo };

  const orcamentoBloco = Math.max(
    CHUNK_MINIMO,
    TETO_COMPACTACAO - estimarTokens(estado.resumo ?? "") - MAX_TOKENS_RESUMO - 400
  );

  const { resumo, falhou } = await resumirBlocos({
    blocos: emBlocos(corte, orcamentoBloco),
    resumoInicial: estado.resumo,
    llm,
    logger,
    escopo
  });

  // Sem resumo não se descarta nada: mantém o máximo que couber no orçamento.
  if (falhou || !String(resumo ?? "").trim()) {
    logger?.warn(`[harness] compactação sem resumo em ${escopo.id}; mantendo histórico no disco`);

    return { entradas: manterNoOrcamento(entradas, disponivel), resumo: estado.resumo };
  }

  const resumidoAte = corte[corte.length - 1].seq;

  await store.atualizar(escopo, (atual) => {
    atual.resumo = resumo;
    atual.resumidoAte = Math.max(atual.resumidoAte ?? 0, resumidoAte);
    atual.compactacoes = (atual.compactacoes ?? 0) + 1;
  });

  await store.podar(escopo, resumidoAte);

  logger?.info(
    `[harness] compactado ${escopo.id}: ${corte.length} mensagens (seq ≤ ${resumidoAte})${falhou ? " [resumo mantido]" : ""}`
  );

  return { entradas: entradas.slice(corte.length), resumo };
}

/**
 * Alívio local durante o loop de ferramentas: descarta o conteúdo dos
 * resultados mais antigos antes de mexer no histórico do grupo.
 */
export function aliviarFerramentas(mensagens, { limite, ferramentas, maxTokens }) {
  const copia = [...mensagens];
  let indice = 0;

  while (precisaCompactar({ mensagens: copia, ferramentas, maxTokens, limite })) {
    const alvo = copia.findIndex(
      (mensagem, posicao) => posicao > 1 && mensagem.role === "tool" && mensagem.content !== "[resultado antigo descartado]"
    );

    if (alvo === -1 || indice > 40) break;

    copia[alvo] = { ...copia[alvo], content: "[resultado antigo descartado]" };
    indice += 1;
  }

  return copia;
}

export default compactar;
