import config from '../../config/config.json' with { type: 'json' };
import axios from 'axios';
import { registrarMedia } from './cafeMensal.js';

/*
 * GALÁXIA SUPREMA — versão melhorada
 *
 * Dependência: axios
 *
 * Melhorias principais:
 * - Não usa mais precos[49] ou precos[53].
 * - Lê a tabela do CCCV por linhas e rótulos.
 * - Usa a média mensal e também o último dia cotado.
 * - Guarda a última cotação válida para o comando não quebrar quando o site cair.
 * - Mostra câmbio nos dois sentidos:
 *     US$ 1 = X da moeda
 *     1 unidade da moeda = US$ Y
 * - Mostra compra, venda, média, variação e horário quando disponíveis.
 * - Usa a AwesomeAPI para cotações em BRL e Frankfurter como fallback.
 */

const HTTP_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; GalaxiaSuprema/2.0; +https://github.com/)',
  Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8'
};

const CACHE = {
  cambio: { value: null, updatedAt: 0 },
  cafe: { value: null, updatedAt: 0 }
};

const CACHE_TIME = {
  cambio: 2 * 60 * 1000,
  cafe: 15 * 60 * 1000
};

const MOEDAS = [
  { codigo: 'BRL', nome: 'Real brasileiro', emoji: '🇧🇷', casas: 4 },
  { codigo: 'EUR', nome: 'Euro', emoji: '🇪🇺', casas: 4 },
  { codigo: 'GBP', nome: 'Libra esterlina', emoji: '🇬🇧', casas: 4 },
  { codigo: 'JPY', nome: 'Iene japonês', emoji: '🇯🇵', casas: 4 },
  { codigo: 'ARS', nome: 'Peso argentino', emoji: '🇦🇷', casas: 4 },
  { codigo: 'CAD', nome: 'Dólar canadense', emoji: '🇨🇦', casas: 4 },
  { codigo: 'AUD', nome: 'Dólar australiano', emoji: '🇦🇺', casas: 4 },
  { codigo: 'CHF', nome: 'Franco suíço', emoji: '🇨🇭', casas: 4 },
  { codigo: 'CNY', nome: 'Yuan chinês', emoji: '🇨🇳', casas: 4 }
];

const fmt = (value, min = 2, max = min) => {
  if (!Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('pt-BR', {
    minimumFractionDigits: min,
    maximumFractionDigits: max
  });
};

const fmtMoney = (value) => `R$ ${fmt(value, 2)}`;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function cacheValido(cache, ttl) {
  return cache.value && Date.now() - cache.updatedAt < ttl;
}

function normalizarTexto(value = '') {
  return String(value)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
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

function extrairCelulas(rowHtml) {
  return [...rowHtml.matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)]
    .map((match) => normalizarTexto(match[1]));
}

function parseNumeroBR(value) {
  const text = normalizarTexto(value)
    .replace(/R\$|\s/g, '')
    .replace(/\*/g, '');

  if (!text || text === '-' || text === '—') return null;

  const normalized = text.includes(',')
    ? text.replace(/\./g, '').replace(',', '.')
    : text.replace(/[^\d.-]/g, '');

  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function moedaComSimbolo(codigo) {
  return {
    USD: 'US$', BRL: 'R$', EUR: '€', GBP: '£', JPY: '¥',
    ARS: 'ARS$', CAD: 'CA$', AUD: 'A$', CHF: 'CHF', CNY: 'CN¥'
  }[codigo] || codigo;
}

function dataHoraBR(timestamp) {
  if (!timestamp) return 'horário não informado';
  const date = new Date(Number(timestamp) * 1000);
  if (Number.isNaN(date.getTime())) return 'horário não informado';
  return date.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function partesAgoraSaoPaulo() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric', month: 'numeric', day: 'numeric',
    weekday: 'long', hour: 'numeric', minute: 'numeric', second: 'numeric',
    hour12: false
  }).formatToParts(new Date());

  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return {
    date: new Date(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')),
    ano: get('year'), mes: get('month'), dia: get('day'),
    hora: get('hour'), minuto: get('minute'), segundo: get('second'),
    diaSemana: ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][new Date(get('year'), get('month') - 1, get('day')).getDay()]
  };
}

