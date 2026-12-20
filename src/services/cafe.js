import config from '../../config/config.json' with { type: 'json' };
import DADOS_FALLBACK from './cafe_historico_dados.json' with { type: 'json' };
import { lerHistorico } from './cafeMensal.js';
import axios from 'axios';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const execFileAsync = promisify(execFile);

/*
 * Histórico de preços do café — CCCV
 *
 * O módulo procura os boletins mensais na página de cotações antigas,
 * baixa os PDFs e extrai a linha "Média Mensal".
 *
 * Para PDFs com texto selecionável, usa pdftotext.
 * Para PDFs escaneados, tenta pdftoppm + tesseract, se esses programas
 * estiverem disponíveis no servidor.
 */

const PAGINA_HISTORICO = 'http://www.cccv.org.br/cotacao/cotacoes-antigas/';
const ANOS_ANALISE = 5;
const CONCORRENCIA_OCR = 2;
const CACHE_TTL = 12 * 60 * 60 * 1000;
const LIMITE_ATUALIZACAO = 6;
const cache = { dados: null, atualizadoEm: 0, atualizando: false };

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const MESES_REGEX = new RegExp(`\\b(${MESES.join('|')})\\b`, 'i');
const CABECALHOS = ['Arábica Dura', 'Arábica Rio', 'Conilon'];
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; CafeHistorico/1.0)',
  Accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8',
  'Accept-Language': 'pt-BR,pt;q=0.9'
};

