import * as baileys from 'valley-baileys';
import crypto from 'crypto';
const { generateMessageID, proto} = baileys;

// ── JavaScript keywords ──────────────────────────────────────────────────────
const JS_KEYWORDS = new Set([
    'import', 'export', 'from', 'default', 'as',
    'const', 'let', 'var',
    'function', 'class', 'extends',
    'new', 'return',
    'if', 'else',
    'for', 'while', 'do',
    'switch', 'case', 'break', 'continue',
    'try', 'catch', 'finally', 'throw',
    'async', 'await', 'yield',
    'typeof', 'instanceof', 'in', 'of',
    'delete', 'void',
    'true', 'false', 'null', 'undefined',
    'NaN', 'Infinity',
    'this', 'super', 'static', 'get', 'set',
    'debugger', 'with'
])

// ── Python keywords ──────────────────────────────────────────────────────────
const PYTHON_KEYWORDS = new Set([
    'import', 'from', 'as',
    'def', 'class', 'return',
    'if', 'elif', 'else',
    'for', 'while', 'break', 'continue',
    'try', 'except', 'finally', 'raise',
    'with', 'yield', 'lambda', 'pass',
    'del', 'global', 'nonlocal', 'assert',
    'True', 'False', 'None',
    'and', 'or', 'not', 'in', 'is',
    'async', 'await', 'self', 'print'
])

const LANGUAGE_KEYWORDS = {
    javascript: JS_KEYWORDS,
    typescript: JS_KEYWORDS,
    js: JS_KEYWORDS,
    ts: JS_KEYWORDS,
    python: PYTHON_KEYWORDS,
    py: PYTHON_KEYWORDS
}

// ── Token type enum ──────────────────────────────────────────────────────────
const CodeHighlightType = {
    DEFAULT: 0,
    KEYWORD: 1,
    METHOD:  2,
    STRING:  3,
    NUMBER:  4,
    COMMENT: 5
}

// Reverse map for reference
CodeHighlightType[0] = 'DEFAULT'
CodeHighlightType[1] = 'KEYWORD'
CodeHighlightType[2] = 'METHOD'
CodeHighlightType[3] = 'STRING'
CodeHighlightType[4] = 'NUMBER'
CodeHighlightType[5] = 'COMMENT'

// ── Sub-message type enum ────────────────────────────────────────────────────
const RichSubMessageType = {
    UNKNOWN:       0,
    GRID_IMAGE:    1,
    TEXT:          2,
    INLINE_IMAGE:  3,
    TABLE:         4,
    CODE:          5,
    DYNAMIC:       6,
    MAP:           7,
    LATEX:         8,
    CONTENT_ITEMS: 9
}