function progresso(curr, total) {
  return clamp((curr / total) * 100, 0, 100);
}

function barra(percentual, tamanho = 10) {
  const cheios = clamp(Math.round(percentual / (100 / tamanho)), 0, tamanho);
  return `[${'█'.repeat(cheios)}${'░'.repeat(tamanho - cheios)}] ${percentual.toFixed(1)}%`;
}

function obterProgressoTemporal(agora) {
  const { ano, mes, dia, hora, minuto, segundo } = agora;
  const segundoDoDia = hora * 3600 + minuto * 60 + segundo;
  const inicioAno = new Date(ano, 0, 1);
  const inicioHoje = new Date(ano, mes - 1, dia);
  const inicioMes = new Date(ano, mes - 1, 1);
  const inicioProximoMes = new Date(ano, mes, 1);
  const inicioSemana = new Date(ano, mes - 1, dia - inicioHoje.getDay());
  const inicioProximaSemana = new Date(inicioSemana);
  inicioProximaSemana.setDate(inicioSemana.getDate() + 7);
  const inicioTrimestre = new Date(ano, Math.floor((mes - 1) / 3) * 3, 1);
  const fimTrimestre = new Date(ano, Math.floor((mes - 1) / 3) * 3 + 3, 1);
  const inicioSemestre = new Date(ano, Math.floor((mes - 1) / 6) * 6, 1);
  const fimSemestre = new Date(ano, Math.floor((mes - 1) / 6) * 6 + 6, 1);
  const inicioDecada = Math.floor(ano / 10) * 10;
  const inicioSeculo = Math.floor((ano - 1) / 100) * 100 + 1;
  const inicioMilenio = Math.floor((ano - 1) / 1000) * 1000 + 1;

  const intervalo = (inicio, fim, atual) => progresso(atual - inicio, fim - inicio);
  const fimAno = new Date(ano + 1, 0, 1);
  const fimMes = inicioProximoMes;
  const fimDecada = new Date(inicioDecada + 10, 0, 1);
  const fimSeculo = new Date(inicioSeculo + 100, 0, 1);
  const fimMilenio = new Date(inicioMilenio + 1000, 0, 1);
  const atual = new Date(ano, mes - 1, dia, hora, minuto, segundo);

  return {
    dia: progresso(segundoDoDia, 86400),
    semana: intervalo(inicioSemana, inicioProximaSemana, atual),
    mes: intervalo(inicioMes, fimMes, atual),
    trimestre: intervalo(inicioTrimestre, fimTrimestre, atual),
    semestre: intervalo(inicioSemestre, fimSemestre, atual),
    ano: intervalo(inicioAno, fimAno, atual),
    decada: intervalo(new Date(inicioDecada, 0, 1), fimDecada, atual),
    seculo: intervalo(new Date(inicioSeculo, 0, 1), fimSeculo, atual),
    milenio: intervalo(new Date(inicioMilenio, 0, 1), fimMilenio, atual),
    trimestreAtual: Math.ceil(mes / 3),
    semestreAtual: Math.ceil(mes / 6),
    anoBissexto: new Date(ano, 1, 29).getMonth() === 1
  };
}

