const INJECT_MARKER = "data-p2p-gateway-bridge";

function bridgeSource() {
    return function p2pGatewayBridge() {
        const pending = new Map();
        let sequence = 0;
        const nextId = () => `page-${Date.now().toString(36)}-${++sequence}`;
        const encodeBody = async body => {
            if (body == null) return null;
            const bytes = body instanceof ArrayBuffer
                ? new Uint8Array(body)
                : new Uint8Array(await new Blob([body]).arrayBuffer());
            let binary = "";
            for (const byte of bytes) binary += String.fromCharCode(byte);
            return btoa(binary);
        };
        const decodeBody = value => {
            const binary = atob(value || "");
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            return bytes;
        };
        const request = (url, method, headers, body) => new Promise((resolve, reject) => {
            const id = nextId();
            pending.set(id, { resolve, reject });
            parent.postMessage({ type: "p2p-http-request", id, method, url: new URL(url, document.baseURI).href, headers, bodyBase64: body }, "*");
        });
        addEventListener("message", event => {
            const data = event.data;
            if (!data || data.type !== "p2p-http-response") return;
            const item = pending.get(data.id);
            if (!item) return;
            pending.delete(data.id);
            if (data.error) {
                const error = new Error(data.error.message || "Erro no gateway P2P.");
                error.code = data.error.code || "GATEWAY_ERROR";
                item.reject(error);
            } else item.resolve(data);
        });
        window.fetch = async (resource, options = {}) => {
            const requestObject = typeof resource === "string" ? null : resource;
            const url = typeof resource === "string" ? resource : resource.url;
            const method = options.method || requestObject?.method || "GET";
            const headers = Object.fromEntries(new Headers(options.headers || requestObject?.headers || {}).entries());
            const body = await encodeBody(options.body);
            const result = await request(url, method, headers, body);
            return new Response(decodeBody(result.bodyBase64), { status: result.status, statusText: result.statusText, headers: result.headers });
        };
        window.XMLHttpRequest = class IsolatedXMLHttpRequest {
            open(method, url) { this.method = method; this.url = url; this.requestHeaders = {}; this.readyState = 1; this.onreadystatechange?.(); }
            setRequestHeader(name, value) { this.requestHeaders[name] = value; }
            getResponseHeader() { return null; }
            getAllResponseHeaders() { return ""; }
            async send(body) {
                try {
                    const result = await request(this.url, this.method, this.requestHeaders, await encodeBody(body));
                    this.status = result.status;
                    this.statusText = result.statusText;
                    this.response = decodeBody(result.bodyBase64).buffer;
                    this.responseText = new TextDecoder().decode(this.response);
                    this.readyState = 4;
                    this.onreadystatechange?.();
                    this.onload?.();
                } catch (error) { this.onerror?.(error); }
            }
            abort() {}
        };
    };
}

export function processHtml(html, sourceUrl) {
    if (typeof html !== "string") throw new TypeError("HTML precisa ser texto.");
    const bridge = `<script ${INJECT_MARKER}="1">(${bridgeSource().toString()})();<\\/script>`;
    const base = `<base href="${String(sourceUrl).replace(/"/g, "&quot;")}">`;
    let output = html.replace(/<base\b[^>]*>/gi, "");
    output = /<head\b[^>]*>/i.test(output)
        ? output.replace(/(<head\b[^>]*>)/i, `$1${base}${bridge}`)
        : `${base}${bridge}${output}`;
    return output;
}
