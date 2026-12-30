# Segurança — HelpDesk Pro

Última conferência: **30/12/2026** (v8.30.0, Onda 7 do sprint) —
conferência documental completa contra o código da v8.29.0, com o
Claude Code Pro do dono como lente independente: números velhos
corrigidos (221 → 223 verificações de banco), modelo de anexos
atualizado para imagem + PDF + log (cliente na 8.23) e limites
declarados onde faltavam (upload de PDF/log na conta real logada
ainda não confirmado ponta a ponta; matriz no servidor depende da
v23, **versionada e não executada** no projeto publicado — cadeia
executada até a v22). Nenhum defeito de código novo foi achado nesta
conferência; o que ela não olhou: conta real logada, painel do
Supabase, iPhone do dono e leitor de tela real. Antes:
**29/12/2026** (v8.29.0, Onda 6) — defeito de segurança corrigido:
MFA podia falhar aberto num caminho estreito (servidor pedindo
desafio aal1→aal2 com lista de fatores sem verificado entrava sem
código; agora lança e cai na tela fail-closed, provado por teste
antes da correção); hook determinístico do Claude Code passou a
proteger `.env*`, `.github/workflows/` e `git push`. Antes:
**28/12/2026** (v8.27.0, Onda 4 do sprint) — lente
de segurança do Claude Code Pro sobre o desenho do widget no Docker
achou um furo de clickjacking que já existia: embutir `/#/widget`
passava na trava anti-frame (exceção de hash no `main.tsx`) e trocar o
hash para `#/` abria o app inteiro dentro do iframe sem recarregar —
aberto no GitHub Pages (sem cabeçalhos), barrado no Docker pelo DENY.
Fechado na mesma onda: app embutido bloqueia sempre, sem exceção de
hash; o widget embutível mora em `widget.html` (entrada própria sem
roteador, login ou cliente Supabase — hash com token não planta
sessão), única página liberada no nginx do Docker
(`frame-ancestors *`, `connect-src 'self'`, `try_files =404`), e o
service worker offline não devolve mais o app no lugar do widget.
Prova: unitários da trava/cabeçalhos + E2E com página hospedeira de
outra origem (embutir, trocar hash, token falso). Não verificado:
imagem Docker rodando (sem Docker nesta máquina — cabeçalhos provados
por leitura/teste do `nginx.conf`, não contra o nginx ao vivo).
Antes, no mesmo dia: **28/12/2026** (v8.25.0, Onda 3 do sprint) — revisão
independente do Claude Code Pro sobre a v23 (conversão vinculada +
matriz no servidor) e o cliente: achados corrigidos na mesma onda
(e-mail não confirmado recebendo chamado, e-mail falso no chat
injetando chamado em terceiro, regex de "RPC ausente" largo, corrida
de idempotência). A v23 está versionada e provada no harness local
(223 verificações no harness local), mas **ainda não executada no projeto publicado**
(cadeia executada até a v22) — até o dono rodar no painel, conversão e
matriz se comportam como antes, com aviso. Antes: **27/12/2026** (v8.18.1) — maratona de revisão em
3 ondas (v8.16–v8.18, lentes independentes de solicitante, técnico,
backend/e-mail, performance e acessibilidade, com Claude Code Pro) e
correção do SSO honesto (v8.18.1: botão corporativo só com o provedor
habilitado de verdade no Supabase Auth, falha fechado — defeito achado
pelo dono testando no iPhone, em que o clique caía na página crua de
JSON do provedor desligado). A cadeia SQL foi executada no projeto
publicado até a **v22** (v21-performance-rls e v22-anexos-pdf-log em
27/12/2026). Antes: **26/12/2026** (v8.15.1) — checklist de segurança de
11 itens enviado pelo dono (rotas com login, token que expira, limite de
login, senha com hash, dados isolados/IDOR, chaves protegidas, entrada
validada, upload limitado, erros escondidos, limite de gasto em API de
IA, backup), verificado item a item com evidência de código, testes
(unitários, E2E e `npm run test:banco`), histórico do git e lente
independente do Claude Code Pro. Resultado: 7 feitos, 1 não se aplica
(sem API de IA paga — assistente é local, gasto zero), 3 parciais por
dependerem do Supabase/plano, não do código: limite de login é o rate
limit do Supabase Auth (o app só traduz o erro; CAPTCHA exige chave
própria), backup do banco real depende do plano do Supabase (plano
gratuito não tem backup automático — o app exporta/restaura JSON dos
cadastros locais e documenta isso sem fingir), e expiração/refresh do
JWT são do Supabase Auth. Achado corrigido na v8.15.1: erro cru da RPC
de anonimização ia à tela; agora é mensagem genérica. **Não verificado
nesta conferência**: painel do Supabase (rate limits, CAPTCHA, backups
do plano), banco real ao vivo e aparelho físico — a conclusão de RLS
vale para a cadeia SQL executada em ordem (até a v22, executada em
27/12/2026; rodar script antigo depois enfraquece
policies, ver resíduos). Antes: auditoria de **24/12/2026** (onda 3,
v8.10.0) — varredura de segurança/qualidade sobre v8.1–v8.9 em 6 lentes
independentes (RLS/cargos, XSS/injeção, vazamento entre
empresas/papéis, outbox/sync, auth/MFA/sessão, qualidade/performance),
com escopo/limites declarados antes dos achados e evidência por sonda
reproduzível. Correções de app na v8.10.0; correções de banco em
`supabase/v18-auditoria-onda3.sql`, executada no projeto publicado em
24/12/2026 (depois v19-perfil e v20-cargo-admin, em 26/12/2026). Antes:
revisão completa do banco em 4 lentes independentes (v8.7.0,
`supabase/v15-revisao-banco.sql` + `v16-completude.sql`, executados no
projeto publicado em 24/12/2026; validação reproduzível em
`npm run test:banco`). A v8.8 ligou a
sincronização das telas nas tabelas da v16 com outbox persistente,
mescla de 3 vias e remoção só por operação explícita. A v8.9 (onda 2)
preparou `supabase/v17-validar-constraints.sql`: valida as 42
constraints NOT VALID da cadeia (v9 §7, v15 §9, v16) inventariando
`pg_constraint` sem lista fixa, com falha isolada por constraint e
relatório de violadores — sem alterar dado. Provado localmente
(`npm run test:banco`, hoje 223 verificações no harness local, com a cadeia até a v23 — no projeto publicado, só até a v22 executada: inventário exato, dados nos
limites, 42 violadores rejeitados, violador antigo isolado); executada
no projeto publicado em 24/12/2026 (42 constraints validadas, depois as
3 novas da v18; 0 NOT VALID restantes). Antes: 23/12/2026, em
duas rodadas de dez varreduras (v7.1.0 e v7.2.0)
(as duas primeiras guiadas por 5 skills de segurança: Claude
Security/Anthropic, OWASP, Supabase official, Cloudflare security-audit e
Trail of Bits supply-chain). Este arquivo registra o modelo de segurança,
o que foi encontrado e corrigido, e o que continua dependendo de quem
administra. Sem maquiagem: defeito conhecido fica escrito aqui.

