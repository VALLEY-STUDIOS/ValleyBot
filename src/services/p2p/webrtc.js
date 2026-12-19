// webrtc.js

import ndc from "node-datachannel";
import { EventEmitter } from "node:events";

const TOKEN = "ABC123";

const MAX_SLOTS = 10;

const events = new EventEmitter();


// ============================================================
// SLOTS
// ============================================================

const slots = new Map();


// Estrutura:
//
// slot -> {
//     pc,
//     dc,
//     connected,
//     expired
// }


// ============================================================
// LOG
// ============================================================

function log(...args) {
    console.log("[WebRTC]", ...args);
}


// ============================================================
// DATA CHANNEL
// ============================================================

function setupDataChannel(slot, channel) {

    const data = slots.get(slot);

    if (!data) {
        return;
    }


    data.dc = channel;

    log(
        `Slot ${slot} | DataChannel:`,
        channel.label
    );


    // --------------------------------------------------------
    // OPEN
    // --------------------------------------------------------

    channel.onOpen(() => {

        const current = slots.get(slot);

        if (!current) {
            return;
        }


        current.connected = true;


        log(
            `Slot ${slot} | DataChannel aberto!`
        );


        events.emit(
            "connected",
            {
                slot,
                channel
            }
        );


        try {

            channel.sendMessage(
                "Olá HTML! Conexão P2P estabelecida. 🔥"
            );

        } catch (error) {

            events.emit(
                "error",
                {
                    slot,
                    error
                }
            );

        }

    });


    // --------------------------------------------------------
    // MESSAGE
    // --------------------------------------------------------

    channel.onMessage((message) => {

        let text;


        if (Buffer.isBuffer(message)) {

            text =
                message.toString();

        } else {

            text =
                String(message);

        }


        log(
            `Slot ${slot} | Mensagem recebida:`,
            text
        );


        events.emit(
            "message",
            {
                slot,
                message: text
            }
        );

    });


    // --------------------------------------------------------
    // CLOSED
    // --------------------------------------------------------

    channel.onClosed(() => {

        log(
            `Slot ${slot} | DataChannel fechado`
        );


        const current =
            slots.get(slot);


        if (!current) {
            return;
        }


        if (current.dc === channel) {

            current.dc = null;

        }


        current.connected = false;


        events.emit(
            "disconnected",
            {
                slot
            }
        );

    });


    // --------------------------------------------------------
    // ERROR
    // --------------------------------------------------------

    channel.onError((error) => {

        log(
            `Slot ${slot} | Erro no DataChannel:`,
            error
        );


        events.emit(
            "error",
            {
                slot,
                error
            }
        );

    });

}


// ============================================================
// CRIAR PEER CONNECTION
// ============================================================

function createPeer(slot) {

    log(
        `Slot ${slot} | Criando PeerConnection...`
    );


    const pc =
        new ndc.PeerConnection(
            `VPS-${slot}`,
            {
                iceServers: [
                    "stun:stun.l.google.com:19302"
                ]
            }
        );


    // --------------------------------------------------------
    // CONNECTION STATE
    // --------------------------------------------------------

    pc.onStateChange((state) => {

        log(
            `Slot ${slot} | Connection:`,
            state
        );


        events.emit(
            "state",
            {
                slot,
                state
            }
        );


        if (
            state === "failed" ||
            state === "closed"
        ) {

            const current =
                slots.get(slot);


            if (current) {

                current.connected = false;

            }

        }

    });


    // --------------------------------------------------------
    // ICE GATHERING
    // --------------------------------------------------------

    pc.onGatheringStateChange((state) => {

        log(
            `Slot ${slot} | ICE Gathering:`,
            state
        );


        events.emit(
            "gathering",
            {
                slot,
                state
            }
        );

    });


    // --------------------------------------------------------
    // ICE CANDIDATE
    // --------------------------------------------------------

    pc.onLocalCandidate((candidate, mid) => {

        log(
            `Slot ${slot} | ICE candidate:`,
            candidate
        );


        events.emit(
            "candidate",
            {
                slot,
                candidate,
                mid
            }
        );

    });


    // --------------------------------------------------------
    // LOCAL SDP
    // --------------------------------------------------------

    pc.onLocalDescription((sdp, type) => {

        log(
            `Slot ${slot} | SDP:`,
            type
        );


        if (type !== "offer") {
            return;
        }


        const offer = {

            type: "offer",

            slot,

            token: TOKEN,

            sdp

        };


        log(
            `Slot ${slot} | Offer gerado!`
        );


        events.emit(
            "offer",
            offer
        );

    });


    // --------------------------------------------------------
    // DATA CHANNEL RECEBIDO
    // --------------------------------------------------------

    pc.onDataChannel((channel) => {

        log(
            `Slot ${slot} | DataChannel recebido`
        );


        setupDataChannel(
            slot,
            channel
        );

    });


    return pc;

}


