# Changelog — HelpDesk Pro

Todas as versões, em ordem. Cada versão tem tag e release no GitHub com as
mesmas notas. Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/),
versionamento semântico.

## [8.30.0] — 2026-12-30

Onda 7 do sprint (antecipada de 05/01): **documentação final e
segundo cérebro conferidos contra o código**. Nenhuma
funcionalidade nova. README, SECURITY, DESIGN, CLAUDE, docs/
(backend, entrevista, qualidade, SDK/MCP, ADRs) e o vault Obsidian
conferidos item a item contra a v8.29.0, com o Claude Code Pro do
dono como lente independente de revisão. Corrigidos números e
textos velhos (testes 878/202 e CI 897/179 no README, entrevista
parada na 8.28, SECURITY parado na 8.27 com 221 verificações e
modelo de anexos só-imagem, ADR 0006 fora da lista, bundle sem o
valor remedido, vault citado com 78 notas — hoje 93) e limites que
faltavam declarar (upload de PDF/log logado não confirmado ponta a
ponta; CI local sem `test:banco`/orçamento de bundle; backup do
banco no runbook). Suítes reconfirmadas nesta sessão: 956
unitários + 214 E2E + 223 verificações de banco, typecheck limpo,
lint 0 erros. Sem SQL novo: cadeia executada no projeto publicado
até a v22; a v23 segue versionada e **não executada**, aguardando o
dono no painel. Não exercitado: conta real logada, painel do
Supabase, iPhone do dono, leitor de tela real.

## [8.29.0] — 2026-12-29

Onda 6 do sprint: **qualidade dura**. Cobertura medida e buracos
fechados onde importa, axe em todas as telas principais, carga local
repetida no estado atual, performance remedida e hook determinístico
do Claude Code. Detalhe, números e limites em `docs/qualidade.md`.
956 testes unitários + 214 E2E + 223 verificações de banco; sem SQL
novo (a v23 segue aguardando execução no painel do Supabase). Não
exercitado: conta real logada, painel, iPhone do dono, leitor de tela
de verdade.

### Defeitos achados e corrigidos (teste provando antes)
- `tempoRelativo` com data inválida mostrava **"há NaN dias"**
  (notificações, caixa de e-mail, fila). Agora "data inválida".
- **MFA podia falhar aberto** num caminho estreito: servidor dizendo
  aal1→aal2 mas lista de fatores sem verificado devolvia `null` e
  entrava sem código. Agora lança e cai na tela fail-closed.
- **Flush pessoal atrasava chamado em 60 s**: marcar notificação como
  lida com chamado pendente na mesma fila jogava o chamado para o fim
  da fila com espera. `flushOutbox` ganhou o filtro `apenas`;
  operação alheia nem é tocada.
- Ordenação da fila parseava datas ISO dentro do comparador: 10.000
  chamados em ~122 ms ("antigos") → ~29 ms com instantes
  pré-calculados.

### Cobertura
- `src/lib`: statements 73,46% → **75,47%**, functions 71,37% →
  73,26%, branches 66,57% → 68,31%. `util.ts` 0% → 97,6%, `mfa.ts`
  18,4% → 92,2%, `pessoalSync` 0% → 100%, `pessoalSyncMotor` 0% →
  87,5%. Piso travado no `vitest.config.ts`. Cola de
  navegador/Supabase continua provada por E2E/`test:banco`, não por
  mock que finge rede.

### Acessibilidade
- Varredura axe de 12 para **31 telas/estados**: todas as telas
  principais dos dois papéis, diálogos (notificações, busca), widget
  público, tema escuro e celular 390px.
- 6 violações graves reais corrigidas: contraste do azul de texto
  pequeno sobre `--superficie-2` (4,46:1 → 5,78:1, um tom abaixo no
  claro), alvos de toque < 24px (expandir notificações, `summary`, ×
  dos chips) e nome acessível sem o texto visível ("Resolver" ×
  "Marcar como resolvido").

### Carga, performance e bundle
- `src/lib/carga.test.ts`: 10.000 chamados com semente fixa (busca
  fria ~133 ms, quente ~13 ms; filtrar+ordenar SLA ~55 ms) e outbox
  no teto de 200 (flush misto ~38 ms, nada executado duas vezes,
  ordem preservada em falha transitória). Local, sem rede: não mede
  banco publicado nem concorrência real.
- E2E de desempenho: fila com 2.000 chamados abre (~0,4 s) e busca
  (~0,35 s) no navegador local, teto de regressão em 5 s.
- Bundle inicial remedido: JS 677.689 B / 216.577 B gzip, CSS
  179.800 / 33.219 — dentro do orçamento; folga pequena demais para
  apertar o teto sem otimização de verdade, declarado no doc.

### Ferramentas do agente
- Hook PreToolUse determinístico (`.claude/hooks/`): bloqueia escrita
  em `.env*` e `.github/workflows/`, `git push` e leitura de `.env`
  via shell; testado com 9 entradas simuladas.
- Auditoria das 33 skills instaladas na máquina: nenhuma pede
  credencial; rede só onde é a função (registros públicos no auditor
  de supply chain, rulesets opcionais no semgrep).

## [8.28.0] — 2026-12-29

Onda 5 do sprint: **pronto para entrevista**. Guia de apresentação em
`docs/entrevista.md` (mudanças desde a 8.11, apresentação de 2 minutos,
tour guiado da demo, perguntas prováveis e o que não falar), seed da
demo conferido e corrigido, versões alinhadas. 906 testes unitários +
206 E2E + 223 verificações de banco; sem SQL novo (a v23 segue
aguardando execução no painel do Supabase).

### Revisão como entrevistador sênior (antes do placar)
- O Claude Code Pro revisou o guia contra o código e achou: roteiro
  dizendo "SLA só em horário comercial" (o padrão é 24×7; horário
  comercial com feriados é opção, primeira resposta sempre comercial),
  "exportação PDF" que é impressão do navegador, números velhos no
  README (897/197/841/179/202 em lugares diferentes) e vocabulário de
  fluxo interno que não é fala de entrevista. Corrigidos, e entraram
  as perguntas que faltavam: mostrar uma policy de RLS, chave
  `service_role`, por que Supabase sem backend próprio, triagem de
  suporte de verdade (Outlook pedindo senha), decisão da IA pega
  errada e por que a v23 ainda não rodou.

### Seed coerente de verdade
- Carlos Mendes era Administrativo num chamado e Comercial em outro;
  ativos da Renata Alves e do Lucas Ferreira diziam "Comercial"
  enquanto os chamados deles são Financeiro e Marketing. Corrigido nos
  dados de exemplo, com testes novos: um departamento por pessoa,
  técnico sempre da equipe e ativo vinculado no mesmo departamento do
  dono.

### Versões alinhadas
- `VERSAO_APP` parada na 8.20.0 fazia o backup carimbar versão velha;
  `package-lock.json` estava na 8.18.0. Alinhados à 8.28.0, com teste
  amarrando `VERSAO_APP` ao `package.json` para não envelhecer de novo.

## [8.27.0] — 2026-12-28

Onda 4 do sprint: **widget com rota própria no Docker** e um **furo de
clickjacking fechado** que a lente de segurança do Claude Code Pro achou
no desenho. 903 testes unitários + 206 E2E; sem SQL novo (a v23 segue aguardando o
painel). Recheck da matriz de 165 capacidades: os diferenciais sem custo
já entraram nas ondas anteriores; o que resta é custo ou passo do dono
(regras no servidor, CI, SSO, domínio de e-mail) — nada inventado para
encher a onda.

### O furo (antes do placar)
- Embutir `/#/widget` passava na trava anti-frame do app (exceção de
  hash) e trocar o hash para `#/` abria o **app inteiro dentro do
  iframe**, sem recarregar — a trava rodava uma vez só. No GitHub Pages
  (sem cabeçalhos) ficava aberto; no Docker o DENY barrava. Agora app
  embutido bloqueia sempre, sem exceção de hash; `#/widget` continua só
  para acesso direto.

### Widget em rota própria
- `widget.html`: entrada separada (`src/widget.tsx`) que só renderiza o
  chat público — sem roteador (hash não abre o app), sem login e sem
  cliente Supabase (hash com token não planta sessão), sem registrar
  service worker no iframe de outro site.
- `widget.js` embute `widget.html`. No Docker, o nginx libera iframe
  **só** nela: sem `X-Frame-Options`, CSP com `frame-ancestors *` e
  `connect-src 'self'` (o widget é local, nada sai dele), demais
  cabeçalhos repetidos e `try_files =404` — se faltar no build, 404,
  nunca o app inteiro liberado. Todo o resto continua `DENY`/`'none'`.
- Texto honesto no uso embutido: o navegador separa o armazenamento do
  iframe, então a conversa **não** aparece para o técnico "no mesmo
  navegador" — a tela diz isso em vez de prometer o contrário.
- Service worker offline devolve cada página a si mesma (widget volta
  widget, do cache do shell); antes, navegação offline caía no
  `index.html` — o app no lugar do widget dentro do iframe.
- Orçamento de bundle passou a somar entrada + modulepreloads do
  `index.html` (a segunda entrada divide o JS inicial em dois
  arquivos); teto ajustado só pela divisão, com o porquê no arquivo.

### Limites declarados
- Sem Docker nesta máquina: os cabeçalhos foram provados por teste
  sobre o `docker/nginx.conf` e E2E com página hospedeira de outra
  origem contra o build servido localmente — **não** contra o nginx da
  imagem ao vivo. Quem subir a imagem confere com
  `curl -I localhost:8080/widget.html` (sem `X-Frame-Options`) e
  `curl -I localhost:8080/` (com `DENY`).

## [8.26.2] — 2026-12-28

Segunda rodada do mesmo print: depois da 8.26.1, abrir chamado na conta
real continuou falhando — agora com o toast genérico "Não foi possível
criar o chamado. Tente de novo; se continuar, avise a TI." (sem a
mensagem de conexão nova, ou seja: não era rede). Causa provada
reproduzindo a cadeia SQL inteira (até a v22) em Postgres local com o
perfil real do dono (técnico/admin, sem empresa) e o payload exato do
cliente: o app mandava `empresa_id='emp-vetor'` — empresa fictícia da
demo, fallback de `empresaDoSolicitante` — e a tabela `empresas` real
está vazia, então o insert morria na FK `chamados_empresa_id_fkey`
(23503). O trigger de blindagem só reescreve `empresa_id` para
não-técnico, por isso solicitante criava e técnico/admin não. O erro
genérico escondia a causa. 897 testes unitários + 223 verificações de
banco; sem SQL novo (a v23 segue aguardando o painel, sem relação).

### Empresa fictícia da demo não vai ao banco real
- `empresaReal` no repositório Supabase: `empresa_id` só é enviado se o
  id existir na tabela `empresas` (leitura cacheada de 60 s, mesmo
  critério do `empresaValida` da sincronização v16). Id da demo ou
  leitura impossível vira `null` — chamado sem empresa é válido, com
  empresa inventada não grava nada. Vale para criar, converter
  (RPC) e atualizar chamado.
- Erro do servidor nomeia a causa: FK (23503) vira "referência que não
  existe no servidor (empresa ou registro vinculado)" e check (23514)
  vira "algum valor está fora do permitido pelo servidor" — nunca mais
  o genérico escondendo defeito de dado.
- Regressão coberta: 3 unitários novos (fictícia vira null e cria,
  empresa real é mantida, 23503 nomeia a causa) e 2 verificações no
  harness do banco (técnico com empresa fictícia viola a FK; sem
  empresa abre).

## [8.26.1] — 2026-12-28

Correção urgente a partir de print do dono na conta real (iPhone, logo
depois da 8.26.0): anexar arquivo mostrou **"Load failed"** cru e abrir
o chamado falhou com erro genérico. Investigação: o servidor estava
saudável e o caminho comum de criação não mudou na 8.25/8.26 — as duas
requisições (upload do anexo e insert do chamado) morreram na rede
entre o aparelho e o Supabase, e o código não tratava essa rejeição:
sem nova tentativa e com o TypeError cru do Safari indo à tela.
894 testes unitários + 202 E2E; sem SQL novo (a v23 segue aguardando o
painel e não tem relação com esta falha).