// ── Tokenizer ────────────────────────────────────────────────────────────────
const tokenizeCode = (codeStr, language = 'javascript') => {
    const keywords = LANGUAGE_KEYWORDS[language] || JS_KEYWORDS
    const blocks = []
    const lines = codeStr.split('\n')

    for (let li = 0; li < lines.length; li++) {
        const line = lines[li]
        const isLast = li === lines.length - 1
        const nl = isLast ? '' : '\n'

        if (!line.trim()) {
            blocks.push({ highlightType: CodeHighlightType.DEFAULT, codeContent: line + nl })
            continue
        }

        if (line.trim().startsWith('//') || line.trim().startsWith('#')) {
            blocks.push({ highlightType: CodeHighlightType.COMMENT, codeContent: line + nl })
            continue
        }

        const regex =
            /(\/\/.*$|#.*$)|(\"(?:[^\"\\]|\\.)*\")|('(?:[^'\\]|\\.)*')|(`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|(\b[a-zA-Z_$][\w$]*\b)|([^\s\w$\"'`]+)|(\s+)/g

        let match
        const tokens = []

        while ((match = regex.exec(line)) !== null) {
            const val = match[0]

            if (match[1]) {
                tokens.push({ highlightType: CodeHighlightType.COMMENT, codeContent: val })
            } else if (match[2] || match[3] || match[4]) {
                tokens.push({ highlightType: CodeHighlightType.STRING, codeContent: val })
            } else if (match[5]) {
                tokens.push({ highlightType: CodeHighlightType.NUMBER, codeContent: val })
            } else if (match[6]) {
                if (keywords.has(val)) {
                    tokens.push({ highlightType: CodeHighlightType.KEYWORD, codeContent: val })
                } else {
                    const after = line.slice(regex.lastIndex).trimStart()
                    if (after.startsWith('(')) {
                        tokens.push({ highlightType: CodeHighlightType.METHOD, codeContent: val })
                    } else {
                        tokens.push({ highlightType: CodeHighlightType.DEFAULT, codeContent: val })
                    }
                }
            } else {
                tokens.push({ highlightType: CodeHighlightType.DEFAULT, codeContent: val })
            }
        }

        if (tokens.length === 0) {
            blocks.push({ highlightType: CodeHighlightType.DEFAULT, codeContent: line + nl })
            continue
        }

        // Merge adjacent same-type tokens
        const merged = []
        for (const t of tokens) {
            const prev = merged.length > 0 ? merged[merged.length - 1] : undefined
            if (prev && prev.highlightType === t.highlightType) {
                prev.codeContent += t.codeContent
            } else {
                merged.push({ ...t })
            }
        }

        if (merged.length > 0) {
            merged[merged.length - 1].codeContent += nl
        }

        blocks.push(...merged)
    }

    return blocks
}

// ── Context / wrapper helpers ─────────────────────────────────────────────────

/**
 * Build a contextInfo object for botForwardedMessage payloads.
 * @param {object|null} quoted - optional quoted WAMessage
 */
// Identidade do SEU bot (não fingir ser a Meta AI oficial). Ajuste aqui uma
// vez só; troque pelo JID/nome reais do seu bot.
const BOT_IDENTITY = {
    botJid: process.env.BOT_JID || '0@bot',
    botName: process.env.BOT_NAME || 'Valley Bot',
    creatorName: process.env.BOT_CREATOR || 'Você'
}

const buildRichContextInfo = (quoted) => {
    const ctxInfo = {
        forwardingScore: 1,
        isForwarded: true,
        forwardedAiBotMessageInfo: { ...BOT_IDENTITY },
        forwardOrigin: 4
    }

    if (quoted?.key) {
        ctxInfo.stanzaId   = quoted.key.id
        ctxInfo.participant = quoted.key.participant || quoted.sender || quoted.key.remoteJid
        ctxInfo.quotedMessage = quoted.message
    }

    return ctxInfo
}

/**
 * Wrap submessages into the botForwardedMessage → richResponseMessage proto structure.
 * @param {Array}  submessages
 * @param {object} contextInfo
 * @param {object|null} unifiedResponse - optional pre-captured unified response data
 */
// O client espera verificationMetadata nas respostas de IA, mas não valida o
// conteúdo — só a forma. Sem ela o card chega "para baixar".
const verificacaoFalsa = () => ({
    proofs: [
        {
            version: 1,
            useCase: 1,
            signature: crypto.randomBytes(64).toString('base64'),
            certificateChain: [
                crypto.randomBytes(684).toString('base64'),
                crypto.randomBytes(892).toString('base64')
            ]
        }
    ]
})

const buildBotForwardedMessage = (submessages, contextInfo, unifiedResponse, capabilities) => {
    const richResponse = {
        messageType: 1,
        submessages,
        contextInfo
    }

    if (unifiedResponse) {
        richResponse.unifiedResponse = unifiedResponse
    }

    const result = {
        botForwardedMessage: {
            message: {
                richResponseMessage: richResponse
            }
        }
    }

    // Alguns tipos de submessage (ex: LaTeX) só são renderizados pelo cliente
    // se o messageContextInfo declarar as capabilities correspondentes.
    if (capabilities?.length) {
        result.messageContextInfo = {
            messageSecret: crypto.randomBytes(32),
            botMetadata: {
                botResponseId: generateMessageID(),
                capabilityMetadata: { capabilities },
                verificationMetadata: verificacaoFalsa()
            }
        }
    }

    return result
}

// ── Generators ───────────────────────────────────────────────────────────────

/**
 * Generate a rich table message.
 * @param {string}   title
 * @param {string[]} headers
 * @param {string[][]} rows
 * @param {object|null} quoted
 * @param {object}   options  - { headerText?, footer? }
 */
const generateTableContent = (title, headers, rows, quoted, options = {}) => {
    const { footer, headerText } = options
    const tableRows = [
        { items: headers, isHeading: true },
        ...rows.map(row => ({ items: row.map(String) }))
    ]

    const submessages = []
    if (headerText) {
        submessages.push({ messageType: 2, messageText: headerText })
    }
    submessages.push({ messageType: 4, tableMetadata: { title, rows: tableRows } })
    if (footer) {
        submessages.push({ messageType: 2, messageText: footer })
    }

    const ctxInfo = buildRichContextInfo(quoted)
    return {
        message:   buildBotForwardedMessage(submessages, ctxInfo),
        messageId: generateMessageID()
    }
}

/**
 * Generate a rich list message.
 * @param {string}          title
 * @param {string[]|string[][]} items
 * @param {object|null}     quoted
 * @param {object}          options - { headerText?, footer? }
 */
const generateListContent = (title, items, quoted, options = {}) => {
    const { footer, headerText } = options
    const tableRows = items.map(item => ({
        items: Array.isArray(item) ? item.map(String) : [String(item)]
    }))

    const submessages = []
    if (headerText) {
        submessages.push({ messageType: 2, messageText: headerText })
    }
    submessages.push({ messageType: 4, tableMetadata: { title, rows: tableRows } })
    if (footer) {
        submessages.push({ messageType: 2, messageText: footer })
    }

    const ctxInfo = buildRichContextInfo(quoted)
    return {
        message:   buildBotForwardedMessage(submessages, ctxInfo),
        messageId: generateMessageID()
    }
}

/**
 * Generate a rich code-block message with syntax highlighting.
 * @param {string}      code
 * @param {object|null} quoted
 * @param {object}      options - { title?, language?, footer? }
 */
const generateCodeBlockContent = (code, quoted, options = {}) => {
    const { title, footer, language = 'javascript' } = options
    const submessages = []

    if (title) {
        submessages.push({ messageType: 2, messageText: title })
    }
    submessages.push({
        messageType: 5,
        codeMetadata: {
            codeLanguage: language,
            codeBlocks: tokenizeCode(code, language)
        }
    })
    if (footer) {
        submessages.push({ messageType: 2, messageText: footer })
    }

    const ctxInfo = buildRichContextInfo(quoted)
    return {
        message:   buildBotForwardedMessage(submessages, ctxInfo),
        messageId: generateMessageID()
    }
}

// Capabilities exigidas pelo cliente do WhatsApp para renderizar
// submessages do tipo LATEX (messageType 8) como fórmula, não como texto cru.
const LATEX_CAPABILITIES = [
    'RICH_RESPONSE_STRUCTURED_RESPONSE',
    'RICH_RESPONSE_UNIFIED_RESPONSE',
    'RICH_RESPONSE_LATEX',
    'RICH_RESPONSE_LATEX_INLINE'
]

// Escape de não-ASCII: o parser do client engasga com UTF-8 cru no JSON.
const encodeUnified = (value) =>
    Buffer.from(JSON.stringify(value).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))).toString(
        'base64'
    )