## Modelo

- **Demonstração sem cadastro**: dados fictícios só no navegador
  (`localStorage`). Não há servidor nem dado real — "invadir" a demo é
  editar o próprio navegador.
- **Conta real (Supabase)**: a chave `anon` no build é pública por design —
  ela só identifica o projeto. Quem protege os dados é o **Row Level
  Security** no Postgres + Auth. A chave `service_role` nunca entra no
  código, no build nem no histórico do git (varredura feita na auditoria).
- **Papel**: conta nova nasce **solicitante**. Técnico só por promoção manual
  do administrador no banco:
  `update public.perfis set papel = 'tecnico', cargo = 'tecnico' where id = '<uuid>';`
  (papel **e** cargo; a v9 mantém os dois coerentes por trigger)
- **Anexos**: bucket privado, caminho com UUID imprevisível, leitura por URL
  assinada de 1 hora. Imagem (PNG/JPG/GIF/WebP), PDF e log/texto, até
  5 MB, sem SVG (validado no app e no bucket; PDF/log no bucket desde
  a v22 executada em 27/12/2026, cliente ligado na 8.23). O upload de
  PDF/log na conta real logada ainda não foi confirmado ponta a
  ponta pelo dono — provado por testes unitários, E2E na demo e
  harness do bucket.
- **Interface**: React escapa texto por padrão; não há
  `dangerouslySetInnerHTML`/`innerHTML`/`eval` no código. CSP sem script
  inline; CSV com proteção contra injeção de fórmula; importações (`.eml`,
  backup) com teto de tamanho e validação antes de aplicar.