async function buscarCambioAwesome() {
  const codigos = MOEDAS.filter((m) => m.codigo !== 'BRL').map((m) => `${m.codigo}-BRL`).join(',');
  const url = `https://economia.awesomeapi.com.br/json/last/USD-BRL,${codigos}`;
  const { data } = await axios.get(url, { timeout: 8000, headers: HTTP_HEADERS });
  const usd = data.USDBRL;
  if (!usd) throw new Error('USD-BRL não veio na resposta da AwesomeAPI');

  const usdBRL = (Number(usd.bid) + Number(usd.ask)) / 2;
  if (!Number.isFinite(usdBRL) || usdBRL <= 0) throw new Error('USD-BRL inválido');

  const moedas = MOEDAS.map((moeda) => {
    if (moeda.codigo === 'BRL') {
      return { ...moeda, porDolar: usdBRL, dolarPorUnidade: 1 / usdBRL, bid: null, ask: null, pctChange: null };
    }

    const item = data[`${moeda.codigo}BRL`];
    if (!item) return null;
    const bid = Number(item.bid);
    const ask = Number(item.ask);
    const medioBRL = (bid + ask) / 2;
    if (![bid, ask, medioBRL].every(Number.isFinite) || medioBRL <= 0) return null;

    return {
      ...moeda,
      porDolar: medioBRL / usdBRL,
      dolarPorUnidade: usdBRL / medioBRL,
      medioBRL,
      bid,
      ask,
      pctChange: Number(item.pctChange),
      timestamp: item.timestamp
    };
  }).filter(Boolean);

  return {
    moedas,
    usdBRL,
    fonte: 'AwesomeAPI',
    atualizadoEm: dataHoraBR(usd.timestamp),
    mercado: {
      bid: Number(usd.bid),
      ask: Number(usd.ask),
      high: Number(usd.high),
      low: Number(usd.low),
      pctChange: Number(usd.pctChange)
    }
  };
}

async function buscarCambioFrankfurter() {
  const symbols = ['BRL', ...MOEDAS.filter((m) => m.codigo !== 'BRL').map((m) => m.codigo)].join(',');
  const { data } = await axios.get(`https://api.frankfurter.dev/v1/latest?base=USD&symbols=${symbols}`, { timeout: 8000, headers: HTTP_HEADERS });
  const usdBRL = Number(data.rates?.BRL);
  if (!Number.isFinite(usdBRL) || usdBRL <= 0) throw new Error('Frankfurter não retornou BRL');

  const moedas = MOEDAS.map((moeda) => {
    const porDolar = moeda.codigo === 'BRL' ? usdBRL : Number(data.rates?.[moeda.codigo]);
    if (!Number.isFinite(porDolar) || porDolar <= 0) return null;
    return { ...moeda, porDolar, dolarPorUnidade: 1 / porDolar };
  }).filter(Boolean);

  return {
    moedas,
    usdBRL,
    fonte: 'Frankfurter/ECB',
    atualizadoEm: data.date ? `${data.date} (último dia útil)` : 'data não informada',
    mercado: null
  };
}

async function obterCambio() {
  if (cacheValido(CACHE.cambio, CACHE_TIME.cambio)) return { ...CACHE.cambio.value, usandoCache: false };

  try {
    const resultado = await buscarCambioAwesome();
    CACHE.cambio = { value: resultado, updatedAt: Date.now() };
    return { ...resultado, usandoCache: false };
  } catch (erroAwesome) {
    console.warn('[CÂMBIO] AwesomeAPI falhou:', erroAwesome.message);
    try {
      const resultado = await buscarCambioFrankfurter();
      CACHE.cambio = { value: resultado, updatedAt: Date.now() };
      return { ...resultado, usandoCache: false };
    } catch (erroFrankfurter) {
      console.warn('[CÂMBIO] Frankfurter falhou:', erroFrankfurter.message);
      if (CACHE.cambio.value) return { ...CACHE.cambio.value, usandoCache: true };
      return null;
    }
  }
}

function linhasTabela(html) {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => extrairCelulas(m[1])).filter((r) => r.length);
}

function acharColunasCafe(linhas) {
  const cabecalho = linhas.find((linha) => linha.some((celula) => /dura/i.test(celula)) && linha.some((celula) => /rio/i.test(celula)) && linha.some((celula) => /bica/i.test(celula)));
  const quantidade = cabecalho ? cabecalho.length - 1 : 0;

  // O CCCV costuma publicar duas safras com pares Dura/Rio e duas colunas de Conilon.
  // Se a estrutura mudar, o código continua aceitando de 3 a 6 colunas numéricas.
  if (quantidade >= 6) {
    return [
      { nome: 'Arábica Dura', indices: [1, 3] },
      { nome: 'Arábica Rio', indices: [2, 4] },
      { nome: 'Conilon', indices: [5, 6] }
    ];
  }
  return [
    { nome: 'Arábica Dura', indices: [1] },
    { nome: 'Arábica Rio', indices: [2] },
    { nome: 'Conilon', indices: [3] }
  ];
}

