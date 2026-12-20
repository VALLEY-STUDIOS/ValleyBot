// src/services/social/kwai.js
// O yt-dlp não tem extrator do Kwai: leio a página no navegador e uso o
// og:video / dados do Nuxt pra pegar o arquivo.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { UserError } from "../../core/errors.js";
import { comPagina } from "./navegador.js";

import { dataPath } from "../../core/paths.js";

const TMP = dataPath("tmp", "social");
const LIMITE = 80 * 1024 * 1024;

const ler = (pagina) =>
  pagina.evaluate(() => {
    const meta = (nome) => document.querySelector(`meta[property="${nome}"], meta[name="${nome}"]`)?.content ?? "";
    const nuxt = window.__NUXT__;

    let video = meta("og:video") || meta("og:video:url") || meta("og:video:secure_url");

    if (!video && nuxt) {
      const achados = [];

      const andar = (no) => {
        if (!no || typeof no !== "object" || achados.length > 20) return;

        for (const [chave, valor] of Object.entries(no)) {
          if (typeof valor === "string" && /\.mp4/i.test(valor) && /^https?:/i.test(valor)) achados.push(valor);
          else andar(valor);
        }
      };

      andar(nuxt);
      video = achados[0] ?? "";
    }

    return {
      titulo: meta("og:title") || document.title,
      autor: meta("og:site_name") || "",
      capa: meta("og:image"),
      video
    };
  });

export async function info(url) {
  const dados = await comPagina(url, { espera: 6000 }, ler);

  if (!dados?.titulo) throw new UserError("Não consegui ler esse link do Kwai.");

  return { titulo: dados.titulo.slice(0, 140), autor: dados.autor, capa: dados.capa, url };
}

export async function baixar(url) {
  const pacote = await comPagina(url, { espera: 6000 }, (pagina) =>
    pagina.evaluate(async (limite) => {
      const meta = (nome) => document.querySelector(`meta[property="${nome}"], meta[name="${nome}"]`)?.content ?? "";
      const alvo = meta("og:video") || meta("og:video:url") || meta("og:video:secure_url");

      if (!alvo) return { erro: "sem vídeo na página" };

      const resposta = await fetch(alvo, { credentials: "include" });

      if (!resposta.ok) return { erro: `status ${resposta.status}` };

      const bytes = new Uint8Array(await resposta.arrayBuffer());

      if (bytes.length > limite) return { erro: "vídeo grande demais" };

      let binario = "";
      const passo = 0x8000;

      for (let indice = 0; indice < bytes.length; indice += passo) {
        binario += String.fromCharCode.apply(null, bytes.subarray(indice, indice + passo));
      }

      return {
        base64: btoa(binario),
        titulo: meta("og:title") || document.title,
        capa: meta("og:image")
      };
    }, LIMITE)
  );

  if (!pacote?.base64) throw new UserError(`Não consegui baixar do Kwai (${pacote?.erro ?? "sem resposta"}).`);

  await mkdir(TMP, { recursive: true });

  const arquivo = path.join(TMP, `kwai-${Date.now()}.mp4`);

  await writeFile(arquivo, Buffer.from(pacote.base64, "base64"));

  return { arquivo, titulo: pacote.titulo, capa: pacote.capa, url };
}

export async function buscar() {
  throw new UserError("A busca do Kwai não abre sem login; manda o link do vídeo que eu baixo.");
}

export default { buscar, info, baixar };
