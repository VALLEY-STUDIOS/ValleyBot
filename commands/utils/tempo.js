// commands/utils/tempo.js
// Datas, horas e contagens de tempo.

import { UserError } from "../../src/core/errors.js";
import { cartao } from "../../src/core/cartao.js";
import { copiavel } from "../../src/services/copiavel.js";

const TZ = "America/Sao_Paulo";
const FUSOS = {
  brasilia: "America/Sao_Paulo",
  sp: "America/Sao_Paulo",
  rj: "America/Sao_Paulo",
  manaus: "America/Manaus",
  acre: "America/Rio_Branco",
  noronha: "America/Noronha",
  lisboa: "Europe/Lisbon",
  londres: "Europe/London",
  paris: "Europe/Paris",
  ny: "America/New_York",
  tokyo: "Asia/Tokyo",
  dubai: "Asia/Dubai",
  xangai: "Asia/Shanghai",
  sydney: "Australia/Sydney",
  utc: "UTC"
};

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const agoraSP = () => new Date(new Date().toLocaleString("en-US", { timeZone: TZ }));

const agora = {
  name: "agora",
  aliases: ["quehorasao", "horas"],
  category: "utils",
  permission: "user",
  description: "Data e hora de agora (Brasília).",
  usage: "agora",
  async execute(ctx) {
    const data = agoraSP();

    return cartao(ctx, {
      icone: "🕐",
      titulo: "agora",
      linhas: [
        { icone: "📅", texto: `${DIAS[data.getDay()]}, ${data.getDate()} de ${MESES[data.getMonth()]} de ${data.getFullYear()}` },
        { icone: "⏰", texto: `*${data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}*` }
      ]
    });
  }
};

const data = {
  name: "data",
  aliases: ["diadehoje", "hoje"],
  category: "utils",
  permission: "user",
  description: "A data de hoje.",
  usage: "data",
  async execute(ctx) {
    const d = agoraSP();

    return cartao(ctx, {
      icone: "📅",
      titulo: "hoje",
      linhas: [
        { icone: "🗓️", texto: `*${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}*` },
        { icone: "📆", texto: `${DIAS[d.getDay()]} · dia ${Math.ceil((d - new Date(d.getFullYear(), 0, 0)) / 86400000)} do ano` }
      ]
    });
  }
};

const semana = {
  name: "semana",
  aliases: ["numerosemana", "semanaano"],
  category: "utils",
  permission: "user",
  description: "Número da semana do ano e quanto falta para o fim.",
  usage: "semana",
  async execute(ctx) {
    const d = agoraSP();
    const inicio = new Date(d.getFullYear(), 0, 1);
    const semana = Math.ceil(((d - inicio) / 86400000 + inicio.getDay() + 1) / 7);
    const restantes = 52 - semana;

    return cartao(ctx, {
      icone: "🗓️",
      titulo: `semana ${semana}`,
      linhas: [
        { icone: "📆", texto: `de 52 · faltam *${restantes}*` },
        { icone: "💡", texto: `_${52 - semana} semanas para virar o ano_` }
      ]
    });
  }
};

const timestamp = {
  name: "timestamp",
  aliases: ["epoch", "unixtime"],
  category: "utils",
  permission: "user",
  description: "Timestamp atual (ou converte um timestamp).",
  usage: "timestamp [segundos]",
  async execute(ctx) {
    const entrada = Number(ctx.args?.[0]);

    if (Number.isFinite(entrada) && entrada > 0) {
      const d = new Date(entrada * 1000);

      return cartao(ctx, {
        icone: "🔢",
        titulo: `timestamp ${entrada}`,
        linhas: [{ icone: "📅", texto: d.toLocaleString("pt-BR", { timeZone: TZ }) }]
      });
    }

    return copiavel(ctx, {
      icone: "🔢",
      titulo: "timestamp agora",
      valor: String(Math.floor(Date.now() / 1000)),
      rodape: new Date().toISOString()
    });
  }
};

const idade = {
  name: "idade",
  aliases: ["quantosanos"],
  category: "utils",
  permission: "user",
  description: "Calcula a idade a partir de uma data (dd/mm/aaaa).",
  usage: "idade <dd/mm/aaaa>",
  async execute(ctx) {
    const entrada = String(ctx.args?.[0] ?? "").trim();
    const achado = entrada.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);

    if (!achado) throw new UserError("Use dd/mm/aaaa. Ex: idade 25/12/1990");

    const [, dia, mes, ano] = achado.map(Number);
    const nascimento = new Date(ano, mes - 1, dia);

    if (Number.isNaN(nascimento.getTime()) || nascimento > new Date()) throw new UserError("Essa data não parece válida.");

    const hoje = agoraSP();
    let anos = hoje.getFullYear() - nascimento.getFullYear();
    const aindaNaoFez = hoje.getMonth() < mes - 1 || (hoje.getMonth() === mes - 1 && hoje.getDate() < dia);

    if (aindaNaoFez) anos -= 1;

    const dias = Math.floor((hoje - nascimento) / 86400000);

    return cartao(ctx, {
      icone: "🎂",
      titulo: `${anos} anos`,
      linhas: [
        { icone: "📆", texto: `${dias.toLocaleString("pt-BR")} dias de vida` },
        { icone: "🎉", texto: aindaNaoFez ? `_faz aniversário em ${dia}/${mes}_` : "_já fez aniversário este ano_" }
      ]
    });
  }
};

