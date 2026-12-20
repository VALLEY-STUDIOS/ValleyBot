// src/services/cafeMensal.js
// Guarda a média mensal publicada na tabela do CCCV, mês a mês.
// É a fonte confiável do histórico: vem do HTML, não do OCR dos PDFs.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import { dataPath } from "../core/paths.js";

const ARQUIVO = dataPath("cafe", "mensal.json");
const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"
];

const INDICE_MES = new Map(MESES.map((nome, indice) => [nome, indice + 1]));
INDICE_MES.set("marco", 3);

const numero = (valor) => {
  const n = Number(String(valor ?? "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/** "Dezembro de 2026" → { ano: 2026, mes: 12 } */
export function periodoParaChave(periodo) {
  const texto = String(periodo ?? "").toLowerCase();
  const mes = [...INDICE_MES].find(([nome]) => texto.includes(nome))?.[1];
  const ano = Number(texto.match(/(\d{4})/)?.[1]);

  if (!mes || !ano) return null;

  return { ano, mes };
}

export async function lerHistorico() {
  try {
    const bruto = JSON.parse(await readFile(ARQUIVO, "utf8"));
    return Object.entries(bruto)
      .map(([chave, media]) => {
        const [ano, mes] = chave.split("-").map(Number);

        if (!ano || !mes) return null;

        return {
          ano,
          mes,
          mesNome: MESES[mes - 1].replace(/^./, (letra) => letra.toUpperCase()),
          media: Object.fromEntries(
            Object.entries(media).map(([tipo, valor]) => [
              tipo,
              typeof valor === "number" ? valor : numero(valor)
            ])
          )
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.ano - b.ano || a.mes - b.mes);
  } catch {
    return [];
  }
}

export async function registrarMedia({ periodo, media } = {}) {
  const chave = periodoParaChave(periodo);
  const limpo = Object.fromEntries(
    Object.entries(media ?? {}).filter(([, valor]) => Number.isFinite(Number(valor)))
  );

  if (!chave || !Object.keys(limpo).length) return null;

  const id = `${chave.ano}-${String(chave.mes).padStart(2, "0")}`;

  try {
    let atual = {};

    try {
      atual = JSON.parse(await readFile(ARQUIVO, "utf8"));
    } catch {
      atual = {};
    }

    atual[id] = limpo;
    await mkdir(dirname(ARQUIVO), { recursive: true });
    await writeFile(ARQUIVO, `${JSON.stringify(atual, null, 2)}\n`, "utf8");

    return id;
  } catch (erro) {
    console.warn("[CAFÉ MENSAL] não gravei:", erro.message);
    return null;
  }
}
