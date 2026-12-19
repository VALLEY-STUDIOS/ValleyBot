#!/usr/bin/env node
// Cliente da ponte ia2: roda fora do bot (no meu lado) e fala com o HTTP do bot.
//
//   node scripts/ia2-cliente.js estado
//   node scripts/ia2-cliente.js pendentes [desde] [limite]
//   node scripts/ia2-cliente.js esperar [desde] [timeoutSeg]
//   node scripts/ia2-cliente.js responder <jid> <texto> [--a=<seq|id>]
//   node scripts/ia2-cliente.js acao '{"jid":"...","acao":"react","emoji":"🔥"}'
//
// URL em IA2_URL (padrão http://127.0.0.1:6702) e token em IA2_TOKEN.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const base = (process.env.IA2_URL ?? "http://127.0.0.1:6702").replace(/\/+$/, "");

const token = (() => {
  if (process.env.IA2_TOKEN) return process.env.IA2_TOKEN;

  for (const arquivo of ["credentials/env", ".env"]) {
    try {
      const env = fs.readFileSync(arquivo, "utf8");
      const linha = env.split("\n").find((item) => item.trim().startsWith("IA2_TOKEN="));
      if (linha) return linha.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "");
    } catch {
      // tenta o próximo
    }
  }

  for (const arquivo of [path.join(os.homedir(), ".ia2-token"), ".ia2-token"]) {
    try {
      return fs.readFileSync(arquivo, "utf8").trim();
    } catch {
      /* tenta o próximo */
    }
  }

  return "";
})();

const chamar = async (rota, { metodo = "GET", corpo } = {}) => {
  const resposta = await fetch(`${base}${rota}`, {
    method: metodo,
    headers: {
      authorization: `Bearer ${token}`,
      ...(corpo ? { "content-type": "application/json" } : {})
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(120000)
  });

  const texto = await resposta.text();

  try {
    return JSON.parse(texto);
  } catch {
    return { status: resposta.status, texto };
  }
};

const [comando, ...args] = process.argv.slice(2);

const imprimir = (dados) => console.log(JSON.stringify(dados, null, 2));

switch (comando) {
  case "estado":
    imprimir(await chamar("/estado"));
    break;

  case "pendentes":
    imprimir(await chamar(`/pendentes?desde=${Number(args[0] ?? 0)}&limite=${Number(args[1] ?? 20)}`));
    break;

  case "esperar":
    imprimir(await chamar(`/esperar?desde=${Number(args[0] ?? 0)}&timeout=${Number(args[1] ?? 25)}`));
    break;

  case "responder": {
    const [jid, ...resto] = args;
    const marca = resto.find((item) => item.startsWith("--a="));
    const texto = resto.filter((item) => !item.startsWith("--a=")).join(" ");

    imprimir(await chamar("/responder", { metodo: "POST", corpo: { jid, texto, responder_a: marca?.slice(4) } }));
    break;
  }

  case "acao":
    imprimir(await chamar("/acao", { metodo: "POST", corpo: JSON.parse(args.join(" ") || "{}") }));
    break;

  default:
    console.log("uso: estado | pendentes | esperar | responder <jid> <texto> | acao <json>");
    process.exit(comando ? 1 : 0);
}
