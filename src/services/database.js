// src/services/database.js
// Banco de dados em arquivo (.rdb) — serialização JSON com escrita periódica.
// Os arquivos ficam em data/db/.

import _ from "lodash";

import { dataPath } from "../core/paths.js";

import path from "path";
import {
  fileURLToPath
} from "url";
import fs from "fs";
import fsp from "fs/promises";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function base64UrlToString(base64url) {
  return Buffer
  .from(base64url, "base64url")
  .toString("utf8")
}

function stringToBase64Url(string) {
  return Buffer
  .from(String(string), "utf8")
  .toString("base64url")
}

const base = dataPath("db");
const save_time = 5_000
const ext = "rdb"

const DBsPerma = {
  
}

async function saveAll() {
  await fsp.mkdir(base, { recursive: true });

  const files = Object.keys(DBsPerma);

  await Promise.all(
    files.map(async (file) => {
      try {
        const filePath = path.join(base, file);
        const data = DBsPerma[file];

        if (!data || typeof data !== "object") return;

        const raw = JSON.stringify(data);

        await fsp.writeFile(filePath, raw, "utf8");
      } catch (e) {
      }
    })
  );
}

function prepareDBFile(file, name, noCreate = false, decodeFunction) {
  if (!file) return {};

  try {
    const filePath = path.join(base, file);

    if (!noCreate) {
      fs.mkdirSync(base, { recursive: true });

      if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, "{}", "utf8");
      }
    }

    if (!fs.existsSync(filePath)) return {};

    const raw = fs.readFileSync(filePath, "utf8");
    const decoded = typeof decodeFunction === "function" ? decodeFunction(raw) : raw;

    if (typeof decoded !== "string") return {};

    const data = JSON.parse(decoded || "{}");

    if (!data[name]) data[name] = {};

    if (noCreate) {
      return typeof data[name] === "object" ? data[name] : {};
    }

    if (!DBsPerma[file]) DBsPerma[file] = data;
    if (!DBsPerma[file][name]) DBsPerma[file][name] = {};
    return DBsPerma[file][name];
  } catch {
    return {};
  }
}

const wait = (ms) => new Promise(res => setTimeout(res, ms));

async function loop() {
  while (true) {
    try {
      await saveAll();
    } catch (e) {
      console.error(e);
    }
    await wait(save_time);
  }
}

loop();

class Database {
  constructor(name = "ReizonDB", options = { }) {
    this.name = name
    this.temp = options.temp === true;
    if (this.temp && !options.fileName) {
      this.fileName = undefined;
    } else {
      const base = options.fileName ? stringToBase64Url(options.fileName): stringToBase64Url(name);
      this.fileName = `${ base }.${ext}`;
    }

    this.content = prepareDBFile(this.fileName, this.name, this.temp);
  }
  
  get(key, fallback = undefined) {
    const cont = this.content?.[key]
    return cont !== undefined ? deserializeSync(cont) : fallback;
  }
  
  set(key, value) {
    this.content[key] = serializeSync(value);
    return deserializeSync(this.content[key])
  }
  
  delete(key) {
    delete this.content[key];
    return deserializeSync(this.content)
  }
  
  getWithFallset(key, fallback) {
    if (!this.content?.[key]) this.content[key] = serializeSync(fallback)
    return deserializeSync(this.content?.[key]);
  }
  
  has(key) {
    return Object.prototype.hasOwnProperty.call(this.content, key);
  }
  
  all() {
    return deserializeSync(this.content)
  }
  
  clear() {
    this.content = {};
    return {}
  }
  
  dbName() {
    return this.name
  }
  
  dbRealFilename() {
    return this.fileName
  }
  
  dbFilename() {
    return base64UrlToString(this.fileName.slice(0, -ext.length + 1))
  }
}

function deepReplaceSync(valor, fn, path = [], vistos = new WeakSet()) {
  try {
    if (valor && typeof valor === "object" && Object.prototype.toString.call(valor) !== "[object Date]") {
      if (vistos.has(valor)) {
        throw {
          error: "Circular ReferenceError",
          status: 302,
          type: "Object Error"
        };
      }
      vistos.add(valor);
    }

    const novoValor = fn(valor, path);

    if (novoValor === null || typeof novoValor !== "object" || Object.prototype.toString.call(novoValor) === "[object Date]") {
      return novoValor;
    }

    if (Array.isArray(novoValor)) {
      return novoValor.map((item, i) =>
        deepReplaceSync(item, fn, [...path, i], vistos)
      );
    }

    const resultado = {};
    for (const chave of Object.keys(novoValor)) {
      resultado[chave] = deepReplaceSync(
        novoValor[chave],
        fn,
        [...path, chave],
        vistos
      );
    }

    vistos.delete(valor);

    return resultado;

  } catch (e) {
    if (e?.type) throw e;

    throw {
      error: e?.message || String(e),
      status: 301,
      type: "Generic Error"
    };
  }
}

function serializeSync(value) {
  try {
    const jsonReplaced = deepReplaceSync(value, (valor) => {
      if (valor === undefined) return "__UNDEFINED__"
      if (Number.isNaN(valor)) return "__NaN__"
      if (valor === Infinity) return "__INFINITY__"
      if (valor === -Infinity) return "__-INFINITY__"
      if (typeof valor === "bigint") return `__BIGINT:${valor.toString()}__`
      if (Object.prototype.toString.call(valor) === "[object Date]") return `__DATE:${valor.toISOString()}__`
      return valor
    });

    const limpo = JSON.parse(JSON.stringify(jsonReplaced));
    const sujo = jsonReplaced

    if (_.isEqual(sujo, limpo)) {
      return limpo
    } else {
      throw {
        error: "Data loss detected",
        status: 303,
        type: "Serialization Error"
      };
    }

  } catch (e) {
    if (e?.type) throw e;

    throw {
      error: e?.message || String(e),
      status: 301,
      type: "Generic Error"
    };
  }
}

function deserializeSync(data) {
  return deepReplaceSync(data, (valor) => {
    if (valor === "__UNDEFINED__") return undefined;
    if (valor === "__NaN__") return NaN;
    if (valor === "__INFINITY__") return Infinity;
    if (valor === "__-INFINITY__") return -Infinity;

    if (typeof valor === "string") {
      if (valor.startsWith("__BIGINT:")) {
        return BigInt(valor.slice("__BIGINT:".length, -2));
      }

      if (valor.startsWith("__DATE:")) {
        return new Date(valor.slice("__DATE:".length, -2));
      }
    }

    return valor;
  });
}

const database = Database

export {
  deepReplaceSync,
  serializeSync,
  deserializeSync,
  database
};

export default Database