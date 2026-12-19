export const PROTOCOL_VERSION = 1;
export const MAX_FRAME_BYTES = 12 * 1024 * 1024;
export const MAX_BODY_BYTES = 8 * 1024 * 1024;
export const DEFAULT_TIMEOUT_MS = 30_000;

export function makeId(prefix = "req") {
    return `${prefix}-${Date.now().toString(36)}-${crypto.randomUUID()}`;
}

export function encodeMessage(message) {
    const value = JSON.stringify({ v: PROTOCOL_VERSION, ...message });
    if (Buffer.byteLength(value, "utf8") > MAX_FRAME_BYTES) {
        const error = new Error("Mensagem maior que o limite do DataChannel.");
        error.code = "PAYLOAD_TOO_LARGE";
        throw error;
    }
    return value;
}

export function decodeMessage(raw) {
    const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : String(raw);
    if (Buffer.byteLength(text, "utf8") > MAX_FRAME_BYTES) {
        const error = new Error("Mensagem maior que o limite do DataChannel.");
        error.code = "PAYLOAD_TOO_LARGE";
        throw error;
    }
    let message;
    try {
        message = JSON.parse(text);
    } catch {
        const error = new Error("JSON do protocolo inválido.");
        error.code = "PROTOCOL_ERROR";
        throw error;
    }
    if (!message || message.v !== PROTOCOL_VERSION || typeof message.type !== "string") {
        const error = new Error("Versão ou tipo de protocolo inválido.");
        error.code = "PROTOCOL_ERROR";
        throw error;
    }
    return message;
}

export function toBase64(buffer) {
    return Buffer.from(buffer).toString("base64");
}

export function fromBase64(value) {
    if (typeof value !== "string" || value.length > MAX_BODY_BYTES * 2) {
        throw Object.assign(new Error("Corpo base64 inválido."), { code: "INVALID_BODY" });
    }
    return Buffer.from(value, "base64");
}
