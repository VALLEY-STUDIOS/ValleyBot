#!/usr/bin/env node
// Lê as últimas N mensagens da ponte e monta o contexto de uma vez,
// separando o que é comando do bot, o que é conversa e o que é para o agente.

import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const ler = (caminho) => {
  try {
    return readFileSync(caminho, "utf8");
  } catch {
    return "";
  }
};

const tokenDoArquivo = () =>
  ["credentials/env", ".env"]
    .map((caminho) => ler(caminho).match(/^IA2_TOKEN=(.*)$/m)?.[1]?.trim())
    .find(Boolean) ?? "";

const token =
  process.env.IA2_TOKEN ||
  tokenDoArquivo() ||
  ler(`${homedir()}/.ia2-token`).trim();

const base = process.env.IA2_URL ?? "http://127.0.0.1:6702";
const quantidade = Number(process.argv[2] ?? 25);
const prefixos = ["&", "!", "¥", "/", "."];

const pedir = async (rota) => {
  const resposta = await fetch(`${base}${rota}`, { headers: { authorization: `Bearer ${token}` } });

  if (!resposta.ok) throw new Error(`${rota} → ${resposta.status}`);

  return resposta.json();
};

const { seq } = await pedir("/estado");
const desde = Math.max(0, seq - quantidade);
const { itens } = await pedir(`/pendentes?desde=${desde}&limite=${quantidade + 10}`);

const rotulo = (item) => {
  const texto = String(item.texto ?? "").trim();

  if (item.paraAgente) return "AGENTE";
  if (item.comando || prefixos.some((prefixo) => texto.startsWith(prefixo))) return "COMANDO";
  if (item.citado) return "RESPOSTA";
  if (!texto && item.midia) return "MIDIA";
  return "CONVERSA";
};

for (const item of itens) {
  const texto = String(item.texto ?? "").replace(/\s+/g, " ").slice(0, 160);
  const extras = [item.midia, item.citado ? `citou ${item.citado}` : null].filter(Boolean).join(" · ");

  console.log(`${String(item.seq).padStart(4)} ${rotulo(item).padEnd(8)} ${String(item.autor?.nome ?? "?").slice(0, 12).padEnd(12)} ${texto}${extras ? `  [${extras}]` : ""}`);
}

console.log(`\nseq atual: ${seq} | lendo de ${desde}`);
