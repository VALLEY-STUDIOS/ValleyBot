// more/core/commandHandler.js

import {
  randomUUID
} from "crypto";

const commandData = {}

const setCommand = (handlerId, CommandId, data) => {
  if (!handlerId || !CommandId) return false

  if (!commandData[handlerId]) commandData[handlerId] = {}

  if (data === undefined) {
    delete commandData[handlerId][CommandId]
  } else {
    commandData[handlerId][CommandId] = data
  }

  return true
}

const getCommand = (handlerId, CommandId) => {
  if (!handlerId || !CommandId) return null
  return commandData?.[handlerId]?.[CommandId] ?? null
}

class commandHandler {
  constructor (id) {
    this.id = id ? id : randomUUID()
    this.cmdMap = {}
    this.middlewares = []
  }

  #setCommand(CommandId, data) {
    return setCommand(this.id, CommandId, data)
  }

  #getCommand(CommandId) {
    return getCommand(this.id, CommandId)
  }

  runPipeline(pipeline, ctx, cmd) {
    let i = 0;
    const end = (status = 0) => ({
      type: "end",
      status
    });
    const nextCmd = () => ({
      type: "next"
    });
    const finish = () => end(1);
    const next = async () => {
      const fn = pipeline[i++];
      if (!fn) return true;
      const r = await fn.callback({
        ctx, act: {
          next: nextCmd, end, finish
        }, cmd
      });
      if (!r || r.type === "next") {
        return next();
      }
      if (r.type === "end") {
        return { status: r.status === 1, r: "end" };
      }
      return { status: true, r: "finished" };
    };

    return next();
  }

  cruzar(a, b) {
    const isValid = (v) => typeof v === "string" || typeof v === "number";
    return a.flatMap(x =>
      b.map(y => {
        const validX = isValid(x);
        const validY = isValid(y);
        if (validX && validY) return String(x) + String(y);
        if (validX) return String(x);
        if (validY) return String(y);
        return "";
      })
    );
  }

  toString(valor) {
    if (typeof valor === "string" || valor instanceof String || typeof valor === "number") return String(valor)
    return ""
  }

  normalizeToArray(v, allowEmpty = false) {
    let res = []
    if (Array.isArray(v)) {
      res = v.map(v => this.toString(v)).filter(Boolean)
    } else {
      const str = this.toString(v)
      res = [str]
      if (allowEmpty === false) res = res.filter(Boolean)
    }
    return res
  }

  add(data = {}) {
    let {
      prefix,
      id,
      name,
      description,
      category,
      callback,
      extra
    } = data


    name = this.normalizeToArray(name)
    prefix = this.normalizeToArray(prefix, true)
    id = this.toString(id).trim() || randomUUID()
    description = this.toString(description).trim() || "N/A"
    category = this.toString(category).trim() || "general"
    extra = extra || {}

    if (!name?.length || !prefix?.length || !id || typeof callback !== "function") {
      return {
        status: false
      }
    }

    let allOptions = this.cruzar(prefix, name);
    let commandMap = Object.fromEntries(
      allOptions.map(p => [p, id])
    )

    this.cmdMap = {
      ...commandMap,
      ...this.cmdMap
    }
    const result = {
      id,
      name,
      prefix,
      description,
      category,
      allOptions,
      commandMap,
      callback,
      extra,
      type: "command"
    }

    this.#setCommand(id, result)

    return {
      status: true,
      ...result
    }
  }

  remove(data) {
    const id = data?.id || this.toString(data)
    if (this.#getCommand(id)) {
      this.#setCommand(id, undefined)
      for (const key in this.cmdMap) {
        if (this.cmdMap[key] === id) {
          delete this.cmdMap[key]
        }
      }
      return true
    }
    return false
  }

  use({ fn, index } = {}) {
    if (typeof fn !== "function" || typeof index !== "number") {
      throw new Error("Middleware must be a function");
    }

    const id = randomUUID();

    const middleware = {
      id,
      type: "middleware",
      callback: fn,
      index
    };

    this.middlewares.push(middleware);
    this.middlewares.sort((a, b) => a.index - b.index)
    return {
      stop: () => {
        const index = this.middlewares.findIndex(m => m.id === id);

        if (index !== -1) {
          this.middlewares.splice(index, 1);
        }

      }
    };
  }

  async run(ctx) {
    if (!ctx.command) return { status: false, e: "sem comando" }
    const cmd = this.#getCommand(this.cmdMap[ctx.command])
    if (!cmd) return { status: false, e: "sem comando no historico." }

    const pipeline = [...this.middlewares,
      cmd]
    console.log(pipeline)
    const res = await this.runPipeline(pipeline, ctx, cmd)

    return { res }
  }
}

export {
  commandHandler,
  commandData
}
export default commandHandler