// src/services/social/index.js
// Um lugar só pra achar plataforma, buscar, ler info e baixar.

import { mkdir } from "node:fs/promises";
import path from "node:path";

import { UserError } from "../../core/errors.js";

import { ytdlp } from "./exec.js";
import * as instagram from "./instagram.js";
import * as kwai from "./kwai.js";
import * as tiktok from "./tiktok.js";
import * as youtube from "./youtube.js";

import { dataPath } from "../../core/paths.js";

const LISTA = [
  { chave: "youtube", nome: "YouTube", icone: "▶️", fonte: "YT", aliases: ["yt", "youtube", "you", "video"], servico: youtube },
  { chave: "instagram", nome: "Instagram", icone: "📸", fonte: "IG", aliases: ["ig", "insta", "instagram", "reels"], servico: instagram },
  { chave: "tiktok", nome: "TikTok", icone: "🎵", fonte: "TT", aliases: ["tt", "tiktok", "tik"], servico: tiktok },
  { chave: "kwai", nome: "Kwai", icone: "🎬", fonte: "KWAI", aliases: ["kwai", "kw"], servico: kwai }
];

export const plataformas = () => LISTA;

export const resolver = (texto) => {
  const valor = String(texto ?? "").toLowerCase();

  return LISTA.find((plataforma) => plataforma.aliases.includes(valor) || plataforma.chave === valor) ?? null;
};

export const identificar = (url) => {
  const valor = String(url ?? "");

  if (/(?:youtube\.com|youtu\.be)/i.test(valor)) return resolver("youtube");
  if (/instagram\.com/i.test(valor)) return resolver("instagram");
  if (/tiktok\.com/i.test(valor)) return resolver("tiktok");
  if (/kwai\.com/i.test(valor)) return resolver("kwai");

  return null;
};

const CACHE = new Map();
const CACHE_MS = 5 * 60 * 1000;

export async function pesquisar(plataforma, termo, limite = 10) {
  const chave = `${plataforma.chave}:${String(termo ?? "").toLowerCase()}:${limite}`;
  const guardado = CACHE.get(chave);

  if (guardado && guardado.expira > Date.now()) return guardado.valor;

  const resultados = (await plataforma.servico.buscar(termo, limite)).slice(0, limite);

  CACHE.set(chave, { valor: resultados, expira: Date.now() + CACHE_MS });

  return resultados;
}

export async function info(url) {
  const plataforma = identificar(url);

  if (!plataforma) throw new UserError("Só trabalho com link do YouTube, Instagram, TikTok e Kwai.");

  return { plataforma, ...(await plataforma.servico.info(url)) };
}

export async function detalhes(url) {
  const plataforma = identificar(url);

  if (!plataforma) throw new UserError("Só trabalho com link do YouTube, Instagram, TikTok e Kwai.");

  const servico = plataforma.servico;

  return { plataforma, ...(await (servico.detalhes ? servico.detalhes(url) : servico.info(url))) };
}

export async function baixar(url) {
  const plataforma = identificar(url);

  if (!plataforma) throw new UserError("Só baixo do YouTube, Instagram, TikTok e Kwai.");

  const dados = await plataforma.servico.baixar(url);
  const detalhes = dados.titulo ? {} : await plataforma.servico.info(url).catch(() => ({}));

  return { plataforma, ...detalhes, ...dados, url };
}

const TMP = dataPath("tmp", "social");

// Instagram/TikTok/Kwai não têm extrator próprio de áudio: o yt-dlp resolve.
const audioGenerico = async (url) => {
  await mkdir(TMP, { recursive: true });

  const arquivo = path.join(TMP, `audio-${Date.now()}.mp3`);

  await ytdlp(["-x", "--audio-format", "mp3", "--audio-quality", "0", "-o", arquivo, url]);

  return { arquivo };
};

export async function baixarAudio(url) {
  const plataforma = identificar(url);

  if (!plataforma) throw new UserError("Só baixo do YouTube, Instagram, TikTok e Kwai.");

  const dados = plataforma.servico.baixarAudio
    ? await plataforma.servico.baixarAudio(url)
    : await audioGenerico(url);

  return { plataforma, ...dados, url };
}

export default { plataformas, resolver, identificar, pesquisar, info, detalhes, baixar, baixarAudio };
