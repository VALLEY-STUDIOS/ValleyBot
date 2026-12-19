# Comandos

Referência gerada a partir do código-fonte. Prefixo padrão `&`; comandos de IA usam `!`
e comandos de dono usam `-` (também aceitam `&` quando o prefixo é o padrão).

Permissões: `user` — qualquer pessoa; `admin` — administradores do grupo;
`owner` — números listados em `dono` no `config.json`.

> Para ver o mesmo conteúdo dentro do WhatsApp: `&menu` (por categoria) ou `&menu <comando>`.

## Núcleo

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `manut` | `manutencao`, `maintenance` | owner | Liga/desliga o modo manutenção do bot. |
| `menu` | `help`, `ajuda`, `comandos` | — | Menu em abas: ver comandos pra enviar e ajuda pra aprender. |
| `plugins` | `plug` | user | Lista os plugins carregados. |
| `echo` | — | — | repete o texto |
| `health` | — | — | status geral (conexão, memória, plugins) |
| `id` | — | — | ids do chat, do autor e do bot |
| `ping` | — | — | latência do bot |
| `prefix` | — | — | prefixos ativos |
| `stats` | — | — | estatísticas do roteador |
| `uptime` | — | — | tempo no ar |
| `whoami` | — | — | como o bot enxerga você (dono/admin) |

## Administração de grupo

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `ban` | `banir`, `kick`, `expulsar` | admin | Remove do grupo quem for marcado, citado ou informado. |
| `desbanir` | `unban` | admin | Tira alguém da lista de banidos. |
| `banidos` | `listaban` | admin | Lista quem está banido do grupo. |
| `fechar` | `trancar`, `somenteadm` | admin | Só admins podem falar no grupo. |
| `abrir` | `destrancar`, `todosfalam` | admin | Todos podem falar no grupo. |
| `link` | `convite`, `invite` | admin | Mostra o link de convite do grupo (ou revoga e cria outro). |
| `sair` | `partir`, `leave` | owner | Faz o bot sair do grupo. |
| `promover` | `promote`, `daradmin` | admin | Promove quem for marcado a admin. |
| `marcar` | `marcartodos`, `todos`, `hidetag` | admin | Marca todo mundo no grupo. |
| `regras` | `regradogrupo`, `rules` | user | Mostra as regras do grupo. |
| `setregras` | `definirregras` | admin | Define as regras do grupo. |
| `foto` | `fotogrupo`, `avatar` | user | Foto do grupo (ou de quem for marcado). |
| `ranking` | `topmensagens`, `maisativos` | user | Quem mais falou hoje. |
| `apagar` | `deletar`, `del` | admin | Apaga a mensagem marcada. |
| `infogrupo` | `dadosgrupo`, `grupinfo` | user | Informações do grupo. |
| `sorteiomembro` | `sorteapessoa`, `randommembro` | admin | Sorteia um membro do grupo. |
| `meustats` | `minhasmsgs`, `eustats` | user | Quantas mensagens você mandou hoje. |
| `membros` | `participantes`, `contagem` | admin | Mostra quantos membros e admins tem no grupo. |
| `admins` | `administradores` | admin | Lista os admins do grupo. |
| `proto` | `atualizarproto`, `upgradeproto` | owner | Atualiza o WAProto do baileys (com backup). |
| `resumo` | `diario`, `resumododia` | admin | Resumo do que passou no chat no dia. |