function extrairCafe(html) {
  const linhas = linhasTabela(html);
  const fonteLinhas = linhas;
  const colunas = acharColunasCafe(fonteLinhas);

  const mediaLinha = fonteLinhas.find((linha) => linha.some((celula) => /média mensal/i.test(celula)));
  const dias = fonteLinhas.filter((linha) => /^\d{1,2}$/.test(linha[0] || ''));
  if (!mediaLinha || dias.length === 0) throw new Error('Tabela do CCCV sem média mensal ou dias válidos');

  const valorSeguro = (linha, indices) => {
    for (const index of indices) {
      const valor = parseNumeroBR(linha[index]);
      if (valor !== null && valor >= 50 && valor <= 10000) return valor;
    }
    return null;
  };

  const media = {};
  for (const coluna of colunas) media[coluna.nome] = valorSeguro(mediaLinha, coluna.indices);

  const ultimoDia = [...dias].reverse().find((linha) => colunas.some((coluna) => valorSeguro(linha, coluna.indices) !== null));
  const ultimo = {};
  for (const coluna of colunas) ultimo[coluna.nome] = valorSeguro(ultimoDia, coluna.indices);

  const titulo = normalizarTexto(html.match(/Cotação do café referente ao mês de ([^<]+)/i)?.[1] || 'mês atual');
  if (Object.values(media).filter((v) => v !== null).length < 2) throw new Error('Valores de café insuficientes ou inválidos');

  return {
    periodo: titulo,
    media,
    ultimo,
    diaUltimo: Number(ultimoDia?.[0]),
    fonte: 'CCCV',
    atualizadoEm: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
  };
}

async function obterCafe() {
  if (cacheValido(CACHE.cafe, CACHE_TIME.cafe)) return { ...CACHE.cafe.value, usandoCache: false };

  try {
    const { data: html } = await axios.get('https://www.cccv.org.br/cotacao/', {
      timeout: 12000,
      headers: { ...HTTP_HEADERS, Referer: 'https://www.cccv.org.br/' }
    });
    const resultado = extrairCafe(html);
    CACHE.cafe = { value: resultado, updatedAt: Date.now() };
    registrarMedia(resultado).catch(() => {});
    return { ...resultado, usandoCache: false };
  } catch (erro) {
    console.warn('[CAFÉ] CCCV falhou:', erro.message);
    if (CACHE.cafe.value) return { ...CACHE.cafe.value, usandoCache: true };
    return null;
  }
}

function formatarCafe(cafe) {
  if (!cafe) return '☕ Cotação indisponível no momento.';
  const linhas = Object.entries(cafe.media)
    .filter(([, valor]) => valor !== null)
    .map(([nome, valor]) => {
      const atual = cafe.ultimo[nome];
      return [
        `   • *${nome}*`,
        `     Média mensal: ${fmtMoney(valor)} por saca`,
        atual ? `     Última diária (${cafe.diaUltimo}): ${fmtMoney(atual)} por saca` : ''
      ].filter(Boolean).join('\n');
    });

  return [
    `   🗓️ ${cafe.periodo}`,
    ...linhas,
    cafe.usandoCache ? '   ⚠️ Exibindo a última cotação válida.' : ''
  ].join('\n');
}

const APELIDO = {
  BRL: 'Dólar',
  EUR: 'Euro',
  GBP: 'Libra',
  JPY: 'Iene',
  ARS: 'Peso',
  CAD: 'Canadá',
  AUD: 'Austr.',
  CHF: 'Franco',
  CNY: 'Yuan'
};