// O WhatsApp renderiza LaTeX pelo pipeline de resposta da Meta AI (GenAI),
// não direto do submessages.latexMetadata. Sem esse unifiedResponse no
// formato abaixo, a mensagem chega mas fica sem a imagem da fórmula.
const buildLatexUnifiedResponse = (latexExpressions) => {
    const sections = latexExpressions.map(expr => ({
        view_model: {
            primitive: {
                item: {
                    latex_expression: expr.latexExpression,
                    latex_image: { url: expr.url, width: expr.width, height: expr.height },
                    font_height: expr.fontHeight,
                    padding: expr.imageTopPadding
                },
                latex_expression: expr.latexExpression,
                font_height: expr.fontHeight,
                padding: expr.imageTopPadding,
                latex_image: { url: expr.url, width: expr.width, height: expr.height },
                __typename: 'GenAILatexUXPrimitive'
            },
            __typename: 'GenAISingleLayoutViewModel'
        }
    }))

    return {
        data: encodeUnified({
            response_id: `latex-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`,
            sections
        })
    }
}

/**
 * Generate a LaTeX expression message (text only, no image rendering).
 * @param {object|null} quoted
 * @param {object}      options - { text?, expressions, headerText?, footer? }
 */
const generateLatexContent = (quoted, options) => {
    const { text, expressions, headerText, footer } = options
    const submessages = []

    if (headerText) {
        submessages.push({ messageType: 2, messageText: headerText })
    }

    const latexExpressions = expressions.map(expr => {
        const entry = {
            latexExpression: expr.latexExpression,
            url:    expr.url,
            width:  expr.width,
            height: expr.height
        }
        if (expr.fontHeight          !== undefined) entry.fontHeight          = expr.fontHeight
        if (expr.imageTopPadding     !== undefined) entry.imageTopPadding     = expr.imageTopPadding
        if (expr.imageLeadingPadding !== undefined) entry.imageLeadingPadding = expr.imageLeadingPadding
        if (expr.imageBottomPadding  !== undefined) entry.imageBottomPadding  = expr.imageBottomPadding
        if (expr.imageTrailingPadding !== undefined) entry.imageTrailingPadding = expr.imageTrailingPadding
        return entry
    })

    submessages.push({ messageType: 8, latexMetadata: { text: text || '', expressions: latexExpressions } })
    if (footer) {
        submessages.push({ messageType: 2, messageText: footer })
    }

    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildLatexUnifiedResponse(latexExpressions)
    return {
        message:   buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse, LATEX_CAPABILITIES),
        messageId: generateMessageID()
    }
}

/**
 * Render LaTeX expressions to images, upload them, and build a latex message.
 * @param {object|null} quoted
 * @param {object}      options          - { text?, expressions, headerText?, footer? }
 * @param {Function}    uploadFn         - async (buffer, type) => { url, directPath }
 * @param {Function}    renderLatexToPng - async (latexExpr) => { buffer, width, height }
 */
const generateLatexImageContent = async (quoted, options, uploadFn, renderLatexToPng) => {
    const { text, expressions, headerText, footer } = options
    const submessages = []

    if (headerText) {
        submessages.push({ messageType: 2, messageText: headerText })
    }

    const latexExpressions = await Promise.all(
        expressions.map(async expr => {
            const { buffer, width, height } = await renderLatexToPng(expr.latexExpression)
            const uploadResult = await uploadFn(buffer, 'image')
            const imageUrl = uploadResult.url || uploadResult.directPath
            return { latexExpression: expr.latexExpression, url: imageUrl, width, height }
        })
    )

    submessages.push({ messageType: 8, latexMetadata: { text: text || '', expressions: latexExpressions } })
    if (footer) {
        submessages.push({ messageType: 2, messageText: footer })
    }

    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildLatexUnifiedResponse(latexExpressions)
    return {
        message:   buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse, LATEX_CAPABILITIES),
        messageId: generateMessageID()
    }
}

