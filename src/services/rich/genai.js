// src/services/rich/genai.js
// Catalogo de formatos GenAI usados pelo &genai e pela acao "genai" da ponte.

import { secaoGenAI } from "./builders.js";

const IMG = "https://upload.lntrl.dev/f/beypeyg.jpg";
const VIDEO = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
const DOCS = "https://baileys.wiki/messaging/sending-messages";

const TEXTO = (messageText) => ({ messageType: 2, messageText });
const pausa = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const QUIZ_DEMO = {
  titulo: "ValleyBot",
  assunto: "Teste de primitive",
  perguntas: [
    {
      pergunta: "Qual pipeline renderiza o quiz?",
      opcoes: ["submessages", "unifiedResponse", "latexMetadata", "texto simples"],
      correta: 1,
      explicacao: "O client da Meta AI lê o unifiedResponse em base64."
    },
    {
      pergunta: "O que o WhatsApp descarta?",
      opcoes: ["carouselMessage", "reelsContentFull", "buttonsMessage", "lista"],
      correta: 1,
      explicacao: "generateReelsContentFull é aceito no relay e não aparece no grupo."
    }
  ]
};

const CATALOGO = {
  markdown: () => ({
    sections: [secaoGenAI("Single", { text: "Texto *Markdown*", __typename: "GenAIMarkdownTextUXPrimitive" })],
    submessages: [TEXTO("Texto Markdown")]
  }),

  dica: () => ({
    sections: [secaoGenAI("Single", { text: "Exemplo de dica", __typename: "GenAIMetadataTextPrimitive" })],
    submessages: [TEXTO("Exemplo de dica")]
  }),

  codigo: () => ({
    sections: [
      secaoGenAI("Single", {
        language: "javascript",
        code_blocks: [{ content: "console.log('Baileys')", type: "DEFAULT" }],
        __typename: "GenAICodeUXPrimitive"
      })
    ],
    submessages: [TEXTO("console.log('Baileys')")]
  }),

  tabela: () => ({
    sections: [
      secaoGenAI("Single", {
        rows: [
          { is_header: true, cells: ["Layout", "Uso"] },
          { is_header: false, cells: ["HScroll", "Cards"] }
        ],
        __typename: "GenATableUXPrimitive"
      })
    ],
    submessages: [
      {
        messageType: 4,
        tableMetadata: {
          title: "",
          rows: [
            { items: ["Layout", "Uso"], isHeading: true },
            { items: ["HScroll", "Cards"] }
          ]
        }
      }
    ]
  }),

  link: () => ({
    sections: [
      secaoGenAI("ActionRow", [
        {
          text: "{{l}}Documentação{{/l}}",
          inline_entities: [
            {
              key: "l",
              metadata: { display_name: "Documentação", is_trusted: true, url: DOCS, __typename: "GenAIInlineLinkItem" }
            }
          ],
          __typename: "GenAIMarkdownTextUXPrimitive"
        }
      ])
    ],
    submessages: [TEXTO(DOCS)]
  }),

  citacao: () => ({
    sections: [
      secaoGenAI("Single", {
        text: "{{c}}Fonte{{/c}}",
        inline_entities: [
          {
            key: "c",
            metadata: {
              reference_id: 1,
              reference_url: DOCS,
              reference_title: "Baileys",
              reference_display_name: "Baileys",
              sources: [],
              __typename: "GenAISearchCitationItem"
            }
          }
        ],
        __typename: "GenAIMarkdownTextUXPrimitive"
      })
    ],
    submessages: [TEXTO(DOCS)]
  }),

  latex: () => ({
    sections: [
      secaoGenAI("Single", {
        text: "{{x}}E=mc^2{{/x}}",
        inline_entities: [
          {
            key: "x",
            metadata: {
              latex_expression: "E=mc^2",
              latex_image: { url: "https://latex.codecogs.com/svg.image?E%3Dmc%5E2", width: 400, height: 120 },
              font_height: 83.33,
              padding: 15,
              __typename: "GenAILatexItem"
            }
          }
        ],
        __typename: "GenAIMarkdownTextUXPrimitive"
      })
    ],
    submessages: [TEXTO("E=mc^2")]
  }),

  entidade: () => ({
    sections: [
      secaoGenAI("ActionRow", [
        {
          text: "{{s}}Perfil demo{{/s}}",
          inline_entities: [
            {
              key: "s",
              metadata: {
                entity_id: "perfil_demo",
                entity_name: "Perfil demo",
                entity_full_name: "Perfil demo",
                entity_url: "https://github.com/",
                entity_type: "IG_PROFILE",
                __typename: "GenAISocialEntityItem"
              }
            }
          ],
          __typename: "GenAIMarkdownTextUXPrimitive"
        }
      ])
    ],
    submessages: [TEXTO("Perfil demo https://github.com/")]
  }),

  sugestoes: () => ({
    sections: [
      secaoGenAI("ActionRow", [
        { prompt_text: "Mais exemplos", prompt_type: "SUGGESTED_PROMPT", __typename: "GenAIFollowUpSuggestionPillPrimitive" },
        { prompt_text: "Resumir", prompt_type: "SUGGESTED_PROMPT", __typename: "GenAIFollowUpSuggestionPillPrimitive" }
      ])
    ],
    submessages: []
  }),

  progresso: () => ({
    sections: [
      secaoGenAI("Single", {
        title: "Processando",
        is_in_progress: true,
        icon: "THINKING",
        __typename: "GenAIBotProgressStatusPrimitive"
      })
    ],
    submessages: [TEXTO("Processando")]
  }),

  html: () => ({
    sections: [
      secaoGenAI("Single", {
        payload: "<div><h2>HTML experimental</h2><p>Conteúdo estático</p></div>",
        trusted_sources: [],
        __typename: "GenAIaeacdsnwHtmlPrimitive"
      })
    ],
    submessages: [TEXTO("HTML experimental")]
  }),

  imagem: () => ({
    sections: [
      secaoGenAI("Single", {
        media: { url: IMG, mime_type: "image/jpeg" },
        imagine_type: "IMAGE",
        status: { status: "READY" },
        __typename: "GenAIImaginePrimitive"
      })
    ],
    submessages: [
      {
        messageType: 1,
        gridImageMetadata: {
          gridImageUrl: { imagePreviewUrl: IMG },
          imageUrls: [{ imagePreviewUrl: IMG, imageHighResUrl: IMG, sourceUrl: IMG }]
        }
      }
    ]
  }),

  video: () => ({
    sections: [
      secaoGenAI("Single", {
        media: { url: VIDEO, mime_type: "video/mp4", duration: 5 },
        imagine_type: "ANIMATE",
        status: { status: "READY" },
        __typename: "GenAIImaginePrimitive"
      })
    ],
    submessages: [TEXTO("Vídeo experimental")]
  }),

  produtos: () => ({
    sections: [
      secaoGenAI("HScroll", [
        {
          title: "Item 1",
          brand: "Demo",
          price: "R$ 10",
          product_url: DOCS,
          image: { url: IMG },
          __typename: "GenAIProductItemCardPrimitive"
        },
        {
          title: "Item 2",
          brand: "Demo",
          price: "R$ 20",
          product_url: DOCS,
          image: { url: IMG },
          __typename: "GenAIProductItemCardPrimitive"
        }
      ])
    ],
    submessages: [TEXTO("Cards de demonstração")]
  }),

  reels: () => ({
    sections: [
      secaoGenAI("HScroll", [
        {
          reels_url: VIDEO,
          thumbnail_url: IMG,
          creator: "perfil_demo",
          reels_title: "Reel demo",
          likes_count: 10,
          view_count: 100,
          reel_source: "IG",
          is_verified: false,
          __typename: "GenAIReelPrimitive"
        }
      ])
    ],
    submessages: [
      {
        messageType: 9,
        contentItemsMetadata: {
          contentType: 1,
          itemsMetadata: [{ reelItem: { title: "perfil_demo", thumbnailUrl: IMG, videoUrl: VIDEO } }]
        }
      }
    ]
  }),

  posts: () => ({
    sections: [
      secaoGenAI("HScroll", [
        {
          title: "Post demo",
          username: "perfil_demo",
          thumbnail_url: IMG,
          post_caption: "Legenda",
          post_url: DOCS,
          source_app: "INSTAGRAM",
          is_carousel: true,
          orientation: "LANDSCAPE",
          post_type: "VIDEO",
          __typename: "GenAIPostPrimitive"
        },
        {
          title: "Outro post",
          username: "perfil_demo",
          thumbnail_url: IMG,
          post_caption: "Legenda 2",
          post_url: DOCS,
          source_app: "INSTAGRAM",
          is_carousel: true,
          orientation: "LANDSCAPE",
          post_type: "VIDEO",
          __typename: "GenAIPostPrimitive"
        }
      ])
    ],
    submessages: [TEXTO("Posts de demonstração")]
  })
};