## Achados da varredura onda 3 (v8.10.0, 24/12/2026)

Escopo: código do app + cadeia SQL até v16 em Postgres local (PGlite),
por papel (anon/solicitante/outro solicitante/técnico/atendente/auditor/
desativado/admin). **Não olhado**: banco real/PostgREST/Realtime/Storage
reais, painel Auth/Supabase, aparelho físico, dependências além do óbvio,
carga multiusuário real. Nada de "tudo certo": o que resistiu está no
relatório da onda; o que resta aberto, abaixo e nos resíduos.

- **Alto (app, corrigido):** nota interna vazava para o rascunho de
  resposta sugerido ao solicitante (solução do chamado parecido não
  excluía `interna`) e chamados de empresa que desligou o assistente
  alimentavam parecidos/sugestão de outra empresa.
- **Alto (banco, v18 pendente):** aprovação nascia aprovada pela API
  (atendente inseria `estado='aprovada'` com solicitante forjado; etapa
  nascia aprovada com `por_id` do admin). Triggers da v18 forçam
  pendente e congelam a identidade da solicitação.
- **Alto (app+banco):** retenção LGPD "anonimizar" na conta real não
  anonimizava (update comum não alcança comentários/histórico/anexos,
  trigger congelava `solicitante_id`, auditoria guardava o dado). Agora:
  RPC `anonimizar_chamado` (só admin/sênior, só fechado) mascara tudo,
  expurga a cópia-sombra da auditoria e devolve os caminhos dos anexos
  para o app apagar do Storage; sem a v18, o app avisa e não finge.
  No local, nome do solicitante sai de título/descrição/comentários/
  histórico/campos (antes sobrava).
- **Alto/médio (app, corrigido):** MFA falhava aberto — erro/timeout na
  checagem AAL entrava sem código, e o fluxo de recuperação de senha
  pulava o desafio. Agora é fail-closed, com tela de tentar de novo/sair;
  recovery só define a senha e entra pela porta normal (MFA pedido).
- **Médio (banco, v18 pendente):** chat forjava mensagem `autor='sistema'`
  com nome/texto livres e aceitava mensagem em conversa encerrada;
  atendente/auditor liam caixa de e-mail, contratos, solicitantes
  importados, ativos/CMDB, integrações, regras, ITIL e buscas sem
  resultado pela API, fora da matriz de cargos; conta desativada ainda
  enumerava a equipe e lia o próprio chamado/conversa/artigos.
- **Médio (app, corrigido):** mascaramento PII deixava passar CPF
  espaçado/com barra, cartão agrupado/colado, CNPJ colado e fixo colado;
  merge copiava histórico/anexos/seguidores do duplicado para o principal
  (visível ao solicitante dele); correlação de chamados era O(n²) no
  render (1.000 recentes ≈ 25 s) — índice invertido + teto + memo;
  importação CSV sem tetos (célula de 5 MB, 100 mil colunas, cabeçalho
  duplicado silencioso, garantia 31/02 aceita).
- **Baixo (corrigido):** atribuição herdava `tecnicoId` do técnico
  anterior; outbox aceitava `apagar` forjado para qualquer tabela
  (whitelist agora); widget sem `sandbox` no iframe; MCP/SDK devolviam
  comentário sem o campo `interna` (agente não distinguia nota interna);
  tags/pausas sem teto de tamanho no banco (v18, NOT VALID).
- **Resistiu (provado por sonda):** XSS (sem HTML cru; artigos são texto
  puro via React; exportação CSV neutraliza fórmula), status público
  recortado, solicitante não forja autor/status/empresa nem lê nota
  interna, técnico não se promove nem aprova a própria mudança, webhook
  exclui nota interna, SSO sem open redirect, outbox com escopo por conta.

**Continua aberto:** executar v17 e depois v18 no banco real (com o
inventário conferido antes — a divergência de 22 nomes da onda 2 segue
sem explicação) — *correção de registro (27/12/2026): v17→v18→v17 foram
executadas no projeto publicado em 24/12/2026, e a cadeia seguiu até a
v22 em 27/12/2026; o restante desta lista continua valendo*; técnico sem escopo de empresa (equipe central única;
se virar MSP, é vazamento); MFA não obrigatório para todas as contas;
webhook simulado (disparo real exige anti-SSRF + segredo); widget sem
login e presença entre aparelhos locais; clickjacking no GitHub Pages;
termo de busca sem resultado pode conter dado pessoal digitado (leitura
agora restrita a quem cuida da base); matriz de cargos editável da tela
não reflete no banco (policies impõem o padrão) — *atualização: a
v23 resolve isso no sentido de apertar (ADR 0006), mas está
versionada e **não executada** no projeto publicado; até o dono
rodar no painel, vale o piso por cargo*; retenção não cobre
caixa de e-mail nem solicitantes importados.