/**
 * Render each LaTeX expression as an inline image block.
 * @param {object|null} quoted
 * @param {object}      options          - { text?, expressions, headerText?, footer? }
 * @param {Function}    uploadFn         - async (buffer, type) => { url, directPath }
 * @param {Function}    renderLatexToPng - async (latexExpr) => { buffer, width, height }
 */
const generateLatexInlineImageContent = async (quoted, options, uploadFn, renderLatexToPng) => {
    const { text, expressions, headerText, footer } = options
    const submessages = []

    if (headerText) {
        submessages.push({ messageType: 2, messageText: headerText })
    }
    if (text) {
        submessages.push({ messageType: 2, messageText: text })
    }

    for (const expr of expressions) {
        const { buffer, width, height } = await renderLatexToPng(expr.latexExpression)
        const uploadResult = await uploadFn(buffer, 'image')
        const imageUrl = uploadResult.url || uploadResult.directPath
        submessages.push({
            messageType:   3,
            imageMetadata: {
                imageUrl: {
                    imagePreviewUrl: imageUrl,
                    imageHighResUrl: imageUrl
                },
                imageText: expr.latexExpression,
                alignment: 2
            }
        })
    }

    if (footer) {
        submessages.push({ messageType: 2, messageText: footer })
    }

    const ctxInfo = buildRichContextInfo(quoted)
    return {
        message:   buildBotForwardedMessage(submessages, ctxInfo),
        messageId: generateMessageID()
    }
}

/**
 * Capture the unifiedResponse payload from an incoming Meta AI botForwardedMessage.
 * Returns null if the message is not a rich response.
 * @param {object} msg - the raw WAMessage.message object
 */
const captureUnifiedResponse = (msg) => {
    const botFwd = msg?.botForwardedMessage?.message
    if (!botFwd) return null
    const rich = botFwd.richResponseMessage
    if (!rich?.unifiedResponse?.data) return null
    return {
        unifiedResponse: { data: rich.unifiedResponse.data },
        submessages:     rich.submessages || [],
        contextInfo:     rich.contextInfo || {}
    }
}

/**
 * Re-send a previously captured unified response to a new JID.
 * @param {object|null} quoted
 * @param {object}      captured - result of captureUnifiedResponse()
 */
const generateUnifiedResponseContent = (quoted, captured) => {
    const ctxInfo = buildRichContextInfo(quoted)
    return {
        message:   buildBotForwardedMessage(captured.submessages, ctxInfo, captured.unifiedResponse),
        messageId: generateMessageID()
    }
}

/**
 * Build a fully custom rich message from an arbitrary submessages array.
 * @param {Array}       submessages
 * @param {object|null} quoted
 */
const generateRichMessageContent = (submessages, quoted) => {
    const ctxInfo = buildRichContextInfo(quoted)
    return {
        message:   buildBotForwardedMessage(submessages, ctxInfo),
        messageId: generateMessageID()
    }
}

/**
 * Generate a rich reels (content items) message.
 * @param {Array}       reels - Array of { title, profileIconUrl, thumbnailUrl, videoUrl }
 * @param {object|null} quoted
 * @param {object}      options - { headerText?, footer?, contentType? }
 */
const generateReelsContent = (reels, quoted, options = {}) => {
    const { footer, headerText, contentType = 1 } = options
    const submessages = []

    if (headerText) {
        submessages.push({ messageType: 2, messageText: headerText })
    }

    const itemsMetadata = reels.map(reel => ({
        reelItem: {
            title: reel.title,
            profileIconUrl: reel.profileIconUrl,
            thumbnailUrl: reel.thumbnailUrl,
            videoUrl: reel.videoUrl
        }
    }))

    submessages.push({
        messageType: 9,
        contentItemsMetadata: {
            itemsMetadata,
            contentType
        }
    })

    if (footer) {
        submessages.push({ messageType: 2, messageText: footer })
    }

    const ctxInfo = buildRichContextInfo(quoted)
    return {
        message:   buildBotForwardedMessage(submessages, ctxInfo),
        messageId: generateMessageID()
    }
}


// ── Reels com unifiedResponse (necessário pra renderizar o carrossel) ──────

/**
 * Constrói o bloco unifiedResponse.data no formato que o client espera
 * pra renderizar corretamente um carrossel de reels (GenAIHScrollLayoutViewModel).
 * @param {Array} submessages
 */
const buildReelsUnifiedResponse = (submessages) => {
    const unified = {
        response_id: crypto.randomUUID(),
        sections: submessages.map(sub => {
            if (sub.messageType !== 9) return sub // não é CONTENT_ITEMS

            return {
                view_model: {
                    primitives: sub.contentItemsMetadata.itemsMetadata.map(item => {
                        const r = item.reelItem
                        return {
                            reels_url: r.videoUrl,
                            thumbnail_url: r.thumbnailUrl || "https://i.postimg.cc/xnpjtV3x/png.jpg?dl=1",
                            creator: r.creator || BOT_IDENTITY.botName,
                            avatar_url: r.profileIconUrl || "https://i.postimg.cc/4ZCt3hKx/PNG.jpg?dl=1",
                            reels_title: r.title || "Valley",
                            likes_count: r.likesCount || 0,
                            shares_count: r.sharesCount || 0,
                            view_count: r.viewCount || 0,
                            reel_source: r.reelSource || 'IG',
                            is_verified: !!r.isVerified,
                            __typename: 'GenAIReelPrimitive'
                        }
                    }),
                    __typename: 'GenAIHScrollLayoutViewModel'
                }
            }
        })
    }

    return { data: new TextEncoder().encode(JSON.stringify(unified)) }
}

