// src/services/ai/harness/scope.js
// Escopo de execução da harness: um diretório por conversa, derivado do JID.
// Todo caminho usado pelas ferramentas nasce daqui — o modelo nunca informa
// um grupo, e nenhuma operação sai da pasta do próprio escopo.

import fs from "node:fs";
import path from "node:path";

const CARACTERES_INVALIDOS = /[^a-zA-Z0-9._@-]+/g;

export const idDoEscopo = (jid) =>
  String(jid ?? "desconhecido").replace(CARACTERES_INVALIDOS, "_").slice(0, 120);

export function criarEscopo({ jid, baseDir, tipo = "grupo" }) {
  const id = idDoEscopo(jid);
  const dir = path.join(baseDir, id);
  const filesDir = path.join(dir, "files");

  fs.mkdirSync(filesDir, { recursive: true });

  return {
    id,
    jid: String(jid),
    tipo,
    dir,
    filesDir,
    historicoPath: path.join(dir, "historico.jsonl"),
    estadoPath: path.join(dir, "estado.json"),
    midiaDir: path.join(dir, "midia")
  };
}

const dentroDe = (base, alvo) => alvo === base || alvo.startsWith(base + path.sep);

/**
 * Resolve um caminho relativo dentro do workspace do escopo.
 * Rejeita absolutos, `..`, escapes por symlink e nomes com NUL.
 */
export function resolverCaminho(escopo, relativo = "") {
  const bruto = String(relativo ?? "").trim();

  if (bruto.includes("\0")) throw new Error("caminho inválido");
  if (bruto.startsWith("~")) throw new Error("atalho de home não é permitido");

  const base = fs.realpathSync(escopo.filesDir);

  // Caminho absoluto só é aceito quando aponta para dentro do próprio workspace.
  let relativoFinal = bruto;

  if (path.isAbsolute(bruto)) {
    const dentro = path.relative(base, bruto);

    if (dentro.startsWith("..") || path.isAbsolute(dentro)) {
      throw new Error(`use caminhos relativos a ${base}`);
    }

    relativoFinal = dentro || ".";
  }

  const alvo = path.resolve(base, relativoFinal || ".");

  if (!dentroDe(base, alvo)) throw new Error("caminho fora do workspace do grupo");

  let real = alvo;

  try {
    real = fs.realpathSync(alvo);
  } catch {
    try {
      real = path.join(fs.realpathSync(path.dirname(alvo)), path.basename(alvo));
    } catch {
      real = alvo;
    }
  }

  if (!dentroDe(base, real)) throw new Error("caminho fora do workspace do grupo");

  return { absoluto: real, relativo: path.relative(base, real) || "." };
}

export const CODIGO_DIRS = ["src", "scripts", "plugins", "docs"];
export const CODIGO_ARQUIVOS = ["bot.js", "start.sh", "package.json"];

export function raizCodigo(config) {
  return fs.realpathSync(path.resolve(config?.root ?? process.cwd()));
}

/** Caminho dentro do código do próprio bot (só o dono usa, via `onde: "bot"`). */
export function resolverCodigo(config, relativo = "") {
  const base = raizCodigo(config);
  const bruto = String(relativo ?? "").trim();

  if (bruto.includes("\0")) throw new Error("caminho inválido");
  if (bruto.startsWith("~")) throw new Error("atalho de home não é permitido");

  const alvo = path.resolve(base, bruto || ".");
  const normalizado = path.relative(base, alvo);

  if (path.isAbsolute(normalizado) || normalizado.startsWith("..")) {
    throw new Error("caminho fora do projeto");
  }

  if (normalizado) {
    const primeiro = normalizado.split(path.sep)[0];

    if (!CODIGO_DIRS.includes(primeiro) && !CODIGO_ARQUIVOS.includes(primeiro)) {
      throw new Error(`só mexo em ${[...CODIGO_DIRS, ...CODIGO_ARQUIVOS].join(", ")}`);
    }
  }

  let real = alvo;

  try {
    real = fs.realpathSync(alvo);
  } catch {
    try {
      real = path.join(fs.realpathSync(path.dirname(alvo)), path.basename(alvo));
    } catch {
      real = alvo;
    }
  }

  if (!dentroDe(base, real)) throw new Error("caminho fora do projeto");

  return { absoluto: real, relativo: path.relative(base, real) || ".", raiz: base };
}

export default criarEscopo;