## Utilidades

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `bloco` | `codeblock` | owner | Envia o texto marcado como bloco de código (título|rodapé). |
| `edit` | — | owner | Edita a mensagem marcada com o texto informado. |
| `msg` | `inspect`, `get` | — | Mostra dados da mensagem marcada (json, envelope, tipo) ou da mensagem atual. |
| `cep` | `buscacep`, `endereco` | user | Busca o endereço de um CEP. |
| `cnpj` | `empresa`, `consultacnpj` | user | Consulta dados públicos de um CNPJ. |
| `ddd` | `estadodeddd` | user | Quais cidades usam esse DDD. |
| `feriados` | `feriado` | user | Feriados nacionais do ano. |
| `bancos` | `banco`, `codigobanco` | user | Lista bancos ou busca pelo código. |
| `estados` | `ufs`, `uf` | user | Lista as UFs do Brasil. |
| `municipios` | `cidades` | user | Cidades de um estado (UF). |
| `ip` | `meuip`, `ipinfo` | user | Informações de um IP (ou do servidor). |
| `dns` | `resolve`, `nslookup` | user | Resolve o DNS de um domínio. |
| `wiki` | `wikipedia`, `oquee` | user | Resumo da Wikipédia. |
| `dicionario` | `significado`, `definicao` | user | Significado de uma palavra. |
| `clima` | `tempo`, `previsao` | user | Clima agora em uma cidade. |
| `cripto` | `bitcoin`, `btc` | user | Cotação de cripto em reais. |
| `taxas` | `selic`, `juros` | user | Taxas de juros do Banco Central. |
| `calc` | `calcular`, `matematica`, `conta2` | user | Calcula uma expressão (ex: (2+3)*4). |
| `primo` | `ehprimo` | user | Diz se o número é primo. |
| `tabuada` | `tab` | user | Tabuada do número (até 10). |
| `fatorial` | `fat` | user | Fatorial do número (até 170). |
| `mdc` | `maximodivisor` | user | Máximo divisor comum entre dois números. |
| `mmc` | `minimomultiplo` | user | Mínimo múltiplo comum entre dois números. |
| `aleatorio` | `random`, `sorteionumero` | user | Número aleatório entre dois valores. |
| `porcentagem` | `porcento`, `pct` | user | Quanto é X% de Y. |
| `regra3` | `regradetres` | user | Regra de três: a/b = c/x. |
| `romanos` | `romano`, `algarismos` | user | Converte número para romano (ou romano para número). |
| `raiz` | `sqrt` | user | Raiz quadrada. |
| `media` | `average`, `mediasimples` | user | Média dos números informados. |
| `pix` | `pagamento` | — | Envia botão de pagamento PIX (presets: pix, peste). |
| `fix` | `pixfix` | — | Envia o PIX e fixa a mensagem no chat por 30 dias. |
| `quoted` | `pixquote` | — | Envia um PIX no formato de citação (estilo status). |
| `senha` | `password`, `gerarsenha` | user | Gera uma senha aleatória. |
| `uuid` | `guid` | user | Gera um UUID v4. |
| `cor` | `coraleatoria`, `rgb` | user | Cor aleatória em hexadecimal. |
| `emoji` | `emoji aleatorio`, `sorteemoji` | user | Sorteia um emoji. |
| `embaralhar` | `shuffle`, `misturar` | user | Embaralha as palavras do texto. |
| `frase` | `motivacao`, `pensamento` | user | Uma frase para o dia. |
| `numeroaleatorio` | `randnum` | user | Número aleatório de 0 a 1000. |
| `apelido` | `nick`, `apelidos` | user | Gera um apelido aleatório. |
| `figsave` | `setfig`, `salvarfig` | owner | Salva a figurinha da mensagem marcada. |
| `figreact` | `reagfig`, `reagirfig` | owner | Reage à mensagem marcada com a figurinha salva. |
| `agora` | `quehorasao`, `horas` | user | Data e hora de agora (Brasília). |
| `data` | `diadehoje`, `hoje` | user | A data de hoje. |
| `semana` | `numerosemana`, `semanaano` | user | Número da semana do ano e quanto falta para o fim. |
| `timestamp` | `epoch`, `unixtime` | user | Timestamp atual (ou converte um timestamp). |
| `idade` | `quantosanos` | user | Calcula a idade a partir de uma data (dd/mm/aaaa). |
| `faltam` | `quantofalta`, `faltapara` | user | Quanto falta para uma data (dd/mm/aaaa). |
| `fuso` | `timezone`, `horamundo` | user | Hora em outra cidade (ny, tokyo, lisboa...). |
| `calendario` | `mes`, `calendariomes` | user | Calendário do mês (atual ou informado). |
| `cronometro` | `timer`, `desde` | user | Conta o tempo desde um horário (hh:mm). |
| `diasentre` | `diferenca`, `entredatas` | user | Dias entre duas datas (dd/mm/aaaa). |
| `maiuscula` | `upper`, `gritar` | user | Deixa o texto em MAIÚSCULAS. |
| `minuscula` | `lower`, `sussurrar` | user | Deixa o texto em minúsculas. |
| `titulo` | `titlecase`, `capitalizar` | user | Coloca cada palavra em maiúscula. |
| `inverter` | `reverse`, `contrario` | user | Inverte o texto. |
| `contar` | `contarletras`, `wc` | user | Conta caracteres, palavras e linhas. |
| `repetir` | `repeat` | user | Repete o texto N vezes. |
| `semacento` | `normalizar`, `limpar` | user | Remove acentos do texto. |
| `slug` | `url`, `linkvel` | user | Transforma o texto em slug de URL. |
| `morse` | `codigomorse` | user | Converte texto para código morse. |
| `desmorse` | `morsetexto` | user | Converte código morse de volta para texto. |
| `binario` | `binary`, `bin` | user | Texto para binário (ou binário para texto). |
| `base64` | `b64` | user | Codifica ou decodifica base64. |
| `hash` | `sha256`, `md5` | user | Gera sha256 (ou md5 com \ |
| `cesar` | `rot`, `cifra` | user | Cifra de César (padrão 3). |
| `lorem` | `loremipsum`, `textofalso` | user | Gera texto de preenchimento. |
| `yt` | `youtube`, `videoinfo` | user | Mostra título, canal e capa de um vídeo do YouTube. |

## Mídia

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `audio` | `mp3`, `musica`, `som` | user | Baixa só o áudio (mp3) com card de preview: capa, canal, views e link do original. |
| `baixar` | `dl`, `download`, `baixa` | user | Baixa o vídeo de um link do YouTube, Instagram, TikTok ou Kwai. |
| `pesquisar` | `p`, `pesq`, `buscar`, `search` | user | Pesquisa vídeos no YouTube, Instagram, TikTok ou Kwai e mostra em carrossel. |
| `fig` | `sticker`, `s`, `figurinha`, `stk` | — | Cria figurinha de imagem, vídeo, GIF ou sticker. |
| `figsel` | `ss`, `fsel`, `stk2`, `selecionar` | — | Seleciona áudio/mídia por slot e monta a figurinha. |

## Mensagens rich

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `pills` | `topills`, `tags` | — | Transforma linhas iniciadas por - em sugestões (pills). |
| `posts` | `toposts`, `post` | — | Transforma linhas * em cards de post/canal. |
| `toProdutos` | `toproducts`, `produtos` | — | Transforma linhas * em cards de produto. |
| `reels` | — | — | Transforma linhas URL;título;ícone;thumb em reels. |
| `latex` | `tolatex` | — | Transforma linhas em expressões LaTeX rich. |
| `urllatex` | `urltex` | — | Envia imagens por URL no formato LaTeX rich. |
| `imglatex` | `imgLatex`, `quotedlatex` | — | Converte a imagem marcada em PNG e envia no formato LaTeX rich. |
| `img` | `toimage`, `imagine` | — | Envia uma imagem no formato rich (linha $URL + legenda). |
| `video` | `tovideo` | — | Envia um vídeo no formato rich (linha $URL + legenda). |
| `montar` | `compose`, `richmsg` | owner | Monta mensagem rich com vários blocos ([texto], [md], [img], [tabela], [produtos], [pills]...). |
| `md` | `tomarkdown`, `tomd` | — | Envia o texto marcado como markdown rich. |
| `codigo` | `tocode`, `code` | — | Envia o texto marcado como bloco de código rich. |
| `toTable` | `totable`, `table` | — | Transforma texto em tabela rich (cabeçalho;colunas). |
| `toCitations` | `tocitations`, `cite` | — | Transforma [texto](url \ |
| `toLinks` | `tolinks` | — | Transforma [texto](url) em links clicáveis rich. |

## Ferramentas

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `conta` | `account`, `contas` | owner | Cria contas pelo serviço local, uma ou em lote. |
| `nav` | `browser`, `navegador` | owner | Controla o navegador e o servidor VNC da máquina. |

## Diversão e consultas

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `cafe` | `cafehistorico`, `café`, `melhormescafe` | — | Médias mensais do café por tipo, com melhor mês e top 3. |
| `quick_reply` | `time`, `horario`, `astro`, `universo` | — | Painel de horário, mercado, café, progresso e astronomia, em abas. |
| `hora` | `time`, `horario`, `astro`, `universo` | — | Painel de horário, mercado, café, progresso e astronomia, em abas. |
| `dado` | `dice`, `rolar` | user | Rola um dado (6 lados, ou o número informado). |
| `moeda` | `caraoucoroa`, `flip` | user | Joga uma moeda. |
| `roleta` | `sorte`, `decidir` | user | Escolhe uma opção (separe por | ou vírgula). |
| `bola8` | `8ball`, `oraculo` | user | Responde uma pergunta de sim ou não. |
| `ship` | `shippar`, `casal` | user | Mede a compatibilidade de dois nomes. |
| `sorteio` | `sortear`, `randomnome` | user | Sorteia um item da lista (| ou vírgula). |
| `parimpar` | `parouimpar` | user | Par ou ímpar com número aleatório. |
| `tarot` | `carta`, `oraculocarta` | user | Tira uma carta de tarô. |
| `bingo` | `numerobingo` | user | Sorteia um número de bingo (1 a 75). |
| `piada` | `humor`, `contapiada` | user | Conta uma piada. |
| `curiosidade` | `sabia`, `fato` | user | Uma curiosidade aleatória. |

## Rede

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `p2p` | `webview` | owner | Abre a WebView P2P ou conecta usando o código de resposta. |

## Inteligência artificial

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `ia` | `deepseek`, `ds`, `gpt` | — | Conversa com a IA que acompanha o grupo. |
| `ia2` | `socket`, `baileys`, `direto` | owner | Canal direto no socket: envia, edita, reage, apaga, enquete, botões, mídia, js cru. |

## Dono do bot

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `eval` | `_`, `exec` | owner | Executa código JavaScript no contexto do bot. |
| `relay` | `payload` | owner | Envia um payload JSON cru no chat atual ou no JID informado. |
| `restart` | `reiniciar`, `reload`, `reset` | owner | Reinicia o bot. |
| `latencia` | `lag`, `pingpong` | user | Mede o tempo de resposta do bot. |
| `uptime` | `ligado`, `acordado` | user | Há quanto tempo o bot está no ar. |
| `memoria` | `ram`, `mem` | user | Uso de memória. |
| `disco` | `df`, `espaco` | owner | Espaço em disco. |
| `cpu` | `processador`, `carga` | owner | Carga e modelo do processador. |
| `versao` | `version`, `node` | user | Versão do node e do bot. |
| `gitlog` | `ultimoscommits`, `commits` | owner | Últimos commits do bot. |
| `backup` | `salvarbackup` | owner | Faz um tar.gz da pasta data/. |
| `processos` | `ps`, `memprocessos` | owner | Processos que mais consomem memória. |
| `rede` | `network`, `conexao` | owner | Estado da conexão do bot. |

## Plugins

Plugins registram comandos e reagem a eventos sem passar pelo roteador de comandos.

| plugin | perm. | descrição |
|---|---|---|
| `antilink` | admin | apaga links de membros comuns no grupo |
| `welcome` | admin | boas-vindas e despedida de participantes |
| `editall` | owner | reaproveita a última mensagem do bot |
| `listmsgs` | owner | registra as mensagens do chat no log |

## Eventos

Além dos comandos, o bot reage a eventos do WhatsApp (`group:participants`,
`message:received`, `connection:update`) por meio dos plugins e do roteador.