function fmt(value) {
  if (!Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function money(value) {
  return `R$ ${fmt(value)}`;
}

function normalizar(text = '') {
  return String(text)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&aacute;|&#225;/gi, 'á')
    .replace(/&atilde;|&#227;/gi, 'ã')
    .replace(/&acirc;|&#226;/gi, 'â')
    .replace(/&eacute;|&#233;/gi, 'é')
    .replace(/&ecirc;|&#234;/gi, 'ê')
    .replace(/&iacute;|&#237;/gi, 'í')
    .replace(/&oacute;|&#243;/gi, 'ó')
    .replace(/&otilde;|&#245;/gi, 'õ')
    .replace(/&uacute;|&#250;/gi, 'ú')
    .replace(/&ccedil;|&#231;/gi, 'ç')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNumero(text) {
  const valor = String(text)
    .replace(/R\$|\s/g, '')
    .replace(/[^\d,.-]/g, '');
  if (!valor || valor === '-') return null;
  const normalizado = valor.includes(',')
    ? valor.replace(/\./g, '').replace(',', '.')
    : valor;
  const numero = Number(normalizado);
  return Number.isFinite(numero) && numero >= 200 && numero <= 10000 ? numero : null;
}

function numerosDoTexto(texto) {
  const encontrados = String(texto).match(/\d{1,3}(?:\.\d{3})*,\d{2}|\d+(?:,\d{2})/g) || [];
  const valores = encontrados.map(parseNumero).filter((valor) => valor !== null);

  // Em PDFs escaneados, o OCR às vezes transforma 1.899,89 em 189989.
  const linhasInteiras = String(texto).match(/^\s*\d{5,6}\s*$/gm) || [];
  for (const linha of linhasInteiras) {
    const numero = Number(linha.trim()) / 100;
    if (numero >= 200 && numero <= 10000) valores.push(numero);
  }
  return valores;
}

function escaparHtml(texto) {
  return String(texto)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
}

function extrairLinksPorAno(html, anosDesejados) {
  const conteudo = escaparHtml(html);
  const anchors = [...conteudo.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const anosEncontrados = [...conteudo.matchAll(/\b(20\d{2})\b/g)].map((match) => ({
    ano: Number(match[1]),
    posicao: match.index
  }));
  const resultado = [];

  for (const anchor of anchors) {
    const href = anchor[1].replace(/&amp;/gi, '&');
    const titulo = normalizar(anchor[2]);
    const mesMatch = titulo.match(MESES_REGEX);
    if (!mesMatch || /anual/i.test(titulo) || !/\.pdf(?:$|\?)/i.test(href)) continue;

    const posicao = anchor.index ?? 0;
    const anoNoLink = href.match(/\b(20\d{2})\b/);
    const anteriores = anosEncontrados.filter((item) => item.posicao < posicao);
    const anoContexto = anoNoLink
      ? Number(anoNoLink[1])
      : anteriores.length
        ? anteriores[anteriores.length - 1].ano
        : null;

    if (!anosDesejados.includes(anoContexto)) continue;
    const url = new URL(href, PAGINA_HISTORICO).href;
    const mes = MESES.findIndex((nome) => nome.toLowerCase() === mesMatch[1].toLowerCase()) + 1;
    if (mes < 1) continue;

    resultado.push({ ano: anoContexto, mes, mesNome: MESES[mes - 1], url });
  }

  return resultado.filter((item, index, lista) => lista.findIndex((outro) => outro.ano === item.ano && outro.mes === item.mes) === index);
}

async function extrairTextoPdf(buffer, extensao = 'pdf') {
  const pasta = await mkdtemp(join(tmpdir(), 'cafe-historico-'));
  const arquivoPdf = join(pasta, `boletim.${extensao}`);
  await writeFile(arquivoPdf, buffer);

  try {
    try {
      const { stdout } = await execFileAsync('pdftotext', ['-layout', arquivoPdf, '-'], { maxBuffer: 2 * 1024 * 1024 });
      // Alguns PDFs retornam apenas as notas técnicas como texto selecionável.
      // Só aceitamos o resultado se ele já contiver a média e valores úteis.
      if (stdout && localizarMediaMensal(stdout)) return stdout;
    } catch (erro) {
      console.warn('[CAFÉ HISTÓRICO] pdftotext indisponível:', erro.message);
    }

    // Fallback para boletins que são imagens escaneadas.
    const prefixo = join(pasta, 'pagina');
    await execFileAsync('pdftoppm', ['-f', '1', '-l', '1', '-r', '140', '-png', arquivoPdf, prefixo], { maxBuffer: 2 * 1024 * 1024 });
    let ocr = '';
    for (let pagina = 1; pagina <= 1; pagina += 1) {
      const candidatos = [
        `${prefixo}-${pagina}.png`,
        `${prefixo}-${String(pagina).padStart(2, '0')}.png`
      ];
      let imagem = candidatos[0];
      for (const candidato of candidatos) {
        try {
          await access(candidato);
          imagem = candidato;
          break;
        } catch {
          // Tenta o próximo padrão de nome gerado pelo pdftoppm.
        }
      }
      try {
        const { stdout } = await execFileAsync('tesseract', [imagem, 'stdout', '-l', 'por'], { maxBuffer: 2 * 1024 * 1024 });
        ocr += `\n${stdout}`;
      } catch (erro) {
        if (pagina === 1) throw new Error(`PDF sem texto e OCR indisponível: ${erro.message}`);
      }
    }
    return ocr;
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}

function localizarMediaMensal(texto) {
  const limpo = String(texto)
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/M[eé]dias?\s+Mensais?/gi, 'MÉDIA_MENSAL')
    .replace(/M[eé]dia\s+do\s+m[eê]s/gi, 'MÉDIA_MENSAL')
    .replace(/M[eé]dia\s+de\s+pre[cç]o/gi, 'MÉDIA_MENSAL');
  const marcador = limpo.search(/MÉDIA_MENSAL/i);
  if (marcador < 0) return null;

  // Os boletins podem quebrar a linha logo depois do rótulo.
  const janela = limpo.slice(marcador, marcador + 1200);
  const valores = numerosDoTexto(janela);
  if (valores.length < 3) return null;

  // Os boletins históricos antigos normalmente trazem três médias logo
  // após o título: Dura, Rio e Conilon. Usamos os três primeiros valores
  // para não capturar números de gráficos ou comparações mais abaixo.
  return {
    'Arábica Dura': valores[0],
    'Arábica Rio': valores[1],
    Conilon: valores[2]
  };
}

async function baixarMes(item) {
  try {
    const resposta = await axios.get(item.url, {
      responseType: 'arraybuffer',
      timeout: 30000,
      headers: HEADERS,
      maxContentLength: 8 * 1024 * 1024
    });
    const texto = await extrairTextoPdf(Buffer.from(resposta.data));
    const media = localizarMediaMensal(texto);
    if (!media) throw new Error('linha de média mensal não encontrada');
    return { ...item, media };
  } catch (erro) {
    console.warn(`[CAFÉ HISTÓRICO] ${item.ano}/${item.mesNome}: ${erro.message}`);
    return null;
  }
}

async function coletarHistorico(limite = 0) {
  // Se o ambiente não possui OCR, não perde tempo baixando dezenas de PDFs.
  // Usa o snapshot já processado e continua funcionando normalmente.
  try {
    await execFileAsync('tesseract', ['--version'], { maxBuffer: 128 * 1024 });
  } catch {
    return DADOS_FALLBACK;
  }

  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: ANOS_ANALISE }, (_, indice) => anoAtual - indice - 1);
  const { data: html } = await axios.get(PAGINA_HISTORICO, { timeout: 20000, headers: HEADERS });
  const todos = extrairLinksPorAno(html, anos);
  const links = limite ? todos.slice(0, limite) : todos;
  if (!links.length) throw new Error('nenhum boletim mensal encontrado');

  const resultados = [];
  for (let inicio = 0; inicio < links.length; inicio += CONCORRENCIA_OCR) {
    const lote = links.slice(inicio, inicio + CONCORRENCIA_OCR);
    const encontrados = await Promise.all(lote.map(baixarMes));
    resultados.push(...encontrados.filter(Boolean));
  }

  if (!resultados.length) throw new Error('nenhuma média mensal pôde ser extraída');
  return { anos, meses: resultados.sort((a, b) => a.ano - b.ano || a.mes - b.mes) };
}

function mediaHistoricaPorMes(meses, tipo) {
  const grupos = Array.from({ length: 12 }, () => []);
  for (const registro of meses) {
    const valor = registro.media[tipo];
    if (Number.isFinite(valor)) grupos[registro.mes - 1].push(valor);
  }
  return grupos.map((valores, indice) => ({
    mes: indice + 1,
    nome: MESES[indice],
    quantidade: valores.length,
    media: valores.length ? valores.reduce((soma, valor) => soma + valor, 0) / valores.length : null
  }));
}

function encontrarMelhorMes(meses, tipo) {
  return mediaHistoricaPorMes(meses, tipo)
    .filter((item) => item.media !== null)
    .sort((a, b) => b.media - a.media)[0] || null;
}

const TIPOS_CAFE = [
  { chave: 'dura', nome: 'Arábica Dura', curto: 'Dura', emoji: '🫘' },
  { chave: 'rio', nome: 'Arábica Rio', curto: 'Rio', emoji: '🫘' },
  { chave: 'conilon', nome: 'Conilon', curto: 'Conilon', emoji: '🌱' }
];

function mesesPorAno(meses, tipo) {
  const porAno = new Map();

  for (const registro of meses) {
    if (!Number.isFinite(registro.media[tipo])) continue;
    if (!porAno.has(registro.ano)) porAno.set(registro.ano, []);
    porAno.get(registro.ano).push(`${registro.mesNome.slice(0, 3)} ${Math.round(registro.media[tipo]).toLocaleString('pt-BR')}`);
  }

  return [...porAno.entries()].map(([ano, valores]) => {
    const linhas = [];
    for (let i = 0; i < valores.length; i += 2) linhas.push(` ${valores.slice(i, i + 2).map((v) => v.padEnd(10)).join('')}`.trimEnd());
    return [`${ano}`, ...linhas];
  });
}

function rankingMensal(meses, tipo) {
  return mediaHistoricaPorMes(meses, tipo)
    .filter((item) => item.media !== null)
    .sort((a, b) => b.media - a.media)
    .slice(0, 3);
}

function resumoHistorico(dados) {
  return TIPOS_CAFE.map((tipo) => {
    const melhor = encontrarMelhorMes(dados.meses, tipo.nome);

    return melhor
      ? `> ୧⍤⃝${tipo.emoji}〢★ ˙ *${tipo.curto}* 🏆 ${melhor.nome} ${Math.round(melhor.media).toLocaleString('pt-BR')}`
      : `> ୧⍤⃝${tipo.emoji}〢★ ˙ *${tipo.curto}* _sem dados_`;
  }).join('\n');
}

function blocoTipo(dados, tipo) {
  const melhor = encontrarMelhorMes(dados.meses, tipo.nome);
  const ranking = rankingMensal(dados.meses, tipo.nome);
  const anos = mesesPorAno(dados.meses, tipo.nome);

  const tabela = anos.flatMap(([ano, ...linhas]) => [`${ano}`, ...linhas]);

  return [
    `> ୧⍤⃝${tipo.emoji}〢★ ˙ *${tipo.nome.toLowerCase()}*`,
    melhor
      ? `> ୧⍤⃝🏆〢★ ˙ *${melhor.nome}* ${Math.round(melhor.media).toLocaleString('pt-BR')}`
      : `> ୧⍤⃝🏆〢★ ˙ _sem histórico suficiente_`,
    "",
    "```",
    ...tabela,
    "```",
    "",
    "> ୧⍤⃝🥇〢★ ˙ *ᴛᴏᴘ 3 ᴍᴇꜱᴇꜱ*",
    ...ranking.map((item, i) => `> ˙ ${i + 1}º ${item.nome} ${money(item.media)}`)
  ].join('\n');
}

function formatarRelatorio(dados) {
  const anosComDados = [...new Set(dados.meses.map((item) => item.ano))].sort((a, b) => a - b);

  return [
    `> ୧⍤⃝📅〢★ ˙ _médias de ${anosComDados.join(', ')}_`,
    `> ୧⍤⃝💡〢★ ˙ _melhor mês = média dos anos, não pico_`,
    "",
    resumoHistorico(dados),
    "",
    ...TIPOS_CAFE.map((tipo) => blocoTipo(dados, tipo)),
    "",
    "> ୧⍤⃝⚠️〢★ ˙ _histórico não garante preço futuro_"
  ].join('\n');
}

export const ABAS_CAFE = TIPOS_CAFE.map(({ chave, curto, emoji }) => ({ chave, rotulo: `${emoji} ${curto}` }));

/** Médias do HTML mandam; o snapshot só cobre o que ainda não foi registrado. */
function mesclarHistorico(confiavel) {
  if (!confiavel.length) return DADOS_FALLBACK;

  const chave = (item) => `${item.ano}-${item.mes}`;
  const mapa = new Map(DADOS_FALLBACK.meses.map((item) => [chave(item), item]));

  for (const item of confiavel) mapa.set(chave(item), item);

  return {
    anos: [...new Set([...mapa.values()].map((item) => item.ano))].sort(),
    meses: [...mapa.values()].sort((a, b) => a.ano - b.ano || a.mes - b.mes)
  };
}

async function obterDados() {
  if (cache.dados && Date.now() - cache.atualizadoEm < CACHE_TTL) return cache.dados;

  // O snapshot responde na hora. Os boletins são PDFs escaneados e cada mês
  // leva minutos de OCR, então a coleta roda em segundo plano e só troca o
  // cache quando termina.
  const confiavel = await lerHistorico();

  cache.dados = mesclarHistorico(confiavel);
  cache.atualizadoEm = Date.now();

  if (!cache.atualizando) {
    cache.atualizando = true;

    coletarHistorico(LIMITE_ATUALIZACAO)
      .then((dados) => {
        if (dados?.meses?.length) {
          cache.dados = dados;
          cache.atualizadoEm = Date.now();
        }
      })
      .catch((erro) => console.warn('[CAFÉ HISTÓRICO] atualização falhou:', erro.message))
      .finally(() => {
        cache.atualizando = false;
      });
  }

  return cache.dados;
}

export async function relatorioCafe(aba = 'resumo') {
  const dados = await obterDados();

  if (!dados) return '> ୧⍤⃝☕〢★ ˙ _não consegui carregar o histórico agora_';

  const pedido = String(aba ?? 'resumo').toLowerCase();

  if (pedido === 'tudo') return formatarRelatorio(dados);

  const tipo = TIPOS_CAFE.find((item) => item.chave === pedido);

  if (tipo) return blocoTipo(dados, tipo);

  return resumoHistorico(dados);
}