// ============================================================
// GERAR OFFER
// ============================================================

function generateOffer(slot) {

    if (
        !Number.isInteger(slot) ||
        slot < 1 ||
        slot > MAX_SLOTS
    ) {

        throw new Error(
            `Slot inválido. Use 1-${MAX_SLOTS}.`
        );

    }


    log(
        `Gerando Offer para slot ${slot}...`
    );


    /*
    ------------------------------------------------------------
    Se já existe um slot, não sobrescreve silenciosamente.
    ------------------------------------------------------------
    */

    if (slots.has(slot)) {

        throw new Error(
            `Slot ${slot} já existe.`
        );

    }


    /*
    ------------------------------------------------------------
    Criar estado do slot
    ------------------------------------------------------------
    */

    const data = {

        pc: null,

        dc: null,

        connected: false,

        expired: false

    };


    slots.set(
        slot,
        data
    );


    /*
    ------------------------------------------------------------
    Criar PeerConnection
    ------------------------------------------------------------
    */

    const pc =
        createPeer(slot);


    data.pc = pc;


    /*
    ------------------------------------------------------------
    Criar DataChannel
    ------------------------------------------------------------
    */

    log(
        `Slot ${slot} | Criando DataChannel...`
    );


    const dc =
        pc.createDataChannel(
            "vps"
        );


    data.dc = dc;


    setupDataChannel(
        slot,
        dc
    );


    return pc;

}


// ============================================================
// RECEBER ANSWER
// ============================================================

function receiveAnswer(input) {

    let data;


    // --------------------------------------------------------
    // JSON
    // --------------------------------------------------------

    if (typeof input === "string") {

        try {

            data =
                JSON.parse(input);

        } catch {

            const error =
                new Error(
                    "JSON do Answer inválido."
                );


            log(
                error.message
            );


            events.emit(
                "error",
                error
            );


            return false;

        }

    } else {

        data = input;

    }


    // --------------------------------------------------------
    // Validar objeto
    // --------------------------------------------------------

    if (
        !data ||
        typeof data !== "object"
    ) {

        return false;

    }


    // --------------------------------------------------------
    // Token
    // --------------------------------------------------------

    if (
        data.token !== TOKEN
    ) {

        const error =
            new Error(
                "Token do Answer não corresponde."
            );


        log(
            error.message
        );


        events.emit(
            "error",
            error
        );


        return false;

    }


    // --------------------------------------------------------
    // Tipo
    // --------------------------------------------------------

    if (
        data.type !== "answer"
    ) {

        const error =
            new Error(
                "Tipo de SDP inválido. Esperado: answer"
            );


        log(
            error.message
        );


        events.emit(
            "error",
            error
        );


        return false;

    }


    // --------------------------------------------------------
    // Slot
    // --------------------------------------------------------

    if (
        !Number.isInteger(data.slot) ||
        data.slot < 1 ||
        data.slot > MAX_SLOTS
    ) {

        const error =
            new Error(
                "Slot do Answer inválido."
            );


        log(
            error.message
        );


        events.emit(
            "error",
            error
        );


        return false;

    }


    // --------------------------------------------------------
    // SDP
    // --------------------------------------------------------

    if (
        !data.sdp ||
        typeof data.sdp !== "string"
    ) {

        const error =
            new Error(
                "SDP do Answer não encontrado."
            );


        log(
            error.message
        );


        events.emit(
            "error",
            error
        );


        return false;

    }


    // --------------------------------------------------------
    // Procurar slot
    // --------------------------------------------------------

    const slot =
        slots.get(data.slot);


    if (!slot) {

        const error =
            new Error(
                `Slot ${data.slot} não existe.`
            );


        log(
            error.message
        );


        events.emit(
            "error",
            error
        );


        return false;

    }


    // --------------------------------------------------------
    // Verificar se já está conectado
    // --------------------------------------------------------

    if (slot.connected) {

        const error =
            new Error(
                `Slot ${data.slot} já está conectado.`
            );


        log(
            error.message
        );


        events.emit(
            "error",
            error
        );


        return false;

    }


    // --------------------------------------------------------
    // Verificar PeerConnection
    // --------------------------------------------------------

    if (!slot.pc) {

        const error =
            new Error(
                `PeerConnection do slot ${data.slot} não existe.`
            );


        log(
            error.message
        );


        events.emit(
            "error",
            error
        );


        return false;

    }


    // --------------------------------------------------------
    // Aplicar Answer
    // --------------------------------------------------------

    try {

        log(
            `Slot ${data.slot} | Aplicando Answer...`
        );


        slot.pc.setRemoteDescription(
            data.sdp,
            "answer"
        );


        log(
            `Slot ${data.slot} | Answer aplicado!`
        );


        events.emit(
            "answer",
            data
        );


        return true;

    } catch (error) {

        log(
            `Slot ${data.slot} | Erro ao aplicar Answer:`,
            error
        );


        events.emit(
            "error",
            {
                slot: data.slot,
                error
            }
        );


        return false;

    }

}


