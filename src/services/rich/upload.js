/**
 * Scraper de upload para postimg.cc (upload anônimo, sem conta)
 * Versão ESM (import/export)
 *
 * Fluxo:
 *  1. GET https://postimg.cc/  -> pega cookies de sessão + token anônimo embutido no HTML
 *  2. POST https://postimg.cc/json (multipart) -> envia o buffer, recebe a URL da página de resultado
 *  3. GET na página pública da imagem -> extrai o href do botão "Transferir imagem original"
 *     (esse href é o link direto pro arquivo, ex: https://i.postimg.cc/XXXXX/arquivo.png)
 *
 * Instalação:
 *   npm install axios form-data tough-cookie axios-cookiejar-support cheerio
 */

import axios from 'axios';
import FormData from 'form-data';
import { CookieJar } from 'tough-cookie';
import { wrapper } from 'axios-cookiejar-support';
import * as cheerio from 'cheerio';
import crypto from 'crypto';

const BASE_URL = 'https://postimg.cc';

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
};

function createClient() {
  const jar = new CookieJar();
  const client = wrapper(
    axios.create({
      jar,
      withCredentials: true,
      headers: BROWSER_HEADERS,
    })
  );
  return client;
}

function randomUploadSession() {
  return crypto.randomBytes(16).toString('hex'); // 32 caracteres
}

function extractToken(html) {
  const patterns = [
    /"token"\s*,\s*"([a-zA-Z0-9]+)"/,
    /name=["']token["']\s+value=["']([a-zA-Z0-9]+)["']/,
    /token["']?\s*:\s*["']([a-zA-Z0-9]+)["']/,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return match[1];
  }

  return null;
}

/**
 * A página pública da imagem (ex: postimg.cc/8jMsGgjr, sem hash) tem um botão
 * "Transferir imagem original" cujo href já é o link direto pro arquivo.
 */
function extractDownloadLink(html) {
  const $ = cheerio.load(html);

  // Procura por link cujo texto contenha "Transferir" / "Download"
  let href = null;
  $('a').each((_, el) => {
    const text = $(el).text().trim().toLowerCase();
    if (text.includes('transferir') || text.includes('download')) {
      href = $(el).attr('href');
      return false; // para no primeiro match
    }
  });

  return href;
}

/**
 * Faz upload de uma imagem (buffer) para o postimg.cc e retorna o link direto
 * (o link de download do arquivo original).
 *
 * @param {Buffer} buffer - Buffer com os dados binários da imagem.
 * @param {string} fileName - Nome do arquivo (ex: "foto.png").
 * @returns {Promise<{ directLink: string, pageUrl: string }>}
 */
export async function uploadImage(buffer, fileName = 'image.png') {
  if (!Buffer.isBuffer(buffer)) {
    throw new Error('O parâmetro "buffer" precisa ser um Buffer.');
  }

  const client = createClient();

  // 1. Pega a página inicial pra obter cookies de sessão + token
  const homeResponse = await client.get(`${BASE_URL}/`);
  const token = extractToken(homeResponse.data);

  // 2. Monta o multipart igual ao formulário do site
  const form = new FormData();
  if (token) form.append('token', token);
  form.append('upload_session', randomUploadSession());
  form.append('numfiles', '1');
  form.append('optsize', '0');
  form.append('gallery', '');
  form.append('expire', '0');
  form.append('file', buffer, { filename: fileName });

  const uploadResponse = await client.post(`${BASE_URL}/json`, form, {
    headers: {
      ...BROWSER_HEADERS,
      ...form.getHeaders(),
      Referer: `${BASE_URL}/`,
      Origin: BASE_URL,
      'X-Requested-With': 'XMLHttpRequest',
    },
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
  });

  const data = uploadResponse.data;
  const rawUrl = data?.url || data?.image;

  if (!rawUrl) {
    throw new Error(`Upload falhou: ${JSON.stringify(data)}`);
  }

  // A resposta traz .../<codigo>/<hash>. A página pública (sem o hash)
  // é a que traz o botão de download.
  const publicPageUrl = rawUrl.split('/').slice(0, 4).join('/'); // https://postimg.cc/<codigo>

  // 3. Busca a página pública e extrai o link de download direto
  const pageResponse = await client.get(publicPageUrl, {
    headers: { ...BROWSER_HEADERS, Referer: `${BASE_URL}/` },
  });

  let directLink = extractDownloadLink(pageResponse.data);

  // Normaliza link relativo, se vier sem protocolo
  if (directLink && directLink.startsWith('//')) {
    directLink = `https:${directLink}`;
  }

  if (!directLink) {
    throw new Error(
      'Não encontrei o botão de download na página pública do postimg.cc.'
    );
  }

  return { directLink, pageUrl: publicPageUrl };
}

export default uploadImage;
