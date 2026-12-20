// commands/rich/genai.js
// Primitivos GenAI (pipeline da Meta AI): quiz, texto livre e o catálogo de
// formatos experimentais. Cada formato leva `submessages` como fallback para
// clientes que não renderizam o unifiedResponse.

import { generateGenAIContent, secaoGenAI, secaoQuiz } from "../../src/services/rich/builders.js";
import { CATALOGO, COMPOSTO, TIPOS, QUIZ_DEMO, capacidadesDe } from "../../src/services/rich/genai.js";
import { quotedBody, lines, relayRich } from "../../src/services/rich/relay.js";
import { UserError } from "../../src/core/errors.js";



const semCabecalho = (texto) => {
  const linhas = lines(texto);
  const cabecalho = linhas.find((linha) => linha.startsWith("#"));

  return {
    headerText: cabecalho ? cabecalho.slice(1).trim() : "",
    corpo: linhas.filter((linha) => !linha.startsWith("#"))
  };
};

const lerPerguntas = (corpo) => {
  const perguntas = [];

  for (const linha of corpo) {
    const [pergunta, ...resto] = linha.split("|").map((parte) => parte.trim());

    if (!pergunta || resto.length < 3) continue;

    const explicacao = resto.length > 1 ? resto.pop() : "";
    const correta = Number.parseInt(resto.pop(), 10);

    if (!Number.isInteger(correta) || correta < 1 || correta > resto.length) continue;

    perguntas.push({ pergunta, opcoes: resto, correta: correta - 1, explicacao });
  }

  return perguntas;
};

const enviar = (ctx, { sections, submessages }, headerText, nome) =>
  relayRich(ctx, generateGenAIContent(sections, { headerText, submessages, capabilities: capacidadesDe([nome]) }));

const genai = {
  name: "genai",
  aliases: ["gen", "primitive"],
  category: "rich",
  description: "Envia primitivos GenAI: quiz, texto livre ou o catálogo de formatos.",
  usage: `genai ${TIPOS.slice(0, 4).join(" | ")} | ... | tudo (marcando o texto)`,

  async execute(ctx) {
    const tipo = (ctx.args?.[0] ?? "tudo").toLowerCase();
    const { headerText, corpo } = semCabecalho(quotedBody(ctx));

    if (tipo === "quiz") {
      const perguntas = lerPerguntas(corpo);
      const quiz = perguntas.length ? { ...QUIZ_DEMO, perguntas } : QUIZ_DEMO;

      await relayRich(ctx, generateGenAIContent([secaoQuiz(quiz)], { headerText }));
      return;
    }

    if (tipo === "texto") {
      if (!corpo.length) throw new UserError("Marque o texto que deve virar seção GenAI.");

      await relayRich(ctx, generateGenAIContent([secaoGenAI("Single", {
        text: corpo.join("\n"),
        __typename: "GenAIMetadataTextPrimitive"
      })], { headerText }));
      return;
    }

    if (tipo === "tudo") {
      const sections = [secaoQuiz(QUIZ_DEMO)];
      const submessages = [];

      for (const nome of COMPOSTO) {
        const montado = CATALOGO[nome]();
        sections.push(...montado.sections);
        submessages.push(...montado.submessages);
      }

      await relayRich(
        ctx,
        generateGenAIContent(sections, {
          headerText: headerText || "GenAI primitives",
          submessages,
          capabilities: capacidadesDe(COMPOSTO)
        })
      );

      return;
    }

    const montar = CATALOGO[tipo];

    if (!montar) throw new UserError(`Formatos: ${TIPOS.join(", ")}, quiz, texto ou tudo.`);

    await enviar(ctx, montar(), headerText || `GenAI primitives · ${tipo}`, tipo);
  }
};

export default [genai];
