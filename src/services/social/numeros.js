// src/services/social/numeros.js
// "1.234 visualizações" / "451 mi de visualizações" / "1,2M" -> "1,2k", "451M", "1,2M".

const SUFIXOS = {
  k: 1e3,
  mil: 1e3,
  m: 1e6,
  mi: 1e6,
  milhao: 1e6,
  milhoes: 1e6,
  b: 1e9,
  bi: 1e9,
  bilhao: 1e9,
  bilhoes: 1e9
};

const semAcento = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const paraNumero = (texto) => {
  const achado = semAcento(texto).match(/(\d[\d.,]*)\s*([a-z]+)?/);

  if (!achado) return null;

  let bruto = achado[1];
  const ponto = bruto.includes(".");
  const virgula = bruto.includes(",");

  if (ponto && virgula) {
    const decimal = bruto.lastIndexOf(",") > bruto.lastIndexOf(".") ? "," : ".";

    bruto = bruto.split(decimal === "," ? "." : ",").join("").replace(decimal, ".");
  } else if (ponto) {
    bruto = /^\d{1,3}(\.\d{3})+$/.test(bruto) ? bruto.split(".").join("") : bruto;
  } else if (virgula) {
    bruto = /^\d{1,3}(,\d{3})+$/.test(bruto) ? bruto.split(",").join("") : bruto.replace(",", ".");
  }

  const numero = Number(bruto);

  if (!Number.isFinite(numero)) return null;

  return numero * (SUFIXOS[achado[2]] ?? 1);
};

const curto = (numero) => {
  for (const [escala, letra] of [[1e9, "B"], [1e6, "M"], [1e3, "k"]]) {
    if (numero < escala) continue;

    const valor = numero / escala;
    const texto = valor >= 100 ? String(Math.round(valor)) : valor.toFixed(1).replace(/\.0$/, "").replace(".", ",");

    return `${texto}${letra}`;
  }

  return String(Math.round(numero));
};

export const numeroCurto = (texto) => {
  const numero = paraNumero(texto);

  return numero === null ? String(texto ?? "").trim() : curto(numero);
};

export default { numeroCurto };
