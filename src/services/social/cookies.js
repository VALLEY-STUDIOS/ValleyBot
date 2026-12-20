// src/services/social/cookies.js
// Gera cookies do navegador em formato Netscape pro yt-dlp usar.

import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { comPagina } from "./navegador.js";

import { dataPath } from "../../core/paths.js";

const PASTA = dataPath("tmp", "cookies");
const VALIDADE = 30 * 60 * 1000;

const netscape = (cookies) =>
  [
    "# Netscape HTTP Cookie File",
    ...cookies.map((cookie) =>
      [
        cookie.domain,
        cookie.domain.startsWith(".") ? "TRUE" : "FALSE",
        cookie.path ?? "/",
        cookie.secure ? "TRUE" : "FALSE",
        Math.floor(cookie.expires > 0 ? cookie.expires : Date.now() / 1000 + 86400),
        cookie.name,
        cookie.value
      ].join("\t")
    )
  ].join("\n") + "\n";

export async function cookiesDe(site, url) {
  await mkdir(PASTA, { recursive: true });

  const arquivo = path.join(PASTA, `${site}.txt`);
  const idade = await stat(arquivo)
    .then((info) => Date.now() - info.mtimeMs)
    .catch(() => Infinity);

  if (idade < VALIDADE) return arquivo;

  const cookies = await comPagina(url, { espera: 4000 }, async (pagina) => {
    const sessao = await pagina.createCDPSession();
    const { cookies: lista } = await sessao.send("Network.getAllCookies");

    return lista;
  });

  await writeFile(arquivo, netscape(cookies));

  return arquivo;
}

export default { cookiesDe };