// ============================================================
// ENVIAR MENSAGEM
// ============================================================

function sendMessage(message, slot = null) {

    /*
    ------------------------------------------------------------
    Se slot foi especificado
    ------------------------------------------------------------
    */

    if (slot !== null) {

        const data =
            slots.get(slot);


        if (!data) {

            log(
                `Slot ${slot} não existe.`
            );

            return false;

        }


        if (
            !data.dc ||
            !data.dc.isOpen()
        ) {

            log(
                `Slot ${slot} | DataChannel não está aberto.`
            );

            return false;

        }


        try {

            data.dc.sendMessage(
                String(message)
            );


            log(
                `Slot ${slot} | Enviado:`,
                message
            );


            return true;

        } catch (error) {

            log(
                `Slot ${slot} | Erro enviando:`,
                error
            );


            events.emit(
                "error",
                {
                    slot,
                    error
                }
            );


            return false;

        }

    }


    /*
    ------------------------------------------------------------
    Sem slot → envia para todos conectados
    ------------------------------------------------------------
    */

    let sent = 0;


    for (
        const [slotNumber, data]
        of slots
    ) {

        if (
            data.dc &&
            data.dc.isOpen()
        ) {

            try {

                data.dc.sendMessage(
                    String(message)
                );

                sent++;

            } catch (error) {

                log(
                    `Slot ${slotNumber} | Erro:`,
                    error
                );

            }

        }

    }


    log(
        `Mensagem enviada para ${sent} slot(s).`
    );


    return sent > 0;

}


// ============================================================
// FECHAR SLOT
// ============================================================

function closeSlot(slot, emitEvent = true) {

    const data =
        slots.get(slot);


    if (!data) {
        return false;
    }


    const hadConnection =
        !!(
            data.pc ||
            data.dc
        );


    if (data.dc) {

        try {
            data.dc.close();
        } catch {}

    }


    if (data.pc) {

        try {
            data.pc.close();
        } catch {}

    }


    /*
    ------------------------------------------------------------
    O slot não é apagado.
    
    Ele fica expirado porque o Offer não pode ser reutilizado.
    ------------------------------------------------------------
    */

    data.dc = null;

    data.pc = null;

    data.connected = false;

    data.expired = true;


    if (
        emitEvent &&
        hadConnection
    ) {

        events.emit(
            "disconnected",
            {
                slot
            }
        );

    }


    log(
        `Slot ${slot} fechado/expirado.`
    );


    return true;

}


// ============================================================
// FECHAR TODOS
// ============================================================

function closeAll() {

    for (
        const slot
        of slots.keys()
    ) {

        closeSlot(
            slot,
            false
        );

    }


    log(
        "Todos os slots foram fechados."
    );

}


// ============================================================
// ESTADO DO SLOT
// ============================================================

function isConnected(slot = null) {

    /*
    ------------------------------------------------------------
    Slot específico
    ------------------------------------------------------------
    */

    if (slot !== null) {

        const data =
            slots.get(slot);


        return !!(
            data &&
            data.dc &&
            data.dc.isOpen()
        );

    }


    /*
    ------------------------------------------------------------
    Qualquer slot conectado
    ------------------------------------------------------------
    */

    for (
        const data
        of slots.values()
    ) {

        if (
            data.dc &&
            data.dc.isOpen()
        ) {

            return true;

        }

    }


    return false;

}


// ============================================================
// GETTERS
// ============================================================

function getPeerConnection(slot) {

    const data =
        slots.get(slot);

    return data?.pc ?? null;

}


function getDataChannel(slot) {

    const data =
        slots.get(slot);

    return data?.dc ?? null;

}


function getSlot(slot) {

    return slots.get(slot) ?? null;

}


function getSlots() {

    return slots;

}


function getToken() {

    return TOKEN;

}


function getMaxSlots() {

    return MAX_SLOTS;

}


// ============================================================
// EVENTOS
// ============================================================

function on(event, listener) {

    events.on(
        event,
        listener
    );

    return events;

}


function once(event, listener) {

    events.once(
        event,
        listener
    );

    return events;

}


function off(event, listener) {

    events.off(
        event,
        listener
    );

    return events;

}


// ============================================================
// EXPORTS
// ============================================================

export {

    generateOffer,

    receiveAnswer,

    sendMessage,

    closeSlot,

    closeAll,

    isConnected,

    getPeerConnection,

    getDataChannel,

    getSlot,

    getSlots,

    getToken,

    getMaxSlots,

    on,

    once,

    off

};