const TIPOS = Object.keys(CATALOGO);

// Capabilities que o client exige para renderizar/baixar cada primitivo.
const CAPACIDADES = {
  markdown: ["RICH_RESPONSE_TEXT"],
  dica: ["RICH_RESPONSE_TEXT"],
  codigo: ["RICH_RESPONSE_CODE", "RICH_RESPONSE_CODE_HIGHLIGHT_DEFAULT"],
  tabela: ["RICH_RESPONSE_TABLE"],
  link: ["RICH_RESPONSE_INLINE_LINKS_ENABLED"],
  citacao: ["RICH_RESPONSE_UNIFIED_DOMAIN_CITATIONS"],
  latex: ["RICH_RESPONSE_LATEX", "RICH_RESPONSE_LATEX_INLINE"],
  entidade: ["RICH_RESPONSE_SOCIAL_ENTITY_PREFETCH_SCHEDULER_ENABLED"],
  sugestoes: ["RICH_RESPONSE_TEXT"],
  progresso: ["RICH_RESPONSE_TEXT"],
  html: ["RICH_RESPONSE_ARTIFACTS_ENABLED"],
  imagem: [
    "RICH_RESPONSE_UR_IMAGINE",
    "RICH_RESPONSE_GRID_IMAGE",
    "RICH_RESPONSE_DYNAMIC_METADATA_TYPE_IMAGE",
    "RICH_RESPONSE_INLINE_MEDIA_LIGHTBOX_ENABLED"
  ],
  video: ["RICH_RESPONSE_UR_IMAGINE_VIDEO"],
  produtos: ["RICH_RESPONSE_ITEM_LISTS_ENABLED"],
  reels: ["RICH_RESPONSE_UR_INLINE_REELS_ENABLED", "RICH_RESPONSE_INLINE_REELS", "RICH_RESPONSE_CONTENT_ITEMS"],
  posts: ["RICH_RESPONSE_CONTENT_ITEMS"]
};

const capacidadesDe = (nomes) => [...new Set(nomes.flatMap((nome) => CAPACIDADES[nome] ?? []))];

// O client segura o card rico de mídia em "baixar" quando a mensagem não vem de
// bot verificado. Nesses três o conteúdo vai como mídia normal, que abre direto.
const MIDIA_DIRETA = {
  imagem: { tipo: "image", url: IMG },
  latex: { tipo: "image", url: "https://latex.codecogs.com/png.image?E%3Dmc%5E2" },
  reels: { tipo: "video", url: VIDEO }
};

// Primitivos que quebram a mensagem composta (o client não abre/baixa).
// Continuam disponíveis sozinhos em &genai <formato>.
const INCOMPATIVEIS_NO_COMPOSTO = new Set(["imagem", "latex", "reels", "progresso"]);

const COMPOSTO = TIPOS.filter((nome) => !INCOMPATIVEIS_NO_COMPOSTO.has(nome));

export { CATALOGO, COMPOSTO, TIPOS, QUIZ_DEMO, MIDIA_DIRETA, capacidadesDe };
