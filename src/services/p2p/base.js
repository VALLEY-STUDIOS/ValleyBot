import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const forgePath = require.resolve("node-forge/dist/forge.min.js");
const forge = fs
    .readFileSync(forgePath, "utf8")
    .replace(
        /<\/script/gi,
        "<\\/script"
    );

export const html = `
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta
    name="viewport"
    content="width=device-width,initial-scale=1"
>
<title>Valley P2P</title>
<style>
:root {
    color-scheme: dark;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

html,
body {
    width: 100%;
    height: 100%;
    margin: 0;
    overflow: hidden;
    background: #0b0d10;
}

body {
    display: flex;
    align-items: flex-start;
    justify-content: center;
}

#loading-bar {
    position: fixed;
    inset: 0 0 auto 0;
    z-index: 10;
    height: 2px;
    background: rgba(255, 255, 255, 0.09);
    overflow: hidden;
    transition: opacity 180ms ease;
}

#loading-bar::after {
    content: "";
    display: block;
    width: 34%;
    height: 100%;
    background: #8ab4f8;
    box-shadow: 0 0 12px #8ab4f8;
    animation: loading 1.15s ease-in-out infinite;
}

#loading-bar.done {
    opacity: 0;
}

#answer-panel {
    position: fixed;
    top: 22px;
    left: 50%;
    z-index: 5;
    width: min(680px, calc(100vw - 32px));
    transform: translateX(-50%);
    padding: 14px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 10px;
    background: rgba(18, 21, 26, 0.96);
    box-shadow: 0 10px 32px rgba(0, 0, 0, 0.28);
}

#answer-panel[hidden] {
    display: none;
}

#answer-output {
    display: block;
    width: 100%;
    max-height: 96px;
    box-sizing: border-box;
    resize: none;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 7px;
    padding: 9px;
    background: #0b0d10;
    color: #dbe7ff;
    font: 11px/1.35 ui-monospace, SFMono-Regular, Consolas, monospace;
}

#copy-answer {
    width: 100%;
    margin-top: 9px;
    border: 0;
    border-radius: 7px;
    padding: 9px 12px;
    background: #8ab4f8;
    color: #08111f;
    font: 600 13px system-ui, sans-serif;
    cursor: pointer;
}

#copy-answer:active {
    transform: translateY(1px);
}

#status {
    position: fixed;
    top: 8px;
    left: 50%;
    z-index: 4;
    transform: translateX(-50%);
    max-width: calc(100vw - 32px);
    overflow: hidden;
    color: rgba(219, 231, 255, 0.74);
    font-size: 11px;
    line-height: 16px;
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
}

#connection-card {
    position: fixed;
    left: 16px;
    bottom: 16px;
    z-index: 6;
    display: grid;
    gap: 3px;
    min-width: 180px;
    padding: 10px 12px;
    border: 1px solid rgba(255,255,255,.12);
    border-radius: 9px;
    background: rgba(18,21,26,.92);
    color: #dbe7ff;
    font-size: 12px;
}

#connection-detail {
    color: rgba(219,231,255,.68);
    font-size: 11px;
}

#debug {
    display: none;
}

iframe {
    display: block;
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    border: 0;
    overflow: hidden;
}

@keyframes loading {
    0% { transform: translateX(-140%); }
    50% { transform: translateX(180%); }
    100% { transform: translateX(330%); }
}
</style>
</head>

<body>

<div id="loading-bar" aria-hidden="true"></div>
<div id="status" aria-live="polite">Iniciando P2P...</div>
<section id="connection-card" aria-label="Estado da conexão">
    <strong>Conexão segura</strong>
    <span id="connection-detail">Preparando WebRTC...</span>
</section>

<section id="answer-panel" hidden aria-label="Answer criptografado">
    <textarea id="answer-output" readonly aria-label="Answer criptografado"></textarea>
    <button id="copy-answer" type="button">Copiar answer criptografado</button>
</section>

<div id="debug" aria-hidden="true"></div>

<script>
${forge}
</script>


<script>

const WEBRTC_CONFIG =
    __WEBRTC_CONFIG__;


let pc = null;
let dc = null;
const pendingRequests = new Map();
let requestCounter = 0;


function debug() {
    // Logs permanecem somente no console; a interface fica discreta.
}


function setStatus(text) {
    const status = document.getElementById("status");
    if (status) status.textContent = text;
    const detail = document.getElementById("connection-detail");
    if (detail) detail.textContent = text;
}


function finishLoading() {
    const bar = document.getElementById("loading-bar");
    if (bar) bar.classList.add("done");
}


function showEncryptedAnswer(value) {
    const panel = document.getElementById("answer-panel");
    const output = document.getElementById("answer-output");
    const copy = document.getElementById("copy-answer");
    output.value = value;
    panel.hidden = false;
    copy.onclick = async () => {
        try {
            await navigator.clipboard.writeText(value);
        } catch (_) {
            output.focus();
            output.select();
            document.execCommand("copy");
        }
        copy.textContent = "Answer copiado";
        setTimeout(() => {
            copy.textContent = "Copiar answer criptografado";
        }, 1400);
    };
}


/*
 * Base64url para strings binárias
 * do forge.
 *
 * ATENÇÃO: barras dupladas aqui
 * são necessárias porque este
 * código passa pelo template
 * literal do Node.
 */

function b64u(binaryString) {

    return forge.util
        .encode64(binaryString)
        .replace(/\\+/g, "-")
        .replace(/\\//g, "_")
        .replace(/=/g, "");

}

function base64ToBytes(value) {
    const binary = atob(value || "");
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

function sendProtocol(message) {
    if (!dc || dc.readyState !== "open") throw new Error("DataChannel não está conectado.");
    dc.send(JSON.stringify({ v: 1, ...message }));
}

function requestViaP2P(input, timeoutMs = 30000) {
    const id = "req-" + Date.now().toString(36) + "-" + (++requestCounter);
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            pendingRequests.delete(id);
            try { sendProtocol({ type: "http.cancel", id }); } catch (_) {}
            reject(Object.assign(new Error("Timeout aguardando a VPS."), { code: "TIMEOUT" }));
        }, timeoutMs);
        pendingRequests.set(id, { resolve, reject, timer });
        try { sendProtocol({ type: "http.request", id, ...input }); }
        catch (error) { clearTimeout(timer); pendingRequests.delete(id); reject(error); }
    });
}

function handleProtocolMessage(data) {
    if (!data || !data.id || !["http.response", "http.error"].includes(data.type)) return false;
    const pending = pendingRequests.get(data.id);
    if (!pending) return true;
    clearTimeout(pending.timer);
    pendingRequests.delete(data.id);
    if (data.type === "http.error") {
        const error = new Error(data.error?.message || "Erro no gateway.");
        error.code = data.error?.code || "GATEWAY_ERROR";
        pending.reject(error);
    } else pending.resolve(data);
    return true;
}

function createIsolatedFrame(source) {
    document.body.replaceChildren();
    const iframe = document.createElement("iframe");
    iframe.title = "Conteúdo conectado";
    iframe.setAttribute("sandbox", "allow-scripts allow-forms allow-modals");
    iframe.srcdoc = source;
    document.body.appendChild(iframe);
    window.addEventListener("message", async event => {
        if (event.source !== iframe.contentWindow || event.data?.type !== "p2p-http-request") return;
        try {
            const response = await requestViaP2P(event.data);
            iframe.contentWindow.postMessage({ type: "p2p-http-response", id: event.data.id, ...response }, "*");
        } catch (error) {
            iframe.contentWindow.postMessage({ type: "p2p-http-response", id: event.data.id, error: { code: error.code || "P2P_ERROR", message: error.message } }, "*");
        }
    });
}

function injectInterceptor(source) {
    const script = "<script>(" + function () {
        const pending = new Map();
        let sequence = 0;
        const encode = async value => {
            if (value == null) return null;
            const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(await new Blob([value]).arrayBuffer());
            let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
            return btoa(binary);
        };
        const decode = value => { const binary = atob(value || ""); const bytes = new Uint8Array(binary.length); for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i); return bytes; };
        const call = (url, method, headers, body) => new Promise((resolve, reject) => { const id = "frame-" + Date.now().toString(36) + "-" + (++sequence); pending.set(id, { resolve, reject }); parent.postMessage({ type: "p2p-http-request", id, method, url: new URL(url, location.href).href, headers, bodyBase64: body }, "*"); });
        addEventListener("message", event => { const data = event.data; if (data?.type !== "p2p-http-response") return; const item = pending.get(data.id); if (!item) return; pending.delete(data.id); if (data.error) { const error = new Error(data.error.message); error.code = data.error.code; item.reject(error); } else item.resolve(data); });
        const originalFetch = window.fetch.bind(window);
        window.fetch = async (resource, options = {}) => { const url = typeof resource === "string" ? resource : resource.url; const headers = Object.fromEntries(new Headers(options.headers || {}).entries()); const result = await call(url, options.method || "GET", headers, await encode(options.body)); return new Response(decode(result.bodyBase64), { status: result.status, statusText: result.statusText, headers: result.headers }); };
        window.XMLHttpRequest = class { open(method, url) { this.method = method; this.url = url; this.headers = {}; this.readyState = 1; } setRequestHeader(name, value) { this.headers[name] = value; } async send(body) { try { const result = await call(this.url, this.method, this.headers, await encode(body)); this.status = result.status; this.response = decode(result.bodyBase64).buffer; this.responseText = new TextDecoder().decode(this.response); this.readyState = 4; this.onload?.(); this.onreadystatechange?.(); } catch (error) { this.onerror?.(error); } } abort() {} };
        void originalFetch;
    }.toString() + ")()<\\/script>";
    return /<\\/head>/i.test(source) ? source.replace(/<\\/head>/i, script + "</head>") : script + source;
}

async function loadRemoteUrl(url) {
    if (!url) return;
    setStatus("Baixando conteúdo pela VPS...");
    const response = await requestViaP2P({ type: "http.request", method: "GET", url, headers: {} });
    const html = new TextDecoder().decode(base64ToBytes(response.bodyBase64));
    createIsolatedFrame(injectInterceptor(html));
    finishLoading();
}




window.start = async function start() {

    try {

        setStatus(
            "Criando conexão..."
        );

        pc =
            new RTCPeerConnection({
                iceServers:
                    WEBRTC_CONFIG
                        .iceServers
                        .map(url => ({
                            urls: url
                        }))
            });


        debug(
            "RTCPeerConnection criada."
        );


        dc =
            pc.createDataChannel(
                "webview"
            );


        dc.onopen = () => {

            setStatus(
                "P2P conectado 🔥"
            );

            debug(
                "DataChannel conectado."
            );

            dc.send(
                    JSON.stringify({
                    v: 1,
                    type: "hello",
                    sessionId:
                        WEBRTC_CONFIG
                            .sessionId
                })
            );

        };


        dc.onclose = () => {

            setStatus(
                "P2P desconectado."
            );

            debug(
                "DataChannel fechado."
            );

        };


        dc.onerror = event => {

            debug(
                "DataChannel erro: " +
                (
                    event?.message ||
                    String(event)
                )
            );

        };


        dc.onmessage = async event => {

            try {

                let raw = event.data;

                if (raw instanceof Blob) {
                    raw = await raw.text();
                } else if (raw instanceof ArrayBuffer) {
                    raw = new TextDecoder().decode(raw);
                }

                const data =
                    JSON.parse(
                        raw
                    );

                debug(
                    "VPS → WebView: " +
                    raw
                );

                if (handleProtocolMessage(data)) return;

                if (
                    data.type ===
                    "load-iframe"
                ) {
                    setStatus("Comando recebido. Baixando pela VPS...");

                    void loadRemoteUrl(data.src).catch(error => {
                        setStatus("Erro ao carregar: " + error.message);
                    });

                }

                if (
                    data.type ===
                    "load-html" &&
                    typeof data.html === "string"
                ) {
                    setStatus("HTML recebido. Abrindo no iframe...");
                    createIsolatedFrame(data.html);
                    finishLoading();

                }

            } catch (err) {

                debug(
                    "JSON inválido: " +
                    (
                        err?.message ||
                        String(err)
                    ) +
                    " | raw: " +
                    String(event.data)
                );

            }

        };


        pc.onconnectionstatechange =
            () => {

                const state =
                    pc.connectionState;

                setStatus(
                    "Estado: " +
                    state
                );

                debug(
                    "Connection state: " +
                    state
                );

            };


        pc.onicecandidate =
            event => {

                if (
                    event.candidate
                ) {

                    debug(
                        "ICE: " +
                        event.candidate
                            .candidate
                    );

                }

            };


        pc.onicecandidateerror =
            event => {

                debug(
                    "ICE error: " +
                    (
                        event.errorText ||
                        event.errorCode
                    )
                );

            };


        await pc.setRemoteDescription({
            type: "offer",
            sdp: WEBRTC_CONFIG.offer
        });


        debug(
            "Offer recebido."
        );


        const answer =
            await pc.createAnswer();


        await pc.setLocalDescription(
            answer
        );


        debug(
            "Answer criado."
        );


        await waitForIceGathering();


        debug(
            "ICE gathering completo."
        );


        const encrypted =
            await encryptAnswer(
                pc.localDescription.sdp,
                WEBRTC_CONFIG.sessionId,
                WEBRTC_CONFIG.publicKey
            );


        const encryptedJson =
            JSON.stringify(
                encrypted
            );


        console.log(
            "ANSWER CRIPTOGRAFADO:",
            encryptedJson
        );


        showEncryptedAnswer(encryptedJson);

        setStatus(
            "Answer pronto"
        );


        /*
         * Transporte do Answer
         * será conectado aqui.
         */


    } catch (err) {

        console.error(err);

        debug(
            "ERRO:\\n" +
            (
                err?.stack ||
                err?.message ||
                err
            )
        );

        finishLoading();

        setStatus(
            "Erro P2P: " +
            (
                err?.message ||
                String(err)
            )
        );

    }

}


/*
 * Timeout de segurança: se o
 * gathering travar, seguimos
 * com os candidatos parciais
 * em vez de pendurar para
 * sempre.
 */

function waitForIceGathering(
    timeoutMs = 10000
) {

    if (
        pc.iceGatheringState ===
        "complete"
    ) {

        return Promise.resolve();

    }


    return new Promise(
        resolve => {

            const check = () => {

                if (
                    pc.iceGatheringState ===
                    "complete"
                ) {

                    clearTimeout(
                        timer
                    );

                    pc.removeEventListener(
                        "icegatheringstatechange",
                        check
                    );

                    resolve();

                }

            };


            const timer =
                setTimeout(
                    () => {

                        pc.removeEventListener(
                            "icegatheringstatechange",
                            check
                        );

                        debug(
                            "ICE gathering " +
                            "timeout — seguindo " +
                            "com candidatos parciais."
                        );

                        resolve();

                    },
                    timeoutMs
                );


            pc.addEventListener(
                "icegatheringstatechange",
                check
            );

        }
    );

}


async function encryptAnswer(
    sdp,
    sessionId,
    publicKeyPem
) {

    debug(
        "Iniciando criptografia com node-forge..."
    );


    if (
        typeof forge === "undefined"
    ) {

        throw new Error(
            "node-forge não foi carregado."
        );

    }


    debug(
        "node-forge carregado."
    );


    /*
     * ==============================
     * RSA
     * ==============================
     */

    const publicKey =
        forge.pki.publicKeyFromPem(
            publicKeyPem
        );


    debug(
        "Chave RSA importada."
    );


    /*
     * ==============================
     * AES-256-GCM
     * ==============================
     */

    const aesKey =
        new Uint8Array(32);


    /*
     * crypto.getRandomValues()
     * ainda funciona nessa WebView.
     */

    crypto.getRandomValues(
        aesKey
    );


    /*
     * Forge trabalha com bytes
     * em formato binário.
     */

    const aesKeyBytes =
        forge.util.createBuffer(
            aesKey
        ).getBytes();


    /*
     * ==============================
     * IV
     * ==============================
     */

    const iv =
        new Uint8Array(12);


    crypto.getRandomValues(
        iv
    );


    const ivBytes =
        forge.util.createBuffer(
            iv
        ).getBytes();


    /*
     * ==============================
     * AAD
     * ==============================
     */

    const aadObject = {

        v: 1,

        type:
            "webrtc-answer",

        sessionId

    };


    const aad =
        JSON.stringify(
            aadObject
        );


    /*
     * ==============================
     * PLAINTEXT
     * ==============================
     */

    const plaintext =
        JSON.stringify({

            type:
                "answer",

            sessionId,

            sdp

        });


    /*
     * ==============================
     * AES-GCM
     * ==============================
     */

    const cipher =
        forge.cipher.createCipher(
            "AES-GCM",
            aesKeyBytes
        );


    cipher.start({

        iv:
            ivBytes,

        additionalData:
            aad,

        tagLength:
            128

    });


    cipher.update(
        forge.util.createBuffer(
            plaintext,
            "utf8"
        )
    );


    const success =
        cipher.finish();


    if (!success) {

        throw new Error(
            "Falha ao criptografar com AES-GCM."
        );

    }


    const ciphertext =
        cipher.output.getBytes();


    const authTag =
        cipher.mode.tag.getBytes();


    /*
     * Web Crypto AES-GCM retorna:
     *
     * ciphertext + tag
     *
     * Então fazemos exatamente
     * a mesma coisa aqui.
     */

    const encrypted =
        ciphertext +
        authTag;


    /*
     * ==============================
     * RSA-OAEP
     * ==============================
     *
     * Criptografa somente a chave
     * AES de 32 bytes.
     */

    const encryptedKey =
        publicKey.encrypt(
            aesKeyBytes,
            "RSA-OAEP",
            {

                md:
                    forge.md.sha256.create(),

                mgf1: {

                    md:
                        forge.md.sha256.create()

                }

            }
        );


    debug(
        "AES-256-GCM concluído."
    );


    debug(
        "RSA-OAEP-256 concluído."
    );


    /*
     * ==============================
     * RESULTADO
     * ==============================
     */

    return {

        v: 1,

        type:
            "webrtc-answer",

        sessionId,

        alg:
            "RSA-OAEP-256+A256GCM",

        ek:
            b64u(encryptedKey),

        iv:
            b64u(ivBytes),

        ct:
            b64u(encrypted)

    };

}


/*
 * ATENÇÃO: regexes abaixo usam
 * barras duplas de propósito —
 * elas passam pelo template
 * literal do Node e precisam
 * chegar como \s, \+, \/ no
 * browser.
 */

function pemToArrayBuffer(pem) {

    const base64 =
        pem
            .replace(
                "-----BEGIN PUBLIC KEY-----",
                ""
            )
            .replace(
                "-----END PUBLIC KEY-----",
                ""
            )
            .replace(
                /\\s/g,
                ""
            );


    const binary =
        atob(base64);


    const bytes =
        new Uint8Array(
            binary.length
        );


    for (
        let i = 0;
        i < binary.length;
        i++
    ) {

        bytes[i] =
            binary.charCodeAt(i);

    }


    return bytes.buffer;

}


function toBase64Url(buffer) {

    const bytes =
        new Uint8Array(buffer);

    let binary = "";


    for (
        const byte of bytes
    ) {

        binary +=
            String.fromCharCode(
                byte
            );

    }


    return btoa(binary)
        .replace(/\\+/g, "-")
        .replace(/\\//g, "_")
        .replace(/=/g, "");

}


function loadIframe(src) {

    document.body.replaceChildren();


    const iframe =
        document.createElement(
            "iframe"
        );


    iframe.src = src;


    iframe.setAttribute("title", "Conteúdo conectado");
    iframe.setAttribute("scrolling", "no");
    iframe.style.cssText =
        "position:fixed;" +
        "inset:0;" +
        "width:100vw;" +
        "height:100vh;" +
        "border:0;" +
        "overflow:hidden;";


    document.body.appendChild(
        iframe
    );

}


(async () => {

    try {

        await window.start();

    } catch (error) {

        console.error(error);

        finishLoading();

        setStatus(
            "Erro: " +
            (
                error?.message ||
                String(error)
            )
        );

    }

})();

</script>

</body>
</html>
`;