const seta = (valor) => (valor > 0 ? '▲' : valor < 0 ? '▼' : '•');

function extremos(cambio) {
  const lista = (cambio?.moedas ?? []).filter((moeda) => Number.isFinite(moeda.pctChange));
  if (!lista.length) return null;

  const alta = lista.reduce((a, b) => (b.pctChange > a.pctChange ? b : a));
  const baixa = lista.reduce((a, b) => (b.pctChange < a.pctChange ? b : a));

  return { alta, baixa };
}

function tabelaCambio(cambio) {
  if (!cambio) return '⚠️ sem cotação agora.';

  const linhas = cambio.moedas.map((moeda) => {
    const valor = fmt(moeda.porDolar, moeda.codigo === 'BRL' ? 2 : 3);
    const variacao = Number.isFinite(moeda.pctChange)
      ? `${seta(moeda.pctChange)}${fmt(Math.abs(moeda.pctChange), 1)}%`
      : '—';

    return `${(APELIDO[moeda.codigo] ?? moeda.codigo).padEnd(7)}${valor.padStart(5)} ${variacao.padStart(5)}`;
  });

  return ['```', ...linhas, '```'].join('\n');
}

const CAFE_CURTO = { 'Arábica Dura': 'Dura', 'Arábica Rio': 'Rio', Conilon: 'Conilon' };

function resumoCafe(cafe) {
  if (!cafe) return '> ˙ _sem cotação_';

  const linhas = Object.entries(cafe.media)
    .filter(([, valor]) => valor !== null)
    .map(([nome, valor]) => {
      const atual = cafe.ultimo[nome];
      const etiqueta = CAFE_CURTO[nome] ?? nome;

      if (!atual || !valor) return `> ˙ *${etiqueta}* ${fmt(atual ?? valor, 0)}`;

      const pct = ((atual - valor) / valor) * 100;

      return `> ˙ *${etiqueta}* ${fmt(atual, 0)} ${seta(pct)}${fmt(Math.abs(pct), 1)}%`;
    });

  return [`> ˙ 🗓️ _${cafe.periodo}_`, ...linhas].join('\n');
}

function formatarCambio(cambio) {
  if (!cambio) return '⚠️ Cotações indisponíveis no momento.';
  const linhas = cambio.moedas.map((moeda) => {
    const simbolo = moedaComSimbolo(moeda.codigo);
    const casasDolar = moeda.codigo === 'BRL' ? 2 : moeda.casas;
    const nome = moeda.nome.replace(' brasileiro', '').replace(' chinês', '');
    const variacao = Number.isFinite(moeda.pctChange)
      ? `${moeda.pctChange >= 0 ? '+' : ''}${fmt(moeda.pctChange, 2)}%`
      : null;

    if (moeda.codigo === 'BRL') {
      return [
        `   ${moeda.emoji} *BRL — ${nome}*`,
        `     US$ 1 = R$ ${fmt(moeda.porDolar, casasDolar)}`,
        `     R$ 1 = US$ ${fmt(moeda.dolarPorUnidade, 4)}`
      ].join('\n');
    }

    return [
      `   ${moeda.emoji} *${moeda.codigo} — ${nome}*`,
      `     US$ 1 = ${simbolo} ${fmt(moeda.porDolar, casasDolar)}`,
      `     ${simbolo} 1 = US$ ${fmt(moeda.dolarPorUnidade, 4)}`,
      `     ${simbolo} 1 = ${fmtMoney(moeda.medioBRL)}${variacao ? ` | variação: ${variacao}` : ''}`
    ].join('\n');
  });

  const mercado = cambio.mercado
    ? [
        '',
        '   *Dólar comercial*',
        `     Compra: ${fmtMoney(cambio.mercado.bid)} | venda: ${fmtMoney(cambio.mercado.ask)}`,
        `     Máxima: ${fmtMoney(cambio.mercado.high)} | mínima: ${fmtMoney(cambio.mercado.low)}`
      ].join('\n')
    : '';

  return [
    ...linhas,
    mercado.trim(),
    cambio.usandoCache ? '   ⚠️ Exibindo a última cotação válida.' : ''
  ].filter(Boolean).join('\n');
}