### Rede que cai no meio não derruba o chamado
- `comTimeout` traduz a rejeição de rede na origem ("Load failed" /
  "Failed to fetch" → "…: sem conexão com o servidor agora. Confira a
  internet e tente de novo.") e marca `ErroDeRede` (`lib/erros.ts`).
- Operação idempotente repete **uma vez sozinha** após ~1,2 s: insert
  do chamado (mesmo id reservado; se a primeira gravou e a resposta se
  perdeu, a segunda bate na PK e conta como criada, sem duplicar) e
  upload do anexo (nome novo por tentativa). Erro de negócio/permissão
  não repete.
- Assinar a URL do anexo depois do upload vira tolerante: se a rede
  falhar ali, o arquivo já subiu e a listagem assina depois — não
  perde o anexo por causa da prévia.
- Imagem anexada não passa mais por `fetch(dataUrl)` (mais uma
  requisição que podia rejeitar no Safari): decodifica local com o
  `dataUrlParaBlob` que o perfil já usava.
- Pontos de tela que exibiam `err.message` cru (seletor de anexos,
  colar print, toast de erro) passam por `mensagemAmigavel`.
- Resumo da triagem coerente com os campos: com Prioridade escolhida
  à mão (Crítica no print), o explicador não diz mais "prioridade
  média" — só cita o que ainda é sugestão, com o valor do campo.

## [8.26.0] — 2026-12-28

Tela **Novo chamado** refeita no celular a pedido do dono, com print do
iPhone dele (tema escuro): linhas azuis grossas cercando o campo, barra
inferior subindo com o teclado, título repetido e impacto empilhado.
887 testes unitários + 201 E2E; sem SQL novo (banco segue 221
verificações da v8.25.0, não rerodadas nesta versão de tela).

### Novo chamado (solicitante e técnico, mesma tela)
- No celular o título não duplica mais: a barra superior já diz "Novo
  chamado" e o `h1` fica só para leitor de tela. No desktop o título
  continua visível.
- Impacto ("Isso está parando quem?") vira três opções iguais numa
  linha só — Só eu · Minha equipe · Empresa toda — com fundo e check na
  escolhida, alvo de 48px e setas do teclado movendo a seleção. O
  texto gravado na descrição segue o rótulo longo de antes. Correção
  junto: a seleção usava `--acento`, variável inexistente, e no tema
  escuro ficava com o azul do tema claro e só uma borda fina.
- Placeholders curtos que cabem no iPhone ("Ex.: Outlook pede senha
  toda hora"; "Conte o que acontece e desde quando.") e a orientação
  de erro/tentativas vira dica fixa abaixo da descrição, que não some
  ao digitar.
- Catálogo vira linha discreta ("Acesso, equipamento ou senha? Ver
  catálogo de serviços"), com alvo de toque de 44px.
- Botão "Abrir chamado" alcançável sem rolar até o fim: barra de ações
  grudada acima da navegação inferior no celular. A dica de Ctrl+Enter
  some no toque.

### Foco e teclado (app inteiro)
- Foco de campo suave: só o campo ganha borda de destaque e anel leve;
  sem outline grosso e sem contorno ao redor do rótulo/grupo, nos dois
  temas e também na navegação por teclado.
- Com o teclado aberto (campo de texto focado no celular), a barra
  inferior some em vez de flutuar no meio da tela sobre o formulário;
  volta ao sair do campo. A barra de ações desgruda enquanto digita.

## [8.25.0] — 2026-12-28

Onda 3 do sprint: **chamado convertido nasce de quem pediu** e a
**matriz de permissões passa a valer também no servidor — para apertar,
nunca para afrouxar**. 887 testes unitários + 197 E2E + 221 verificações
de banco. SQL novo versionado (`supabase/v23-conversao-e-matriz.sql`),
**ainda não executado no projeto publicado**: até o dono rodar no
painel, o app converte do jeito antigo e avisa, sem fingir vínculo.

### Conversão vinculada (v23)
- Nova RPC `criar_chamado_convertido`: exige o piso fixo de cargo
  (e-mail: admin/sênior/técnico; chat: + atendente) **e** a permissão na
  matriz editável. No e-mail, procura quem pediu em conta ativa com
  e-mail confirmado e o chamado nasce no nome dela (empresa e
  departamento do perfil dela; ela acompanha pelo portal). No chat, o
  dono é a conta autenticada da conversa (`visitante_id`), nunca o
  e-mail digitado nela. Sem conta, nasce no nome de quem converteu e a
  tela continua avisando. Idempotente pelo id reservado; recusa da RPC
  não cai para o insert comum (furaria a permissão retirada).
- A tela diz o resultado real: "ficou no nome de X, que acompanha pelo
  portal" ou o aviso de não vinculado. E-mail do próprio técnico não
  gera aviso errado.

### Matriz honesta no servidor (v23, ADR 0006)
- `tenho_permissao()` + policies **restritivas** amarram a escrita de
  caixa de e-mail, status, CMDB, campo, governança do assistente,
  retenção, importação, contratos, automação, catálogo, integrações,
  equipes e da própria matriz: retirar permissão na tela agora fecha
  também pela API. Conceder além do piso fixo continua não liberando —
  a tela já travava essas caixas e continua dizendo isso.
- Matriz padrão semeada só onde não há linha (edição do admin nunca é
  sobrescrita). Leitura e tabelas com dono próprio ficam fora, de
  propósito e documentado no ADR.
- Revisão independente do Claude Code Pro sobre o SQL e o cliente
  achou e a mesma onda corrigiu: e-mail não confirmado recebendo
  chamado, e-mail falso no chat injetando chamado em terceiro, regex de
  "RPC ausente" largo demais e corrida de idempotência com erro cru.

### Limites declarados
- A v23 não foi executada no banco real nem testada na conta real/iPhone
  nesta onda — a prova é o harness em Postgres local (cadeia inteira,
  duas passadas, matriz negativa) e os testes do cliente com Supabase
  falso. Quem gerencia a caixa descobre ao converter se o remetente tem
  conta (necessário para vincular; cada conversão é um chamado
  auditado). Abrir chamado no próprio nome pela API continua direito de
  qualquer técnico.

## [8.24.0] — 2026-12-27

Onda 2 do sprint, antecipada pelo Jota ("pode passar já pra próxima
onda"): **cada configuração em uma casa só** e o resto da linguagem
simples de quem pede ajuda. 881 testes unitários + 197 E2E + 202
verificações de banco. Sem SQL novo e sem mexer na conta real.

### Uma casa para cada coisa
- **Relatório × Relatórios**: a folha "Relatório do período" e o CSV do
  Hoje saíram; o Hoje leva a **Relatórios personalizados**, casa única
  de CSV e impressão/PDF. O único conteúdo que só a folha tinha virou
  bloco novo **"SLA vencidos (lista)"** (cada vencido agora, do mais
  atrasado ao menos), já na visão "Gestão mensal" e aceito na
  validação de backup. **Qualidade e voz do cliente** saiu debaixo da
  folha imprimível e aparece no topo de Relatórios.
- **Tema e instalar** saíram do menu da conta: tema mora em **Meu
  perfil → Aparência**, instalar em **Aplicativo** (passos do iPhone
  num lugar só). O menu da conta virou só conta. **Chat com a TI**
  saiu da conta e mora só na aba da **Ajuda**; equipamentos ganharam
  a seção "Meu atendimento" na folha Mais do celular.
- **Configuração escondida ganhou casa** em **Configurações** (hub no
  plural): **Campos do chamado** (saiu do Expediente), **Retenção de
  dados** (saiu de Meus dados) e **Assistente local** (saiu de
  Empresas), cada uma com a sua permissão conferida também no salvar;
  nas telas de origem ficou só o link, para quem tem permissão.
  **Macros** e **Importar por CSV** saíram de Gestão para
  Configurações.
- **Expediente com um rascunho e um Salvar só**: horário/feriados, SLA
  por empresa, aguardando solicitante e meta interna gravam juntos —
  nenhum salvar sobrescreve o outro com cópia velha, e o Expediente
  preserva os campos do chamado atuais ao gravar. Metas viraram
  "Metas padrão de SLA (fixas)", com a regra da meta mais exigente
  dita na tela.
- **Navegação sem lista mantida à mão**: ferramentas do técnico e
  extras do solicitante derivam dos hubs/conta; toda tela tem nome e
  descrição numa fonte só. A Página de status interna ganhou link
  próprio (`#/pagina-status`) e `#/status` é só a página pública.
  Link direto para tela sem permissão avisa em vez de sumir em
  silêncio. A **busca rápida acha configuração** pelo nome e por
  sinônimo (retenção/LGPD, MFA, tema, instalar, widget…), respeitando
  o cargo.

### Linguagem simples restante
- **Histórico do solicitante**: evento interno da equipe não aparece
  mais (antes vazava até "SLA" na pausa do prazo); o que aparece fala
  em primeira pessoa ("Você abriu este pedido", "A equipe registrou
  este pedido para você"). Detalhe sem repetir número/situação,
  formulário virou "O que você preencheu", conversa é "mensagem"
  (não "comentário"), autor é "Você"/"Equipe de suporte", concluir é
  "concluir" e a avaliação extra fala em facilidade.
- **Notificações** do solicitante sem SLA/status/comentário:
  "passaram do prazo combinado", "mensagens novas", "mudaram de
  situação". Erro de bastidor (SQL/servidor) vira frase simples só
  para o solicitante — o técnico continua vendo o detalhe que orienta
  o conserto. Selo de sincronização, Perfil, Segurança, Aplicativo e
  Meus dados na mesma língua.
- Lente do Claude Code Pro do dono sobre o diff: achados reais
  corrigidos na mesma onda (erro técnico escondido, Expediente
  gravando por cima de campo novo, sucesso+erro juntos ao salvar sem
  permissão, botão de histórico sem item visível, autoria trocada na
  conversa). Bundle dentro do orçamento sem subir teto: tradução do
  histórico e sinônimos da busca saíram do pacote inicial.
- Limites declarados: conferência visual em captura desktop/mobile,
  claro/escuro, técnico/solicitante (demo local); conta real e iPhone
  do dono não foram exercitados nesta onda.

## [8.23.0] — 2026-12-27

Onda 1 do sprint autorizado pelo Jota: **anexos PDF e log ligados no
cliente**, fechando a pendência cuja parte de servidor já estava pronta
(`supabase/v22-anexos-pdf-log.sql` executada em 27/12/2026 — bucket
privado `anexos` aceitando `application/pdf` e `text/plain` além de
imagem, teto de 5 MB). Até aqui o cliente recusava PDF/log com mensagem
honesta; agora aceita de verdade, sem simulação. 878 testes unitários
+ 193 E2E + 202 verificações de banco.

### Imagem, PDF ou log, até 5 MB cada
- **Validação de conteúdo, não de rótulo**: imagem como antes (magic
  bytes + reencode JPEG sem EXIF); PDF exige assinatura `%PDF-` e
  `%%EOF`; log/texto (`.log`/`.txt`) exige conteúdo texto — sem
  NUL/binário, sem HTML disfarçado (inclusive com BOM UTF-8), aceitando
  UTF-16 com BOM do PowerShell. SVG e executável continuam fora; MIME
  declarado sozinho não basta em nenhum caminho.
- **Conta real**: upload ao bucket privado com `contentType` nosso
  (`application/pdf`/`text/plain`), nome seguro com a extensão certa e
  URL assinada temporária, como a imagem. O banco guarda só
  nome+caminho: o tipo é derivado da extensão ao ler (anexo antigo sem
  tipo continua imagem) e o tamanho aparece quando se sabe (logo após
  o envio), sem número inventado.
- **Demonstração**: PDF/log ficam neste navegador com teto honesto de
  1 MB por arquivo, dito na recusa junto do teto da conta real; o
  espaço que sobra é conferido na hora de anexar (contando os anexos
  ainda não salvos), não só no "Abrir chamado".
- **Tela**: seletor "Imagem, PDF ou log, até 5 MB cada" no novo
  chamado, no catálogo e no comentário (Ctrl+V de print continua);
  PDF/log aparecem como cartão de arquivo com nome, tipo/tamanho e
  ação Baixar (demo) ou Abrir em nova aba (conta real) — nunca imagem
  quebrada; imagem continua ampliando. Nome do download sempre com a
  extensão do tipo. Claro/escuro, celular/desktop conferidos em
  captura.
- **URL segura por tipo**: `data:` só base64 do tipo aceito
  (`text/html`/SVG nunca abrem); https só do host do projeto, caminho
  do bucket `anexos` e extensão combinando com o tipo exibido.
- Lente independente do Claude Code Pro do dono sobre o diff
  (segurança/visual): achados reais corrigidos na mesma onda — quota
  da demo conferida na hora, nome de download seguro, BOM/HTML
  disfarçado, ícone da ação Abrir e largura do cartão no celular.
  Resíduo documentado no `SECURITY.md`: a conferência de conteúdo é do
  cliente; no servidor valem MIME da lista fechada, teto, pasta do
  dono e URL assinada em outra origem.
- Limite declarado: PDF/log da conta real não foram exercitados contra
  o Storage real logado nesta onda (sem mexer em conta real); o caminho
  é o mesmo da imagem já provada, com tipo/tamanho derivados e
  testados localmente. Bundle dentro do orçamento (teto do CSS
  +200 B gzip pelo cartão de arquivo, registrado na ferramenta).

## [8.22.1] — 2026-12-27

Refino do aparelho da apresentação, a pedido do Jota depois de ver a
8.22.0 no iPhone dele ("gostei bastante do celular 3D; só tenho um
problema: os ícones do celular, tipo bateria e câmera, estão muito
um por cima do outro, meio estranho; foque nesse celular, melhore
ele um pouquinho mais"). 852 testes unitários + 190 E2E + 202
verificações de banco.

### Barra de status sem sobreposição e aparelho mais fiel
- **Causa raiz**: a regra `.cena3d-tela svg` (largura/altura 100%)
  vencia a do SVG da barra de status e esticava sinal/wifi/bateria
  por baixo da Dynamic Island. Agora só o SVG direto da tela ocupa
  100% (`.cena3d-tela > svg`) e os ícones têm tamanho próprio, cada
  um com respiro, em uma linha só com a hora e a ilha.
- **Aparelho**: celular um pouco maior, ilha menor com lente mais
  discreta, botões laterais mais finos e nas alturas do iPhone,
  reflexo de vidro mais leve, home indicator mais fino e selo do
  passo sem cobrir a barra de abas. Rótulos das abas espaçados por
  igual (antes "Início"/"Mais" encostavam nas curvas e os rótulos se
  emendavam), com o rótulo da aba ativa em azul.
- Conferido em zoom antes/depois, claro/escuro, celular/desktop,
  nos três slides e nos ângulos extremos do arrasto, com lente
  visual do Claude Code Pro do dono. Interação, fluxo e
  acessibilidade intactos; bundle dentro do orçamento.

## [8.22.0] — 2026-12-27

Experimento pedido pelo Jota sobre a cena da 8.21 ("chegou bem bom,
mas melhor um pouco a aparência desse celular para ele ficar com o
layout do iPhone; tenta fazer em 3D, meio de lado, diagonal, meio que
se mexendo; ou interativo também, que a pessoa mesmo possa mexer com
a mão ou com o mouse — só para ver se fica legal, senão nós
voltamos"): o celular virou um iPhone de verdade, diagonal e
arrastável. Ficou legal e ficou. 852 testes unitários + 190 E2E +
202 verificações de banco.

### iPhone diagonal e arrastável nos três slides
- **Layout de iPhone**: moldura fina de titânio na proporção do
  aparelho, Dynamic Island com lente da câmera, botões laterais
  (ação e volume à esquerda, ligar à direita), barra de status 9:41
  com sinal/wifi/bateria e home indicator abaixo da barra de abas
  real do solicitante. Pose meio de lado/diagonal
  (`rotateZ(-6deg) rotateY(-24deg) rotateX(7deg)`), janela do site
  atrás e selo do passo em profundidade, como na 8.21.
- **Interativo**: arrastar com o dedo ou o mouse gira a cena com
  inércia e ela volta sozinha para a pose com mola que passa um
  pouco do ponto e assenta (física pura em `src/lib/cena3d.ts`,
  5 testes unitários; E2E de arrasto com mouse e com toque). O
  arrasto horizontal não briga com a rolagem vertical da página
  (`touch-action: pan-y` — swipe vertical continua rolando), clique
  direito não prende a cena, parar antes de soltar não arremessa
  (sem inércia fantasma) e a dica "Arraste para girar" some depois
  do primeiro arrasto. Tudo parado com `prefers-reduced-motion`,
  inclusive dica e cursor; arte decorativa (`aria-hidden`), fluxo
  da 8.19 intacto, axe nos slides.
- **Performance e orçamento**: 60 fps medidos arrastando com CPU 4×
  mais lenta (mediana e p95 de 16,7 ms por quadro); JS
  211,1/214,0 kB gzip; teto do CSS subiu 100 B gzip com
  justificativa em `tools/orcamento-bundle.mjs`, depois de enxugar
  a cena de +133 B para +31 B sobre o teto anterior.
- Lente visual do Claude Code do Jota comparou antes/depois e os
  achados foram corrigidos: Dynamic Island cobrindo sinal/wifi,
  abas "Início"/"Mais" cortadas pelo canto, selo sobre o aparelho,
  dica prometendo arrasto com movimento reduzido, arremesso
  fantasma ao parar antes de soltar e clique direito prendendo o
  arrasto.

## [8.21.0] — 2026-12-27

Apresentação de boas-vindas em 3D, a pedido do Jota ("melhorou muito,
mas dá pra fazer algo mais bonito ainda — criar alguma coisa 3D, um
celular flutuando perto do site"): os três slides ganharam uma cena
em perspectiva desenhada no código — janela do site atrás, celular
flutuando inclinado na frente mostrando a tela real de cada passo e
selo em profundidade maior. 847 testes unitários + 187 E2E + 202
verificações de banco.

### Cena 3D dos três slides
- **Celular flutuando ao lado do site**: CSS 3D + SVG nos tokens do
  tema, sem biblioteca nem imagem externa. A tela do celular é a
  miniatura fiel do passo (novo chamado com foto anexada; andamento
  com conversa e "Como foi o atendimento?"; central de ajuda com
  busca e guias), com notch, reflexo de vidro e a barra inferior real
  do solicitante (Início, Serviços, Novo, Ajuda, Mais). Atrás, a
  janela do site com a fila que a equipe vê; na frente, o selo do
  passo (Recebido, cinco estrelas, 45 guias) em profundidade maior.
- **Movimento leve e barato**: flutuar anima só `translate`/`scale`/
  `opacity` (compositor) — medido a 60 fps com CPU 4× mais lenta em
  viewport de celular. Inclinação suave seguindo o mouse (só mouse,
  sem brigar com o toque) e tudo parado com
  `prefers-reduced-motion`. Arte decorativa (`aria-hidden`), fluxo da
  8.19 intacto, axe nos slides.
- **Orçamento**: JS 210,0/214,0 kB gzip; teto do CSS subiu 300 B
  gzip com justificativa registrada em `tools/orcamento-bundle.mjs`
  (a cena é CSS puro; antes do ajuste ela foi enxugada de +958 B
  para +557 B sobre a 8.20).
- Lente visual do Claude Code do Jota comparou antes/depois e os
  achados foram corrigidos: selo cobrindo a barra de abas, estrelas
  duplicadas no slide 2, halo azul forte demais no escuro e sombra
  invadindo a borda do cartão. A mesma lente pegou um replace global
  acidental que tinha tirado `white-space: nowrap` de outras telas —
  revertido antes do commit, diff conferido só na região da cena.

## [8.20.0] — 2026-12-27

Apresentação de boas-vindas mais bonita, a pedido do Jota ("faz uma
apresentação mais bonita com desenhos, imagens, demonstração"): cada
slide trocou o ícone solto por uma cena desenhada em SVG no próprio
código — miniatura fiel da tela real daquele passo. 847 testes
unitários + 185 E2E + 202 verificações de banco.

### Arte dos três slides
- **Passo 1**: o formulário de novo chamado desenhado (emblema,
  campo de descrição, foto do erro anexada, botão **Abrir chamado**)
  com selo flutuante **Recebido**.
- **Passo 2**: a linha de andamento real (Aguardando → Sendo
  atendido → Resolvido), a conversa dentro do chamado e o selo de
  avaliação com cinco estrelas.
- **Passo 3**: a central de ajuda desenhada (busca com o placeholder
  real "Ex.: impressora offline", guias de senha/impressora/rede) com
  selo **45 guias** — o número verdadeiro.
- **Sem imagem externa nem cara de banco de imagem**: SVG nos tokens
  do tema (claro e escuro acompanham), identidade headset + azul,
  movimento leve que para sozinho e respeita `prefers-reduced-motion`,
  arte decorativa (`aria-hidden`) — o texto continua sendo a
  explicação. Lente visual do Claude Code do Jota revisou e os
  achados de fidelidade foram corrigidos (rótulos reais de status,
  nada de check que a central não tem, um enfeite flutuante por
  slide, separador dos links sem ficar solto no celular).
- Fluxo da 8.19 intacto: só primeira visita, pular, já tenho conta,
  demonstração expandida, foco no título, axe nos slides.

## [8.19.0] — 2026-12-27

Apresentação de boas-vindas pedida pelo Jota: três slides passo a passo
antes da tela de cadastro, só para quem chega novo. 847 testes
unitários + 185 E2E + 202 verificações de banco.

### Três slides antes do cadastro
- **Uma ideia por slide, em linguagem de quem pede ajuda**: 1) "Deu
  problema? Abra um chamado em segundos" (contar o que aconteceu,
  colar foto do erro, pedido na fila sem ligar); 2) "Acompanhe até
  resolver" (andamento em linguagem simples, conversa dentro do
  chamado, avaliação no fim); 3) "Muita coisa você resolve sozinho"
  (central de ajuda com 45 guias, sem login). Só descreve o que o
  sistema faz de verdade; identidade headset + azul, mesmo cartão do
  login, claro/escuro, celular e computador.
- **Ninguém fica preso**: concluir leva ao cadastro; **Pular
  apresentação** e **Já tenho conta — entrar** levam ao login; **Só
  quero conhecer a demonstração** cai no login com a demo já expandida;
  link da central de ajuda continua visível. Pontos tocáveis (44×44),
  Voltar, foco acompanha o título do slide novo.
- **Só na primeira visita**: quem já viu, quem já tem conta ou sessão
  guardada, quem volta depois de usar (a marca é gravada ao entrar,
  mesmo vindo de link de e-mail) e quem chega por rota profunda
  (`#/ajuda`, `#/status`, `#/widget`) ou retorno de e-mail não vê os
  slides. A decisão é pura e testada (`src/lib/apresentacao.ts`); a
  marca "já viu" fica neste navegador e sobrevive à limpeza de dados
  da demonstração. Build sem Supabase não promete cadastro: o último
  slide oferece a demonstração.
- Revisão independente do Claude Code Pro achou e corrigiu: sair
  depois de concluir os slides voltava para "Criar conta" (agora volta
  para o login normal, com E2E provando) e helper de E2E que podia
  passar sem provar.

## [8.18.1] — 2026-12-27

Correção de defeito achado pelo Jota testando no iPhone: na tela de
login, tocar em entrar com conta corporativa (Google/Microsoft) jogava
a pessoa numa página crua do Supabase com o JSON
`{"code":400,...,"msg":"Unsupported provider: provider is not enabled"}`,
porque os provedores SSO não estão habilitados no projeto — e o
redirect do OAuth acontece no navegador, então nenhum erro voltava
para o app traduzir. 841 testes unitários + 179 E2E + 202
verificações de banco.

### Login corporativo (SSO) honesto
- **Botão só com provedor habilitado de verdade**: a tela de login
  pergunta ao Supabase Auth (`GET /auth/v1/settings`, campo
  `external`, sem custo) quais provedores estão ligados e só mostra o
  botão desses. Falha fechado: offline, timeout ou resposta estranha
  = nenhum botão corporativo, login por e-mail e senha intacto.
- **Revalidação no clique**: antes de redirecionar, o app confere de
  novo; provedor desligado entre abrir a tela e clicar vira
  explicação dentro do app (e o botão sai da tela), nunca o JSON cru.
  Rede instável não é tratada como "provedor desligado" — a mensagem
  diz que não deu para confirmar.
- **Habilitar continua no painel** (credenciais OAuth do Google
  Cloud Console / Microsoft Entra ID em *Authentication → Providers*,
  passo a passo no README). Ao habilitar, o botão aparece sozinho,
  sem novo deploy. Nada de login corporativo simulado.
- Marketplace atualizado: os cartões de SSO dizem que o botão só
  aparece com o provedor ligado — hoje não aparece.

## [8.18.0] — 2026-12-27

Onda 3 (final) da maratona de revisão: detalhes que faltavam, testes duros
e documentação defensável. 835 testes unitários + 175 E2E + 202
verificações de banco. SQL novo: `supabase/v22-anexos-pdf-log.sql`
(pendente de aplicar no projeto real; sem ela PDF/log seguem recusados
com mensagem honesta). Correção de registro: a v20 **foi** executada no
banco real em 26/12/2026 (23h28, com templates de convite/reautenticação
reaplicados) — README/backend diziam pendente; v21 segue pendente.
*Correção de registro (27/12/2026, depois desta release): v21 e v22
foram executadas no banco real em 27/12/2026 — a cadeia SQL está
completa até a v22.*

### Busca e fila
- **Busca global completa**: descrição, comentários, pessoas, tags e
  código sem hífen (`ch1048`), palavras em qualquer ordem; nota interna
  só entra para o técnico (para o solicitante nem a existência vaza).
  "Ver os N chamados na fila" aplica o termo na fila; recentes por
  pessoa (escopo+pessoa) quando a busca abre vazia.
- **Filtro por equipe** na lista principal (gaveta de filtros); carga por
  equipe rotulada "Ativos" com "Aguardando solicitante" separado; aba
  Fila das equipes ordenada por SLA com "Mostrar mais".
- Trocar a categoria movendo o chamado de fila agora fica no histórico
  e no aviso (antes mudava em silêncio).

### Detalhe do técnico e ITIL
- **Resolver direto de "Aberto"** (passa por Em atendimento por dentro) e
  **"Resolver e abrir o próximo"** seguindo a ordem da fila.
- **Ctrl/⌘+Enter** envia comentário, nota interna, solução e novo
  chamado; **colar print com Ctrl+V** no comentário e no novo chamado.
- Título da aba com `CH-1048 · título`; responsável fora da lista aparece
  como "nome (fora da lista atual)", não como "Não atribuído".
- **Problema visível e vinculável pelo detalhe** (vincular existente ou
  criar a partir do chamado); fechar o problema avisa os solicitantes
  em comentário público com a solução e reflete também em chamado
  aguardando solicitante.

### Macros
- Ação **transferir para equipe** de verdade: a macro padrão "Escalar
  para nível 2" agora transfere para Infraestrutura (antes só subia a
  prioridade); transferência é a última etapa, depois do comentário e
  da gravação, com falha própria avisada.
- **Busca no menu de macros** e **macro pessoal** ("só para mim"), com
  `compartilhada=false` + dono no banco (a RLS já escondia; o sync agora
  honra) e sem apagar a pessoal de outro ao salvar.

### Solicitante
- **"O problema foi resolvido?"** logo abaixo da situação: "Resolveu,
  obrigado" confirma e fecha em 1 toque (com registro); **"Não
  resolveu" visível sem atravessar questionários** — NPS/CES só depois
  da nota principal. Reabrir pede o motivo e confirma (um toque
  acidental não aciona mais a equipe).
- **Aviso de duplicado parecido** ao abrir (sugestão com link para
  acompanhar o existente, nunca bloqueio) e **impacto em linguagem
  simples** (só você / sua equipe / empresa toda), registrado na
  descrição.

### Anexos, sonda e testes
- PDF/log: o bucket da conta real só aceita imagem, então o app **não
  finge aceitar** — a ampliação de mime está na v22 idempotente para
  aplicar no painel; a parte do cliente liga depois dela.
- Sonda do backend separa **sem conexão** de **tabela não existe**:
  abrir a conta real offline não diz mais que o SQL não foi executado.
- Testes onde faltava: `auth.ts` (degraus do perfil, conta inativa,
  erros sem oráculo), executor do outbox ponta a ponta (offline →
  online uma vez só, flush duplicado), escritas do repositório com
  Supabase falso (avaliar via RPC, comentário público do ITIL não
  virando nota interna) e classificação da sonda. Nota baixa em duas
  etapas (CSAT e depois NPS/CES) soma os motivos na mesma tarefa de
  fechamento de loop. Varredura axe mede com movimento reduzido (estado
  final, sem contraste falso no meio da animação de entrada).

### Documentação
- **ADRs** em `docs/adr/` (demo × real, RLS, outbox/mescla, sem backend
  próprio com desenho Edge Function/pg_cron, e-mail transacional).
- README em camadas conferido: números atuais, estado real da cadeia
  SQL (v20 executada; v21/v22 pendentes) e o que exige custo/decisão
  (domínio de e-mail, backup real, CAPTCHA, CI, SSO, automação no
  servidor) declarado sem simulação.

## [8.17.0] — 2026-12-27

Onda 2 da maratona de revisão: performance medida, acessibilidade, e-mail
e banco. 814 testes unitários + 168 E2E (incl. axe) + 199 verificações de
banco. SQL novo: `supabase/v21-performance-rls.sql` (pendente de aplicar
no projeto real; sem ela nada quebra). Templates de e-mail atualizados
(pendentes de reaplicar no painel — ver `supabase/email-templates/README.md`).

### Performance
- **Chunk principal 1.031.531 → 642.563 B crus (~308,6 → 203,9 kB gzip)**:
  Supabase, seed, artigos, motor de sync, sino, painel da fila, e-mail e
  ITIL fora do caminho do login/demo (import dinâmico no uso). Meta de
  referência < 200 kB gzip não alcançada — o resto é App/domínio/validação
  do estado; registrado no README.
- **Orçamento de bundle** executável (`npm run orcamento:bundle`, teto =
  alcançado + ~5%, falha com exit 1). CI segue fora do remoto (escopo
  `workflow`).
- **Render**: linhas da tabela e cartões do kanban com `React.memo`;
  relógio de 60 s fora da raiz (só quem mostra SLA re-renderiza); busca
  com debounce (250 ms na fila, 150 ms na busca global); contagens dos
  filtros rápidos memoizadas (custavam ~2 s/tecla com 3.000 chamados).
  Medido: "Mostrar mais" ~458 → ~90–175 ms; digitar na busca com 3.000
  chamados ~33 ms/tecla (lente: 50–107 ms).
- **Banco (v21)**: 36 índices de FK que faltavam + composto
  `chamados(empresa_id, status, criado_em desc, id desc)`; as 212 policies
  reescritas para `(select auth.uid())`/`(select helper())` via
  `ALTER POLICY` programático idempotente, sem enfraquecer nada (matriz
  negativa papel × operação no harness). Harness local: `count(*)` em
  3.000 chamados 67,5 → 1,7 ms (solicitante), 31,4 → 1,6 ms (técnico).

### Acessibilidade
- Contraste medido e testado: estrela vazia 1,33:1 → ≥ 3:1; "Avalie o
  atendimento" 4,42:1 → ≥ 4,5:1, nos dois temas.
- Alvos de toque citados na lente levados a ≥ 44 px; foco da troca de tela
  vai para o `h1`; nome acessível do sino contém o número visível (2.5.3).
- Padrão único de erro de formulário (GOV.UK + Baymard): resumo focável
  "Há um problema" linkando para o campo, mesma redação do erro inline,
  `aria-invalid`/`aria-describedby`, erro some ao corrigir, digitado
  nunca apagado — login, novo chamado e catálogo.
- **axe-core no Playwright** nas rotas principais e em estado de erro,
  falhando em `serious`/`critical`, com declaração de escopo honesta no
  README (automatizado não é conformidade total).

### E-mail
- Rodapé com contraste 3,85:1 → 5,87:1; pré-header com enchimento;
  botão com VML para Outlook clássico; nome/contexto onde o Supabase
  entrega variável (`{{ .Data.nome }}`, `{{ .Email }}`); "não responda"
  trocado por canal honesto; validade de 24 h do código de reautenticação
  declarada como trade-off do ajuste único. Identidade que falta
  (domínio próprio + SPF/DKIM/DMARC + SMTP) documentada como
  decisão/custo — nada gasto, nenhum e-mail enviado, painel intocado.

### Sincronização visível
- Selo discreto na conta real: pendências de envio, offline e recusadas,
  com "tentar agora"; some quando está tudo enviado e online. A demo
  nunca mostra.
- Outbox não desiste calada: depois das tentativas rápidas, retry
  espaçado (até 1 h) mantendo a operação; cortar a fila no teto de 200
  avisa (toast + selo) e registra as recusadas em vez de descartar.
- Tetos de 500 (técnicos, pessoas por cargo, fotos) viraram paginação de
  verdade — a pessoa 501 não some mais em silêncio.

### Linguagem simples (solicitante)
- Notificações sem jargão ("passou do prazo combinado", "a equipe foi
  avisada para dar prioridade", status simples); histórico do detalhe
  traduzido na exibição (dado gravado intacto); "Base de conhecimento"
  vira "Ajuda" para quem pede, com categoria explicada; catálogo sem
  "Facilities"/"homologado" soltos e prazo dizendo que são horas corridas;
  equipamentos com "número do equipamento"; Meus dados e Aplicativo
  reescritos, bastidor em detalhes recolhidos. Técnico continua vendo o
  termo técnico nas telas dele.

## [8.16.0] — 2026-12-27

Onda 1 da maratona de revisão (lentes solicitante, técnico, backend/e-mail e
Claude Code): correção de defeitos graves de integridade e perda de dado.
803 testes unitários + 163 E2E + 185 verificações de banco. Nenhum SQL novo:
a idempotência e a trava otimista foram resolvidas no cliente.

### Corrigido
- **Texto digitado não se perde**: criar chamado (e avaliar) que falha mantém
  título/descrição/nota na tela com erro inline — só limpa depois do sucesso
  confirmado. Catálogo guarda rascunho do pedido por serviço e pede
  confirmação ao descartar; chat mantém o texto ao trocar de aba, confirma
  antes de encerrar e avisa quando o pedido de chamado é enviado.
- **Rascunho não vaza entre pessoas**: novo chamado, comentário, catálogo e
  chat guardam rascunho por escopo+pessoa; sair apaga os rascunhos e o
  rascunho antigo sem dono é descartado na abertura.
- **Fila na ordem certa**: padrão é SLA restante crescente (vencido primeiro,
  desempate mais antigo), ativos antes de encerrados, no quadro também;
  seletor "Ordenar por" (SLA, mais antigos/novos, prioridade, atualização)
  lembrado por pessoa.
- **Resolver em lote e macro com a mesma regra do individual**: lote para
  resolvido/fechado exige texto de solução único (vira comentário em cada
  chamado) e confirmação com os códigos; sem solução nada muda. Macro e lote
  comentam antes de mudar o status — comentário que falha não resolve nada.
- **"Precisa de você agora" completo**: inclui aguardando solicitante com
  prazo vencido, sem técnico há mais de 4 h e 1ª resposta atrasada, um grupo
  por chamado; estado vazio diz o que foi olhado; "Ver os outros N" abre a
  fila com o recorte aplicado.
- **Conta real sem corte silencioso**: listagem pagina até o teto de 5.000 e,
  se passar, a tela avisa quantos de quantos estão carregados.
- **Trava otimista na edição**: UPDATE só grava na versão em que a edição se
  baseou (`atualizado_em`); conflito vira mensagem clara com ação de
  recarregar, sem perder o digitado, separado de "sem permissão".
- **Retry não duplica**: chamado/comentário com id gerado no cliente e
  reaproveitado na nova tentativa (PK repetida = já gravado); notas de merge,
  histórico e anexos com ids determinísticos; falha depois do ponto de
  não-retorno vira aviso junto do que foi salvo, nunca erro que convide a
  repetir.
- **Solicitante acha os próprios chamados**: busca (sem acento/caixa) + chips
  de situação na Início a partir de 4 chamados; contador de chamados pedindo
  atenção no item Início da barra inferior.
- **Notificações honestas**: abrir o painel não marca tudo como lido (só a
  clicada; "Marcar todas como lidas" é explícito); ação da própria pessoa não
  gera aviso para ela; SLA vencido no topo; não lida não expira em 72 h (até
  30 dias, dito na tela); teto de 30 corta lidas primeiro e o rodapé mostra
  "X de Y".
- **Relatórios pelo fato**: resolvidos/tempo/SLA pela data de resolução,
  satisfação pela data da avaliação, ativos/vencidos como foto de agora
  (vencido de ontem aparece no "Hoje"); resumo com linha "Aguardando
  solicitante" fechando a soma; horas proporcionais aos meses do período;
  tooltip do SLA igual à conta; tempo médio rotulado "inclui espera do
  solicitante".
- **Erro fatal não apaga a conta real**: botão principal "Recarregar" sem
  apagar nada; limpeza secundária apaga só demonstração/preferências e
  preserva outbox, bases de sincronização e espelho da conta, dizendo quantas
  alterações ainda não subiram; falha de chunk de tela mostra "Recarregar" no
  lugar da tela sem derrubar o app.
- **Service worker com versão do build**: o build injeta versão derivada da
  versão do pacote + hash dos arquivos no `sw.js` (antes fixa desde a v7, o
  aviso de nova versão nunca aparecia e o cache só crescia); caches antigos
  são apagados na ativação.

## [8.15.1] — 2026-12-26

Conferência item a item do checklist de segurança de um vídeo enviado pelo
dono (rotas com login, token que expira, limite de login, senha com hash,
dados isolados/IDOR, chaves protegidas, entrada validada, upload limitado,
erros escondidos, limite de gasto em API de IA, backup), com evidência de
código/testes/git e lente independente do Claude Code Pro.

### Corrigido
- **Erro cru da RPC de anonimização ia à tela** (`repositorioSupabase.ts`):
  a mensagem do servidor (constraint/policy/SQL) era interpolada no erro
  mostrado ao técnico. Agora é a mensagem genérica padrão, como no resto
  do repositório. Era a única interpolação de erro cru restante.
- **SECURITY.md defasado**: dizia que a v18 ainda não tinha sido executada
  no projeto publicado; v18 (24/12), v19-perfil e v20-cargo-admin (26/12)
  já foram executadas e verificadas. Cabeçalho atualizado com a conferência
  do checklist e os limites dela (painel do Supabase e plano gratuito sem
  backup automático não são verificáveis pelo repositório).

## [8.15.0] — 2026-12-26

Auditoria de coerência pedida pelo dono ("veja se tem coisas que não fazem
sentido"): três lentes independentes (solicitante, técnico, textos/docs) +
lente extra do Claude Code Pro. 695 testes unitários + 149 E2E + 185
verificações de banco.

### Corrigido
- **Nada finge o que não faz**: skeleton artificial de ~420 ms na primeira
  visita a cada tela removido (skeleton só em carga real); e-mail de saída
  do chamado rotulado simulado nos dois modos; caixa de e-mail não promete
  mais que mensagens "chegam aqui"; marketplace sem selo "Conectada" falso
  (honesto por modo, contador sem inflar); textos "fica neste navegador
  até rodar supabase/vX.sql" defasados trocados pela verdade (cadastros
  sincronizam desde a 8.8; ITIL/plantão declaram que ainda são locais);
  selo "Demo" não aparece mais na conta real; demo não mostra mais a URL
  real do Supabase em Integrações.
- **Cargo de pessoa na conta real** trocava só no nome e não valia: nova
  `supabase/v20-cargo-admin.sql` (RPC restrita a admin ativo, papel+cargo
  juntos, sem trocar o próprio cargo nem rebaixar o último admin) e tela
  mostrando o cargo do servidor. **Pendente de execução no projeto
  publicado** — até lá a troca avisa e não finge. Matriz de permissões:
  envio descartado por limite fixo do servidor agora avisa, e caixas que
  afrouxariam além do banco ficam travadas.
- **Renomear no Meu perfil** fazia os próprios chamados sumirem (filtro por
  nome): agora o id manda, com recarga das listas. Filtros salvos e votos
  da central de ajuda separados por escopo+pessoa (não vazam da demo para
  a conta real). Chamado convertido de e-mail/chat na conta real avisa que
  fica no nome de quem converteu, com remetente como requerente visível.
- **Catálogo** mostra o prazo efetivo (menor entre prioridade e serviço),
  pedido de serviço aceita anexo (Reembolso pedia e não tinha campo) e
  vazio tem ação. "Abrir chamado sobre ele" leva o equipamento. Central de
  ajuda rotula números de exemplo e "Não resolveu" passa o guia tentado
  para o Novo chamado.
- **Início do solicitante**: saudação+convite primeiro, Primeiros passos
  depois e some com chamado aberto, concluídos recolhidos, "Guias
  rápidos" sem promessa de tempo nem categoria em jargão. Novo chamado sem
  "SLA/confiança/tom" para solicitante. Login: divisor "só quer conhecer?".
  Filtro rápido sincroniza a busca; contadores "N ativas"; webhook de
  teste rotulado e desligado não testa; onboarding sem promessa falsa e
  filtrado por cargo; atalho PWA de chat por papel; folha "Mais" com
  descrições; status/widget com ressalva antes da promessa; clique fora
  do filtro de empresa avisa em vez de botão morto; selo do chamado no
  chat vira botão.
- **Documentação verdadeira**: README/DESIGN/backend/sdk-mcp sem instrução
  de executar SQL já executado, números unificados, login do DESIGN
  conforme 8.13, templates sem gatilho marcados, reautenticação só com
  código (sem link que consome no GET), convite sem afirmar papel, widget
  no Docker declarado bloqueado, MCP anunciando a versão atual.
- A v19 foi executada no projeto publicado em 26/12/2026 (registro da
  8.14 dizia pendente).

## [8.14.0] — 2026-12-26

Início do solicitante refeita a pedido do dono (print do celular: espaço
morto, links azuis crus, estado vazio só texto, ação principal escondida
na barra inferior) e tela **Meu perfil** com foto, nome, e-mail, senha e
tema. 675 testes unitários + 149 E2E + 168 verificações de banco
(`npm run test:banco`, cadeia SQL inteira em Postgres local).

### Adicionado
- **Meu perfil** (menu da conta e folha "Mais", os dois papéis, rota
  `#/perfil`): foto de perfil com troca e remoção (PNG/JPG/WebP/GIF até
  8 MB, recorte quadrado 512×512 e conversão para JPEG no navegador, sem
  EXIF), nome de exibição, e-mail somente leitura, troca de senha com a
  sessão logada e confirmação, e tema claro/escuro. A foto aparece na
  saudação, no menu da conta, na folha "Mais", nos comentários e nas
  listas de pessoas; sem foto (ou com erro de carga), iniciais como antes.
- **`supabase/v19-perfil.sql`** (idempotente, por último na cadeia):
  coluna `perfis.avatar_caminho` com constraint de dono, bucket privado
  `avatares` (1 MB, só JPEG), leitura só autenticada via URL assinada,
  escrita só em `<uid>/avatar.jpg` com a conta ativa e edição do próprio
  perfil com grant por coluna (só `nome`/`avatar_caminho`) + policy da
  própria linha — ninguém altera/apaga a foto de outro nem muda o próprio
  papel/cargo. **Pendente de execução no projeto publicado** (roteiro em
  `docs/backend.md`): sem a v19, a tela abre e e-mail/senha/tema
  funcionam; salvar nome/foto avisa o que falta, sem fingir que salvou.
  Na demonstração, foto e nome ficam só neste navegador, rotulados, e
  nenhum teste de perfil chama o Supabase (E2E prova).

### Alterado
- **Início do solicitante**: saudação com avatar e frase de situação,
  convite da ação principal em painel ("Precisa de ajuda?" + **Novo
  chamado** primário, largura total no celular — reverte a decisão da v8
  de não repetir o botão na tela, a pedido do dono), **Meus chamados** em
  painel com linhas tocáveis, estado vazio acolhedor e ajuda como cartões
  tocáveis (ícone da categoria, título, categoria). O mesmo cartão
  substitui os links crus das sugestões do Novo chamado. Serviços, Ajuda,
  Mais e detalhe já tinham busca/linhas com divisória/estado vazio
  próprio e não foram mexidos.

### Corrigido
- **Teste ITIL com relógio de parede**: `bloqueioMudanca` comparava a
  janela com `Date.now()` ignorando o `agora` injetado; a fixture de
  26/12/2026 venceu e o teste quebrou sozinho. Agora usa o relógio
  injetado (a tela continua usando o relógio real).

## [8.13.0] — 2026-12-25

Conta e e-mail sem fricção. Causa do "link expirado toda hora"
confirmada no código: convite e "Send confirmation email" do painel
voltam implícitos (`#access_token=…&type=invite`) e o cliente Supabase
em PKCE recusava esse retorno em silêncio ("Not a valid PKCE flow url",
erro engolido na inicialização) — o primeiro clique consumia o token no
servidor, a sessão era descartada sem mensagem e os cliques seguintes
caíam em `otp_expired`. Login simplificado: conta real primeiro e
sozinha, demonstração recolhida abaixo. 666 testes unitários + 146 E2E
(fluxo de e-mail com Supabase mockado na rede).

### Corrigido
- **Retorno implícito de e-mail aplicado de verdade**: o app captura
  `access_token`/`refresh_token`/`type` conhecido do hash **antes** de
  criar o cliente Supabase, limpa o hash, guarda na aba (recarregar não
  perde o link já consumido) e aplica com `setSession`. Links atuais do
  painel funcionam sem mexer no painel. Se outra conta já estiver
  aberta neste navegador, nada troca em silêncio: tela "Continuar como
  <e-mail>" ou manter a atual.
- **Convite cai em "Criar sua senha"** (convidado nasce sem senha; antes
  não havia tela para ele) e recuperação em "Definir nova senha", com a
  sessão segurada até a senha existir — e MFA continua sendo pedido
  depois, sem pular.
- **Confirmação de cadastro entra direto** com aviso "E-mail
  confirmado"; link mágico e troca de e-mail idem, cada um com seu
  aviso.
- **Link expirado com saídas claras** no topo do login (não mais
  enterrado): reenviar confirmação, criar/recuperar a senha e entrar
  normalmente, e-mail pré-preenchido quando conhecido e o aviso honesto
  de que só o link mais novo vale.
- **Erro de login com saída visível**: "Não confirmou o e-mail ainda?
  Reenviar confirmação" sob o erro — sem distinguir conta não
  confirmada de senha errada (anti-enumeração mantida, reenvio
  genérico).

### Adicionado
- **Rota própria `#/confirmar?token_hash=…&type=…`** e os 5 templates
  com link apontando para ela (`{{ .SiteURL }}#/confirmar?…`, tipos
  `signup`/`invite`/`recovery`/`magiclink`/`email_change`): abrir o
  e-mail só mostra a tela; `verifyOtp` roda no clique do botão, então
  scanner/prefetch não consome o link e ele funciona em qualquer
  navegador. Link cortado e link expirado têm tela própria com saídas.
  Aplicar os templates no painel continua sendo passo manual (roteiro
  em `supabase/email-templates/README.md`).
- **Validade única de 24 horas** no app e nos templates (antes:
  confirmação/convite prometiam 24h, recuperação/link mágico 1h, e o
  painel não estava registrado). Painel deve ficar com *Email OTP
  expiration* = 86400 — registrado no README dos templates e em
  `docs/backend.md`.

### Alterado
- **Tela de login em uma coluna**: conta real no topo (e-mail, senha,
  **Entrar**, links discretos *Esqueci minha senha* · *Criar conta*,
  SSO corporativo discreto só na conta real) e demonstração recolhida
  abaixo do divisor, atrás de **"Só quero conhecer — demonstração sem
  cadastro"**. Mesma ordem no celular. Saíram: abas Entrar/Criar conta,
  formulário "usar meu e-mail na demonstração" e SSO simulado.
  Cadastro, aguardando confirmação e recuperação com mensagens humanas
  e próximo passo óbvio.

## [8.12.0] — 2026-12-25

Emblema único e cor nova: sai o "H" dos e-mails e o headset fino de
biblioteca do app; entra em todo lugar o headset cheio do ícone do
iPhone/PWA, nas cores originais (ladrilho navy, headset branco,
microfone azul `#3b82f6`). A cor principal do site sai do
verde-petróleo e passa a ser o azul do microfone — um tom abaixo no
claro (`#2563eb`, para o texto branco passar no contraste AA; o azul
puro daria 3,68:1) e clareado no escuro (`#60a5fa`), adaptações
declaradas. 650 testes unitários + 131 E2E.

### Alterado
- **`MarcaIcone`** (login, sidebar dos dois papéis, central de ajuda,
  status público, widget, relatório, carregamento): SVG próprio do
  emblema, legível a 30px e no tema escuro (ladrilho `#1d4ed8` e
  microfone clareado, porque o navy some no fundo escuro).
- **Favicon, ícones PWA/maskable, apple-touch e splash iOS**
  regenerados do mesmo desenho (`tools/gerar-emblema.py`, fonte em
  `public/icones/emblema.svg`); splash sai do navy para papel +
  ladrilho, fechando a pendência visual da v8.
- **Templates de e-mail do Supabase** (6): cabeçalho com a imagem do
  emblema (`emblema-email.png` hospedada na demo) no lugar do "H",
  botão/link no azul novo e papel quente no lugar do fundo azulado
  antigo, inclusive modo escuro. Os arquivos
  estão no repo; aplicar no painel continua sendo passo manual
  (ver `supabase/email-templates/README.md`).
- **Widget embutível**: botão flutuante navy e página do chat com o emblema.
- **Cor principal azul** em todo o site (botões, links, foco, seleção,
  barra da navegação): tokens `--primaria*`/`--foco`/`--selecao-bg`
  trocados nos dois temas, contrastes recalculados no DESIGN.md.
- Screenshots principais do README e da instalação PWA refeitos.

## [8.11.0] — 2026-12-24

Onda 4 (final): demo pronta para apresentação/entrevista. Revisão dos
dados de exemplo para uma história coerente e roteiros de apresentação
e estudo atualizados fora do repositório. Sem mudança de comportamento,
banco ou segurança; v17/v18 seguem pendentes de execução no projeto
publicado. 650 testes unitários + 147 verificações de banco + 131 E2E.

### Corrigido
- **Seed incoerente**: CH-1033, o fechado antigo da retenção LGPD
  (criado há 9.600 h), tinha comentários/histórico de ~12 dias; agora as
  datas relativas batem em todos os 20 chamados.
- Fernanda Rocha (solicitante da demo) tinha dois departamentos; agora
  é Financeiro nos dois chamados, um em atendimento (CH-1048) e um
  resolvido aguardando avaliação (CH-1029). A colaboradora que "começa
  amanhã" (CH-1046) não é mais quem já tinha chamados antigos.
- Chamado reaberto (CH-1035) não parece mais abandonado: comentário de
  monitoramento recente.

### Adicionado
- **História completa nos exemplos**: CH-1046 em *Aguardando
  solicitante* com pausa de SLA aberta, nota interna com @menção no
  crítico CH-1045 (invisível ao solicitante) e CH-1044 em risco de SLA
  — todos os status e estados de SLA aparecem na demo.
- `src/lib/seed.test.ts` (6 testes) trava a coerência: 20 chamados,
  todos os status, datas dentro da vida de cada chamado, SLA variado,
  pausa e nota interna.

## [8.10.0] — 2026-12-24

Onda 3: varredura de segurança/qualidade sobre v8.1–v8.9 em 6 lentes
independentes (RLS/cargos, XSS/injeção, vazamento entre empresas/papéis,
outbox/sync, auth/MFA/sessão, qualidade/performance), com escopo/limites
declarados antes dos achados e evidência por sonda. Correções de app
nesta versão; correções de banco em `supabase/v18-auditoria-onda3.sql`,
pendente de execução no projeto publicado (depois da v17). Relatório
completo em `workspace/proactivity/helpdesk-pro-auditoria-2026-12-24/`.
644 testes unitários + 147 verificações de banco + 131 E2E.

### Corrigido
- **Nota interna vazava para o rascunho de resposta** ao solicitante
  (solução do chamado parecido não excluía `interna`) e chamados de
  empresa que desligou o assistente alimentavam parecidos/sugestão.
- **MFA falhava aberto**: erro/timeout na checagem AAL entrava sem
  código e a recuperação de senha pulava o desafio. Agora fail-closed,
  com tela de tentar de novo/sair; recovery entra pela porta normal.
- **Retenção LGPD não anonimizava de verdade** na conta real (update
  comum não alcançava comentários/histórico/anexos e o trigger congelava
  o solicitante). RPC `anonimizar_chamado` na v18 (só admin/sênior, só
  fechado) mascara tudo, expurga a cópia-sombra da auditoria e devolve
  os caminhos dos anexos para o app apagar do Storage; sem a v18, o app
  avisa que nada foi anonimizado. No local, o nome do solicitante sai
  de título/descrição/comentários/histórico/campos.
- **Mascaramento PII** cobre CPF espaçado/com barra, cartão agrupado e
  colado, CNPJ colado e fixo colado com DDD.
- **Merge** não copia mais histórico/anexos/seguidores do duplicado para
  o principal (visível ao solicitante dele).
- **Correlação de chamados** era O(n²) no render (1.000 recentes ≈ 25 s):
  índice invertido, teto de 400 recentes e memo só na tela ITIL.
- **Importação CSV** com tetos (2 MB, 50 colunas, célula de 5.000),
  cabeçalho duplicado como erro e garantia com data real.
- **Conta desativada** não entra mais na interface (RPC `conta_ativa()`,
  tela de bloqueio) e, com a v18, não lê equipe/chamado/conversa/artigos.
- Atribuição/lote não herdam `tecnicoId`; outbox descarta `apagar`
  forjado fora da whitelist; widget com `sandbox`; MCP/SDK expõem
  `interna` e avisam para nunca repassar nota interna; sync de
  aprovações/chat alinhado aos triggers da v18 (decisão só sobe por
  gestão, mensagens antes do estado final, atendente fora da caixa).

### Adicionado
- **`supabase/v18-auditoria-onda3.sql`** (idempotente, transacional):
  aprovação/etapa não nascem decididas e identidade é imutável; chat de
  sistema só com os textos do app e conversa encerrada não recebe;
  leitura por cargo alinhada à matriz padrão (caixa de e-mail fora de
  atendente/auditor etc.); tetos de tags/pausas/seguidores (NOT VALID);
  `mascarar_pii` + `anonimizar_chamado`. Roteiro de execução com
  inventário antes/depois e parada se divergir.
- Regressões: `src/lib/auditoria-onda3.test.ts` (21 testes), seção onda 3
  no harness de banco (122 → 147 verificações, v18 duas vezes) e asserts
  da v18 em `src/lib/sql.test.ts`.

### Notas honestas
- v17 e v18 **não executadas** no banco real: até lá, aprovação forjada,
  chat de sistema forjado, leitura fora da matriz e conta desativada
  lendo continuam valendo lá — o app corrigido não fecha o banco sozinho.
- Não olhado nesta onda: banco real/PostgREST/Realtime/Storage reais,
  painel Auth, aparelho físico, dependências além do óbvio, carga
  multiusuário. Resíduos (técnico sem escopo de empresa, MFA não
  obrigatório, webhook simulado, widget local, clickjacking no Pages,
  matriz editável × policies fixas) seguem no `SECURITY.md`.

## [8.9.0] — 2026-12-24

Onda 2: as 42 constraints que nasceram NOT VALID (v9 §7, v15 §9, v16)
ganham validação segura em `supabase/v17-validar-constraints.sql`,
pendente de execução no projeto publicado. Sem mudança de
comportamento do app (só a versão exibida); demonstração intocada.
618 testes unitários + 122 verificações de banco + 131 E2E.

### Adicionado
- **v17 valida sem forçar**: inventaria `pg_constraint` onde
  `convalidated = false` no schema `public` — sem lista fixa de nomes,
  então cobre também drift de painel — e valida uma a uma, cada uma em
  subtransação própria. Constraint com dado antigo violador continua
  NOT VALID, nomeada no relatório final com a contagem de violadores e
  o erro exato; as demais validam mesmo assim. Não apaga, não altera e
  não corrige dado; idempotente e transacional (reexecutar depois de
  corrigir o dado fecha o que restou, relatório vazio quando não resta
  nada).
- **Prova local no harness** (`npm run test:banco`, 70 → 122
  verificações): inventário NOT VALID da cadeia conferido nome a nome
  (42), dados representativos nos limites que demo/seed/sync geram
  (tetos no valor exato, chamado fechado com ativo/serviço/campos,
  assinatura de 200.000, ids de 100), um violador rejeitado por
  constraint nomeando a constraint (42/42), v17 validando as 42 e
  sendo no-op na segunda vez, e cenário de violador antigo (check +
  FK órfã) isolado sem travar as demais e sem alterar o dado.
- Regressão da v17 em `src/lib/sql.test.ts` (inventário dinâmico, falha
  isolada, nenhum delete/update/drop em tabela pública) e runbook
  atualizado (`docs/backend.md` passo 11, `SECURITY.md`, README).

### Notas honestas
- Nenhuma constraint da cadeia estava errada contra os caminhos do app
  (tetos espelham os cortes do cliente; coerências espelham triggers e
  transições) — por isso não há correção de definição nesta onda. O
  risco real é dado antigo: FK de ativo/serviço/equipe apontando para
  cadastro local ainda não sincronizado. Só a execução no banco real
  prova; roteiro com inventário antes/depois e parada obrigatória se
  aparecer nome fora da cadeia acompanha a entrega.
- A lista de 42 nomes reportada na execução de v15+v16 divergia do
  código (22 nomes sem tabela correspondente na cadeia, 22 da cadeia
  ausentes da lista) — a v17 dinâmica e o inventário do roteiro são a
  resposta a essa divergência, não uma lista nova hardcoded.

## [8.8.0] — 2026-12-24

Onda 1: os cadastros da operação ligam nas tabelas da v16 e a
sincronização ganha outbox. Na conta real passam a ler/gravar no banco:
equipes/membros/fila do chamado (+histórico), ativos, catálogo, macros,
regras/execuções, aprovações/etapas, contratos/apontamentos, caixa de
e-mail, política de SLA/feriados/SLA por empresa/OLA/campos
personalizados, roteamento/habilidades, matriz de cargos, filtros
salvos, notificações lidas, visões, webhooks (config, sem segredo),
integrações, registros de backup, eventos de auditoria do app, votos de
artigo e empresas. 615 testes unitários + 70 verificações de banco +
131 E2E. v15/v16 executados no projeto publicado em 24/12/2026.
Demonstração continua 100% local (E2E confere: sem outbox, sem chamada
ao banco).

### Adicionado
- **Outbox persistente** (`src/lib/outbox.ts`): toda edição de cadastro
  na conta real vira operação gravada no navegador antes da rede, com
  coalescência, ordem causal, retry com backoff (reabertura, volta da
  conexão, timer), teto de tentativas e aviso honesto por toast quando
  não grava — e quando volta a gravar. Falha permanente (RLS/check)
  desiste com aviso; o dado continua local e nova edição tenta de novo.
- **Mescla de 3 vias** (local × banco × base da última sincronização):
  edição local não enviada nunca é descartada pela carga; item apagado
  no banco não ressuscita; conflito dos dois lados mantém a versão
  deste navegador, envia e avisa. Primeira sincronização: banco manda
  no que já existe lá, o que só existe local sobe (configuração local
  fora do padrão de fábrica vence com aviso).
- **Paginação real** em todas as leituras de sincronização (range de
  500, ordem estável, teto de 20.000 com erro honesto em vez de corte
  silencioso em 1.000). Logs leem janela recente por desenho (execuções
  300, caixa 1.000, auditoria 1.000, backups 30).
- Matriz de cargos no cliente espelhando a RLS v15/v16: auditor nunca
  escreve cadastro; gestão escreve configuração; técnico/atendente têm
  o recorte deles; solicitante lê catálogo/SLA/cargos/empresas e as
  próprias aprovações, e escreve só o pessoal (filtros, lidas, voto) e
  o que já escrevia (avaliação, chat).

### Corrigido
- **Remoção por diferença de coleção acabou**: apagar no banco só pela
  operação explícita capturada na edição que removeu o item (cadastros
  v16 e coleções da onda4). Espelho velho de outro navegador não apaga
  dado remoto.
- Leitura truncada em 1.000 linhas e edição descartada na mescla (os
  três riscos apontados na revisão do banco) fechados pelo outbox +
  paginação + mescla de 3 vias.

### Continua local, de propósito
- Problemas/mudanças/plantão (ITIL), atribuição de cargo por pessoa
  (o cargo real mora em `perfis.cargo`), disparos de webhook simulados,
  presença entre abas, chat/widget sem login, estatísticas da central
  de ajuda (visualizações; o voto de quem está logado sincroniza),
  tema/preferências de tela. Webhook continua só configuração: disparo
  real exige Edge Function + segredo fora do cliente (custo/decisão).
- Membro de equipe/habilidade/apontamento de pessoa sem conta no
  sistema fica local com aviso — nome não vira usuário inventado.
- Expediente no banco é hora cheia (minuto quebrado arredonda).

## [8.7.0] — 2026-12-24

Revisão completa do banco em 4 lentes independentes (segurança/RLS,
integridade/performance, coerência app×banco, testes/idempotência) e
completude dos cadastros da operação. 595 testes unitários + 70
verificações de banco (`npm run test:banco`, harness versionado em
`tests/banco.mjs`: cadeia inteira duas vezes num Postgres local + RLS
por papel) + 129 E2E. **Passo pendente do dono:** executar
`supabase/v15-revisao-banco.sql` → `supabase/v16-completude.sql` no SQL
Editor (v10–v14 foram executados em 24/12/2026). Escopo honesto: a
revisão é do banco como código; painel (Auth/bucket/Realtime/default
privileges) e volume real seguem para conferência no roteiro.

### Corrigido (v15)
- **Crítico:** 3 policies legadas permissivas no banco real fora da
  cadeia (`anexos_insert`, `historico_insert`, `perfis_select`, todas
  `true`) anulavam as restritivas por OR — derrubadas, junto com nomes
  antigos que somariam se voltassem.
- **Alto:** auditor escrevia/apagava nas tabelas v12–v14 (`eh_tecnico`
  inclui auditor) e a sincronização podia apagar coleções por
  diferença; escrita agora segue a matriz de cargos e o app não envia
  como auditor. `meu_cargo()` ignorava `ativo=false` (desativado
  escrevia onde a policy checa cargo). Mudança ITIL nascia aprovada
  pela API (auto-aprovação).
- **Médio:** `aguardando_solicitante → resolvido` não carimbava
  `resolvido_em` nem contava resolução; solicitante criava chamado
  mesclado/com pausas de SLA forjadas; dono do chat forjava
  técnico/datas; solicitante apagava anexo do técnico; avaliação/tarefa
  ignoravam empresa; RPC de busca sem normalização/quota;
  `politica_retencao` divergente no banco real reconciliada sem apagar
  colunas legadas.
- Integridade/performance: coerência estado×carimbo, tetos JSONB/texto,
  unicidade de vínculo CMDB, auditoria por trigger nas tabelas v12–v14
  e índices dos caminhos reais (listagem, embeds, quotas, policies,
  cascades, sincronização).

### Adicionado (v16)
- Cadastros da operação ganham tabela + RLS por cargo + auditoria:
  equipes/membros/fila do chamado (+histórico), ativos, catálogo de
  serviços, macros, regras/execuções, aprovações/etapas, contratos/
  apontamentos, caixa de e-mail, política de SLA/feriados/SLA por
  empresa, OLA, definição de campos, roteamento/habilidades, matriz de
  cargos, filtros salvos, notificações lidas, visões, webhooks (config
  sem segredo), integrações, registros de backup, eventos de auditoria
  do app e votos de artigo. FKs que faltavam e códigos PB/GM/OS por
  sequence. **Honestidade:** a sincronização das telas para estas
  tabelas é a próxima onda; até lá o app continua local e avisa.
- Harness de banco versionado (`tests/banco.mjs`) — antes a validação
  em Postgres local não era reproduzível a partir do repo.

## [8.6.0] — 2026-12-24

Backend Supabase das ondas 3–5: os cadastros que viviam só neste navegador
passam a sincronizar com o banco real na conta logada. 591 testes
unitários + 129 E2E. **Passo pendente do dono do projeto:** executar
`supabase/v10.sql` → `v11.sql` → `v12.sql` → `v13.sql` → `v14.sql` no SQL
Editor (v10/v11 já executados em 23/12/2026 no projeto publicado; restam
v12–v14). Até executar, o app detecta a ausência das tabelas, continua
local e avisa — nada finge ter subido.

### Adicionado
- **Sincronização conta real × banco** (`src/lib/sincronizacao.ts`):
  base governada (dono/validade/estado/empresa do artigo), buscas sem
  resultado, NPS/CES, tarefas de fechamento de loop, página de status,
  chat logado entre aparelhos, CMDB, ordens de serviço, solicitantes
  importados, governança do assistente e política de retenção leem e
  gravam nas tabelas de `v12.sql`/`v13.sql`/`v14.sql`. Primeira entrada
  sobe o cadastro local que o banco ainda não tem; depois o banco manda
  e o navegador é espelho. Página pública `#/status` reflete o banco
  quando a tabela pública responde. Demonstração continua 100% local.
- **Busca pública sem resultado de quem está logado** entra na pauta do
  banco pela RPC `registrar_busca_sem_resultado` (incrementa de 1 em 1);
  sem login continua local — anônimo não escreve no banco.

### Corrigido (auditoria de RLS em v10–v14, validada em Postgres local)
- Histórico de status de empresa específica vazava para anon
  (`using (true)`): agora filtra pelo serviço pai; solicitante logado vê
  o status da própria empresa.
- Policies de v12 sem `TO authenticated` alcançavam anon (erro em vez de
  negação); v13/v14 usavam `exists(perfis papel='tecnico')` direto,
  ignorando técnico desativado — tudo padronizado para
  `public.eh_tecnico()`, e `v10.sql` cria `perfis.ativo` (a coluna não
  nascia em projeto novo e "desativar técnico" não desligava nada).
- Artigo rascunho/arquivado/de outra empresa vazava para solicitante
  (policy antiga olhava só `publico`): leitura exige publicado + público
  + empresa dele ou de todas.
- NPS/CES: solicitante pode corrigir a própria resposta (update/upsert),
  com trigger impedindo trocar o chamado; técnico não forja avaliação.
  Tarefa de loop pode ser criada por quem avaliou mal (só concluir é da
  equipe). Chat: autor não se forja (visitante não grava como técnico),
  mensagem imutável. Grants explícitos em todas as tabelas novas (RLS só
  é alcançada com grant); anon só lê o status público.
- `governanca_assistente.empresa_id` (PK) não aceitava o null do
  comentário: sem-empresa é a chave `''`, traduzida pelo app.
- Nota interna (v10) voltou a usar `pode_ver_chamado` (coerência de
  empresa) e auditor não cria comentário, como na v9.

## [8.5.0] — 2026-12-24

Onda 5 da análise de concorrência — fechamento do que é implementável sem
custo novo, sem poluição (telas nos lugares existentes, identidade
"balcão") e sem fingir integração/IA externa. 573 testes unitários +
129 E2E.

### Adicionado
- **MFA TOTP na conta real** (menu da conta → *Segurança da conta*):
  ativar/desativar verificação em duas etapas com QR e chave manual via
  Supabase Auth (`auth.mfa.enroll/challengeAndVerify/unenroll`), e
  **desafio no login** quando a conta tem autenticador verificado (sessão
  aal1 → aal2, sem carregar dado antes do código). Se o painel do projeto
  não permitir TOTP, o erro vira explicação do que ligar
  (Authentication → MFA). Na demonstração a tela é rotulada e não finge
  QR/código.
- **Onboarding guiado** do solicitante e do técnico: *Primeiros passos*
  na tela inicial/Hoje, checklist curto com ação direta por passo,
  avanço/dispensa persistidos por pessoa, sem modal.
- **Governança do assistente local**: CPF/CNPJ/e-mail/telefone mascarados
  no resumo, nos casos parecidos e no rascunho de resposta; uso do
  assistente registrado na auditoria; **ligar/desligar por empresa**
  (permissão nova `assistente.gerenciar`) em *Empresas*.
- **Correlação explicável de chamados parecidos** (AIOps simples, sem IA
  externa): agrupa ativos recentes por palavras em comum, categoria,
  departamento, empresa e equipamento, com motivos visíveis em
  *Problemas e mudanças*; técnico aceita (cria Problema ligado) ou recusa
  (o grupo não volta).
- **ESM além de TI**: áreas **RH, Facilities e Financeiro** no mesmo
  catálogo (filtro por área, 6 serviços novos com formulário e prazo) e
  **fila própria por área** em *Equipes e filas* — pedido do catálogo
  nasce na fila da área; editor de serviço ganha área e fila.
- **Retenção LGPD configurável** em *Meus dados*: prazo em meses e ação
  (arquivar ou anonimizar chamado fechado), **prévia com a lista** e
  aplicação só com confirmação de quem tem a permissão nova
  `retencao.gerenciar`, registrada na auditoria. Nada é apagado e nada
  roda sozinho.
- **SDK/MCP documentados**: `examples/sdk-exemplo.mjs` (cliente fino da
  API REST do Supabase, Node sem dependências), `tools/mcp-server.mjs`
  (servidor MCP local por stdio: listar/buscar/abrir/comentar, com o
  token do usuário e RLS) e `docs/sdk-mcp.md` com os limites honestos;
  seção nova em *API e webhooks*.
- Permissões novas `assistente.gerenciar` e `retencao.gerenciar` (matriz
  de 31, migração única dos cargos salvos, serviços e filas ESM).
- `supabase/v14.sql` versionado (governança do assistente e política de
  retenção com RLS só da equipe) — **não executado** no projeto publicado;
  MFA não precisa de SQL.

## [8.4.0] — 2026-12-24

Onda 4 da análise de concorrência: status, widget, CMDB, campo, fluxo visual
e importação CSV, sem poluição (telas nos hubs existentes, identidade
"balcão") e sem fingir integração externa. 553 testes unitários + 118 E2E.

### Adicionado
- **Página de status pública simples** (`#/status`, sem login): serviços com
  estado operando/degradado/fora, incidentes em andamento ligados a
  problema/chamado/mudança (com incidente maior), histórico recente e
  **aviso de incidente dentro do app** para solicitantes (dispensável, por
  empresa). Admin/sênior atualiza com a permissão nova `status.gerenciar`,
  com motivo no histórico.
- **Widget de chat embutível próprio**: `public/widget.js` + snippet
  documentado/copiável que abre o chat da central (`#/widget`) em qualquer
  site, com pré-chat nome/e-mail e conversa que vira chamado. Honestidade
  demo/local × conta real na tela; `#/widget` é a única rota embutível (o
  resto segue bloqueado em iframe contra clickjacking).
- **CMDB simples com relacionamentos e impacto**: itens
  serviço/sistema/ativo ligados por depende_de/roda_em/conectado_a,
  "se cair X, afeta Y" calculado por grafo testado (direto e por tabela),
  ciclo recusado, vínculo com chamado/problema/mudança e com o inventário.
  Sem discovery automático (documentado como custo/operação).
- **Field service básico**: ordem de serviço a partir do chamado, agenda do
  dia do técnico, checklist, foto/evidência, assinatura na tela (canvas) e
  conclusão que exige checklist + assinatura. Offline no PWA: mexe sem rede,
  marca aguardando sincronizar e sincroniza local ao voltar a rede. Sem
  GPS/roteirização paga.
- **Workflow visual das regras**: aba Fluxo visual em Automação desenha cada
  regra existente em blocos Quando → Se → Então com edição guiada bloco a
  bloco, sem biblioteca nova e sem mudar o motor puro testado.
- **Importação CSV** de chamados/ativos/solicitantes com modelo, prévia
  linha a linha, validação com erro claro e duplicado marcado (cadastro +
  arquivo); só válidas entram e chamado importado usa a abertura normal.
  Exportação conferida (fila/dashboard/relatórios/auditoria) + exportar
  ativos/solicitantes cadastrados.
- Permissões novas `status.gerenciar`, `campo.gerenciar`, `cmdb.gerenciar`
  e `importacao.gerenciar` (matriz de 29, migração única dos cargos salvos).
- `supabase/v13.sql` versionado (status com leitura pública, chat, CMDB,
  ordens, solicitantes importados, com RLS) — **não executado** no projeto
  publicado; até lá esses cadastros ficam neste navegador.

## [8.3.0] — 2026-12-23

Onda 3 da análise de concorrência: conhecimento governado e voz do cliente,
sem densidade nova (governança na Base, qualidade recolhível em Relatórios,
identidade "balcão" da 8.0) e sem fingir IA externa. 535 testes unitários +
110 E2E.

### Adicionado
- **Base governada**: dono e validade/revisão por artigo, alerta de vencido/
  vencendo com renovação em 1 clique, e **editor completo no app**
  (criar/editar/publicar/arquivar, categoria, palavras-chave, empresa —
  artigo de uma empresa só não aparece na central pública nem para outra
  empresa) atrás da permissão nova `conhecimento.gerenciar` (matriz de 25;
  administrador, sênior e técnico, com migração única dos cargos salvos).
  Publicar exige dono e validade.
- **Busca sem resultado**: o que procuraram e não acharam é registrado na
  central pública e na base interna (termo, origem, vezes) e aparece na
  governança com botão de criar o artigo. **Lacunas da base**: categorias
  com muito chamado e pouco artigo.
- **Rascunho de artigo de chamado resolvido**: 1 clique gera rascunho
  editável pelo método local explicado (descrição + respostas públicas do
  técnico; nota interna nunca entra; não é IA generativa), revisado e
  publicado na governança.
- **NPS + CES além do CSAT 1–5**, com **fechamento de loop**: nota baixa
  (satisfação ≤2, NPS ≤6 ou esforço ≤2) cria tarefa para o responsável com
  prazo de 2 dias e aviso no sininho; sentimento do comentário exibido como
  sinal inferido por palavras, não como fato.
- **AutoQA local por regras explicáveis** (primeira resposta, clareza,
  resolução, tom; nota interna vazando na resposta pública zera a nota),
  rotulado como avaliação automática por regras — no detalhe e resumido em
  Relatórios, junto da **voz do cliente**: temas em alta por
  categoria/tag/palavra (30×30 dias), pico, reclamações e defeitos.
- `supabase/v12.sql` versionado (dono/validade/estado do artigo, buscas sem
  resultado, NPS/CES, tarefas de loop, com RLS) — **não executado** no
  projeto publicado; até lá esses cadastros ficam neste navegador.

## [8.2.0] — 2026-12-23

Onda 2 da análise de concorrência: o relógio do SLA aprende a pausar e a
operação ganha contexto, sem densidade nova (painéis recolhidos na lateral,
identidade "balcão" da 8.0). 518 testes unitários + 104 E2E.

### Adicionado
- **Aguardando solicitante com pausa do SLA**: status novo
  (`aguardando_solicitante`); entrar abre a pausa do relógio, sair fecha —
  o tempo esperando a pessoa não conta contra a meta (vale nos modos
  corrido e comercial, e o prazo é empurrado pelas pausas). O solicitante
  vê "Precisamos da sua resposta" e, ao responder na conversa, o
  atendimento **retoma sozinho**. Lembrete após 2 dias e fechamento
  automático após 7 (configurável em Expediente e SLA, 0 desliga), rodando
  no navegador de quem está logado, como o motor de regras.
- **SLA por empresa**: meta de resolução própria por empresa × prioridade
  em Expediente e SLA; campo vazio vale a meta geral, e o SLA do serviço
  do catálogo continua valendo se for mais exigente.
- **OLA entre equipes**: meta interna por equipe (padrão N1 8h, Infra e
  Sistemas 24h), separada da meta do cliente; o detalhe mostra o tempo na
  fila da equipe atual (transferiu, o relógio interno recomeça) com
  estados dentro/risco (≥75%)/vencido.
- **Timeline 360º do solicitante** no detalhe ("Quem pediu: …", recolhido):
  empresa, contrato, chamados anteriores (5 mais recentes, clicáveis),
  quantos ainda abertos, avaliação média e equipamentos da pessoa — só
  dados que já existiam.
- **Ações em lote na fila**: caixa de seleção por linha (e "selecionar
  todos" no cabeçalho), barra com atribuir técnico, mudar status,
  prioridade e mover de equipe. Respeita a máquina de estados e o filtro
  de empresa; quem fica de fora é listado com o motivo, e cada chamado
  registra "Ação em lote" no histórico.
- **Tags e campos personalizados**: tags normalizadas (`#vip`,
  `#recorrente`; teto de 20 por chamado) visíveis na fila e filtráveis no
  Filtrar; campos configuráveis (texto ou seleção; padrão "Impacto no
  trabalho" e "Local / sala") editáveis no detalhe, com validação.
- `supabase/v11.sql`: status novo na constraint, `pausas_sla`, `tags` e
  `campos_personalizados` com tetos e índices. Incluído, **não executado**
  no projeto publicado; SLA por empresa, OLA, lembrete/auto-fechamento e a
  definição dos campos são configuração do app (cadastro local da
  operação, como macros/equipes).
- Regras puras em `src/lib/onda2.ts` (+14 testes em `onda2.test.ts`) e E2E
  da onda (`e2e/v82-onda2.spec.ts`, 4 cenários: pausa/retomada, timeline +
  tags + campo, lote + filtro por tag, configuração).

### Corrigido
- **Fuso fixo da empresa**: o cálculo de expediente, horas úteis, feriados,
  períodos (hoje/semana/mês) e SLA comercial agora vale sempre em
  **America/Sao_Paulo**, não no fuso do navegador de quem abre o app —
  um técnico viajando (ou um navegador em UTC) enxerga o mesmo relógio.
  A exibição de datas/horas na tela continua no fuso do aparelho.
- Texto do SLA no detalhe repetia "relógio pausado" (o selo duplicava o
  que o próprio texto já diz); separador que faltava em "Agora: fora do
  expediente · Seg–Sex" e plural da timeline ("1 anterior · 0 ainda
  abertos").
- E2E de rota (`e2e/rodada3.spec.ts`) lia o código CH-xxxx da primeira
  célula da fila, que virou a caixa de seleção em lote; agora lê a célula
  principal do chamado.

## [8.1.0] — 2026-12-23

Onda 1 da análise de concorrência: operação de fila madura, na identidade
"balcão" da 8.0 (nada de densidade nova: painéis recolhidos na lateral).
502 testes unitários + 100 E2E.

### Adicionado
- **Distribuição automática (roteamento)** em Equipes e filas: menos carga
  primeiro (peso por prioridade), rodízio ou por habilidade
  (técnico × categoria), limite de ativos por técnico, explicação da
  escolha no histórico e no aviso. Regra/plantão têm prioridade; botão
  "Distribuir agora" no detalhe para chamado sem técnico.
- **Presença/collision detection**: aviso quando outro técnico está vendo
  ou respondendo o mesmo chamado. Transporte honesto: abas/perfis do
  mesmo navegador (rotulado na faixa); entre aparelhos, passo do Supabase
  Realtime Presence documentado em `supabase/v10.sql`, ainda não ligado.
- **Nota interna com @menção** no campo de resposta (só a equipe vê;
  notificação de menção) e **seguidores/CC** avisados das respostas
  públicas. Nota interna fora da conversa do solicitante, da primeira
  resposta, de webhook e da exportação LGPD do solicitante.
- **Mesclar duplicado** (fecha apontando para o principal, respostas viram
  notas internas identificadas, histórico preservado), **dividir assunto**
  em chamado filho e **pai/filho** com progresso e trava de ciclo/empresa.
- `supabase/v10.sql`: colunas de nota interna/menções/pai/merge/CC e RLS
  que barra nota interna para solicitante no banco. Sem a migração, a
  conta real recusa essas ações com aviso (nunca grava público).
- Regras puras em `src/lib/fila.ts` (+15 testes) e E2E da onda
  (`e2e/onda1.spec.ts`, 4 cenários, incl. não-vazamento e presença).

### Corrigido
- `VERSAO_APP` estava parado em 7.3.0 (backup carimbava versão velha).

## [8.0.0] — 2026-12-23

Reformulação completa do front-end, sem perder nenhuma funcionalidade:
menos coisa na tela, hierarquia clara e identidade própria. 485 testes
unitários + 96 E2E.

### Mudado
- **Identidade "balcão"** (`DESIGN.md`): papel quente, tinta e
  verde-petróleo; sidebar clara (fim do navy); fonte Figtree; escala
  tipográfica curta 13/15/17/22/28; painel sem sombra; badge vira ponto +
  texto, com fundo só em exceção (vencido/crítico).
- **Navegação**: técnico com 5 destinos diários (Hoje, Chamados, Entrada —
  e-mail e chat em abas —, Base, Busca rápida) + hubs Operação, Gestão e
  Configuração fechados por padrão + menu da conta. Alvos visíveis na
  lateral: 27 → 8. Solicitante: 11 → 5. Rodapé sempre visível; seletor de
  empresa só nas telas que ele filtra; contador só de exceção.
- **Hoje** (antes Dashboard): "Precisa de você agora" primeiro, 3 números
  em texto, gráficos recolhidos. Ações 22 → 13, badges 21 → 3, rolagem
  2,7 → 1 tela.
- **Chamados**: busca + Filtrar (gaveta), título com espaço,
  status/prioridade em ponto + texto, uma ação por linha. Badges 72 → 3.
  Kanban com card enxuto e colunas finalizadas recolhidas.
- **Detalhe**: conversa em coluna larga, macros dentro do campo de
  resposta, lateral calma, aprovação/equipe/tempo/histórico recolhidos
  (aprovação bloqueante continua visível).
- **Base e central pública**: busca primeiro, artigos em lista agrupada
  (cards 102 → 0). **Login** sem vitrine: testar sem cadastro e conta
  real lado a lado. **Catálogo** em lista com prazo em texto.
- **Entrada**: caixa de e-mail lista + leitura (sem formulário em cada
  item), chat com estado vazio curto, notificações agrupadas por tipo e
  sino com teto 9+. Blocos longos de simulação viram selo **Demo**
  discreto no cabeçalho (simulado continua rotulado).
- **Hubs sem densidade**: cargos um por vez em somente leitura com Editar
  explícito (151 → 9 ações), expediente em seções recolhíveis (69 → 7),
  plantão em leitura primeiro (23 → 3), ITIL em lista (28 → 6),
  integrações com código atrás de "Ver exemplo", relatórios com montagem
  recolhida, empresas sem mini-dashboard.
- Novo chamado com título + descrição primeiro e detalhes opcionais
  recolhidos; início do solicitante sem cards nem KPIs.

### Corrigido
- Toast não cobre mais a barra inferior nem a folha "Mais" no celular.
- Título e categoria colados na governança da base; asterisco de
  obrigatório caindo em linha própria no catálogo.

## [7.4.0] — 2026-12-23

Etapas fora do app e acabamento: e-mails do Supabase Auth bonitos e em
português, fluxo de confirmação/recuperação completo e polimento visual.
474 testes unitários (37 arquivos) + 72 E2E.

### Adicionado
- `supabase/email-templates/`: 6 templates do Auth (confirmar conta,
  recuperar senha, convite, trocar e-mail, link mágico e reautenticação) na
  identidade do app, responsivos, modo escuro, assunto claro, botão grande,
  link alternativo, validade e "se não foi você, ignore" — com README de
  onde colar no painel. Confirmação de e-mail continua ligada.
- Cadastro aguardando confirmação vira tela própria com passo a passo e
  botão "Não recebi — reenviar e-mail" (`auth.resend`).
- Link de e-mail expirado/inválido (`#error_code=otp_expired`) mostra
  explicação humana com ação de reenvio, em vez de cair no login mudo.
- Nova senha com repetição, medidor de força e erro na própria tela;
  mostrar/ocultar senha no login.
- `src/polimento.css`: microinterações, foco visível consistente, estados
  vazios e botões uniformes, respeito a `prefers-reduced-motion`.

### Corrigido

### Corrigido
- `supabase/schema.sql` e `supabase/v9-seguranca.sql`: cast
  `('public.' || r.tabela)::regclass` trocado por
  `to_regclass('public.' || r.tabela)` nas seções 7 (tetos) e 8
  (on delete/LGPD). O cast lançava `42P01 relation "public.empresas"
  does not exist` ao executar o schema antes do v6/v7, porque o AND do
  PostgreSQL não garante curto-circuito atrás do
  `to_regclass(...) is not null` — bug real na execução no Supabase em
  23/12/2026 (transação revertida, nada quebrou). Regressão em
  `src/lib/sql.test.ts` (474 testes unitários).

## [7.3.0] — 2026-12-23

Rodada 3 de auditoria: 50 varreduras em 5 frentes (ataque web, dados/auth/SQL,
fuzz/DoS, usuário e defesa/processo), com teste de regressão para cada
correção de segurança/erro (`src/lib/rodada3.test.ts`, `e2e/rodada3.spec.ts`).
452 testes unitários (35 arquivos, cobertura de linhas de `src/lib` medida:
82,7% via `npm run test:coverage`) + 69 E2E.

### Segurança (app)
- Service worker não aceita mais HTML qualquer da origem como shell offline
  nem grava asset com content-type trocado (cache poisoning fechado);
  `404.html` com CSP e redirect só dentro da origem; paliativo anti-clickjacking
  no app (a demo no GitHub Pages não manda `X-Frame-Options` — resíduo
  documentado no `SECURITY.md`; nginx/Docker já mandam DENY).
- `urlImagemSegura`: `data:` só raster base64, `blob:` só da própria origem,
  HTTPS só host exato do projeto sem credencial/porta/`%2f`.
- Erro cru do PostgREST/Auth não chega mais à tela (mensagem genérica em
  português); login não distingue "e-mail não confirmado" (oráculo fechado);
  `redirectTo` sem query herdada; recuperação respeita domínio permitido.
- Webhook simulado recusa domínios que resolvem para loopback
  (`lvh.me`, `localtest.me`, `nip.io`, `sslip.io`, rótulo `localhost`).

### Segurança (SQL — `supabase/v9-seguranca.sql`, ordem schema→v4→v6→v7→v8→v9)
- Coerência papel⇄cargo por trigger + saneamento; `eh_tecnico`/`eh_auditor`
  respeitam `ativo = false`; promoção documentada com os dois campos.
- Policies por cargo espelhando a matriz: empresas e ITIL sem atendente,
  aprovação de mudança só admin/sênior carimbada pelo servidor, artigos sem
  atendente/auditor e com coluna `publico`, auditoria só admin/sênior/auditor.
- Auditoria mascarada (sem `email`/`email_remetente`), `registro_ref`,
  ator textual sem sessão e expurgo manual de retenção.
- `pode_ver_chamado(uuid)` com empresa nos sub-recursos; quotas de
  comentários/histórico (200/dia) e uploads (50/dia); DELETE de anexo e do
  objeto para dono/técnico; blindagem de INSERT/UPDATE também para técnico
  (código/datas/contadores/`resolvido_em` do servidor, empresa só admin,
  nota só resolvido/fechado pelo solicitante); `on delete` para eliminação
  LGPD funcionar; `search_path = ''` nas funções legadas; grants explícitos;
  tetos que faltavam; nome reservado no cadastro.
- **v8 e v9 ainda não executadas no banco publicado** — passo manual do
  administrador (runbook em `docs/backend.md`).

### Robustez (fuzz/DoS)
- Tetos por campo no backup/storage alinhados à UI (excesso trunca, não
  recusa tudo nem estoura memória); macro/CSV com teto de saída; bidi e
  zero-width limpos em todo caminho (preservando ZWJ/ZWNJ); `removerTags`
  linear de verdade; `validarBackup` nunca lança (ciclo/getter hostil);
  CSV anti-fórmula atrás de invisível e sem NaN/Infinity; feriados
  validados uma vez; escrita no `localStorage` com teto e leitura tolerante;
  datas inválidas/NaN tratados (SLA "inválido", contrato NaN não parece
  saudável); aba velha não reverte resolução nem ressuscita anexo (merge por
  campo); timeout/abort nas chamadas Supabase sem duplicar em retry;
  artigos do banco validados linha a linha.

### Usuário
- PDF do relatório legível em várias páginas e Ctrl+P fora dos relatórios
  não sai mais em branco; rota por hash (`#/chamados`, `#/chamado/CH-1048`):
  voltar/recarregar mantém tela e chamado, link colável no chat.
- Motor de escalonamento em lote após a pintura: backlog de 500 vencidos
  abre em ~2 s (antes ~7 s; 1.000 era ~58 s).
- Triagem não troca a categoria sozinha depois da primeira classificação
  confiante; resolver pede a solução (vira comentário) na fila, no quadro e
  no detalhe; assumir de outro técnico confirma nomeando o dono; iniciar
  atendimento atribui a quem iniciou; Desfazer por 10 s no toast.
- Comentário em chamado encerrado oferece reabrir; avaliação confirma antes
  de registrar (motivo opcional vira comentário); rascunho de comentário e
  de novo chamado preservados; erro de formulário junto ao campo com foco e
  `aria-invalid`; estrelas com padrão de radio group (setas).
- Contadores da home somam o total; CSV da fila com nome da empresa;
  percentual da central nunca negativo; notificações sem corte, sem
  `[regra:…]`, agrupadas e com badge igual ao leitor de tela; denominadores
  rotulados no dashboard; selo "números da demonstração" no login.

### Processo
- `LICENSE` MIT; `docker-compose.yml` na versão atual; screenshots órfãos
  linkados na galeria do README; runbook de recriar o backend
  (`docs/backend.md`); cobertura de testes medida; `tsconfig.node` strict;
  exports mortos removidos. CI continua fora do repositório (escopo
  `workflow` do dono) — lint/typecheck/testes rodam localmente.

### Adiado (com motivo)
- Nota interna completa: exige modelo/RLS/CSV/LGPD novos e exclusão da
  visão do solicitante — redesenho, não correção; fica para uma onda própria.
- Code-split do bundle pré-login (~802 kB, 243 kB gzip): mexer no grafo de
  imports do Supabase/artigos arrisca demo e conta real; registrado como
  dívida de performance, sem impacto funcional.
- Barra de ações fixa no detalhe mobile e skeleton sob medida: a versão
  atual já não trava nem esconde ação; redesenho visual fica para depois.

## [7.2.0] — 2026-12-23

Rodada 2 de auditoria: 10 varreduras novas (adversarial, linha a linha,
concorrência, acessibilidade, performance, texto/datas, desastre, LGPD,
compatibilidade e revisão das correções anteriores), com teste de regressão
para cada correção relevante (`src/lib/rodada2.test.ts`, `e2e/rodada2.spec.ts`).
422 testes unitários + 63 E2E.

### Corrigido
- **Auth**: refresh de token/sessão inicial do mesmo usuário não reaplica a
  sessão (não zera mais a tela a cada ~1h); carga com erro tem retry visível.
- **Impressão**: relatórios personalizados imprimem (antes PDF 100% em
  branco) e a folha do dashboard não gera páginas em branco; E2E de print.
- **Performance**: dashboard com amostra limitada + TF-IDF único + memo
  (antes O(n²) a cada render/tick); `removerTags` com janela limitada
  (`<a`×500k linear); fila/kanban com exibição paginada e debounce de busca.
- **Dados**: tetos `maxLength` em todos os campos coerentes com
  banco/validadores; dado local corrompido vai para quarentena com aviso em
  vez de cair no seed em silêncio; schema de backup espelha limites de
  domínio (slaHoras, horasMes, minutos, regras, política, etapas, ids,
  webhook validado, checksum e idade); restauração atômica com snapshot e
  rollback; "restaurar exemplos" pede confirmação.
- **Segurança**: lookups `constructor`/`__proto__` com `hasOwn`; cargo do
  servidor vence atribuição local e cargo desconhecido vira auditor;
  marcador `[regra:]` e prefixos de automação só de técnico (app + SQL v8);
  webhook recusa destinos internos também na restauração; CRLF fora de
  cabeçalho de e-mail; caminho de anexo só `uid/arquivo`.
- **Conta real**: `listarChamados` paginado (sem truncar em 1.000);
  pós-insert não retorna `null` (retry não duplica); `tecnicoId` sincronizado
  com o técnico; UPDATE grava título/descrição/departamento/empresa/serviço/
  SLA; filtro de empresa órfão validado; timeout nas chamadas; anexo
  reencodado sem EXIF; jsonb validado no mapeamento.
- **LGPD**: exportar/apagar por id (não nome/substring), cobrindo caixa,
  aprovações, apontamentos, plantão, equipes e cargos; auditoria sem trecho
  de comentário/título; nome real fora do seed (Alex Ribeiro, fictício).
- **Acessibilidade/iOS**: Ctrl+K foca o campo; confirmação não foca o botão
  destrutivo; contraste do selo "simulado"; atalhos de uma tecla desligáveis
  (preferência persistida); inputs com 16px no mobile; download via
  `navigator.share({files})` quando disponível.
- **Datas/texto**: previsão de volume inclui hoje; ranking ignora resolução
  futura; CSV com data legível e nome da empresa; pluralizações residuais.
- **Infra**: service worker com pré-cache vazio não apaga o cache bom nem
  assume cego; SQL v8 e seed transacionais (`BEGIN`/`COMMIT`), ordem
  obrigatória documentada. **SQL remoto continua sem executar** (manual).
- **Logout**: sair não apaga mais os cadastros locais do próprio usuário
  (escopo por id já isola) — decisão registrada no SECURITY.md.

### Limitação conhecida
- Expediente/SLA usam o fuso do navegador, não America/Sao_Paulo fixo da
  empresa (documentado no README).

## [7.1.0] — 2026-12-23

Consolidação das 10 varreduras de auditoria (segurança, lógica, infra,
acessibilidade e documentação), com teste de regressão para cada correção
relevante (`src/lib/consolidacao.test.ts`). 405 testes unitários + 59 E2E.

### Segurança
- Cadastros da conta real no navegador agora são por usuário (`conta:<id>`)
  e o logout limpa o escopo; cargo/empresa são lidos do perfil no servidor
  e a atribuição usa `usuarioId`, não só nome.
- Backup e leitura de storage passam pelo mesmo schema profundo
  (`src/lib/validacao.ts`): tipos, enums, datas reais (2026-02-31 recusado),
  contadores ≥ 0, ids únicos, tetos totais inclusive aninhados, campos
  desconhecidos descartados, backup parcial recusado explicitamente, BOM
  aceito e restauração reportando falha de persistência.
- Parser `.eml` totalmente linear (HTML, remetente, headers com tetos),
  quoted-printable otimizado, caracteres bidi/controle removidos e alerta
  de divergência remetente × solicitante ao anexar por `[CH-xxxx]`.
- Anexo validado por magic bytes (PNG/JPG/GIF/WebP) com teto de
  dimensões/pixels antes de decodificar, sem guardar original não
  decodificado; imagem só renderiza do host exato do projeto.
- Recuperação de senha (`resetPasswordForEmail` + tela de nova senha),
  fluxo PKCE, `VITE_DOMINIOS_PERMITIDOS` ligado (antes código morto) e
  erro de cadastro sem enumerar e-mail.
- Guardas de permissão nos handlers sensíveis do App (backup, aprovação
  sem autoaprovação, transferir, apontar, refletir problema, anexar
  e-mail, macro, avaliar, salvar cadastros), CSV atrás de `relatorios.ver`
  com auditoria, comentário com checagem de dono/canal.
- SQL (arquivos; **executar continua manual**): ordem obrigatória
  schema → v4 → v6 → v7 → v8 por último; v8 §6 com cargo padrão
  `solicitante`, auditor sem escrita (INSERT/empresas/storage), DELETE
  fechado, código do chamado só pelo servidor, colunas v4 blindadas no
  INSERT, histórico "Automação" só de técnico/sistema, anexo só em
  comentário próprio, tetos de texto, auditoria cobrindo
  perfis/artigos/empresas/ITIL, `search_path=''` qualificado, colunas
  legadas revogadas e quota de 50 chamados/dia por solicitante.

### Corrigido (lógica)
- Automação/macro × aprovação: bloqueio não grava nada (tudo ou nada);
  tentativas por regra; condições revalidadas sem encadear regra;
  idempotência por id da regra; prévia desconta já aplicada.
- Problema fechado sem solução não resolve chamados; refletir respeita
  aprovação e dispara regras/webhooks; vincular a problema encerrado é
  barrado. Mudança limpa aprovação/resultado ao voltar a rascunho e barra
  janela inválida/passada.
- Métricas honestas: fechar sem resolver não conta SLA nem primeira
  resposta cumpridos; taxa de reabertura ≤ 100%; satisfação só 1–5;
  `criadoEm` futuro fora dos períodos.
- Contratos casam por id e empresa (renomear não zera consumo); plantão
  detecta conflito entre equipes, valida troca e não dobra carga; chat
  barra segundo técnico e pedido em conversa encerrada; triagem entende
  negação ("não é urgente"); feriados gerados por computus para anos
  futuros; snapshot local mescla comentários/histórico concorrentes.

### Infra, acessibilidade e docs
- Service worker pré-cacheia os chunks lazy de verdade (manifesto do
  build), `tema.js` no shell, activate só apaga caches próprios,
  `cache.put` com catch e sem query infinita, aviso de nova versão.
- Docker com usuário não-root; `engines`/`packageManager`;
  `THIRD_PARTY_LICENSES.md`; `.gitignore` cobre `*.pem`/`*.key`/`.envrc`.
- CI: workflow pronto localmente (E2E + audit + timeout + concurrency),
  mas **não roda no GitHub** sem escopo `workflow` no token — README e
  SECURITY dizem isso sem maquiagem. Typecheck inclui E2E e configs.
- Abas viram `aria-pressed`, diálogos prendem foco, foco/título na troca
  de tela, alvos de toque ≥ 44px em telas de toque, borda de campo com
  contraste, `404.html` sem loop com barra final, screenshots do topo
  recapturados.

## [7.0.2] — 2026-12-23

Segunda varredura de segurança, guiada por 5 skills instaladas no Claude Code
(Claude Security/Anthropic, OWASP, Supabase oficial, Cloudflare security-audit
e Trail of Bits supply-chain) — frentes front-end, SQL/RLS e infra/deps/PWA.

### Segurança
- **Storage**: policy de leitura permitia a qualquer conta logada listar e
  baixar TODOS os anexos (o UUID não protegia caminho enumerável). Agora só
  dono da pasta, técnico ou solicitante do chamado do anexo (v8, seção 5).
- **INSERT/UPDATE blindados por trigger**: solicitante não cria chamado já
  resolvido/com nota 5/técnico/código escolhido; ninguém reescreve
  solicitante/código/criação nem forja satisfação fora da RPC de avaliação.
- Anexo amarrado ao comentário/chamado certos e à pasta do autor; histórico
  com autor e data do servidor; comentário não finge canal automático;
  tetos de texto; empresas só da própria conta; cargo auditor não escreve
  pela API; privilégios revogados de `anon`.
- Front: backup restaurado com validação estrutural (item null/status
  forjado/duplicado recusados) + error boundary; ReDoS do parser `.eml`
  removido (tempo linear) com tetos e limite de 20 arquivos; cargo por nome
  não vale na conta real (só por id); exportação LGPD com allowlist exata;
  salvar ativo/contrato filtrado por empresa não apaga as outras; anexo
  https só do Storage (sem pixel de rastreio); catálogo/base respeitam a
  permissão da matriz; webhook recusa destino interno/credencial.
- Infra: headers do nginx agora saem de verdade (herança de `add_header`);
  CSP no topo do HTML e estreitada para o projeto Supabase; service worker
  só cacheia HTML válido e assets; `.gitignore` cobre `.env.*`;
  `npm ci --ignore-scripts`; Dependabot também para Docker.
- 382 testes unitários + 59 E2E. A v8 estendida continua precisando ser
  executada no SQL Editor do projeto publicado.

## [7.0.1] — 2026-12-23

Auditoria de código, documentação e cibersegurança (ver `SECURITY.md`).

### Segurança
- **Crítico corrigido no código/SQL**: conta nova não escolhe mais o papel
  "técnico" no cadastro — nasce sempre solicitante e técnico só por promoção
  manual do administrador. O app também parou de confiar no metadado de papel.
- **Crítico corrigido no SQL**: leitura de chamados/comentários/histórico/
  anexos deixou de ser `using (true)` (qualquer conta logada lia tudo pela
  API) e passou a ser restrita ao dono/técnico.
- Bucket de anexos privado, caminho com UUID imprevisível e URL assinada
  temporária (antes: bucket público, URL permanente).
- Comentário não é mais editável pela API; perfis de solicitantes não são
  mais legíveis por qualquer conta.
- CSP no `index.html` (script inline removido) e no nginx do Docker.
- Anexo só aceita PNG/JPG/GIF/WebP (SVG recusado); URL de anexo validada
  antes de renderizar; restauração de backup com teto de 10 MB/5.000 chamados.
- Senha de conta nova: mínimo de 8 caracteres na interface.
- Migração pronta para o projeto publicado: `supabase/v8-seguranca.sql`
  (**precisa ser executada no SQL Editor** — o código sozinho não muda o banco).

### Qualidade/documentação
- TypeScript em modo `strict` (passou sem erro).
- CI no GitHub Actions (testes, lint e build a cada push/PR) e Dependabot.
- Este changelog, `SECURITY.md`, tags e releases de todas as versões.
- 374 testes unitários + 59 E2E.

## [7.0.0] — 2026-12-23

Onda 4: ITIL (problema com causa raiz e mudança com risco × impacto, janela
sem conflito, plano de retorno e aprovação), escala de plantão com atribuição
automática de chamado urgente ao plantonista, permissões finas por cargo
(admin, sênior, técnico, atendente, solicitante, auditor somente-leitura),
backup versionado com restauração validada e PWA instalável levado ao máximo
(atalhos, offline, notificação local). 369 testes + 59 E2E.
Migração opcional: `supabase/v7.sql` (não executada no projeto publicado).

## [6.0.0] — 2026-12-23

Onda 3: assistente do técnico (resumo automático, casos parecidos com
solução, sugestão de resposta com fontes, previsão de estouro de SLA e de
volume, busca aproximada), multi-empresa com isolamento testado, login
corporativo Google/Microsoft (simulado e rotulado na demo) e marketplace de
integrações com estado honesto. 342 testes + 51 E2E.
Migração opcional: `supabase/v6.sql` (não executada).

## [5.0.0] — 2026-12-23

Auditoria aba por aba (44 screenshots, correções de mobile e documentação) +
onda 2: chat ao vivo que vira chamado, equipes e filas por departamento,
contratos e horas com alerta de saldo, aprovação em etapas e relatórios
personalizáveis com visões salvas. 315 testes + 45 E2E.

## [4.0.0] — 2026-12-23

Top 10 diferenciais da análise de 109 produtos concorrentes: e-mail →
chamado (caixa simulada rotulada + importação `.eml` real), macros com ações,
SLA em horário comercial com feriados e primeira resposta, catálogo de
serviços, ativos, API documentada + webhooks, motor de regras, triagem
automática com acurácia medida, central de ajuda pública com governança da
base, Docker e auditoria/LGPD. 258 testes + 39 E2E.
Migração opcional: `supabase/v4.sql`.

## [3.2.0] — 2026-12-22

Experiências separadas por papel, inclusive na demonstração: solicitante com
tela própria (meus chamados em linguagem simples, abrir, acompanhar, avaliar)
e técnico com a operação completa. 113 testes + 27 E2E.

## [3.1.0] — 2026-12-22

Escalonamento automático de SLA, rascunho/sugestão de resposta, PWA
instalável, relatório do período em PDF e code-splitting das telas.
Login dual: demonstração sem cadastro + conta real no Supabase.

## [3.0.0] — 2026-12-22

Front-end completo: login vitrine, quadro kanban arrastar-e-soltar, ações
rápidas, notificações, skeleton/animações, base de conhecimento completa com
45 artigos em 10 categorias, mobile otimizado.

## [2.0.0] — 2026-12-22

Camada de dados plugável com Supabase (Auth, Postgres, RLS, Realtime,
Storage), base de conhecimento, anexos, avaliação de satisfação, filtros
salvos, modo escuro, busca global e E2E com Playwright.

## [1.0.0] — 2026-12-22

Primeira versão: regras de negócio de chamados/SLA/métricas testadas,
interface completa (login demo, dashboard, fila, detalhe, novo chamado),
dashboard de gestão com período, reabertura e ranking de técnicos.