/**
 * Gera uma mensagem de reels completa, incluindo unifiedResponse
 * (renderização correta do carrossel) e messageContextInfo.botMetadata.
 * @param {Array}       reels - [{ title, profileIconUrl, thumbnailUrl, videoUrl, likesCount?, sharesCount?, viewCount?, reelSource?, isVerified? }]
 * @param {object|null} quoted
 * @param {object}      options - { headerText?, footer?, contentType? }
 */
const generateReelsContentFull = (reels, quoted, options = {}) => {
    const { footer, headerText, contentType = 1 } = options
    const submessages = []

    if (headerText) {
        submessages.push({ messageType: 2, messageText: headerText })
    }

    submessages.push({
        messageType: 9,
        contentItemsMetadata: {
            itemsMetadata: reels.map(reel => ({ reelItem: reel })),
            contentType
        }
    })

    if (footer) {
        submessages.push({ messageType: 2, messageText: footer })
    }

    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildReelsUnifiedResponse(submessages)

    const message = buildBotForwardedMessage(subs, ctxInfo, unifiedResponse)

    // botMetadata "de verificação" — sem isso alguns clients descartam a mensagem
    message.messageContextInfo = {
        botMetadata: {
            pluginMetadata: {},
            verificationMetadata: {
                proofs: [{
                    certificateChain: [
                        crypto.getRandomValues(new Uint8Array(684)),
                        crypto.getRandomValues(new Uint8Array(892))
                    ],
                    version: 1,
                    useCase: 1,
                    signature: crypto.getRandomValues(new Uint8Array(64))
                }]
            }
        }
    }

    return {
        message,
        messageId: generateMessageID()
    }
}


// ── Helper de seção única de texto (reaproveita encodeUnified já existente) ─

const textSection = (text) => ({
    view_model: {
        primitive: { text, __typename: 'GenAIMetadataTextPrimitive' },
        __typename: 'GenAISingleLayoutViewModel'
    }
})

const buildUnifiedResponse = (sections, extras = {}) => ({
    data: encodeUnified({
        response_id: `resp-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`,
        sections,
        ...extras
    })
})

/**
 * Seção no formato que o client da Meta AI espera. O layout vira o __typename
 * do view_model (Single, HScroll, ActionRow) e arrays viram "primitives".
 */
const secaoGenAI = (layout, primitive) => ({
    view_model: {
        __typename: `GenAI${layout}LayoutViewModel`,
        [Array.isArray(primitive) ? 'primitives' : 'primitive']: primitive
    }
})

/**
 * Envia seções GenAI arbitrárias (quiz, markdown, código, tabela, ...) pelo
 * pipeline da Meta AI.
 * @param {Array}  sections - seções montadas com secaoGenAI()
 * @param {object} options  - { headerText, quoted, screens, submessages }
 */
const CAPACIDADES_GENAI = ['RICH_RESPONSE_STRUCTURED_RESPONSE', 'RICH_RESPONSE_UNIFIED_RESPONSE']

// Bot JID que o client reconhece como resposta de IA (mesmo das respostas reais).
const BOT_JID_IA = '867051314767696@bot'

const generateGenAIContent = (
    sections,
    { headerText = '', quoted = null, screens = [], submessages = [], capabilities = [] } = {}
) => {
    const subs = [...(headerText ? [{ messageType: 2, messageText: headerText }] : []), ...submessages]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections, screens.length ? { embedded_screens: screens } : {})
    const message = buildBotForwardedMessage(
        subs,
        ctxInfo,
        unifiedResponse,
        [...CAPACIDADES_GENAI, ...capabilities]
    )
    const rich = message.botForwardedMessage.message.richResponseMessage

    // Campos que a resposta da Meta AI traz e o client usa para montar o card.
    message.messageContextInfo = { threadId: [], ...message.messageContextInfo }
    rich.contextInfo = {
        mentionedJid: [],
        groupMentions: [],
        statusAttributions: [],
        experienceIds: [],
        sourceExperienceIds: [],
        ...rich.contextInfo,
        forwardedAiBotMessageInfo: { botJid: BOT_JID_IA },
        botMessageSharingInfo: { botEntryPointOrigin: 1, forwardScore: 1 }
    }

    return { message, messageId: generateMessageID() }
}

const estudo = (texto) => ({ __typename: 'GenAIStudyMarkdownText', text: texto })

const secaoTexto = (texto) =>
    secaoGenAI('Single', { text: texto, __typename: 'GenAIMetadataTextPrimitive' })