## Achados da revisão do banco de 24/12/2026 (v8.7.0)

- **Crítico (drift):** o banco real tinha 3 policies permissivas fora da
  cadeia (`anexos_insert`, `historico_insert`, `perfis_select`, todas
  `true` para autenticado) que anulavam as restritivas por OR. A v15 as
  derruba. Lição registrada: conferir `pg_policies` contra o repo a cada
  execução — policy criada no painel não aparece no git.
- **Alto:** auditor escrevia/apagava nas tabelas v12–v14; `meu_cargo()`
  ignorava desativação; mudança ITIL nascia aprovada pela API. Corrigidos
  na v15 (escrita por cargo conforme a matriz; app não sincroniza como
  auditor).
- **Continua aberto, sem maquiagem:** técnico não tem escopo de empresa
  (equipe central única é a decisão atual — se virar MSP, é vazamento
  entre empresas); cadastro aberto/domínio corporativo dependem do
  painel Auth; presença entre aparelhos e widget sem login seguem locais
  até Realtime/endpoint com rate limit. (Fechados na v8.8: outbox
  persistente com retry, mescla de 3 vias sem descartar edição não
  enviada, fim da remoção por diferença de coleção, paginação real sem
  corte em 1.000 linhas e sincronização das telas nas tabelas da v16
  com a matriz de cargos espelhada no cliente.)

## Achados da auditoria de 23/12/2026

| # | Severidade | Achado | Estado |
|---|-----------|--------|--------|
| 1 | Crítica | Cadastro permitia escolher papel "técnico" → qualquer pessoa lia/alterava todos os chamados da conta real | Corrigido no app e no SQL (`schema.sql` + `supabase/v8-seguranca.sql`); **falta executar a v8 no projeto publicado** |
| 2 | Crítica | Policies de leitura `using (true)` em chamados/comentários/histórico/anexos → qualquer conta logada lia tudo pela API, mesmo com a tela escondendo | Corrigido no SQL; **falta executar a v8** |
| 3 | Alta | Bucket de anexos público com caminho previsível (`uid/timestamp-nome`) | Corrigido: privado + UUID + URL assinada; a parte do bucket entra com a v8 |
| 4 | Média | Autor podia editar o próprio comentário via API (inclusive mover de chamado) | Policy removida na v8/`schema.sql` |
| 5 | Média | Perfis de todos legíveis por qualquer conta | Restrito na v8/`schema.sql` |
| 6 | Média | Sem CSP; script inline no `index.html` | Corrigido (CSP em meta + nginx; tema em arquivo externo) |
| 7 | Baixa | Anexo aceitava qualquer `image/*` (inclusive SVG) | Lista fechada PNG/JPG/GIF/WebP |
| 8 | Baixa | Restauração de backup sem teto de tamanho | Teto de 10 MB / 5.000 chamados |
| 9 | Baixa | Senha mínima de 6 caracteres | 8 na interface; reforçar também no painel do Supabase |
| 10 | Alta | Storage: qualquer conta logada listava e baixava todos os anexos | Policy por dono/técnico/solicitante do chamado na v8 §5; **falta executar a v8** |
| 11 | Alta | INSERT de chamado sem restrição: já resolvido, nota 5, técnico e código forjados | Trigger de blindagem na v8 §5 |
| 12 | Média | UPDATE reescrevia solicitante/satisfação; anexo injetável em comentário alheio com URL externa; histórico sem autor | Triggers/policies na v8 §5 |
| 13 | Média | Backup adulterado derrubava a tela para sempre; ReDoS no `.eml`; cargo herdado por nome na conta real; exportação LGPD por substring; salvar filtrado por empresa apagava as outras | Corrigido no app (v7.0.2) com testes |
| 14 | Média | Headers do nginx nunca emitidos (herança de `add_header`); SW cacheava navegação sem checar status; `.env.*` fora do `.gitignore` | Corrigido (v7.0.2) |
| 15 | Alta | Cadastros da conta real no navegador eram por escopo genérico: outro usuário no mesmo navegador herdava dados | Chave por `usuario.id` (v7.1.0). Decisão v7.2.0: sair **não** apaga os cadastros do próprio usuário — o escopo por id já isola; apagar destruía macros/catálogo a cada logout |
| 16 | Média | Backup/storage com validação rasa (enum, data inexistente, contador negativo, id duplicado, parcial) | Schema profundo único para backup e storage; parcial recusado (v7.1.0) |
| 17 | Média | `.eml` com regex quadráticas residuais e caracteres bidi/controle em nome/assunto | Parser linear com tetos e limpeza (v7.1.0) |
| 18 | Média | Anexo confiava no tipo declarado; imagem de qualquer host do Storage renderizava | Magic bytes + teto de pixels antes de decodificar; host exato do projeto (v7.1.0) |
| 19 | Média | Sem recuperação de senha; domínio permitido era código morto; cadastro enumerava e-mail | `resetPasswordForEmail` + tela, PKCE, `VITE_DOMINIOS_PERMITIDOS` ligado, erro genérico (v7.1.0) |
| 20 | Alta | SQL: auditor escrevia por INSERT/empresas/storage, DELETE aberto nas policies `for all`, código do chamado gerável pelo cliente, colunas v4 forjáveis no INSERT, histórico "Automação" forjável, anexo em comentário alheio | v8 §6 (ordem obrigatória schema → v4 → v6 → v7 → v8); **falta executar a v8** |