function obterZodiaco(dia, mes) {
  const signos = [
    { n: 'Capricórnio', e: '♑', d: [12, 22] }, { n: 'Aquário', e: '♒', d: [1, 20] },
    { n: 'Peixes', e: '♓', d: [2, 19] }, { n: 'Áries', e: '♈', d: [3, 21] },
    { n: 'Touro', e: '♉', d: [4, 20] }, { n: 'Gêmeos', e: '♊', d: [5, 21] },
    { n: 'Câncer', e: '♋', d: [6, 21] }, { n: 'Leão', e: '♌', d: [7, 23] },
    { n: 'Virgem', e: '♍', d: [8, 23] }, { n: 'Libra', e: '♎', d: [9, 23] },
    { n: 'Escorpião', e: '♏', d: [10, 23] }, { n: 'Sagitário', e: '♐', d: [11, 22] }
  ];
  for (let i = 11; i >= 0; i -= 1) {
    if (mes > signos[i].d[0] || (mes === signos[i].d[0] && dia >= signos[i].d[1])) return signos[i];
  }
  return signos[0];
}

function obterLua(ano, mes, dia) {
  let idade = ((ano % 100 % 19 * 11) % 30) + mes + dia - (ano < 2000 ? 4 : 8.3);
  idade = Math.floor(idade + 0.5) % 30;
  if (idade < 0) idade += 30;

  const fases = [
    { n: 'Nova', e: '🌑' }, { n: 'Crescente', e: '🌒' },
    { n: 'Quarto crescente', e: '🌓' }, { n: 'Gibosa crescente', e: '🌔' },
    { n: 'Cheia', e: '🌕' }, { n: 'Gibosa minguante', e: '🌖' },
    { n: 'Quarto minguante', e: '🌗' }, { n: 'Minguante', e: '🌘' }
  ];

  return { ...fases[Math.floor(idade / 3.75) % 8], idade: idade.toFixed(1) };
}

function obterAstronomia(agora) {
  const { ano, mes, dia } = agora;
  const inicioAno = new Date(ano, 0, 1);
  const hoje = new Date(ano, mes - 1, dia);
  const diaDoAno = Math.floor((hoje - inicioAno) / 86400000) + 1;
  const lua = obterLua(ano, mes, dia);
  const idadeLua = Number(lua.idade);

  let solarArt = '        ( Sol )        \n';
  [
    { nome: 'Mer', raio: 3 }, { nome: 'Ven', raio: 5 },
    { nome: 'Ter', raio: 7 }, { nome: 'Mar', raio: 9 },
    { nome: 'Júp', raio: 11 }, { nome: 'Sat', raio: 13 }
  ].forEach((planeta) => {
    const posicao = Math.round(Math.cos((diaDoAno / (planeta.raio * 5)) % (Math.PI * 2)) * planeta.raio) + 10;
    const linha = '.'.repeat(21).split('');
    linha[clamp(posicao, 0, linha.length - 1)] = 'O';
    solarArt += `  ${linha.join('')} ${planeta.nome}\n`;
  });

  const eventos = [
    { nome: 'Equinócio de março', data: new Date(ano, 2, 20) },
    { nome: 'Solstício de junho', data: new Date(ano, 5, 21) },
    { nome: 'Equinócio de setembro', data: new Date(ano, 8, 22) },
    { nome: 'Solstício de dezembro', data: new Date(ano, 11, 21) }
  ];
  const agoraDate = agora.date;
  let proximoEvento = eventos.find((evento) => evento.data > agoraDate);
  if (!proximoEvento) proximoEvento = { nome: 'Equinócio de março', data: new Date(ano + 1, 2, 20) };

  return {
    lua,
    solarArt,
    diasLuaCheia: (idadeLua < 15 ? 15 - idadeLua : 29.5 - idadeLua + 15).toFixed(1),
    diasLuaNova: (idadeLua < 29.5 ? 29.5 - idadeLua : 0).toFixed(1),
    eventoNome: proximoEvento.nome,
    diasEvento: Math.max(0, Math.ceil((proximoEvento.data - agoraDate) / 86400000))
  };
}