const secaoQuiz = ({ titulo = '', assunto = '', perguntas = [] } = {}) =>
    secaoGenAI('Single', {
        title: titulo,
        subject: assunto,
        questions: perguntas.map((pergunta) => ({
            question: estudo(pergunta.pergunta),
            options: pergunta.opcoes.map(estudo),
            correct_indices: [pergunta.correta],
            explanation: estudo(pergunta.explicacao),
            __typename: 'GenAIQuizQuestion'
        })),
        __typename: 'GenAIQuizPrimitive'
    })

// ── 1. IMAGEM ────────────────────────────────────────────────────────────

const generateImageContent = (imageUrl, caption, quoted, mimeType = 'image/jpeg') => {
    const submessages = caption ? [{ messageType: 2, messageText: caption }] : []
    const sections = [
        ...(caption ? [textSection(caption)] : []),
        {
            view_model: {
                primitive: {
                    media: { url: imageUrl, mime_type: mimeType },
                    imagine_type: 'IMAGE',
                    status: { status: 'READY' },
                    __typename: 'GenAIImaginePrimitive'
                },
                __typename: 'GenAISingleLayoutViewModel'
            }
        }
    ]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return {
        message: buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse),
        messageId: generateMessageID()
    }
}

// ── 2. PRODUTOS ──────────────────────────────────────────────────────────

const generateProductsContent = (products, headerText, quoted) => {
    const submessages = headerText ? [{ messageType: 2, messageText: headerText }] : []
    const cards = products.map(p => ({
        title: p.title,
        brand: p.brand || '',
        price: p.price || '',
        sale_price: p.salePrice || '',
        product_url: p.url,
        image: { url: p.imageUrl },
        __typename: 'GenAIProductItemCardPrimitive'
    }))
    const sections = [
        ...(headerText ? [textSection(headerText)] : []),
        products.length === 1
            ? { view_model: { primitive: cards[0], __typename: 'GenAISingleLayoutViewModel' } }
            : { view_model: { primitives: cards, __typename: 'GenAIHScrollLayoutViewModel' } }
    ]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return {
        message: buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse),
        messageId: generateMessageID()
    }
}

// ── 3. PILLS ─────────────────────────────────────────────────────────────

const generatePillsContent = (prompts, quoted) => {
    const sections = [{
        view_model: {
            primitives: prompts.map(p => ({
                prompt_text: p,
                prompt_type: 'SUGGESTED_PROMPT',
                __typename: 'GenAIFollowUpSuggestionPillPrimitive'
            })),
            __typename: 'GenAIActionRowLayoutViewModel'
        }
    }]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return {
        message: buildBotForwardedMessage([], ctxInfo, unifiedResponse),
        messageId: generateMessageID()
    }
}

// ── 4. POSTS ─────────────────────────────────────────────────────────────

const generatePostsContent = (posts, headerText, quoted) => {
    const submessages = headerText ? [{ messageType: 2, messageText: headerText }] : []
    const items = posts.map(p => ({
        title: p.title,
        subtitle: p.subtitle || '',
        username: p.username,
        profile_picture_url: p.avatarUrl,
        is_verified: !!p.verified,
        thumbnail_url: p.thumbnailUrl,
        post_caption: p.caption || '',
        likes_count: p.likes || 0,
        comments_count: p.comments || 0,
        shares_count: p.shares || 0,
        post_url: p.postUrl,
        source_app: p.sourceApp || 'INSTAGRAM',
        footer_label: p.footerLabel || 'IG',
        is_carousel: !!p.carousel,
        orientation: p.orientation || 'PORTRAIT',
        post_type: p.postType || 'PHOTO',
        __typename: 'GenAIPostPrimitive'
    }))
    const sections = [
        ...(headerText ? [textSection(headerText)] : []),
        { view_model: { primitives: items, __typename: 'GenAIHScrollLayoutViewModel' } }
    ]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return {
        message: buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse),
        messageId: generateMessageID()
    }
}

// ── 5. HYPERLINKS ────────────────────────────────────────────────────────

const generateHyperlinksContent = (text, links, quoted) => {
    const sections = [{
        view_model: {
            primitive: {
                text,
                inline_entities: links.map(l => ({
                    key: l.key,
                    metadata: {
                        display_name: l.displayName,
                        is_trusted: !!l.trusted,
                        url: l.url,
                        __typename: 'GenAIInlineLinkItem'
                    }
                })),
                __typename: 'GenAIMarkdownTextUXPrimitive'
            },
            __typename: 'GenAISingleLayoutViewModel'
        }
    }]
    const submessages = [{ messageType: 2, messageText: text.replace(/\{\{.*?\}\}/g, '') }]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return {
        message: buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse),
        messageId: generateMessageID()
    }
}

// ── 6. CITATIONS ─────────────────────────────────────────────────────────

