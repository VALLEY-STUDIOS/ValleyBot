// src/services/social/youtube-cobalt.js
// Fallback do YouTube via cobalt (https://github.com/imputnet/cobalt).
// Configuração: COBALT_API_URLS="https://minha.instancia,https://outra" e COBALT_API_KEY (opcional).

import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { UserError } from "../../core/errors.js";

import { dataPath } from "../../core/paths.js";

const TMP = dataPath("tmp", "social");
const DIRETORIO = "https://instances.cobalt.best/api/instances.json";

const proprias = () =>
  String(process.env.COBALT_API_URLS ?? "")
    .split(",")
    .map((valor) => valor.trim().replace(/\/+$/, ""))
    .filter(Boolean);

const doDiretorio = async () => {
  const dados = await fetch(DIRETORIO, { signal: AbortSignal.timeout(10000) })
    .then((resposta) => (resposta.ok ? resposta.json() : null))
    .catch(() => null);

  const lista = Array.isArray(dados) ? dados : (dados?.instances ?? []);

  return lista
    .filter((item) => item?.api && (!item.services || item.services.includes?.("youtube")))
    .map((item) => String(item.api).replace(/\/+$/, ""))
    .slice(0, 6);
};

export const disponivel = () => proprias().length > 0;

export async function baixar(url) {
  const chave = String(process.env.COBALT_API_KEY ?? "").trim();
  const instancias = proprias();

  if (!instancias.length) throw new UserError("cobalt não configurado.");

  const candidatas = instancias.concat(await doDiretorio());

  for (const base of candidatas) {
    const resposta = await fetch(`${base}/`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        ...(chave ? { authorization: `Api-Key ${chave}` } : {})
      },
      body: JSON.stringify({ url, videoQuality: "720", filenameStyle: "basic" }),
      signal: AbortSignal.timeout(25000)
    }).catch(() => null);

    if (!resposta?.ok) continue;

    const dados = await resposta.json().catch(() => null);
    const alvo = dados?.url;

    if (!alvo) continue;

    await mkdir(TMP, { recursive: true });

    const arquivo = path.join(TMP, `yt-cobalt-${Date.now()}.mp4`);
    const midia = await fetch(alvo, { signal: AbortSignal.timeout(180000) }).catch(() => null);

    if (!midia?.ok || !midia.body) continue;

    await pipeline(Readable.fromWeb(midia.body), createWriteStream(arquivo));

    return { arquivo, titulo: dados.filename ?? "" };
  }

  throw new UserError("nenhuma instância do cobalt respondeu.");
}

export default { baixar, disponivel };