const facts = [
  'Vênus é o único planeta que gira no sentido horário.',
  'A luz do Sol demora cerca de 8 minutos para chegar à Terra.',
  'Um dia em Vênus dura mais que um ano em Vênus.',
  'O Espírito Santo é um dos principais produtores brasileiros de café conilon.',
  'A Lua se afasta da Terra cerca de 3,8 cm por ano.',
  'Júpiter tem mais de 90 luas conhecidas.',
  'Os polvos possuem três corações.',
  'O primeiro bug de computador registrado era literalmente um inseto preso em um relé.',
  'Se algo funciona depois de horas de tentativa, a tradição é comentar: não mexa.'
];

export async function painel(aba = "resumo") {
    const agora = partesAgoraSaoPaulo();
    const { ano, mes, dia, hora, minuto, segundo, diaSemana } = agora;

    const [cambio, cafe] = await Promise.all([obterCambio(), obterCafe()]);
    const p = obterProgressoTemporal(agora);
    const z = obterZodiaco(dia, mes);
    const astro = obterAstronomia(agora);
    const sChines = ['Macaco', 'Galo', 'Cão', 'Porco', 'Rato', 'Boi', 'Tigre', 'Coelho', 'Dragão', 'Serpente', 'Cavalo', 'Cabra'][ano % 12];
    const fds = (() => {
      if (agora.date.getDay() === 0 || agora.date.getDay() === 6) return 'APROVEITE O FINAL DE SEMANA!';
      const sexta = new Date(agora.date);
      sexta.setDate(sexta.getDate() + (5 - sexta.getDay()));
      sexta.setHours(18, 0, 0, 0);
      const diff = sexta - agora.date;
      if (diff <= 0) return 'O FINAL DE SEMANA JÁ COMEÇOU!';
      return `Faltam ${Math.floor(diff / 86400000)}d ${Math.floor((diff % 86400000) / 3600000)}h para o final de semana.`;
    })();

    const estacao = ((m, d) => {
      if ((m === 12 && d >= 21) || m < 3 || (m === 3 && d < 20)) return 'Verão ☀️';
      if (m < 6 || (m === 6 && d < 21)) return 'Outono 🍂';
      if (m < 9 || (m === 9 && d < 22)) return 'Inverno ❄️';
      return 'Primavera 🌸';
    })(mes, dia);

    const blocos = {
      tempo: [
        `> ୧⍤⃝⏰〢★ ˙ *ᴛᴇᴍᴘᴏ ʀᴇᴀʟ*`,
        `> ୧⍤⃝📅〢★ ˙ _${diaSemana}, ${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}_`,
        `> ୧⍤⃝🕒〢★ ˙ *${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}:${String(segundo).padStart(2, '0')}*`
      ].join("\n"),

      mercado: (() => {
        const topo = extremos(cambio);
        const comercial = cambio?.mercado;

        return [
          `> ୧⍤⃝💰〢★ ˙ *ᴍᴇʀᴄᴀᴅᴏ*`,
          `> ୧⍤⃝🕒〢★ ˙ _${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')} · ${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}_`,
          comercial ? `> ୧⍤⃝🇺🇸〢★ ˙ *ᴅᴏ́ʟᴀʀ* ${fmt(comercial.ask ?? comercial.bid, 2)}` : null,
          comercial ? `> ୧⍤⃝📈〢★ ˙ ${fmt(comercial.bid, 2)} → ${fmt(comercial.ask, 2)}` : null,
          "",
          "_ᴜꜱ$ 1 ᴇᴍ ᴄᴀᴅᴀ ᴍᴏᴇᴅᴀ_",
          tabelaCambio(cambio),
          topo ? `> ୧⍤⃝🔥〢★ ˙ ᴀʟᴛᴀ ${APELIDO[topo.alta.codigo] ?? topo.alta.codigo} ${seta(topo.alta.pctChange)}${fmt(Math.abs(topo.alta.pctChange), 1)}%` : null,
          topo ? `> ୧⍤⃝❄️〢★ ˙ ʙᴀɪxᴀ ${APELIDO[topo.baixa.codigo] ?? topo.baixa.codigo} ${seta(topo.baixa.pctChange)}${fmt(Math.abs(topo.baixa.pctChange), 1)}%` : null,
          "",
          `> ୧⍤⃝☕〢★ ˙ *ᴄᴀꜰᴇ́ · ᴇꜱ*`,
          resumoCafe(cafe)
        ].filter((item) => item !== null).join("\n");
      })(),

      moedas: [
        `> ୧⍤⃝💱〢★ ˙ *ᴍᴏᴇᴅᴀꜱ · ᴅᴇᴛᴀʟʜᴇ*`,
        formatarCambio(cambio),
        "",
        `> ୧⍤⃝☕〢★ ˙ *ᴄᴀꜰᴇ́ · ᴇꜱ*`,
        formatarCafe(cafe)
      ].join("\n"),

      progresso: [
        `> ୧⍤⃝📊〢★ ˙ *ᴘʀᴏɢʀᴇꜱꜱᴏ*`,
        `> ˙ ᴅɪᴀ ${barra(p.dia)}`,
        `> ˙ ꜱᴇᴍᴀɴᴀ ${barra(p.semana)}`,
        `> ˙ ᴍᴇꜱ ${barra(p.mes)}`,
        `> ˙ ᴛʀɪᴍᴇꜱᴛʀᴇ ${p.trimestreAtual} ${barra(p.trimestre)}`,
        `> ˙ ꜱᴇᴍᴇꜱᴛʀᴇ ${p.semestreAtual} ${barra(p.semestre)}`,
        `> ˙ ᴀɴᴏ ${barra(p.ano)}${p.anoBissexto ? ' · bissexto' : ''}`,
        `> ˙ ᴅᴇ́ᴄᴀᴅᴀ ${barra(p.decada)}`,
        `> ˙ ꜱᴇ́ᴄᴜʟᴏ ${barra(p.seculo)}`,
        `> ˙ ᴍɪʟᴇ̂ɴɪᴏ ${barra(p.milenio)}`
      ].join("\n"),

      cosmos: [
        `> ୧⍤⃝♈〢★ ˙ *ᴄᴏꜱᴍᴏꜱ*`,
        `> ˙ ꜱɪɢɴᴏ ${z.n} ${z.e}`,
        `> ˙ ᴄʜɪɴᴇ̂ꜱ ${sChines}`,
        `> ˙ ᴇꜱᴛᴀᴄ̧ᴀ̃ᴏ ${estacao}`,
        `> ˙ ʟᴜᴀ ${astro.lua.n} ${astro.lua.e} · ${astro.lua.idade} dias`,
        `> ˙ ᴄʜᴇɪᴀ ᴇᴍ ${astro.diasLuaCheia} ᴅɪᴀꜱ`,
        `> ˙ ɴᴏᴠᴀ ᴇᴍ ${astro.diasLuaNova} ᴅɪᴀꜱ`,
        `> ˙ ${astro.eventoNome} ᴇᴍ ${astro.diasEvento} ᴅɪᴀꜱ`,
        "",
        "```",
        astro.solarArt,
        "```"
      ].join("\n"),

      fato: [
        `> ୧⍤⃝💡〢★ ˙ _“${facts[Math.floor(Math.random() * facts.length)]}”_`,
        `> ୧⍤⃝🍻〢★ ˙ _${fds}_`
      ].join("\n")
    };

    const pedido = String(aba ?? "resumo").toLowerCase();
    const escolhidos = pedido === "tudo" ? Object.values(blocos) : [blocos[pedido] ?? `${blocos.tempo}\n\n${blocos.fato}`];

    return escolhidos.join("\n\n");
}



