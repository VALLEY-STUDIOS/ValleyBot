// commands/utils/internet.js
// Consultas públicas: CEP, CNPJ, DDD, feriados, clima, wiki e afins.

import dnsPromessas from "node:dns/promises";

import axios from "axios";

import { UserError } from "../../src/core/errors.js";
import { cartao } from "../../src/core/cartao.js";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; ValleyBot/2.0)",
  Accept: "application/json,text/plain,*/*"
};

const buscar = async (url, opcoes = {}) => {
  try {
    const { data } = await axios.get(url, { timeout: 12000, headers: HEADERS, ...opcoes });

    return data;
  } catch (erro) {
    throw new UserError(`A consulta falhou (${erro.response?.status ?? erro.message}).`);
  }
};

const exigir = (ctx, mensagem) => {
  const valor = String(ctx.args?.[0] ?? "").replace(/\s/g, "");

  if (!valor) throw new UserError(mensagem);

  return valor;
};

const cep = {
  name: "cep",
  aliases: ["buscacep", "endereco"],
  category: "utils",
  permission: "user",
  description: "Busca o endereço de um CEP.",
  usage: "cep <00000000>",
  async execute(ctx) {
    const valor = exigir(ctx, "Manda o CEP. Ex: cep 29000000").replace(/\D/g, "");

    if (valor.length !== 8) throw new UserError("CEP precisa ter 8 dígitos.");

    const dados = await buscar(`https://brasilapi.com.br/api/cep/v2/${valor}`).catch(async () => {
      const alternativa = await buscar(`https://viacep.com.br/ws/${valor}/json/`);

      if (alternativa?.erro) throw new UserError(`Não achei o CEP ${valor}.`);

      return {
        street: alternativa.logradouro,
        neighborhood: alternativa.bairro,
        city: alternativa.localidade,
        state: alternativa.uf,
        service: "viacep"
      };
    });

    return cartao(ctx, {
      icone: "📮",
      titulo: `${valor.slice(0, 5)}-${valor.slice(5)}`,
      linhas: [
        { icone: "🛣️", texto: dados.street || "_sem rua_" },
        { icone: "🏙️", texto: `${dados.neighborhood || "—"} · ${dados.city}/${dados.state}` },
        { icone: "📡", texto: `_${dados.service ?? "—"}_` }
      ]
    });
  }
};

const cnpj = {
  name: "cnpj",
  aliases: ["empresa", "consultacnpj"],
  category: "utils",
  permission: "user",
  description: "Consulta dados públicos de um CNPJ.",
  usage: "cnpj <00000000000000>",
  async execute(ctx) {
    const valor = exigir(ctx, "Manda o CNPJ (só números).").replace(/\D/g, "");

    if (valor.length !== 14) throw new UserError("CNPJ precisa ter 14 dígitos.");

    const dados = await buscar(`https://brasilapi.com.br/api/cnpj/v1/${valor}`);

    return cartao(ctx, {
      icone: "🏢",
      titulo: String(dados.razao_social ?? "cnpj").slice(0, 40),
      linhas: [
        { icone: "📝", texto: String(dados.nome_fantasia || "_sem fantasia_").slice(0, 40) },
        { icone: "📅", texto: `aberta em ${dados.data_inicio_atividade ?? "—"}` },
        { icone: "🏙️", texto: `${dados.municipio ?? "—"}/${dados.uf ?? "—"}` },
        { icone: "📊", texto: `_${dados.descricao_situacao_cadastral ?? "—"}_` }
      ]
    });
  }
};

const ddd = {
  name: "ddd",
  aliases: ["estadodeddd"],
  category: "utils",
  permission: "user",
  description: "Quais cidades usam esse DDD.",
  usage: "ddd <27>",
  async execute(ctx) {
    const valor = exigir(ctx, "Manda o DDD. Ex: ddd 27").replace(/\D/g, "");

    if (valor.length !== 2) throw new UserError("DDD tem 2 dígitos.");

    const dados = await buscar(`https://brasilapi.com.br/api/ddd/v1/${valor}`);
    const cidades = dados.cities ?? [];

    return cartao(ctx, {
      icone: "📞",
      titulo: `DDD ${valor} · ${dados.state ?? "?"}`,
      linhas: [
        { icone: "🏙️", texto: `${cidades.length} cidades` },
        { icone: "📍", texto: cidades.slice(0, 8).join(", ") + (cidades.length > 8 ? "…" : "") }
      ]
    });
  }
};