| 21 | Alta | Refresh de token zerava a tela e nada recarregava; PDF de relatórios personalizados saía em branco; dashboard O(n²) a cada render; `removerTags` quadrático com `<a` repetido | Dedupe de sessão, CSS print corrigido com E2E, amostra+TF-IDF único+memo, janela limitada (v7.2.0) |
| 22 | Média | Schema de backup não espelhava limites de domínio; chave `constructor` derrubava telas; LGPD por nome/substring; cargo local vencia o servidor; marcador `[regra:]` forjável; anexo real com EXIF; `listarChamados` truncava em 1.000 | Faixas/enums no schema, `hasOwn`, LGPD por id + resíduos, precedência do servidor, prefixos barrados no SQL, anexo reencodado, paginação por `range` (v7.2.0) |
| 23 | Alta | SW aceitava HTML qualquer da origem como shell offline (cache poisoning); papel×cargo dessincronizavam pela promoção oficial; atendente N1 era quase admin no banco; auditoria vazava por jsonb o e-mail revogado por coluna | SW confere URL/content-type; trigger de coerência + policies por cargo + auditoria mascarada/restrita na **v9** (v7.3.0); **falta executar v8 e v9 no projeto publicado** |
| 24 | Média | Sub-recursos ignoravam a empresa; `ativo=false` não desligava técnico; upload/comentário/histórico sem quota; anexo impossível de apagar; técnico gravava código/datas/contadores/empresa/nota; excluir usuário impossível sem cirurgia; clickjacking na demo (GitHub Pages sem header) | `pode_ver_chamado` com empresa, quotas, DELETE de anexo, blindagem do técnico e `on delete` na v9; paliativo anti-frame no app — defesa completa exige host com headers (nginx já manda DENY) |
| 25 | Média | Fuzz/DoS: campo de 60k via backup travava macro/CSV/render; bidi/zero-width fora do e-mail; `.eml` adversarial congelava a aba; aba velha revertia resolução; Supabase lento sem timeout na maioria das chamadas | Tetos alinhados à UI com truncamento, limpeza de texto em todo caminho, parser linear, merge por campo entre abas, timeout/abort central (v7.3.0, com testes) |

Resíduos honestos da v7.3.0: **v8 e v9 não executadas no banco real** (a
conta real publicada continua com o desenho anterior até o administrador
rodar schema→v4→v6→v7→v8→v9 — runbook em `docs/backend.md`) — *correção
de registro (27/12/2026): schema–v9 foram executados em 23/12/2026 e a
cadeia seguiu até a v22 em 27/12/2026; os demais resíduos abaixo
continuam valendo*; CI fora do
repositório por escopo `workflow` do dono; clickjacking residual na demo
do GitHub Pages apesar do paliativo; webhook continua **simulado** —
disparo real exige resolver o destino no remetente e conectar no IP
validado (anti-SSRF de verdade), além de segredo por webhook; troca de
senha sem reautenticação depende de ligar "Secure password change" no
painel; anon key legada (JWT até 2036) deve migrar para publishable key
quando o painel oferecer.