// ---------------------------------------------------------------
// Sanidade: como o HTML passa por um template literal, barras
// invertidas "cozinham". Se alguém escrever /\+/ no source do
// Node, o browser recebe /+/g (SyntaxError silencioso). Esta
// checagem inspeciona o HTML JÁ COZIDO e falha aqui no Node —
// no servidor, não silenciosamente no celular.
//
// No HTML cozido, o estado CORRETO é:
//   /\+/g  /\/g  /\s/g   e  \n
// O estado QUEBRADO é:
//   /+/g   (//   \\ residual
// ---------------------------------------------------------------

const browserScriptMatch =
    html.match(
        /<script>\s*const WEBRTC_CONFIG[\s\S]*?<\/script>/
    );


if (browserScriptMatch) {

    const body =
        browserScriptMatch[0];


    const brokenPatterns = [

        {
            re:
                /\/\+\//,

            msg:
                "quantifier solto: /+/"
        },

        {
            re:
                /\(\s*\/\//,

            msg:
                "regex vazio após '('"
        },

        {
            re:
                /\\\\/,

            msg:
                "barra dupla residual no HTML cozido"
        }

    ];


    for (
        const item of brokenPatterns
    ) {

        if (
            item.re.test(body)
        ) {

            throw new Error(
                "Escape quebrado no script " +
                "do browser: " +
                item.msg
            );

        }

    }

}