const generateCitationsContent = (text, citations, quoted) => {
    const sections = [{
        view_model: {
            primitive: {
                text,
                inline_entities: citations.map(c => ({
                    key: c.key,
                    metadata: {
                        reference_id: c.refId,
                        reference_url: c.refUrl,
                        reference_title: c.refTitle,
                        reference_display_name: c.refDisplayName,
                        sources: [{
                            source_type: 'THIRD_PARTY',
                            source_display_name: c.sourceDisplayName,
                            source_subtitle: c.sourceSubtitle || '',
                            source_url: c.refUrl,
                            ...(c.faviconDomain ? {
                                favicon: {
                                    url: `https://www.google.com/s2/favicons?domain=${c.faviconDomain}&sz=80`,
                                    width: 80,
                                    height: 80
                                }
                            } : {})
                        }],
                        __typename: 'GenAISearchCitationItem'
                    }
                })),
                __typename: 'GenAIMarkdownTextUXPrimitive'
            },
            __typename: 'GenAISingleLayoutViewModel'
        }
    }]
    const submessages = [{ messageType: 2, messageText: text.replace(/\{\{.*?\}\}/g, '') }]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return {
        message: buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse),
        messageId: generateMessageID()
    }
}


// ── 7. MARKDOWN (texto rico standalone) ─────────────────────────────────

const generateMarkdownContent = (text, quoted) => {
    const sections = [{
        view_model: {
            primitive: { text, __typename: 'GenAIMarkdownTextUXPrimitive' },
            __typename: 'GenAISingleLayoutViewModel'
        }
    }]
    const submessages = [{ messageType: 2, messageText: text }]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return { message: buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse), messageId: generateMessageID() }
}

// ── 8. VÍDEO (imagine_type: ANIMATE) ────────────────────────────────────

const generateVideoContent = (videoUrl, caption, quoted, duration, mimeType = 'video/mp4') => {
    const submessages = caption ? [{ messageType: 2, messageText: caption }] : []
    const sections = [
        ...(caption ? [textSection(caption)] : []),
        {
            view_model: {
                primitive: {
                    media: { url: videoUrl, mime_type: mimeType, ...(duration ? { duration } : {}) },
                    imagine_type: 'ANIMATE',
                    status: { status: 'READY' },
                    __typename: 'GenAIImaginePrimitive'
                },
                __typename: 'GenAISingleLayoutViewModel'
            }
        }
    ]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return { message: buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse), messageId: generateMessageID() }
}

// ── 9. CÓDIGO (renderização nativa do unifiedResponse) ──────────────────

/**
 * @param {string} language
 * @param {Array} tokens - [{ content, type }] onde type é 'KEYWORD'|'DEFAULT'|'STR'|'METHOD'|'NUMBER'|'COMMENT'
 */
const generateCodeUXContent = (language, tokens, quoted) => {
    const sections = [{
        view_model: {
            primitive: { language, code_blocks: tokens, __typename: 'GenAICodeUXPrimitive' },
            __typename: 'GenAISingleLayoutViewModel'
        }
    }]
    const plainCode = tokens.map(t => t.content).join('')
    const submessages = [{ messageType: 2, messageText: '```' + language + '\n' + plainCode + '\n```' }]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return { message: buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse), messageId: generateMessageID() }
}

// ── 10. TABELA (renderização nativa do unifiedResponse) ─────────────────

/**
 * @param {string[]} headers
 * @param {string[][]} rows
 */
const generateTableUXContent = (headers, rows, quoted) => {
    const tableRows = [
        { is_header: true, cells: headers },
        ...rows.map(r => ({ is_header: false, cells: r.map(String) }))
    ]
    const sections = [{
        view_model: {
            primitive: { rows: tableRows, __typename: 'GenATableUXPrimitive' },
            __typename: 'GenAISingleLayoutViewModel'
        }
    }]
    const submessages = [{ messageType: 4, tableMetadata: { rows: tableRows.map(r => ({ items: r.cells, isHeading: r.is_header })) } }]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return { message: buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse), messageId: generateMessageID() }
}

// ── 11. FONTES / RESULTADOS DE BUSCA ─────────────────────────────────────
// Use apenas com fontes que você de fato consultou — não invente sources
// pra parecer que uma resposta foi verificada quando não foi.

/**
 * @param {Array} sources - [{ displayName, subtitle, url, faviconDomain }]
 */
const generateSearchResultContent = (sources, quoted) => {
    const sections = [{
        view_model: {
            primitive: {
                sources: sources.map(s => ({
                    source_type: 'THIRD_PARTY',
                    source_display_name: s.displayName,
                    source_subtitle: s.subtitle || '',
                    source_url: s.url,
                    favicon: {
                        url: `https://www.google.com/s2/favicons?domain=${s.faviconDomain || new URL(s.url).hostname}&sz=80`,
                        width: 80,
                        height: 80
                    }
                })),
                __typename: 'GenAISearchResultPrimitive'
            },
            __typename: 'GenAISingleLayoutViewModel'
        }
    }]
    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return { message: buildBotForwardedMessage([], ctxInfo, unifiedResponse), messageId: generateMessageID() }
}

// ── 12. COMPOSER genérico (monta vários blocos numa mensagem só) ────────

/**
 * @param {Array} blocks - [{ type: 'text'|'markdown'|'image'|'video'|'products'|'pills'|'table'|'sources', ...dados }]
 * @param {object|null} quoted
 */