Verificado e **ok** na auditoria: nenhum segredo no histórico do git (só a
chave `anon`, pública); sem XSS por HTML cru; sessão do Supabase com refresh
automático; service worker não cacheia chamadas ao Supabase; artigos da base
são o único conteúdo legível sem login no projeto publicado (são o conteúdo
público da central de ajuda); chamados/comentários/perfis retornam 0 linhas
para acesso anônimo.

## O que ainda depende de quem administra (não é código)

0. ~~**Executar a v17 e depois a v18** no projeto publicado (nessa ordem)~~
   — **executado em 24/12/2026** (v17→v18→v17; cadeia até a v22 em
   27/12/2026). Registro histórico do que era o passo:
   conferindo o inventário antes e parando se divergir — roteiros em
   `workspace/proactivity/helpdesk-pro-banco-2026-12-24/` (v17) e
   `workspace/proactivity/helpdesk-pro-auditoria-2026-12-24/` (v18).
   Sem a v18, aprovação forjada, chat de sistema forjado, leitura fora
   da matriz e conta desativada lendo continuam valendo no banco real,
   e anonimizar pela retenção avisa que não fez. Depois da v18,
   reexecutar a v17 valida as 3 constraints novas.
1. ~~**Executar `supabase/v8-seguranca.sql`** no SQL Editor do projeto~~
   — **executado em 23/12/2026** (schema–v9). Registro histórico:
   publicado, na ordem schema → v4 → v6 → v7 → **v8 por último** — sem
   isso, os achados 1–5 e 20 continuam valendo no banco real, mesmo com o
   app corrigido. Depois, revisar `perfis`: rebaixar qualquer conta técnica
   que não deveria ser técnica, e conferir as policies com a consulta de
   conferência no fim da v8.
2. Painel do Supabase → Auth: manter confirmação de e-mail ligada, senha
   mínima ≥ 8, e avaliar rate limit/CAPTCHA se o cadastro abrir ao público.
   Links de e-mail valem 24h (*Email OTP expiration* = 86400) e concluem
   só no clique do botão da rota `#/confirmar` (`verifyOtp` com
   `token_hash`) — GET de scanner/prefetch não consome; o retorno
   implícito dos links do painel é capturado antes do cliente PKCE e
   aplicado com `setSession`, sem trocar outra sessão em silêncio
   (escolha explícita "Continuar como …"). Erro de login não distingue
   conta não confirmada de senha errada (anti-enumeração), mas a saída
   de reenvio é genérica e sempre visível após o erro.
3. ~~Executar `v12.sql` → `v13.sql` → `v14.sql`~~ — **executado em
   24/12/2026**. Registro histórico: (nesta ordem, depois de
   v10/v11 já executados em 23/12/2026) para os cadastros das ondas 3–5
   morarem no banco; sem elas, o app detecta, avisa e mantém esses
   cadastros no navegador. As migrações são idempotentes e transacionais.
   A cadeia schema → v14 foi validada num Postgres local (duas passadas)
   com RLS testada por papel: anon só lê status público (histórico
   filtrado pelo serviço pai), solicitante não vê nota interna,
   rascunho/arquivado/artigo de outra empresa, CMDB nem governança;
   técnico desativado (`perfis.ativo = false`, coluna criada na v10)
   perde o acesso da equipe; autor de chat e avaliação NPS/CES não se
   forjam.
4. Habilitar provedor SSO (Google/Microsoft) se for usar login corporativo.
5. Validar Realtime no navegador e revisar backups do plano Supabase
   (o plano gratuito não tem backup automático do banco — plano pago
   ou dump agendado são decisão/custo do dono; o JSON do app cobre só
   os cadastros locais).
7. **Executar `supabase/v23-conversao-e-matriz.sql`** no painel,
   conferindo antes a matriz de permissões salva em
   `cargos_permissoes` (a v23 semeia o padrão só onde não há linha e
   não sobrescreve edição do admin). Até executar, conversão de
   e-mail/chat nasce no nome de quem converteu, com aviso, e retirar
   permissão na tela não fecha a escrita no servidor. Provada no
   harness local (223 verificações); nenhuma onda executa SQL no
   banco real sem o dono.