const feriados = {
  name: "feriados",
  aliases: ["feriado"],
  category: "utils",
  permission: "user",
  description: "Feriados nacionais do ano.",
  usage: "feriados [ano]",
  async execute(ctx) {
    const ano = Number(ctx.args?.[0]) || new Date().getFullYear();
    const lista = await buscar(`https://brasilapi.com.br/api/feriados/v1/${ano}`);
    const proximos = lista
      .filter((item) => new Date(`${item.date}T12:00:00`) >= new Date())
      .slice(0, 6);

    return cartao(ctx, {
      icone: "🎉",
      titulo: `feriados ${ano}`,
      linhas: (proximos.length ? proximos : lista.slice(0, 6)).map((item) => ({
        icone: "📅",
        texto: `${item.date.slice(8, 10)}/${item.date.slice(5, 7)} · ${item.name}`
      }))
    });
  }
};

const bancos = {
  name: "bancos",
  aliases: ["banco", "codigobanco"],
  category: "utils",
  permission: "user",
  description: "Lista bancos ou busca pelo código.",
  usage: "bancos [código]",
  async execute(ctx) {
    const codigo = String(ctx.args?.[0] ?? "").replace(/\D/g, "");
    const lista = await buscar("https://brasilapi.com.br/api/banks/v1");

    if (codigo) {
      const banco = lista.find((item) => String(item.code) === codigo);

      if (!banco) throw new UserError(`Não achei banco com código ${codigo}.`);

      return cartao(ctx, {
        icone: "🏦",
        titulo: `código ${codigo}`,
        linhas: [
          { icone: "📝", texto: banco.name },
          { icone: "🔤", texto: `_${banco.fullName ?? "—"}_` }
        ]
      });
    }

    return cartao(ctx, {
      icone: "🏦",
      titulo: `${lista.length} bancos`,
      linhas: lista.slice(0, 10).map((item) => ({ icone: "▫️", texto: `${String(item.code ?? "—").padStart(3, "0")} · ${item.name}` }))
    });
  }
};

const estados = {
  name: "estados",
  aliases: ["ufs", "uf"],
  category: "utils",
  permission: "user",
  description: "Lista as UFs do Brasil.",
  usage: "estados",
  async execute(ctx) {
    const lista = await buscar("https://brasilapi.com.br/api/ibge/uf/v1");

    return cartao(ctx, {
      icone: "🗺️",
      titulo: `${lista.length} estados`,
      linhas: [{ icone: "📍", texto: lista.map((item) => item.sigla).sort().join(" · ") }]
    });
  }
};

const municipios = {
  name: "municipios",
  aliases: ["cidades"],
  category: "utils",
  permission: "user",
  description: "Cidades de um estado (UF).",
  usage: "municipios <ES>",
  async execute(ctx) {
    const uf = exigir(ctx, "Manda a UF. Ex: municipios ES").toUpperCase();

    if (uf.length !== 2) throw new UserError("Use a sigla do estado (2 letras).");

    const lista = await buscar(`https://brasilapi.com.br/api/ibge/municipios/v1/${uf}`);

    return cartao(ctx, {
      icone: "🏙️",
      titulo: `${uf} · ${lista.length} cidades`,
      linhas: [
        { icone: "📍", texto: lista.slice(0, 10).map((item) => item.nome).join(", ") },
        { icone: "💡", texto: `_mostrando 10 de ${lista.length}_` }
      ]
    });
  }
};

const ip = {
  name: "ip",
  aliases: ["meuip", "ipinfo"],
  category: "utils",
  permission: "user",
  description: "Informações de um IP (ou do servidor).",
  usage: "ip [endereço]",
  async execute(ctx) {
    const alvo = String(ctx.args?.[0] ?? "").trim();
    const dados = await buscar(alvo ? `https://ipinfo.io/${encodeURIComponent(alvo)}/json` : "https://ipinfo.io/json");

    return cartao(ctx, {
      icone: "🌐",
      titulo: dados.ip ?? "ip",
      linhas: [
        { icone: "📍", texto: `${dados.city ?? "—"} · ${dados.region ?? "—"} · ${dados.country ?? "—"}` },
        { icone: "🏢", texto: dados.org ?? "_sem operadora_" },
        { icone: "🕐", texto: `_${dados.timezone ?? "—"}_` }
      ]
    });
  }
};

const dns = {
  name: "dns",
  aliases: ["resolve", "nslookup"],
  category: "utils",
  permission: "user",
  description: "Resolve o DNS de um domínio.",
  usage: "dns <dominio.com>",
  async execute(ctx) {
    const dominio = exigir(ctx, "Manda o domínio. Ex: dns google.com");

    try {
      const enderecos = await dnsPromessas.resolve4(dominio);

      return cartao(ctx, {
        icone: "🛰️",
        titulo: dominio,
        linhas: enderecos.slice(0, 5).map((endereco) => ({ icone: "🌐", texto: endereco }))
      });
    } catch {
      throw new UserError(`Não consegui resolver ${dominio}.`);
    }
  }
};

