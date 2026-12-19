#!/usr/bin/env node
// Vigia a ponte a cada 10s e anota o que chega. Roda fora do bot.
//   node scripts/ia2-vigia.js            (fica em loop)
//   node scripts/ia2-vigia.js --uma      (checa uma vez e sai)
// Estado em ~/.ia2-seq, log em ~/.ia2-fila.log.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const INTERVALO = Number(process.env.IA2_INTERVALO ?? 10);
const arquivoSeq = process.env.IA2_SEQ ?? path.join(os.homedir(), ".ia2-seq");
const arquivoLog = process.env.IA2_LOG ?? path.join(os.homedir(), ".ia2-fila.log");
const base = (process.env.IA2_URL ?? "http://127.0.0.1:6702").replace(/\/+$/, "");
const token = (() => {
  if (process.env.IA2_TOKEN) return process.env.IA2_TOKEN.trim();

  for (const caminho of ["credentials/env", ".env"]) {
    try {
      const env = fs.readFileSync(path.join(process.cwd(), caminho), "utf8");
      const linha = env.split("\n").find((item) => item.trim().startsWith("IA2_TOKEN="));
      if (linha) return linha.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "");
    } catch {
      // tenta o próximo
    }
  }

  try {
    return fs.readFileSync(path.join(os.homedir(), ".ia2-token"), "utf8").trim();
  } catch {
    return "";
  }
})();

const lerSeq = () => {
  try {
    return Number(fs.readFileSync(arquivoSeq, "utf8").trim()) || 0;
  } catch {
    return 0;
  }
};

const gravarSeq = (valor) => fs.writeFileSync(arquivoSeq, String(valor), "utf8");

const anotar = (item) => {
  const linha = JSON.stringify(item);
  fs.appendFileSync(arquivoLog, `${linha}\n`, "utf8");
  console.log(linha);
};

const checar = async () => {
  const resposta = await fetch(`${base}/esperar?desde=${lerSeq()}&timeout=${INTERVALO}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout((INTERVALO + 30) * 1000)
  });

  const dados = await resposta.json();

  if (!dados.ok) throw new Error(dados.erro ?? "ponte recusou");

  for (const item of dados.itens ?? []) {
    anotar(item);
    gravarSeq(item.seq);
  }

  return (dados.itens ?? []).length;
};

if (process.argv.includes("--uma")) {
  await checar();
  process.exit(0);
}

for (;;) {
  try {
    await checar();
  } catch (erro) {
    console.error(`[vigia] ${erro.message}`);
    await new Promise((seguir) => setTimeout(seguir, INTERVALO * 1000));
  }
}