6. ~~**Executar `supabase/v21-performance-rls.sql`** (Onda 2, v8.17) no SQL~~
   — **executada em 27/12/2026**, junto com a
   `supabase/v22-anexos-pdf-log.sql` (bucket de anexos aceita PDF/texto
   além de imagem; a parte do cliente ligou na 8.23 — validação de
   conteúdo no cliente e cartão de arquivo na galeria). Registro
   histórico do passo:
   Editor: índices nas 36 FKs sem índice líder + composto quente de
   `chamados` e reescrita programática das 212 policies para a forma
   `(select auth.uid())`/`(select helper())` (InitPlan em vez de chamada
   por linha). Idempotente e transacional; conferir o NOTICE com a
   contagem de policies reescritas. Sem ela nada quebra — só fica mais
   lento conforme a base cresce. Provado no harness local
   (`npm run test:banco`, 199 verificações): cadeia inteira + v21 duas
   vezes, nenhuma chamada não-envolvida sobrando, nenhuma FK sem índice,
   InitPlan no EXPLAIN e matriz negativa papel × operação depois da
   reescrita (outro solicitante não lê/edita/apaga chamado alheio nem
   nota interna; auditor não comenta; anon não lê chamados; dono e
   técnico continuam lendo). Helpers com argumento de coluna
   (`pode_ver_chamado(id)`) e `auth.uid()` dentro de função/trigger ficam
   como estão de propósito: dependem da linha ou são uma chamada por
   operação. **Não executada no banco real nesta onda** (executada em
   27/12/2026 — ver a correção no início deste item).

## Resíduos conhecidos (aceitos e documentados)

- Depois da v8 §5, anexo só é legível pelo dono da pasta, técnico ou
  solicitante do chamado. Antes de executá-la, vale o achado 10.
- Anexo PDF/log (8.23): a conferência de conteúdo (assinatura `%PDF-`,
  texto sem binário/HTML disfarçado, imagem reencodada) é do cliente.
  No servidor, o bucket privado confere MIME da lista fechada
  (imagem/`application/pdf`/`text/plain`, sem SVG), teto de 5 MB e a
  pasta do dono; quem chama a API direto com a própria sessão poderia
  subir conteúdo forjado com MIME da lista. A defesa continua sendo:
  URL assinada temporária em outra origem, extensão do caminho
  conferida pelo cliente antes de virar link (`urlAnexoSegura`) e
  leitura só por dono/técnico/solicitante do chamado. Varredura de
  conteúdo no servidor (antivírus/Edge Function) é custo/decisão do
  dono, documentada e não simulada.
- Histórico registrado pela API agora carrega autor e data do servidor
  (v8 §5); a linha continua possível no próprio chamado, mas atribuível.
- Cargos finos (auditor, atendente etc.) são aplicados na interface e, com a
  `v7.sql` + v8 §6, o auditor não escreve no banco. A matriz no
  servidor entrou na v23 (policies restritivas que só apertam, ADR
  0006), **versionada e ainda não executada** no projeto publicado:
  até o dono executar no painel, vale o piso fixo por cargo; mesmo
  depois, ativos/artigos/empresas/backup ficam fora da amarração, de
  propósito (ADR 0006).
- Restrição de domínio de e-mail (`VITE_DOMINIOS_PERMITIDOS`) é só na tela;
  imposição de verdade é Auth Hook no painel do Supabase.
- Quota de 50 chamados/dia por solicitante entra com a v8 §6 (trigger).
- GitHub Pages não permite cabeçalhos HTTP: a CSP vai em `<meta>` e
  `X-Frame-Options`/`frame-ancestors` só existem no deploy Docker/nginx.
- MFA TOTP disponível na conta real (8.5): ativar/desativar em *Segurança
  da conta* e desafio no login (aal1 → aal2) via Supabase Auth. Depende de
  TOTP permitido no painel do projeto (Authentication → MFA); sem isso, o
  app explica o que ligar. Não é obrigatório para todas as contas — cada
  pessoa ativa na própria conta.

## Como reportar

Achou algo? Abra uma issue no repositório **sem** dados reais de terceiros,
ou fale direto com o mantenedor. Não teste contra contas/dados de outras
pessoas — a demonstração local existe para isso.
