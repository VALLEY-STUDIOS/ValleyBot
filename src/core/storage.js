// src/core/storage.js
// Persistência: JsonStore atômico para estado de plugins e afins.

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

export class JsonStore {
  constructor(file, { defaults = {} } = {}) {
    this.file = file;
    this.data = { ...defaults };
    this.dirty = false;
    this.load();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, "utf8");
      this.data = { ...this.data, ...JSON.parse(raw) };
    } catch {
      // arquivo ainda não existe
    }
    return this.data;
  }

  get(key, fallback = undefined) {
    const value = key.split(".").reduce((acc, part) => acc?.[part], this.data);
    return value === undefined ? fallback : value;
  }

  set(key, value) {
    const parts = key.split(".");
    const last = parts.pop();
    let target = this.data;

    for (const part of parts) {
      if (typeof target[part] !== "object" || target[part] === null) target[part] = {};
      target = target[part];
    }

    target[last] = value;
    this.dirty = true;
    return value;
  }

  delete(key) {
    const parts = key.split(".");
    const last = parts.pop();
    const target = parts.reduce((acc, part) => acc?.[part], this.data);

    if (target && typeof target === "object") {
      delete target[last];
      this.dirty = true;
    }
  }

  has(key) {
    return this.get(key) !== undefined;
  }

  all() {
    return this.data;
  }

  async save() {
    if (!this.dirty) return;

    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(this.data, null, 2), "utf8");
    await fsp.rename(tmp, this.file);
    this.dirty = false;
  }

  saveSync() {
    if (!this.dirty) return;

    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), "utf8");
    fs.renameSync(tmp, this.file);
    this.dirty = false;
  }
}

export const createStore = (file, defaults) => new JsonStore(file, { defaults });