const faltam = {
  name: "faltam",
  aliases: ["quantofalta", "faltapara"],
  category: "utils",
  permission: "user",
  description: "Quanto falta para uma data (dd/mm/aaaa).",
  usage: "faltam <dd/mm/aaaa>",
  async execute(ctx) {
    const entrada = String(ctx.args?.[0] ?? "").trim();
    const achado = entrada.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);

    if (!achado) throw new UserError("Use dd/mm/aaaa. Ex: faltam 25/12/2026");

    const [, dia, mes, ano] = achado.map(Number);
    const alvo = new Date(ano, mes - 1, dia);
    const dias = Math.ceil((alvo - agoraSP()) / 86400000);

    return cartao(ctx, {
      icone: dias >= 0 ? "⏳" : "✅",
      titulo: dias >= 0 ? `faltam ${dias} dias` : `passou há ${Math.abs(dias)} dias`,
      linhas: [{ icone: "📅", texto: `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}` }]
    });
  }
};

const fuso = {
  name: "fuso",
  aliases: ["timezone", "horamundo"],
  category: "utils",
  permission: "user",
  description: "Hora em outra cidade (ny, tokyo, lisboa...).",
  usage: "fuso [cidade]",
  async execute(ctx) {
    const chave = String(ctx.args?.[0] ?? "").toLowerCase();

    if (!chave) {
      return cartao(ctx, {
        icone: "🌍",
        titulo: "fusos",
        linhas: [{ icone: "📍", texto: Object.keys(FUSOS).join(" · ") }]
      });
    }

    const zona = FUSOS[chave];

    if (!zona) throw new UserError(`Não conheço "${chave}". Tente: ${Object.keys(FUSOS).slice(0, 8).join(", ")}`);

    const hora = new Intl.DateTimeFormat("pt-BR", {
      timeZone: zona,
      dateStyle: "short",
      timeStyle: "short"
    }).format(new Date());

    return cartao(ctx, { icone: "🌍", titulo: chave, linhas: [{ icone: "🕐", texto: `*${hora}*` }] });
  }
};

const calendario = {
  name: "calendario",
  aliases: ["mes", "calendariomes"],
  category: "utils",
  permission: "user",
  description: "Calendário do mês (atual ou informado).",
  usage: "calendario [mm/aaaa]",
  async execute(ctx) {
    const entrada = String(ctx.args?.[0] ?? "");
    const achado = entrada.match(/^(\d{1,2})[/-](\d{4})$/);
    const hoje = agoraSP();
    const mes = achado ? Number(achado[1]) - 1 : hoje.getMonth();
    const ano = achado ? Number(achado[2]) : hoje.getFullYear();

    if (mes < 0 || mes > 11) throw new UserError("Mês entre 1 e 12.");

    const primeiro = new Date(ano, mes, 1);
    const dias = new Date(ano, mes + 1, 0).getDate();
    const linhas = [" D  S  T  Q  Q  S  S"];
    let semana = " ".repeat(primeiro.getDay() * 3);

    for (let dia = 1; dia <= dias; dia += 1) {
      semana += `${String(dia).padStart(2, " ")} `;

      if ((primeiro.getDay() + dia) % 7 === 0 || dia === dias) {
        linhas.push(semana.trimEnd());
        semana = "";
      }
    }

    return cartao(ctx, {
      icone: "📅",
      titulo: `${MESES[mes]} ${ano}`,
      linhas: [{ icone: "🗓️", texto: `\`\`\`\n${linhas.join("\n")}\n\`\`\`` }]
    });
  }
};

const contagem = {
  name: "cronometro",
  aliases: ["timer", "desde"],
  category: "utils",
  permission: "user",
  description: "Conta o tempo desde um horário (hh:mm).",
  usage: "cronometro <hh:mm>",
  async execute(ctx) {
    const achado = String(ctx.args?.[0] ?? "").match(/^(\d{1,2}):(\d{2})$/);

    if (!achado) throw new UserError("Use hh:mm. Ex: cronometro 08:30");

    const agora = agoraSP();
    const inicio = new Date(agora);
    inicio.setHours(Number(achado[1]), Number(achado[2]), 0, 0);

    let minutos = Math.floor((agora - inicio) / 60000);

    if (minutos < 0) minutos += 24 * 60;

    return cartao(ctx, {
      icone: "⏱️",
      titulo: `desde ${achado[0]}`,
      linhas: [
        { icone: "⌛", texto: `*${Math.floor(minutos / 60)}h ${minutos % 60}min*` },
        { icone: "🔢", texto: `${minutos} minutos` }
      ]
    });
  }
};

const diasentre = {
  name: "diasentre",
  aliases: ["diferenca", "entredatas"],
  category: "utils",
  permission: "user",
  description: "Dias entre duas datas (dd/mm/aaaa).",
  usage: "diasentre <data1> <data2>",
  async execute(ctx) {
    const converter = (valor) => {
      const achado = String(valor ?? "").match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);

      return achado ? new Date(Number(achado[3]), Number(achado[2]) - 1, Number(achado[1])) : null;
    };

    const primeira = converter(ctx.args?.[0]);
    const segunda = converter(ctx.args?.[1]);

    if (!primeira || !segunda) throw new UserError("Use duas datas dd/mm/aaaa.");

    const dias = Math.round(Math.abs(segunda - primeira) / 86400000);

    return cartao(ctx, {
      icone: "📏",
      titulo: `${dias} dias`,
      linhas: [
        { icone: "📅", texto: `_${dias} dias · ${Math.floor(dias / 7)} semanas · ${(dias / 30.44).toFixed(1)} meses_` }
      ]
    });
  }
};

export default [agora, data, semana, timestamp, idade, faltam, fuso, calendario, contagem, diasentre];