const wiki = {
  name: "wiki",
  aliases: ["wikipedia", "oquee"],
  category: "utils",
  permission: "user",
  description: "Resumo da Wikipédia.",
  usage: "wiki <assunto>",
  async execute(ctx) {
    const assunto = String(ctx.input ?? "").trim();

    if (!assunto) throw new UserError("Manda o assunto. Ex: wiki café conilon");

    const dados = await buscar(
      `https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(assunto.replace(/\s+/g, "_"))}`
    );

    if (!dados.extract) throw new UserError("Não achei esse assunto na Wikipédia.");

    return cartao(ctx, {
      icone: "📚",
      titulo: String(dados.title ?? assunto).slice(0, 40),
      linhas: [{ icone: "📖", texto: String(dados.extract).slice(0, 500) }]
    });
  }
};

const dicionario = {
  name: "dicionario",
  aliases: ["significado", "definicao"],
  category: "utils",
  permission: "user",
  description: "Significado de uma palavra.",
  usage: "dicionario <palavra>",
  async execute(ctx) {
    const palavra = exigir(ctx, "Manda a palavra.").toLowerCase();
    const dados = await buscar(`https://api.dicionario-aberto.net/word/${encodeURIComponent(palavra)}`);
    const definicao = dados?.[0]?.xml?.match(/<def>([\s\S]*?)<\/def>/)?.[1]?.replace(/<[^>]+>/g, "").trim();

    if (!definicao) throw new UserError(`Não achei definição para "${palavra}".`);

    return cartao(ctx, {
      icone: "📖",
      titulo: palavra,
      linhas: [{ icone: "📝", texto: definicao.slice(0, 500) }]
    });
  }
};

const clima = {
  name: "clima",
  aliases: ["tempo", "previsao"],
  category: "utils",
  permission: "user",
  description: "Clima agora em uma cidade.",
  usage: "clima <cidade>",
  async execute(ctx) {
    const cidade = String(ctx.input ?? "").trim();

    if (!cidade) throw new UserError("Manda a cidade. Ex: clima Vitória");

    const dados = await buscar(`https://wttr.in/${encodeURIComponent(cidade)}?format=j1`);
    const atual = dados.current_condition?.[0];

    if (!atual) throw new UserError("Não achei essa cidade.");

    return cartao(ctx, {
      icone: "🌤️",
      titulo: cidade,
      linhas: [
        { icone: "🌡️", texto: `*${atual.temp_C}°C* (sensação ${atual.FeelsLikeC}°C)` },
        { icone: "💧", texto: `umidade ${atual.humidity}% · vento ${atual.windspeedKmph} km/h` },
        { icone: "📝", texto: `_${atual.lang_pt?.[0]?.value ?? atual.weatherDesc?.[0]?.value ?? "—"}_` }
      ]
    });
  }
};

const cripto = {
  name: "cripto",
  aliases: ["bitcoin", "btc"],
  category: "utils",
  permission: "user",
  description: "Cotação de cripto em reais.",
  usage: "cripto [bitcoin|ethereum|solana]",
  async execute(ctx) {
    const moeda = String(ctx.args?.[0] ?? "bitcoin").toLowerCase();
    const dados = await buscar(
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(moeda)}&vs_currencies=brl,usd&include_24hr_change=true`
    );
    const valor = dados[moeda];

    if (!valor) throw new UserError(`Não achei "${moeda}". Tente bitcoin, ethereum ou solana.`);

    const variacao = Number(valor.brl_24h_change ?? 0);

    return cartao(ctx, {
      icone: "🪙",
      titulo: moeda,
      linhas: [
        { icone: "🇧🇷", texto: `*R$ ${valor.brl?.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}*` },
        { icone: "🇺🇸", texto: `US$ ${valor.usd?.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}` },
        { icone: variacao >= 0 ? "📈" : "📉", texto: `${variacao >= 0 ? "+" : ""}${variacao.toFixed(2)}% em 24h` }
      ]
    });
  }
};

const taxas = {
  name: "taxas",
  aliases: ["selic", "juros"],
  category: "utils",
  permission: "user",
  description: "Taxas de juros do Banco Central.",
  usage: "taxas",
  async execute(ctx) {
    const lista = await buscar("https://brasilapi.com.br/api/taxas/v1");

    return cartao(ctx, {
      icone: "🏦",
      titulo: "taxas de hoje",
      linhas: lista.slice(0, 5).map((item) => ({
        icone: "📊",
        texto: `*${item.nome}* ${Number(item.valor).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`
      }))
    });
  }
};

export default [cep, cnpj, ddd, feriados, bancos, estados, municipios, ip, dns, wiki, dicionario, clima, cripto, taxas];