const generateComposedContent = (blocks, quoted) => {
    const submessages = []
    const sections = []

    for (const b of blocks) {
        switch (b.type) {
            case 'text':
                submessages.push({ messageType: 2, messageText: b.text })
                sections.push(textSection(b.text))
                break
            case 'markdown':
                submessages.push({ messageType: 2, messageText: b.text })
                sections.push({ view_model: { primitive: { text: b.text, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } })
                break
            case 'image':
                sections.push({ view_model: { primitive: { media: { url: b.url, mime_type: b.mimeType || 'image/jpeg' }, imagine_type: 'IMAGE', status: { status: 'READY' }, __typename: 'GenAIImaginePrimitive' }, __typename: 'GenAISingleLayoutViewModel' } })
                break
            case 'video':
                sections.push({ view_model: { primitive: { media: { url: b.url, mime_type: b.mimeType || 'video/mp4', ...(b.duration ? { duration: b.duration } : {}) }, imagine_type: 'ANIMATE', status: { status: 'READY' }, __typename: 'GenAIImaginePrimitive' }, __typename: 'GenAISingleLayoutViewModel' } })
                break
            case 'products':
                sections.push({ view_model: { primitives: b.items.map(p => ({ title: p.title, brand: p.brand || '', price: p.price || '', sale_price: p.salePrice || '', product_url: p.url, image: { url: p.imageUrl }, __typename: 'GenAIProductItemCardPrimitive' })), __typename: 'GenAIHScrollLayoutViewModel' } })
                break
            case 'pills':
                sections.push({ view_model: { primitives: b.items.map(p => ({ prompt_text: p, prompt_type: 'SUGGESTED_PROMPT', __typename: 'GenAIFollowUpSuggestionPillPrimitive' })), __typename: 'GenAIActionRowLayoutViewModel' } })
                break
            case 'table':
                sections.push({ view_model: { primitive: { rows: [{ is_header: true, cells: b.headers }, ...b.rows.map(r => ({ is_header: false, cells: r.map(String) }))], __typename: 'GenATableUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } })
                submessages.push({ messageType: 4, tableMetadata: { rows: [{ items: b.headers, isHeading: true }, ...b.rows.map(r => ({ items: r.map(String) }))] } })
                break
            case 'sources':
                sections.push({ view_model: { primitive: { sources: b.items.map(s => ({ source_type: 'THIRD_PARTY', source_display_name: s.displayName, source_subtitle: s.subtitle || '', source_url: s.url, favicon: { url: `https://www.google.com/s2/favicons?domain=${s.faviconDomain || new URL(s.url).hostname}&sz=80`, width: 80, height: 80 } })), __typename: 'GenAISearchResultPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } })
                break
            case 'link':
                submessages.push({ messageType: 2, messageText: b.text.replace(/\{\{.*?\}\}/g, '') })
                sections.push({ view_model: { primitive: { text: b.text, inline_entities: b.links.map(l => ({ key: l.key, metadata: { display_name: l.displayName, is_trusted: !!l.trusted, url: l.url, __typename: 'GenAIInlineLinkItem' } })), __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } })
                break
            case 'cite':
                submessages.push({ messageType: 2, messageText: b.text.replace(/\{\{.*?\}\}/g, '') })
                sections.push({ view_model: { primitive: { text: b.text, inline_entities: b.citations.map(c => ({ key: c.key, metadata: { reference_id: c.refId, reference_url: c.refUrl, reference_title: c.refTitle, reference_display_name: c.refDisplayName, sources: [{ source_type: 'THIRD_PARTY', source_display_name: c.sourceDisplayName, source_subtitle: c.sourceSubtitle || '', source_url: c.refUrl }], __typename: 'GenAISearchCitationItem' } })), __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } })
                break
            default:
                break
        }
    }

    const ctxInfo = buildRichContextInfo(quoted)
    const unifiedResponse = buildUnifiedResponse(sections)
    return { message: buildBotForwardedMessage(submessages, ctxInfo, unifiedResponse), messageId: generateMessageID() }
}

export {
    JS_KEYWORDS,
    PYTHON_KEYWORDS,
    LANGUAGE_KEYWORDS,

    CodeHighlightType,
    RichSubMessageType,

    tokenizeCode,

    buildRichContextInfo,
    buildBotForwardedMessage,

    generateTableContent,
    generateListContent,
    generateCodeBlockContent,

    generateLatexContent,
    generateLatexImageContent,
    generateLatexInlineImageContent,

    captureUnifiedResponse,
    generateUnifiedResponseContent,
    generateRichMessageContent,
    generateGenAIContent,
    encodeUnified,
    secaoGenAI,
    secaoTexto,
    secaoQuiz,
    generateReelsContent,
    generateReelsContentFull,
    
    
    generateImageContent,
    generateProductsContent,
    generatePillsContent,
    generatePostsContent,
    generateHyperlinksContent,
    generateCitationsContent,

    generateMarkdownContent,
    generateVideoContent,
    generateCodeUXContent,
    generateTableUXContent,
    generateSearchResultContent,
    generateComposedContent,

    BOT_IDENTITY
}