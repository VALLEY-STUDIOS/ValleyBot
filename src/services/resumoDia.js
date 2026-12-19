// src/services/resumoDia.js
// Resume o que passou no chat num dia, a partir da fila da ponte.

import fsp from "node:fs/promises";
import path from "node:path";

const PREFIXOS = ["&", "!", "¥", "/", "."];
const TZ = "America/Sao_Paulo";

/** "2026-12-18" no fuso de São Paulo. */
export function chaveDia(data = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(data);
}

const diaDoItem = (ts) => chaveDia(new Date(Number(ts) || 0));

async function lerFila(dataDir) {
  try {
    const bruto = await fsp.readFile(path.join(dataDir, "fila.jsonl"), "utf8");

    return bruto
      .split("\n")
      .filter(Boolean)
      .map((linha) => {
        try {
          return JSON.parse(linha);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

const ehComando = (item) => {
  const texto = String(item.texto ?? "").trim();

  return Boolean(item.comando) || PREFIXOS.some((prefixo) => texto.startsWith(prefixo));
};

export async function montarResumo({ dataDir, dia = chaveDia() } = {}) {
  const itens = (await lerFila(dataDir)).filter((item) => diaDoItem(item.ts) === dia);

  if (!itens.length) return { dia, total: 0, texto: `📊 *${dia}*\n\n_nenhuma mensagem registrada._` };

  const porAutor = new Map();
  const comandos = new Map();
  const assuntos = [];
  let midias = 0;

  for (const item of itens) {
    const nome = item.autor?.nome ?? "?";
    porAutor.set(nome, (porAutor.get(nome) ?? 0) + 1);

    const texto = String(item.texto ?? "").trim();

    if (item.midia) midias += 1;

    if (ehComando(item)) {
      const nome = texto.split(/\s+/)[0].slice(1).toLowerCase();
      if (nome) comandos.set(nome, (comandos.get(nome) ?? 0) + 1);
      continue;
    }

    if (texto) assuntos.push(`${nome}: ${texto.replace(/\s+/g, " ").slice(0, 70)}`);
  }

  const linhas = [];
  linhas.push(`📊 *resumo de ${dia}*`);
  linhas.push("");
  linhas.push(`💬 ${itens.length} mensagens · ${porAutor.size} pessoas${midias ? ` · ${midias} mídias` : ""}`);
  linhas.push("");
  linhas.push("👥 *quem falou*");
  for (const [nome, quantidade] of [...porAutor].sort((a, b) => b[1] - a[1]).slice(0, 6)) {
    linhas.push(` ${nome.slice(0, 14).padEnd(14)} ${quantidade}`);
  }

  if (comandos.size) {
    linhas.push("");
    linhas.push("⌨️ *comandos*");
    linhas.push(
      ` ${[...comandos].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([nome, quantidade]) => `${nome}×${quantidade}`).join(" · ")}`
    );
  }

  if (assuntos.length) {
    linhas.push("");
    linhas.push("🗣️ *do que se falou*");
    for (const assunto of assuntos.slice(-8)) linhas.push(` • ${assunto}`);
  }

  return { dia, total: itens.length, porAutor: Object.fromEntries(porAutor), comandos: Object.fromEntries(comandos), texto: linhas.join("\n") };
}
