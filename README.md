# HelpDesk Pro — Central de chamados de suporte de TI

Sistema de chamados de suporte técnico com controle de SLA, fluxo de atendimento e a tela **Hoje** de métricas. Construído para demonstrar, na prática, como funciona a operação de um help desk: abertura de chamado pelo solicitante, triagem por prioridade, atribuição de técnico, atendimento com comentários e encerramento dentro do prazo.

**Demo:** **https://joaovitorpru.github.io/helpdesk-pro/** — entre com a conta real ou toque em **Só quero conhecer — demonstração sem cadastro** (perfis de exemplo locais, recolhidos abaixo do login). Recrutador não precisa confirmar e-mail para conhecer o sistema.

![Tela de login](docs/screenshots/login.png)

![Hoje — o que precisa do técnico agora](docs/screenshots/dashboard.png)

![Tela da solicitante — Meus chamados](docs/screenshots/solicitante.png)

## O problema

Empresas pequenas e médias costumam controlar pedidos de suporte por e-mail, WhatsApp ou planilha. O resultado: chamado se perde, ninguém sabe o que é urgente, não há prazo de atendimento e o gestor não enxerga onde a fila trava. O HelpDesk Pro organiza esse fluxo em uma fila única, com prioridade, responsável e prazo (SLA) visíveis para todo mundo.

## Funcionalidades

- **Login simples, uma ação principal**: conta real primeiro e sozinha (e-mail, senha, **Entrar**; *Esqueci minha senha* e *Criar conta* como links discretos, SSO corporativo discreto — botão só aparece com o provedor habilitado no Supabase) e demonstração local sem cadastro recolhida abaixo, atrás do botão **Só quero conhecer** — mesma ordem no computador e no celular, sem abas, sem formulário de e-mail da demo e sem SSO simulado
- **Experiência separada por papel, inclusive na demonstração**: o **técnico** vê a operação completa (tela **Hoje**, fila, quadro kanban, ações rápidas, relatório, escalonamento); a **solicitante** entra numa tela própria de quem pede ajuda — saudação com avatar e frase de situação, convite com botão grande de abrir chamado, **Meus chamados** em painel (estado vazio acolhedor quando não há nenhum) e ajuda em cartões tocáveis com status em linguagem simples ("Aguardando atendimento", "Sendo atendido", "Concluído"), acompanhamento e comentários, avaliação ao resolver e artigos para tentar resolver sozinha. Ela só enxerga os próprios chamados, sem a tela **Hoje**, fila geral nem botões de gestão — na conta real, o RLS do Supabase impõe a mesma regra no banco (cadeia SQL executada no projeto publicado até `supabase/v22-anexos-pdf-log.sql`, em 27/12/2026; a v23 está versionada e aguardando o dono executar no painel; para um projeto novo, a ordem completa e obrigatória está em [`docs/backend.md`](docs/backend.md) — ver `SECURITY.md`). Trocar de perfil na demo (sair e entrar com o outro) mostra os dois lados
- **Abertura de chamado** com título, descrição, categoria, prioridade e departamento, com validação de qualidade da descrição
- **Fila de chamados** com busca e filtros por status, prioridade, categoria e "só ativos" — ativos e mais urgentes primeiro
- **Fluxo de atendimento** com transições controladas: `Aberto → Em atendimento → Resolvido → Fechado` (com reabertura), sem pular etapas
- **SLA por prioridade** — Crítica 4h, Alta 8h, Média 24h, Baixa 72h — com estados *dentro do prazo*, *em risco* (≥75% do prazo consumido), *vencido*, *cumprido* e *estourado*; pode correr 24×7 ou só em **horário comercial** (veja a 4.0 abaixo)
- **Atribuição de técnico** e histórico completo de eventos de cada chamado
- **Meu perfil** (menu da conta / folha **Mais**, os dois papéis): **foto de perfil** (recorte quadrado e redução no navegador, PNG/JPG/WebP/GIF até 8 MB), **nome de exibição**, e-mail somente leitura, **troca de senha** com a sessão logada e **tema** claro/escuro. A foto aparece na saudação, no menu da conta, nos comentários e nas listas, com iniciais de reserva. Na **conta real**, nome e foto salvam no Supabase (bucket privado `avatares`, escrita só na pasta do dono — exige `supabase/v19-perfil.sql` executado — já executado no projeto publicado em 26/12/2026; num projeto novo sem ele, a tela avisa e e-mail/senha/tema funcionam); na **demonstração**, foto e nome ficam só neste navegador, rotulados, sem chamar o servidor
- **Comentários** entre solicitante e técnico dentro do chamado
- **Hoje** (antes Dashboard): primeiro a lista "Precisa de você agora" (vencidos, em risco e sua fila), 3 números em texto e os gráficos recolhidos em "Ver números e gráficos", com filtro de período (hoje / esta semana / este mês / tudo):
  - **Alerta de SLA vencido** em destaque no topo, com os chamados mais atrasados clicáveis
  - Cartões de chamados ativos, SLA vencido/em risco, tempo médio de resolução, % de SLA cumprido e **taxa de reabertura** (qualidade, não só velocidade)
  - Fila priorizada e gráficos por prioridade e categoria
  - **Chamados abertos por dia da semana** — enxerga os dias de pico para montar escala
  - **Tempo médio de resolução por categoria** — mostra onde a fila trava
  - **Ranking de técnicos** por chamados resolvidos no período, com tempo médio de cada um
- **Dados de exemplo realistas** de suporte (Windows, Microsoft 365, impressora, rede, Active Directory, hardware): 20 chamados contando uma história coerente (19 espalhados por ~25 dias e um fechado antigo, exemplo da retenção LGPD) — todos os status (inclusive *Aguardando solicitante* com o relógio de SLA pausado), SLA dentro do prazo, em risco e vencido, nota interna com @menção que o solicitante não vê, reaberturas e avaliações variadas — gerados com datas relativas para a demo nascer viva a qualquer momento (coerência travada em `src/lib/seed.test.ts`)
- **Base de conhecimento** com 45 artigos de suporte nível 1/2 em 10 categorias (Microsoft 365, Windows, Rede, Hardware, Impressora, Active Directory, Segurança, Telefonia, Sistemas e Backup), cada um com sintomas, causa provável, passo a passo e quando escalar; tela agrupada por categoria com contagem, mais consultados e busca; ao abrir um chamado, o sistema **sugere artigos pelo título/descrição/categoria** e permite encerrar ali mesmo se o artigo resolver — menos chamado repetido na fila
- **Anexo de imagem, PDF ou log** no chamado e nos comentários (print do erro com Ctrl+V, relatório em PDF, arquivo `.log`/`.txt`), até 5 MB cada na conta real: imagem com preview e ampliação, PDF/log em cartão de arquivo com nome/tamanho e abrir/baixar. O conteúdo é conferido de verdade (magic bytes e reencode sem EXIF na imagem, assinatura `%PDF-` no PDF, texto sem binário/HTML disfarçado no log) — SVG e executável ficam fora. Na demonstração o PDF/log fica neste navegador, com teto honesto de 1 MB dito na tela
- **Avaliação de satisfação** de 1 a 5 estrelas pelo solicitante, com média na tela **Hoje**
- **Quadro kanban arrastar-e-soltar** por status (Aberto / Em atendimento / Resolvido / Fechado), respeitando a máquina de estados: coluna inválida sinaliza em vermelho e explica o que é permitido; alternativa por botões/teclado em cada cartão
- **Ações rápidas na fila e no quadro**: assumir o chamado e avançar o status sem abrir o detalhe, com **confirmação antes de fechar**
- **Notificações internas** (sininho com contador): chamado atribuído a você, SLA em risco/vencido e comentário novo, com lidas persistidas por usuário
- **Filtros salvos** na fila (inclui "Meus urgentes" e "Sem técnico" prontos)
- **Acabamento de produto**: ícones Lucide, tipografia Figtree, avatares com iniciais coloridas, estados vazios ilustrados, skeleton só durante carregamento real (o artificial foi removido na 8.15), animações suaves (desligadas com `prefers-reduced-motion`) e números da tela **Hoje** animados
- **Modo escuro** persistido, respeitando a preferência do sistema
- **Busca global (Ctrl+K)**, atalhos de teclado (`n`, `c`, `d`, `k`, `/`, `?`), toasts de confirmação e barra de SLA consumido no detalhe
- **Exportação CSV** da fila filtrada e do resumo da tela **Hoje**
- **Relatório do período imprimível** (mensal, semanal ou do dia): folha formatada com indicadores, distribuições, tempo médio por categoria, ranking de técnicos e chamados com SLA vencido — imprimir ou salvar em PDF direto do navegador
- **Escalonamento automático de SLA**: chamado de prioridade alta/crítica parado em *Aberto* após 25% do prazo consumido sobe de prioridade (alta → crítica) e a gestão é avisada por notificação interna, com registro no histórico do chamado; regra pura testada, aplicada uma única vez por chamado
- **Sugestão de resposta para o técnico**: no detalhe, o sistema reconhece o artigo da base relacionado ao chamado e monta um rascunho editável de resposta com os passos do artigo — sem API paga, o técnico revisa antes de enviar
- **PWA instalável**: manifest, ícones (incl. maskable e Apple touch), service worker com cache do app shell (abre offline; dados do Supabase nunca são cacheados), botão **Instalar app** (prompt nativo no Android/Chrome e passo a passo no iPhone) e metadados Open Graph para compartilhar o link
- **Mobile pensado para o polegar** (celular, ~390px): barra superior fina, navegação inferior com botão **Novo** central elevado, alvos de toque de 44px ou mais, letra nunca abaixo de 12px e campos com 16px (sem zoom automático do iPhone); na fila, busca em destaque e filtros numa **gaveta inferior** — o primeiro chamado aparece sem rolar; no quadro, **chips de status** guiam as colunas sem depender de arrastar; no detalhe, ações de status fixas acima da navegação; login compacto com os perfis visíveis sem rolar
- **Dois modos de operação na mesma publicação**: demonstração local (localStorage, sem cadastro) e **Supabase de verdade** — Postgres, Auth com e-mail/senha, Row Level Security por papel, Realtime e Storage para anexos (veja abaixo)
- Persistência local no navegador no modo demo, com botão para restaurar os dados de exemplo; sincronização entre abas com aviso em tempo real

### Novidades da 4.0 — os 10 diferenciais

A navegação do técnico tem 5 destinos diários (**Hoje**, **Chamados**, **Entrada** — e-mail e chat em abas —, **Base de conhecimento** e **Busca rápida**) e três hubs fechados por padrão (**Operação**, **Gestão**, **Configuração**); aplicativo, LGPD, central pública, tema e sair moram no menu da conta. No celular, a folha **Mais** agrupa os mesmos hubs. A solicitante vê só **Início**, **Serviços**, **Ajuda** e o botão **Novo chamado**.

1. **E-mail → chamado** — *Caixa de e-mail* com 5 e-mails de exemplo realistas e **importação de `.eml`** (remetente, assunto e corpo, com MIME multipart, quoted-printable e cabeçalhos codificados; a citação da mensagem anterior é cortada). Cada e-mail chega já triado; o técnico ajusta categoria/prioridade e converte em chamado. Assunto com `[CH-1045]` é reconhecido como resposta e vai **para a conversa do chamado existente**, sem duplicar. No detalhe, o técnico pode **responder como e-mail**: aparece a prévia do e-mail de saída (para, assunto `Re: [CH-x] …`, corpo com rodapé) e o envio fica registrado no histórico — rotulado como simulado.
2. **Macros** — respostas prontas com texto e ações (status, prioridade, *atribuir a mim*), variáveis `{nome}`, `{nome_completo}`, `{codigo}`, `{titulo}` e `{tecnico}` com prévia ao vivo. No detalhe do chamado, **1 clique** aplica as ações e publica o texto; o lápis aplica e deixa o texto para revisar. Respeita a máquina de estados (resolver a partir de *Aberto* passa por *Em atendimento*) e explica o que não pôde aplicar.
3. **SLA em horário comercial** — expediente configurável (padrão seg–sex, 8h–18h) e **feriados nacionais de 2026 e 2027** já calculados (Páscoa pelo algoritmo de Meeus; Carnaval e Corpus Christi como ponto facultativo desligável; feriados da empresa/municipais). O SLA de resolução pode correr 24×7 (padrão) ou só em horas úteis, pausando à noite, no fim de semana e no feriado; a **primeira resposta** tem meta própria por prioridade (crítica 30 min, alta 1h, média 4h, baixa 8h úteis) e sempre conta em horário comercial. Detalhe e tela **Hoje** mostram meta, relógio pausado e quando retoma.
4. **Catálogo de serviços** — 6 serviços (novo colaborador, desligamento, acesso, software, equipamento, senha/MFA), cada um com **formulário próprio** (texto, texto longo, seleção, data, sim/não; obrigatórios validados) e **SLA próprio**. O chamado nasce com o serviço, as respostas do formulário, categoria/prioridade do serviço e o prazo mais exigente entre o do serviço e o da prioridade. Técnico cria e edita serviços.
5. **Ativos** — cadastro de equipamentos (patrimônio único, tipo, modelo, série, responsável, departamento, **garantia** vigente/vencendo/vencida), vínculo no chamado, **histórico de chamados por equipamento** e alerta de reincidência; a solicitante vê **Meus equipamentos** e escolhe o equipamento ao abrir chamado.
6. **API e webhooks** — documentação dentro do app da **API REST que o Supabase gera** (PostgREST) com `curl` prontos (autenticação, listar, detalhar, abrir, mudar status, comentar, avaliar) e o payload de um Database Webhook; tela de **webhooks configuráveis** (eventos criado, status, atribuído, prioridade, comentado) com **log de disparos simulados** e botão *Testar*.
7. **Motor de regras** — gatilhos por evento (chamado criado, comentário, mudança de status) e **por tempo** (sem resposta humana há X horas), condições simples (categoria, prioridade, status, palavra no texto) e ações (prioridade, atribuir, aplicar macro, notificar a equipe). Configurável na tela, com frase legível, prévia de quantos chamados casam e **log de execuções**. O escalonamento de SLA que já existia virou a **regra de sistema** (liga/desliga, sem duplicar lógica). Uma passada por evento — regra não dispara regra — e cada regra por tempo atua uma vez por chamado.
8. **Triagem automática** — ao digitar o chamado (e em cada e-mail), sugere **categoria e prioridade**, detecta **tom** (negativo/neutro/positivo) e **urgência**, e **explica o porquê** (“o texto cita ‘cliquei no link’…”). A pessoa pode corrigir; o que foi sugerido x escolhido fica registrado. A tela *Automação → Triagem* mostra a **acurácia medida nos 20 chamados de exemplo** (hoje: categoria 85% — 17 de 20; prioridade exata só 40% — 8 de 20; prioridade a no máximo um nível, 95%), os erros um a um e, em uso real, quantas sugestões as pessoas mantiveram — sem maquiar o número.
9. **Central de ajuda pública** — rota `#/ajuda` **sem login** (link no login e na lateral), busca e filtro por categoria nos 45 artigos, leitura, **“Isso resolveu seu problema?”** (um voto por artigo) e contagem de visualizações (uma por sessão). Para o técnico, a aba **Governança** da base mostra mais vistos, menos úteis (com mínimo de votos) e desatualizados (sem revisão há 180+ dias), com “marcar como revisado”.
10. **Docker, auditoria e LGPD** — `Dockerfile` multi-stage + `docker-compose.yml` servindo o build estático no nginx; **trilha de auditoria** (quem fez o quê, quando — chamados, macros, e-mails, configurações, automações, LGPD) com filtros e exportação CSV; em **Meus dados (LGPD)**, exportar tudo o que é seu em **JSON** e, na demo, **apagar seus dados** com confirmação digitada (chamados removidos, comentários e auditoria anonimizados, equipamentos voltam ao estoque).


### Novidades da 5.0 — onda 2 (auditoria + operação)

Depois de uma auditoria aba por aba (desktop/mobile, claro/escuro, dois papéis), entraram cinco frentes de operação:

1. **Chat ao vivo** — visitante/solicitante conversa com a TI; técnico responde pela fila de chat; a conversa vira chamado (com transcrição) ao encerrar ou a pedido. Na demonstração, o visitante simulado e as respostas simuladas são rotulados com selo *simulado*; conversas reais entre abas do mesmo navegador funcionam de verdade. Na conta real, o **chat logado é real e sincroniza entre aparelhos pelo banco** (`supabase/v13.sql`, executado em 24/12/2026); sem login (widget/central), a conversa fica neste navegador, rotulada.
2. **Equipes e filas por departamento** — Suporte N1, Infraestrutura e Sistemas, fila por equipe, transferência entre equipes com motivo no histórico e visão de carga (abertos, vencidos, por técnico).
3. **Contratos e horas** — horas contratadas por departamento/cliente, apontamento de tempo no detalhe do chamado, saldo do mês e alerta em 80% e 100% do consumo.
4. **Aprovação em etapas** — pedidos de compra/acesso (pelo catálogo ou marcados no detalhe) só avançam após aprovação; aprovador aprova/recusa com comentário (recusa exige comentário) e o solicitante acompanha o estado.
5. **Relatórios personalizados** — montar relatório escolhendo blocos/métricas e período, salvar visões nomeadas, exportar CSV e imprimir/salvar em PDF.

Na conta real, esses cadastros sincronizam com o banco: equipes, contratos, aprovações e visões pela v16 desde a 8.8, e o chat logado pelas tabelas da v13 (ver 8.6/8.8 abaixo). Regras puras testadas em `src/lib/` (chat, equipes, contratos, aprovações, relatórios).

### Novidades da 6.0 — onda 3 (assistente, multi-empresa, SSO, marketplace)

1. **Assistente do técnico** — no detalhe do chamado, **resumo automático** (pontos-chave do pedido, o que já foi tentado e próximo passo sugerido), **casos parecidos já resolvidos** com a solução de cada um e **sugestão de resposta** combinando o melhor artigo da base com a solução do caso parecido — sempre com as **fontes declaradas** e nível de confiança, editável antes de enviar. Na tela **Hoje**, **previsão de estouro de SLA** (quem tende a vencer, com probabilidade e motivos) e **volume esperado** dos próximos 7 dias. A busca da base e da central pública virou **aproximada**: entende sinônimos (internet ≈ rede) e erro de digitação de 1 letra (*impresora* acha impressora), dizendo por que cada resultado apareceu.
   **Honestidade:** não é um modelo de IA externo nem agente autônomo. É processamento de texto local e explicável — extração de frases, TF-IDF (similaridade de palavras) e médias históricas, em `src/lib/assistente.ts`. A qualidade da memória é **medida nos dados atuais** e exibida na tela **Hoje** (nos chamados de exemplo, o caso parecido nº 1 era da mesma categoria em 60% das vezes (3 de 5 casos avaliados nos dados de exemplo — amostra pequena, exibida com o denominador)). O técnico sempre pode corrigir, editar ou ignorar.
2. **Multi-empresa** — organizações/clientes separados na mesma operação (na demo: Vetor Contabilidade, Clínica Vitta Saúde e Transportes Horizonte, com os 20 chamados divididos entre elas). O técnico tem **seletor de empresa** na barra lateral (no celular, no topo) que recorta a tela **Hoje**, fila, contratos, ativos e relatórios; a tela **Empresas** mostra chamados, abertos, SLA vencido e satisfação de cada uma, com cadastro/editção. A **solicitante só vê a própria empresa** — o isolamento é regra pura testada (`src/lib/empresas.ts`), aplicado antes de qualquer tela. Na conta real, `supabase/v6.sql` (executado no projeto publicado em 23/12/2026) cria a tabela `empresas`, a coluna `empresa_id` e policies de RLS com o mesmo isolamento no banco; o app detecta a coluna e segue funcionando sem a migração num projeto novo.
3. **Login corporativo (SSO)** — botões **Google Workspace** e **Microsoft 365**, discretos, só na conta real e **só quando o provedor está habilitado de verdade no Supabase**: a tela pergunta ao Auth (`GET /auth/v1/settings`, campo `external`) e falha fechado — sem confirmação, nenhum botão aparece (8.18.1; antes, com o provedor desligado, o clique caía na página crua de JSON do Supabase, defeito achado testando no iPhone em 27/12/2026). Com o provedor ligado, o clique revalida antes de redirecionar e chama o `signInWithOAuth` de verdade. Falta só habilitar o provedor no painel (passo a passo abaixo); ao habilitar, o botão aparece sozinho, sem novo deploy.
4. **Marketplace de integrações** — aba nova em *API e webhooks* com 12 integrações (comunicação, identidade, dados, desenvolvimento) e **estado honesto** de cada uma: *Conectada* (API REST e chat logado — reais neste produto; caixa de e-mail é simulada/importação `.eml` e o disparo de webhook pelo app é simulado, rotulados na tela), *Disponível/Conectada (simulação)* (Slack, Teams, Jira, Zapier/Make, Power BI, SSO — conectar registra quem/quando, nenhuma chamada real sai do navegador, e o cartão diz o que falta) e *Exige custo aprovado* (WhatsApp oficial — nunca ligado por conta própria).

![Empresas](docs/screenshots/empresas.png)

![Marketplace de integrações](docs/screenshots/marketplace.png)

![Resumo automático e casos parecidos](docs/screenshots/assistente.png)

![Números e gráficos do Hoje](docs/screenshots/previsoes.png)

![Login: conta real primeiro, demonstração recolhida](docs/screenshots/login.png)

### Novidades da 7.0 — onda 4 (ITIL, plantão, cargos, backup, aplicativo)

1. **ITIL — Problema e Mudança** — tela *Problemas e mudanças*: problema agrupa chamados recorrentes (com detecção de recorrência por categoria), registra **causa raiz, solução de contorno e solução definitiva** com transições que exigem cada registro, e **resolver/fechar reflete nos chamados ligados** ainda ativos. Mudança registra **risco × impacto** (pontuação 1–9 com leitura), **janela planejada** com detecção de conflito, **plano de retorno obrigatório** para pedir aprovação, aprovação/recusa com comentário e resultado (sucesso/falha) — ligada a chamados e problemas.
2. **Escala de plantão** — quem está de plantão agora por equipe, próximos turnos, **troca de plantão** registrada, carga semanal por técnico e **atribuição automática**: chamado crítico/alto aberto durante o plantão já nasce com o plantonista da equipe (registrado no histórico e na auditoria). Sem plantonista, fica na fila — ninguém é inventado.
3. **Permissões finas por cargo** — administrador, técnico sênior, técnico, atendente (N1), solicitante e **auditor somente-leitura**, com **matriz de 25 permissões editável (hoje são 31, com as áreas que entraram depois)** e cargo por pessoa. É aplicado de verdade: navegação, telas e ações consultam a matriz (auditor não vê “Novo chamado”, não comenta e não altera; atendente não vê automação/backup). A demonstração ganhou os perfis **Beatriz Santos** (atendente) e **Clara Auditora** para sentir a diferença.
4. **Backup e restauração** — arquivo **JSON versionado** (formato + versão + resumo) com chamados e todos os cadastros, **histórico** de exportações/restaurações e restauração com validação, resumo do conteúdo e confirmação digitada. Arquivo errado ou de versão futura é recusado sem tocar nos dados. Na conta real, o backup do banco é o do Supabase — a tela explica e não finge o contrário.
5. **Aplicativo instalável (PWA no máximo)** — manifest com **atalhos do ícone** (Novo chamado, Meus chamados, Central de ajuda, Chat), screenshots de instalação, splash iOS, service worker que **pré-cacheia todos os chunks** (central de ajuda e telas abrem offline depois da primeira visita), **notificação local** com permissão (inclusive em segundo plano) e tela *Aplicativo instalável* com checklist honesto: o que está pronto hoje, o que depende de serviço (push) e o caminho para as lojas (TWA/Capacitor, com custo) sem prometer publicação.

Na conta real, a matriz de cargos sincroniza com o banco desde a 8.8 (`supabase/v16-completude.sql`); problemas/mudanças/plantão ficam neste navegador por enquanto — `supabase/v7.sql` (executado em 23/12/2026) cria as tabelas e a RLS, mas a sincronização dessas telas ainda não foi ligada.

![Problemas (ITIL)](docs/screenshots/itil-problemas.png)

![Mudanças (ITIL)](docs/screenshots/itil-mudancas.png)

![Escala de plantão](docs/screenshots/plantao.png)

![Cargos e permissões](docs/screenshots/permissoes.png)

![Backup e restauração](docs/screenshots/backup.png)

![Aplicativo instalável](docs/screenshots/aplicativo.png)

### Novidades da 8.1 — onda 1 (operação de fila madura)

1. **Distribuição automática (roteamento)** — em *Equipes e filas*, ligue e escolha como o chamado novo sem técnico é distribuído entre os membros da equipe da categoria: **menos carga primeiro** (crítico/alto pesam mais), **rodízio** (um para cada um) ou **quem entende do assunto** (habilidades por técnico/categoria cadastradas na mesma tela), com **limite de chamados ativos por técnico** opcional. Regra de automação e plantão continuam tendo prioridade; se ninguém da equipe tem a habilidade, cai para a menor carga e o motivo diz isso. Toda distribuição **explica o porquê** no histórico do chamado e no aviso na tela. Também dá para distribuir na mão um chamado sem técnico em *Organizar chamado*, no detalhe.
2. **Presença / aviso de colisão** — se outro técnico está **vendo ou respondendo** o mesmo chamado, o detalhe avisa (“Beatriz Santos está respondendo este chamado agora”) para ninguém duplicar o atendimento. **Honestidade:** hoje a presença funciona entre **abas/perfis do mesmo navegador** (localStorage + BroadcastChannel) e a faixa diz isso; entre aparelhos diferentes, o caminho é o **Supabase Realtime Presence**, documentado em `supabase/v10.sql` — ainda não ligado, nada é fingido.
3. **Nota interna com @menção e seguidores/CC** — no campo de resposta, o técnico alterna entre **Resposta ao solicitante** e **Nota interna** (só a equipe vê, com faixa lateral e rótulo). `@Nome` menciona um colega (chips rápidos), que recebe notificação de menção; **seguidores/CC** acompanham e são avisados das respostas públicas. A nota interna **não vaza**: some da conversa do solicitante, não conta como primeira resposta, não dispara webhook, não entra na exportação LGPD de quem pediu ajuda e, na conta real, a RLS de `supabase/v10.sql` barra a leitura no banco.
4. **Mesclar duplicado, dividir e pai/filho** — em *Organizar chamado*: **juntar um duplicado** neste chamado (ele fecha apontando para o principal, as respostas dele entram como notas internas identificadas e o histórico é preservado — nada é apagado), **dividir um assunto** em chamado novo filho deste, e **vincular como filho** de outro chamado (com progresso “x de y filhos resolvidos” e trava contra ciclo e outra empresa).

Na conta real, nota interna/merge/pai/CC vivem no banco (`supabase/v10.sql`, executado no projeto publicado em 24/12/2026). Sem a migração num projeto novo, o app **recusa com aviso** em vez de gravar nota interna como comentário público. A configuração da distribuição sincroniza com o banco desde a 8.8 (v16).

![Nota interna com @menção no detalhe](docs/screenshots/nota-interna.png)

![Distribuição automática em Equipes e filas](docs/screenshots/distribuicao-automatica.png)

### Novidades da 8.2 — onda 2 (o relógio do SLA pausa)

1. **Aguardando solicitante** — status novo: quando a bola está com quem pediu, o técnico marca **Aguardar solicitante** e o **relógio do SLA pausa** (o prazo é empurrado pelo tempo de espera, nos modos corrido e comercial). O solicitante vê "Precisamos da sua resposta" e, ao responder na conversa, o atendimento **retoma sozinho**. Lembrete após 2 dias e fechamento automático após 7, configuráveis em *Expediente e SLA* (0 desliga).
2. **SLA por empresa e OLA entre equipes** — meta de resolução própria por empresa × prioridade (vazio = meta geral; o SLA do serviço do catálogo continua valendo se for mais exigente) e **meta interna (OLA)** por equipe, separada da meta do cliente: o detalhe mostra há quanto tempo o chamado está na fila da equipe atual e se está dentro, em risco ou vencida.
3. **Fuso fixo da empresa** — expediente, horas úteis, feriados, períodos e SLA comercial valem sempre em **America/Sao_Paulo**, não no fuso do navegador de quem abre o app. A exibição de datas/horas continua no fuso do aparelho.
4. **Timeline 360º do solicitante** — no detalhe, "Quem pediu: …" (recolhido) reúne empresa, contrato, chamados anteriores clicáveis, quantos ainda estão abertos, avaliação média e equipamentos da pessoa.
5. **Ações em lote, tags e campos personalizados** — seleção por linha na fila com barra para atribuir técnico, mudar status/prioridade e mover de equipe (respeita a máquina de estados e o filtro de empresa; quem fica de fora é listado com o motivo); tags normalizadas (`#vip`) visíveis na fila e filtráveis; campos configuráveis (texto ou seleção) editáveis no detalhe.

Na conta real, status/pausas/tags/campos vivem no banco (`supabase/v11.sql`, executado no projeto publicado em 24/12/2026), e SLA por empresa, OLA e a definição dos campos sincronizam pela v16 desde a 8.8; lembrete/auto-fechamento rodam no navegador de quem está logado.

![Ações em lote na fila](docs/screenshots/acoes-em-lote.png)

![Aguardando solicitante: SLA pausado no detalhe](docs/screenshots/aguardando-solicitante.png)

### Novidades da 8.3 — onda 3 (conhecimento governado e voz do cliente)

1. **Base governada de verdade** — cada artigo tem **dono** e **validade** (data de revisão), com alerta de vencido/vencendo na *Governança da base* e renovação em 1 clique. **Editor completo no app** (criar/editar/publicar/arquivar, categoria, palavras-chave, empresa — artigo de uma empresa só não vai para a central pública) atrás da permissão nova *Editar e publicar artigos da base* (administrador, sênior e técnico; atendente e auditor só leem). Publicar exige dono e validade.
2. **Procuraram e não acharam** — busca sem resultado é registrada na **central pública** e na **base interna** (termo, origem, quantas vezes) e vira pauta na governança, com botão *Criar artigo* já preenchido. **Lacunas da base**: categorias com muito chamado e pouco artigo, sinalizadas.
3. **Rascunho a partir de chamado resolvido** — 1 clique no detalhe gera rascunho editável da solução pelo **método local explicado** (copia a descrição e as respostas públicas do técnico; nota interna nunca entra; **não é IA generativa**). O técnico revisa na governança e publica.
4. **NPS + CES além do CSAT** — depois da resolução, o solicitante responde recomendação (0–10) e esforço (1–5) com comentário opcional. **Nota baixa fecha o loop**: satisfação ≤2, NPS ≤6 ou esforço ≤2 cria **tarefa para o responsável com prazo de 2 dias** e aviso no sininho; o sentimento do texto aparece como **sinal inferido por palavras, não como fato**.
5. **AutoQA local por regras + voz do cliente** — em *Relatórios* (hub Gestão), a seção recolhível **Qualidade e voz do cliente** mostra NPS/CES/CSAT, tarefas de loop, comentários, a **avaliação automática por regras** das conversas (primeira resposta, clareza, resolução e tom, com critérios visíveis; **nota interna vazando na resposta pública zera a nota**; rotulado como regra, não IA — também no detalhe de cada chamado) e **temas em alta** por categoria/tag/palavra (30 dias × 30 anteriores), pico, reclamações e defeitos.

Na conta real, dono/validade/estado do artigo, buscas sem resultado, NPS/CES e tarefas de loop sincronizam com o banco (`supabase/v12.sql`, executado no projeto publicado em 24/12/2026). AutoQA e voz do cliente são cálculo local sobre os chamados que a conta já lê.

![Governança da base: validade vencida e dono por artigo](docs/screenshots/governanca-base.png)

![Editor de artigo com dono, validade e empresa](docs/screenshots/editor-artigo.png)

### Novidades da 8.4 — onda 4 (status, widget, CMDB, campo, fluxo visual, CSV)

1. **Página de status pública** (`#/status`, sem login) — serviços com estado *operando / degradado / fora do ar*, incidentes em andamento (com vínculo a problema/chamado/mudança e marca de **incidente maior**), histórico recente e resumo no topo. Quem atualiza é quem tem a permissão nova *Atualizar página de status e incidentes* (administrador e sênior), em *Operação → Página de status*, com motivo registrado no histórico. Incidente ativo vira **aviso dentro do app** para os solicitantes (dispensável, volta se o incidente for atualizado).
2. **Widget de chat embutível próprio** — uma linha de `<script>` (documentada e copiável na tela de status) coloca o botão *Falar com a TI* em qualquer site e abre o chat da central (`#/widget`) num iframe, com **pré-chat de nome e e-mail**; a conversa entra na fila do chat e pode virar chamado. Sem serviço de terceiro. Honestidade: sem login a conversa fica neste navegador; na conta real, o chat logado sincroniza entre aparelhos pelas tabelas do `supabase/v13.sql` (executado em 24/12/2026). A página do widget é a **única** pensada para embutir: desde a 8.27 ela mora em `widget.html` (rota própria fora do hash, entrada separada sem login) e abre em iframe tanto no **GitHub Pages** quanto na **imagem Docker**, onde o nginx libera `frame-ancestors` só nela e mantém `DENY`/`'none'` em todo o resto.
3. **CMDB simples com impacto** (*Gestão → CMDB e impacto*) — itens de configuração (serviço/sistema/ativo, com vínculo ao inventário) ligados por *depende de / roda em / conectado a*; **“se cair X, afeta Y”** é calculado pelo grafo de dependências (direto e por tabela, testado), com ciclo de dependência recusado e vínculo a chamado/problema/mudança. **Discovery automático não existe** — é agente/operação à parte, documentado na tela.
4. **Serviço em campo** (*Operação → Serviço em campo*) — **ordem de serviço a partir do chamado**, **agenda do dia** do técnico, **checklist**, **foto de evidência** (mesma compressão sem EXIF dos anexos) e **assinatura na tela** (canvas, com nome de quem recebeu); concluir exige checklist completo + assinatura. Funciona **offline no PWA**: mexer sem rede marca *aguardando sincronizar* e sincroniza (local) quando a rede volta. **Sem GPS/roteirização paga.**
5. **Workflow visual das regras** — em *Automação e triagem → Fluxo visual*, cada regra do motor existente vira blocos **Quando → Se → Então** com **edição guiada bloco a bloco** (gatilho, condições, ações), sem biblioteca de canvas nova e sem mudar o motor: as regras continuam puras e testadas em `src/lib/regras.ts`.
6. **Importação CSV com prévia** (*Gestão → Importar por CSV*) — **chamados, ativos e solicitantes** com modelo para baixar, prévia **linha a linha**, erro claro por linha e **duplicado marcado** (contra o cadastro e dentro do arquivo); só as linhas válidas entram, e chamado importado passa pela mesma abertura de sempre (triagem, regras, plantão). Exportação já existia (fila, tela **Hoje**, relatórios, auditoria) e ganhou exportar ativos/solicitantes cadastrados. Importar solicitante **não cria conta de login**.

Permissões novas na matriz (29 no total): *status*, *campo* (técnico e atendente executam), *CMDB* (técnico edita) e *importação* (sênior), com migração única dos cargos salvos. Na conta real, status/chat logado/CMDB/ordens/solicitantes sincronizam com o banco (`supabase/v13.sql`, executado em 24/12/2026).

![Página de status pública](docs/screenshots/status-publico.png)

![CMDB: se cair o servidor, o que é afetado](docs/screenshots/cmdb.png)

![Fluxo visual das regras em blocos](docs/screenshots/fluxo-visual.png)

### Novidades da 8.5 — onda 5 (fechamento sem custo)

1. **Verificação em duas etapas (MFA TOTP)** — no menu da conta, *Segurança da conta*: na **conta real**, ativar com QR/chave do aplicativo autenticador e desativar, tudo pela API do Supabase Auth; quem tem autenticador ativo **confirma o código no login** antes de o app carregar qualquer dado. Se o painel do projeto não permitir TOTP, a tela explica o que ligar (Authentication → MFA). Na **demonstração**, a tela é rotulada e não finge QR nem código.
2. **Primeiros passos guiados** — solicitante e técnico veem um checklist curto na tela inicial/Hoje, com ação direta em cada passo, progresso e botão *Não mostrar de novo* (persistido por pessoa). Sem modal nem tour por cima da tela.
3. **Governança do assistente local** — resumo, casos parecidos e rascunho de resposta **mascaram CPF, CNPJ, e-mail e telefone** do texto; o **uso fica na auditoria**; e dá para **desligar o assistente por empresa** em *Empresas* (permissão nova, administrador/sênior). Continua sendo texto local explicável, sem IA externa.
4. **Correlação de chamados parecidos** — em *Problemas e mudanças*, chamados ativos recentes que parecem a mesma causa são agrupados com **motivos visíveis** (palavras em comum, categoria, departamento, empresa, equipamento). Aceitar cria um **Problema ligado** aos chamados; recusar não sugere o grupo de novo. Mesma categoria sozinha não vira correlação.
5. **ESM: RH, Facilities e Financeiro** — o catálogo ganha **filtro por área** e 6 serviços dessas áreas (admissão, férias, manutenção, reserva de sala, reembolso, pagamento a fornecedor), cada um com formulário, prazo e **fila própria** em *Equipes e filas*; o pedido nasce direto na fila da área. O editor de serviço permite escolher área e fila de qualquer serviço.
6. **Retenção LGPD de chamados fechados** — em *Meus dados*, quem tem a permissão nova define **prazo em meses** e ação (**arquivar** ou **anonimizar** quem pediu + mascarar dados pessoais), vê a **prévia com a lista** e só aplica com **confirmação**, registrada na auditoria. **Nada é apagado e nada roda sozinho** — a seleção pela data é automática, a execução é decisão do administrador.
7. **SDK e MCP documentados** — `examples/sdk-exemplo.mjs` (cliente fino da API REST, Node sem dependências) e `tools/mcp-server.mjs` (**servidor MCP local** por stdio para um agente listar/buscar/abrir/comentar chamados com o token de um usuário real e RLS), com guia e limites em `docs/sdk-mcp.md` e seção em *API e webhooks*. Sem pacote no npm nem servidor hospedado — dito na tela e no guia.

![Primeiros passos da solicitante](docs/screenshots/onda5-primeiros-passos.png)

![Correlação de chamados parecidos com motivos](docs/screenshots/onda5-correlacao.png)

![Catálogo ESM filtrado por área (RH)](docs/screenshots/onda5-esm-catalogo.png)

Permissões novas na matriz (31 no total): *assistente por empresa* e *retenção LGPD* (administrador/sênior), com migração única que também traz os serviços e filas ESM para cadastros já salvos. Na conta real, governança do assistente e política de retenção sincronizam com o banco (`supabase/v14.sql`, executado em 24/12/2026); MFA não precisa de SQL, só de TOTP permitido no painel.

### Novidades da 8.6 — backend Supabase das ondas 3–5

Os cadastros das ondas 3, 4 e 5 deixam de viver só neste navegador na
**conta real**: base governada, buscas sem resultado, NPS/CES, tarefas de
loop, página de status, chat logado, CMDB, ordens de serviço, solicitantes
importados, governança do assistente e retenção **leem e gravam no banco**
(`supabase/v12.sql` → `v13.sql` → `v14.sql`, nesta ordem, depois de
v10/v11 já executados). Na primeira entrada, o cadastro local que o banco
ainda não tem sobe; depois o banco é a fonte entre aparelhos e o navegador
é espelho. A página pública `#/status` passa a refletir o banco. Se as
tabelas ainda não existem no projeto, o app detecta, avisa uma vez e
continua local — nunca finge que gravou. A demonstração não muda: 100%
local, sem cadastro. Chat do widget/central **sem login** continua local
(abrir escrita anônima no banco seria convite a spam); quem entra na conta
conversa entre aparelhos.

A auditoria de RLS que acompanhou a migração fechou vazamentos nas
migrações novas (histórico de status de empresa para anon, rascunho de
artigo para solicitante, técnico desativado mantendo acesso, autor de chat
forjado) — cada um com teste de regressão e validação da cadeia inteira
(schema → v14, duas vezes) num Postgres local com papéis
anon/solicitante/técnico/técnico desativado.

### Novidades da 8.8 — cadastros da operação no banco + outbox

Os cadastros que ainda viviam só neste navegador na **conta real** passam
a sincronizar: equipes/membros/fila do chamado, ativos, catálogo,
macros, regras/execuções, aprovações/etapas, contratos/apontamentos,
caixa de e-mail, política de SLA/feriados/SLA por empresa/OLA/campos,
roteamento/habilidades, matriz de cargos, filtros salvos, notificações
lidas, visões, webhooks (config, sem segredo), integrações, registros de
backup, auditoria do app, votos de artigo e empresas
(`supabase/v16-completude.sql`, executado em 24/12/2026, depois da v15).

Toda edição vira operação num **outbox persistente** no navegador antes
de ir à rede: sem conexão, a alteração fica guardada e sobe sozinha
depois (reabertura, volta da conexão), com aviso honesto quando não
grava. A carga usa **mescla de 3 vias**: edição não enviada nunca é
descartada, item apagado no banco não ressuscita e conflito dos dois
lados mantém a versão deste navegador com aviso. Remoção no banco só
pela edição que removeu o item — nunca por diferença de coleção.
Leituras paginam de verdade (sem corte silencioso em 1.000 linhas).
Quem escreve é a RLS por cargo (auditor só lê; gestão escreve
configuração). A demonstração não muda: 100% local, sem cadastro.

Continuam locais, de propósito: problemas/mudanças/plantão, disparos de
webhook simulados no app (disparo real = Database Webhooks manual no
painel do Supabase), presença entre abas, chat/widget sem login e estatísticas da
central de ajuda. Membro/habilidade de pessoa sem conta fica local com
aviso — nome não vira usuário inventado.

### Novidades da 8.11 — demo pronta para apresentação

Os dados de exemplo foram revisados para contar uma história coerente na
hora de mostrar o sistema: o chamado de acesso da colaboradora nova
(CH-1046) está *Aguardando solicitante* com a pausa de SLA aberta, o
crítico da Expedição (CH-1045) traz uma **nota interna** com @menção, há
chamado em risco de SLA (CH-1044), a solicitante da demo tem um chamado
em atendimento e um resolvido aguardando avaliação, e as datas relativas
não se contradizem mais (o fechado antigo da retenção LGPD tinha
histórico de ~12 dias). A coerência
virou teste (`src/lib/seed.test.ts`, 6 testes).
Nenhuma mudança de comportamento, banco ou segurança nesta versão. (A
v17/v18, pendentes na época, foram executadas em 24/12/2026.)

### Novidades das 8.12–8.22.1 — identidade, conta e maratona de revisão

- **8.12 (25/12/2026) — identidade headset + azul**: sai o "H" e o
  verde-petróleo; entra em todo lugar o emblema headset do ícone do
  iPhone/PWA (ladrilho navy, headset branco, microfone azul `#3b82f6`) e
  a cor principal passa a ser o azul do microfone (`#2563eb` no claro,
  para o texto branco passar no contraste AA; `#60a5fa` no escuro).
  Favicon, ícones PWA/maskable, apple-touch, splash iOS, widget e os 6
  templates de e-mail regenerados do mesmo desenho
  (`tools/gerar-emblema.py`).
- **8.13 (25/12/2026) — login refeito e e-mail sem fricção**: conta real
  primeiro e sozinha, demonstração recolhida abaixo atrás de **Só quero
  conhecer** (sem abas, sem formulário de e-mail da demo, sem SSO
  simulado); causa do "link expirado toda hora" corrigida (retorno
  implícito dos links do painel capturado antes do cliente PKCE e
  aplicado com `setSession`, sem trocar outra conta em silêncio);
  convite/recuperação caem em tela de criar senha; rota `#/confirmar`
  conclui só no clique (`verifyOtp`), então scanner de e-mail não
  consome o link; validade única de 24 horas.
- **8.14 (26/12/2026) — Início da solicitante e Meu perfil**: saudação
  com avatar e frase de situação, convite com botão grande, **Meus
  chamados** em painel e ajuda em cartões tocáveis; **Meu perfil** com
  foto (recorte no navegador), nome de exibição, e-mail somente leitura,
  troca de senha e tema — na conta real, nome/foto no Supabase
  (`supabase/v19-perfil.sql`, executado em 26/12/2026).
- **8.15 (26/12/2026) — análise de coerência**: nada finge o que não faz
  (skeleton artificial removido, e-mail de saída rotulado simulado nos
  dois modos, marketplace honesto por modo, textos de sincronização
  defasados corrigidos); cargo de pessoa na conta real de verdade via
  RPC de admin (`supabase/v20-cargo-admin.sql`, executado em
  26/12/2026).
- **8.15.1 (26/12/2026) — checklist de segurança de 11 itens** conferido
  item a item com evidência: 7 feitos, 1 não se aplica (sem API de IA
  paga — o assistente é local, gasto zero) e 3 parciais que dependem do
  Supabase/plano (rate limit/CAPTCHA, backup do banco no plano gratuito,
  expiração do JWT). Detalhe e limites em [`SECURITY.md`](SECURITY.md).
- **8.16–8.18 (27/12/2026) — maratona de revisão em 3 ondas** (lentes
  independentes: solicitante, técnico, backend/e-mail, performance e
  acessibilidade, com Claude Code Pro): onda 1 corrigiu defeitos graves de
  integridade e perda de dado (texto digitado não se perde, rascunho por
  pessoa, trava otimista, retry sem duplicar, notificações honestas);
  onda 2 mediu e cortou performance (chunk principal de ~308,6 kB para
  203,9 kB gzip, **−34%**, com orçamento de bundle executável), pôs
  axe-core nos E2E e reescreveu as policies de RLS na forma
  `(select auth.uid())` (`supabase/v21-performance-rls.sql`, executado em
  27/12/2026); onda 3 fechou detalhes (busca global completa, ITIL
  amarrado ao detalhe, macros que transferem de equipe, ADRs em
  `docs/adr/`) e preparou anexos PDF/log no bucket
  (`supabase/v22-anexos-pdf-log.sql`, executado em 27/12/2026; a parte
  do cliente ligou na 8.23, sem fingir anexo que o app ainda recusava).
- **8.18.1 (27/12/2026) — SSO honesto**: defeito achado testando no
  iPhone — tocar em entrar com conta corporativa jogava a pessoa na
  página crua de JSON do Supabase, porque Google/Microsoft não estão
  habilitados no projeto. Agora o botão corporativo **só aparece com o
  provedor habilitado de verdade** (o app lê `GET /auth/v1/settings` do
  Auth e falha fechado) e revalida no clique. Habilitar no painel faz o
  botão aparecer sozinho, sem novo deploy (passo a passo abaixo).
- **8.19 (27/12/2026) — apresentação de boas-vindas**: quem chega novo
  vê **três slides passo a passo antes do cadastro** (abrir chamado em
  segundos → acompanhar até resolver → resolver sozinho na central de
  ajuda), uma ideia por slide em linguagem de quem pede ajuda, só
  descrevendo o que o sistema faz de verdade. Concluir leva ao
  cadastro; **Pular apresentação** e **Já tenho conta** levam ao login;
  a demonstração sem cadastro continua a um toque, já expandida. Quem
  já viu, quem já tem conta/sessão guardada, quem volta depois de usar
  e quem chega por link de e-mail ou rota profunda (`#/ajuda`,
  `#/status`, `#/widget`) **não vê os slides** — ninguém fica preso
  neles. A marca de "já viu" fica neste navegador
  (`src/lib/apresentacao.ts`, decisão pura testada) e sobrevive até à
  limpeza de dados da demonstração.
- **8.20 (27/12/2026) — arte da apresentação**: cada slide ganhou uma
  **cena desenhada em SVG** (`src/telas/apresentacaoArte.tsx`) —
  miniatura fiel da tela real do passo (formulário de novo chamado
  com foto anexada e selo "Recebido"; andamento Aguardando → Sendo
  atendido → Resolvido com conversa e avaliação; central de ajuda
  com busca e selo "45 guias"). Sem imagem externa: tokens do tema,
  claro/escuro, movimento leve que para sozinho e respeita
  `prefers-reduced-motion`.
- **8.21 (27/12/2026) — apresentação em 3D**: a arte virou uma cena
  em perspectiva desenhada no código (CSS 3D + SVG, sem biblioteca):
  **celular flutuando inclinado ao lado da janela do site**, mostrando
  a tela real de cada passo, selo em profundidade maior e sombra no
  chão. Flutuar anima só o compositor (60 fps medidos com CPU 4× mais
  lenta), inclinação leve com o mouse e tudo parado com
  `prefers-reduced-motion`.
- **8.22 (27/12/2026) — iPhone arrastável na apresentação**: o celular
  da cena ganhou o **layout do iPhone** (moldura fina de titânio,
  Dynamic Island com lente, botões laterais de ação/volume/ligar,
  barra de status 9:41 com sinal/wifi/bateria e home indicator),
  pose meio de lado/diagonal e **arrasto interativo** — com o dedo ou
  o mouse ele gira com inércia e volta sozinho para a pose (física
  pura em `src/lib/cena3d.ts`, testada). O arrasto horizontal não
  briga com a rolagem vertical da página (`touch-action: pan-y`),
  60 fps medidos arrastando com CPU 4× mais lenta e tudo parado com
  `prefers-reduced-motion`.
- **8.22.1 (27/12/2026) — aparelho da apresentação refinado**: o dono
  viu a 8.22.0 no iPhone e apontou os ícones da barra de status um
  por cima do outro; a causa era uma regra CSS que esticava o SVG
  de sinal/wifi/bateria por baixo da Dynamic Island. Barra de
  status refeita com respiro entre hora, ilha e ícones, lente mais
  discreta, botões laterais e abas espaçados como no aparelho real.

- **8.24 (27/12/2026) — Onda 2 do sprint: uma casa para cada
  configuração**: a folha "Relatório do período" e o CSV do Hoje
  saíram (Relatórios personalizados é a casa única de CSV/PDF, com o
  bloco novo "SLA vencidos (lista)" e Qualidade no topo); tema e
  instalar saíram do menu da conta (Meu perfil → Aparência e
  Aplicativo); Chat com a TI mora só na aba da Ajuda; Campos do
  chamado, Retenção de dados e Assistente local ganharam casa própria
  em **Configurações** (com Macros e Importar), cada um com a sua
  permissão; Expediente com um rascunho e um Salvar só, sem
  sobrescrever campo novo; Página de status interna em
  `#/pagina-status` (`#/status` é só a pública); busca rápida acha
  configuração por nome e sinônimo. Linguagem simples restante:
  histórico do solicitante sem evento interno nem jargão, detalhe e
  notificações em primeira pessoa, erro de bastidor traduzido só
  para quem pede ajuda (técnico vê o detalhe). 881 unitários + 197
  E2E + 202 de banco; sem SQL novo.
- **8.25 (Onda 3 do sprint)**: chamado convertido de e-mail/chat nasce na
  conta de quem pediu (e-mail confirmado ou conta autenticada da conversa;
  sem conta, no nome de quem converteu, com aviso) e a matriz de permissões
  passa a valer também no servidor para apertar a escrita das áreas
  amarradas — nunca para afrouxar o piso por cargo (ADR 0006). SQL novo
  `supabase/v23-conversao-e-matriz.sql` versionado e **aguardando execução
  no painel**; sem ele o app converte do jeito antigo e avisa. 887
  unitários + 197 E2E + 221 de banco.
- **8.26**: tela Novo chamado refeita no celular a pedido do dono
  (print do iPhone): título sem duplicar, impacto em três opções numa
  linha com seleção clara, placeholders curtos com dica fixa, catálogo
  discreto, botão de abrir grudado acima da navegação, foco suave só
  no campo (sem linhas grossas cercando o grupo) e barra inferior que
  some com o teclado aberto em vez de flutuar sobre o formulário.
  887 unitários + 201 E2E; sem SQL novo.
- **8.26.1**: rede que cai no meio não derruba o chamado — print do
  dono na conta real mostrou "Load failed" cru ao anexar e falha ao
  abrir. A rejeição de rede do fetch agora é traduzida na origem
  (`lib/erros.ts`), insert do chamado e upload do anexo repetem uma
  vez sozinhos (idempotentes, sem duplicar), assinar o anexo depois do
  upload é tolerante e o resumo da triagem acompanha os campos.
  894 unitários + 202 E2E; sem SQL novo.
- **8.26.2**: abrir chamado na conta real como técnico/admin falhava
  com toast genérico: o app mandava a empresa fictícia da demo
  (`emp-vetor`) e o insert morria na FK da tabela `empresas` real
  (vazia). Agora `empresa_id` só vai ao banco se existir na tabela
  (senão `null`), e erro de FK/check do servidor nomeia a causa em
  português. Causa provada na cadeia SQL local com o payload exato.
  897 unitários + 223 verificações de banco; sem SQL novo.
- **8.27 (28/12/2026) — Onda 4 do sprint: widget com rota própria +
  furo de incorporação fechado**: o widget embutível ganhou página
  própria fora do hash (`widget.html`, entrada separada sem roteador,
  sem login e sem cliente Supabase) e o `widget.js` passou a embutir
  ela — no Docker, o nginx libera iframe **só** nela
  (`frame-ancestors *`, sem `X-Frame-Options`, `connect-src 'self'`,
  `try_files =404`); todo o resto continua `DENY`/`'none'`. A lente de
  segurança do Claude Code achou o furo que isso também fecha: embutir
  `/#/widget` passava na trava de clickjacking (exceção de hash) e
  trocar o hash para `#/` abria o app inteiro dentro do iframe, sem
  recarregar — no GitHub Pages, que não manda cabeçalhos, ficava
  aberto. Agora app embutido bloqueia sempre; `#/widget` é só acesso
  direto. Texto do widget embutido corrigido: com armazenamento
  separado do iframe, a conversa não aparece para o técnico "no mesmo
  navegador", e a tela diz isso. Service worker offline devolve cada
  página a si mesma, nunca o app no lugar do widget. Recheck da matriz
  de 165 capacidades: os diferenciais sem custo já entraram nas ondas
  anteriores (nota interna/@menção, merge/split, rodízio, NPS/CES, SLA
  por empresa/OLA, MFA…); o que resta é custo ou passo do dono (regras
  no servidor, CI, SSO, domínio de e-mail), listado em *Próximos
  passos*. 903 unitários + 206 E2E; sem SQL novo.

- **8.28 (29/12/2026) — Onda 5 do sprint: pronto para entrevista**:
  guia de apresentação versionado em [`docs/entrevista.md`](docs/entrevista.md)
  (o que mudou desde a 8.11, apresentação de 2 minutos, tour guiado da
  demo, perguntas prováveis com resposta curta — incluindo a do uso de
  IA — e o que não falar), revisado pelo Claude Code como entrevistador
  sênior: a revisão pegou o roteiro dizendo "SLA só em horário
  comercial" quando o padrão é 24×7 (horário comercial é opção), PDF
  que é impressão do navegador e números velhos do próprio README —
  tudo corrigido. Seed da demo conferido de verdade: Carlos Mendes
  mudava de departamento entre chamados e os ativos da Renata e do
  Lucas diziam "Comercial" enquanto os chamados deles são Financeiro e
  Marketing — corrigido, com teste garantindo um departamento por
  pessoa e ativo vinculado contando a mesma história. `VERSAO_APP`
  estava parada na 8.20.0 (backup carimbava versão velha) e o
  `package-lock.json` na 8.18.0: alinhados, com teste amarrando
  `VERSAO_APP` ao `package.json`. 906 unitários + 206 E2E + 223 de
  banco; sem SQL novo (a v23 segue aguardando o painel).

- **8.29 (29/12/2026) — Onda 6 do sprint: qualidade dura** (detalhe e
  limites em [`docs/qualidade.md`](docs/qualidade.md)): cobertura de
  `src/lib` de 73,5% para 75,5% fechando os buracos que importavam
  (`util`, MFA, sync pessoal eram 0% ou quase), com piso travado no
  config; varredura axe de 12 para 31 telas/estados (todas as telas
  principais, diálogos, widget, tema escuro, celular) — achou 6
  violações graves reais (contraste do azul pequeno sobre superfície
  bege, alvos de toque < 24px, nome acessível sem o texto visível),
  corrigidas; carga local repetível com 10.000 chamados e outbox no
  teto, que também pegou a ordenação parseando data dentro do
  comparador (122 ms → ~29 ms em 10k); desempenho da fila com 2.000
  chamados medido no navegador; bundle remediado dentro do orçamento
  (folga pequena demais para apertar o teto, declarado); hook
  determinístico do Claude Code protegendo `.env`/workflows/push e
  auditoria das skills instaladas. Defeitos provados por teste antes
  da correção: "há NaN dias" com data inválida, MFA podendo entrar sem
  código com lista de fatores inconsistente e flush pessoal atrasando
  chamado pendente em 60 s. 956 unitários + 214 E2E + 223 de banco;
  sem SQL novo (a v23 segue aguardando o painel). Não exercitado:
  conta real logada, painel, iPhone do dono e leitor de tela de
  verdade.

- **8.30 (30/12/2026) — Onda 7 do sprint: documentação final
  conferida contra o código**: README, `SECURITY.md`, `DESIGN.md`,
  `CLAUDE.md`, `docs/` (backend, entrevista, qualidade, SDK/MCP e os
  6 ADRs) e segundo cérebro conferidos item a item contra a 8.29,
  com o Claude Code Pro do dono como lente independente de revisão.
  Achados corrigidos: números velhos (seção de testes dizia
  878/202, CI dizia 897/179, entrevista e `SECURITY.md` parados na
  8.28/8.27 com 221 verificações de banco), modelo de anexos do
  `SECURITY.md` ainda só-imagem (PDF/log entraram na 8.23), lista de
  ADRs sem a 0006, bundle da seção de performance sem o valor
  remedido na 8.29, segundo cérebro citado com 78 notas (hoje 93) e
  limites que faltavam declarar (upload de PDF/log na conta real
  logada ainda não confirmado ponta a ponta; o workflow de CI
  pronto localmente não roda `test:banco` nem o orçamento de
  bundle). Nenhuma funcionalidade nova; suítes reconfirmadas nesta
  sessão: 956 unitários + 214 E2E + 223 de banco, typecheck limpo,
  lint 0 erros. Sem SQL novo — a cadeia executada no projeto
  publicado segue até a v22 e a v23 continua aguardando o dono
  executar no painel. Não exercitado nesta onda: conta real
  logada, painel do Supabase, iPhone do dono, leitor de tela real.

### O que é real e o que é simulado

Nada aqui finge integração que não existe. Onde algo é simulado, a interface diz isso com um aviso discreto (selo *simulado* ou aviso neutro na própria tela).

| Recurso | Demonstração local | Conta real (Supabase) |
| --- | --- | --- |
| Chamados, comentários, histórico, anexos | `localStorage` | Postgres + RLS + Realtime + Storage |
| Origem por e-mail, serviço do catálogo, equipamento vinculado, triagem, canal do comentário | `localStorage` | colunas de `supabase/v4.sql` (detectadas automaticamente; sem a migração o app segue funcionando sem esses campos) |
| Caixa de e-mail | **simulada**: e-mails de exemplo e `.eml` importados; nenhum e-mail é lido ou enviado | a caixa importada sincroniza com o banco (v16); provedor de e-mail de verdade ainda não ligado |
| Resposta “como e-mail” | **simulada**: prévia + registro no histórico | **simulada também**: nenhum e-mail de saída é enviado nos dois modos |
| Webhooks | **simulados**: só o log, nenhuma requisição sai do navegador | o disparo **pelo app** continua simulado; o disparo real é **Database Webhooks** do Supabase, configurado à mão no painel (instruções na tela *API e webhooks* e em `supabase/v4.sql`) |
| Chat | visitante e respostas simulados, rotulados; conversas entre abas do mesmo navegador funcionam | **real** para quem está logado: grava no banco (v13) e sincroniza entre aparelhos; sem login (widget/central), a conversa fica neste navegador |
| API REST | — | **real**: é a API do PostgREST do projeto, protegida pelas mesmas policies de RLS |
| Regras de automação | rodam no navegador simulando o servidor (eventos de qualquer perfil) | rodam no navegador do técnico conectado: eventos feitos por técnico e regras por tempo. Eventos de solicitantes ainda não disparam regras — isso pede um servidor (a lógica é pura e portável para uma Edge Function) |
| Macros, catálogo, ativos, regras, webhooks, expediente | `localStorage` | **sincronizam com o banco** (v16, desde a 8.8) com outbox e retry; webhook é só configuração, disparo continua simulado |
| Auditoria | `localStorage` | trilha do app sincroniza (v16, só o que a própria conta fez) + **trilha no servidor por trigger** (tabela `auditoria`) |
| LGPD — exportar | JSON com tudo o que é seu | JSON com o que sua conta lê no banco + cadastros locais |
| LGPD — apagar | apaga na hora, com confirmação | abre um **pedido formal** de eliminação (chamado) para a equipe tratar no banco — lembrando que a tabela `auditoria` guarda cópias das linhas alteradas e também precisa ser anonimizada nesse atendimento |
| Central de ajuda (votos e visualizações) | contados neste navegador, a partir de números de exemplo | voto de quem está logado grava no banco (v16); visualizações seguem locais |
| Assistente (resumo, parecidos, sugestão, previsões) | **real e local**: extração de frases + TF-IDF + médias, sem IA externa | igual (roda no navegador sobre os chamados que a conta lê) |
| Multi-empresa | isolamento pelas regras do app (testadas) | empresas sincronizam (v6+v16) e o isolamento é por RLS no banco |
| Login corporativo (SSO) | não aparece (sem simulação) | **real** via Supabase Auth; provedor Google/Microsoft ainda não habilitado no painel do projeto publicado, então **nenhum botão corporativo aparece** na tela de login (detecção em runtime, 8.18.1) |
| Verificação em duas etapas (MFA TOTP) | **rotulada**: sem conta, sem QR/código de mentira | **real** via Supabase Auth (ativar/desativar + desafio no login), se TOTP estiver permitido no painel |
| SDK / MCP | exemplos no repositório; sem variáveis, nada é enviado | **real e local**: cliente da API REST e servidor MCP na máquina de quem usa, com token do usuário e RLS; sem pacote npm nem serviço hospedado |
| Retenção LGPD (arquivar/anonimizar fechados) | **real na demo**, com prévia e confirmação | idem sobre os chamados que a conta lê; política sincroniza com `supabase/v14.sql` (executado em 24/12/2026) |
| Marketplace | conectar/desconectar simulado e registrado; nativas já funcionam | igual; WhatsApp oficial exige custo aprovado |
| Problemas, mudanças e plantão (ITIL) | `localStorage`, com atribuição automática ao plantonista | neste navegador; com `supabase/v7.sql`, tabelas + RLS no banco |
| Cargos e permissões | matriz aplicada nas regras do app (testada) | matriz sincroniza (v16, só admin edita); RLS escreve por cargo fino e, com a v23 (versionada, **ainda não executada** no projeto publicado), retirar permissão fecha a escrita amarrada também no servidor (conceder além do piso não libera) |
| Backup | arquivo JSON completo da demonstração, restaurável | arquivo dos cadastros locais; backup do banco é o do Supabase (não substituído) |
| Aplicativo (PWA) | instalável, atalhos, offline, notificação local | igual; push com app fechado e lojas **não** incluídos (caminho documentado) |
| Distribuição automática, nota interna/@menção, seguidores, merge/split, pai/filho | `localStorage`, regras puras em `src/lib/fila.ts` | colunas + RLS de `supabase/v10.sql` (detectadas; sem a migração, recusado com aviso — nota interna nunca vira comentário público); configuração da distribuição sincroniza (v16) |
| Presença (colisão) | entre abas/perfis do mesmo navegador, rotulado na tela | idem por enquanto; entre aparelhos pede Supabase Realtime Presence (passo em `supabase/v10.sql`, não ligado) |
| Aguardando solicitante (pausa SLA), tags, campos personalizados | `localStorage`, regras puras em `src/lib/onda2.ts` | colunas de `supabase/v11.sql` (executado em 24/12/2026); lembrete/auto-fechamento rodam no navegador de quem está logado |
| SLA por empresa, OLA entre equipes, definição dos campos | `localStorage` | **sincronizam com o banco** (v16, desde a 8.8), com outbox e retry |
| Página de status, chat logado, CMDB, ordens de campo, solicitantes importados | `localStorage`, regras puras em `src/lib/onda4.ts`; página pública e widget refletem este navegador | sincronizam com tabelas + RLS de `supabase/v13.sql` (executado em 24/12/2026). Widget sem login continua local; desde a 8.27 ele abre em iframe também no Docker, pela rota própria `widget.html` (ver 8.27). Sem discovery automático nem GPS/roteirização fingidos |
| Base governada (dono/validade/editor), busca sem resultado, NPS/CES, tarefas de loop | `localStorage`, regras puras em `src/lib/onda3.ts` | sincronizam com colunas/tabelas de `supabase/v12.sql` (executado em 24/12/2026). AutoQA/voz do cliente: cálculo local explicável, sem IA externa |
| Governança do assistente + política de retenção | `localStorage`, regras puras em `src/lib/onda5.ts` | sincronizam com `supabase/v14.sql` (executado em 24/12/2026). Onboarding e correlações recusadas ficam locais |

**Como ligar um provedor de e-mail de verdade** (não incluído): provedores como SendGrid Inbound Parse, Mailgun Routes ou Postmark Inbound recebem os e-mails do endereço de suporte e fazem `POST` para um endpoint seu. Esse endpoint seria uma **Supabase Edge Function** que valida a assinatura do provedor, procura `[CH-xxxx]` no assunto (mesma regra de `codigoNoAssunto` em `src/lib/email.ts`) e, com a `service_role` guardada como segredo da função, insere o chamado ou o comentário. Para o envio, a mesma função (ou um Database Webhook em `comentarios` com `canal = 'email'`) chamaria a API de envio do provedor. As funções puras de `src/lib/email.ts` (`parsearEml`, `emailParaChamado`, `montarEmailSaida`) já são o núcleo dessa função.

**Como habilitar o login corporativo (SSO) de verdade** (o código é real via Supabase Auth, mas o provedor Google/Microsoft **não está habilitado** no painel do projeto publicado hoje; habilitar não tem custo no plano gratuito): no painel do Supabase, *Authentication → Providers*. **Google:** crie credenciais OAuth no Google Cloud Console (tela de consentimento + cliente Web), cole Client ID/Secret no provedor Google e adicione a URL de callback que o Supabase mostra. **Microsoft:** registre o app no Microsoft Entra ID (App registrations), crie um client secret, cole Application (client) ID/Secret no provedor **Azure** do Supabase e adicione a mesma URL de callback como redirect URI no Entra. Em *Authentication → URL Configuration*, inclua a URL pública da demo nas Redirect URLs. Pronto: o botão do provedor habilitado aparece sozinho na tela de login (o app lê `GET /auth/v1/settings` do Auth a cada abertura da tela) e passa a redirecionar para o provedor — nenhum deploy novo é necessário, e provedor desligado nunca mostra botão. Para restringir a um domínio corporativo, a regra pura `dominioPermitido` (`src/lib/sso.ts`) orienta na tela, mas a imposição de verdade deve ficar no servidor (Auth Hook/RLS).

![Fila de chamados](docs/screenshots/chamados.png)

![Quadro kanban](docs/screenshots/quadro.png)

![Notificações](docs/screenshots/notificacoes.png)

![Relatório do período](docs/screenshots/relatorio.png)

![Detalhe do chamado](docs/screenshots/detalhe.png)

![Detalhe do chamado na visão da solicitante](docs/screenshots/solicitante-detalhe.png)

![Tela da solicitante no modo escuro](docs/screenshots/solicitante-escuro.png)

### No celular

![Hoje no celular](docs/screenshots/mobile.png)

![Meus chamados da solicitante no celular](docs/screenshots/mobile-solicitante.png)

![Fila de chamados no celular](docs/screenshots/mobile-fila.png)

![Quadro no celular](docs/screenshots/mobile-quadro.png)

## Stack

- **React 19 + TypeScript** — interface e tipagem
- **Vite** — build e servidor de desenvolvimento
- **Supabase** — Postgres, Auth, Realtime, Storage e RLS; a demo pública já está conectada ao projeto real
- **Vitest** — 956 testes das regras de negócio, da lógica de UX, das regras de papel e das regressões das auditorias (cobertura de linhas de `src/lib` medida com `npm run test:coverage`)
- **Playwright** — 214 testes E2E (fluxo principal, login demo + conta real, experiências de técnico e solicitante, quadro, ações rápidas, notificações, confirmações, mobile em 390px com toque, PWA, relatório, escalonamento, sugestão de resposta e os fluxos da 4.0)
- **Docker + nginx** — imagem estática multi-stage
- **Lucide** — ícones da interface
- CSS próprio, sem biblioteca de componentes — layout responsivo pensado para uso diário em desktop e celular, fonte **Figtree** servida pelo próprio bundle

## Limitações conhecidas (honestas)

- **Fuso horário**: o cálculo (expediente, horas úteis, feriados, períodos
  e SLA) vale no fuso fixo da empresa (America/Sao_Paulo) desde a 8.2; a
  **exibição** de datas/horas na tela ainda segue o fuso do aparelho de
  quem abre o app.
- **Navegadores**: piso do build (Vite) é Chrome/Edge ≥ 111, Firefox ≥ 121
  (por `:has()`), Safari/iOS ≥ 16.4. Abaixo disso a tela pode ficar em branco.
- **Simulado × real**: a caixa de e-mail é simulada (exemplos + importação
  `.eml`), o e-mail de saída do chamado é simulado nos dois modos, o disparo
  de webhook **pelo app** é simulado (o real é Database Webhooks manual no
  painel do Supabase) e conectar/desconectar no marketplace é simulado — tudo
  rotulado na interface. O **chat logado é real** (banco, entre aparelhos);
  sem login, fica neste navegador. Chamados/comentários/anexos e cadastros
  da conta real são reais (Supabase); a cadeia SQL foi executada no projeto
  publicado até `supabase/v22-anexos-pdf-log.sql` (v21 e v22 executadas em 27/12/2026; v23 versionada, aguardando execução).

## Como rodar

```bash
npm ci --ignore-scripts
npm run dev      # ambiente de desenvolvimento
npm test         # testes das regras de negócio (956)
npm run test:e2e # testes E2E no navegador (Playwright, 214)
npm run build    # build de produção
```

### Docker

```bash
docker compose up --build   # demonstração em http://localhost:8080
```

O `Dockerfile` faz o build com Node 24 e serve o resultado num nginx enxuto (cache longo só para `assets/` com hash; `index.html`, `sw.js` e manifest sempre revalidados; cabeçalhos de segurança básicos; container `read_only`). O `.dockerignore` deixa de fora `.env*`, então **a imagem padrão é só a demonstração local** — nenhum segredo entra nela. Nessa imagem o iframe é bloqueado em tudo (`X-Frame-Options: DENY` + `frame-ancestors 'none'`), com uma exceção exata desde a 8.27: `/widget.html`, a página própria do widget embutível, sem login e com `connect-src 'self'` — é ela que o `widget.js` embute em outros sites. Para apontar para um projeto Supabase, passe as variáveis públicas no build:

```bash
VITE_SUPABASE_URL=https://seu-projeto.supabase.co VITE_SUPABASE_ANON_KEY=<anon key> docker compose up --build
```

## API e webhooks

O HelpDesk Pro não tem servidor próprio: na conta real, a API é a **REST do PostgREST** que o Supabase gera a partir do esquema — com as **mesmas policies de RLS** do app. A tela *Configuração → API e webhooks* traz os `curl` prontos, já com a URL do projeto configurado. Resumo:

```bash
# token do usuário (e-mail e senha)
curl -X POST "$SUPABASE_URL/auth/v1/token?grant_type=password" \
  -H "apikey: $SUPABASE_ANON_KEY" -H "Content-Type: application/json" \
  -d '{"email":"voce@empresa.com","password":"sua-senha"}'

# chamados ativos (técnico vê todos; solicitante só os próprios)
curl "$SUPABASE_URL/rest/v1/chamados?select=codigo,titulo,status,prioridade&status=in.(aberto,em_atendimento)" \
  -H "apikey: $SUPABASE_ANON_KEY" -H "Authorization: Bearer $TOKEN"

# mudar status (só técnico, pela policy chamados_atualizacao_tecnico)
curl -X PATCH "$SUPABASE_URL/rest/v1/chamados?id=eq.<uuid>" \
  -H "apikey: $SUPABASE_ANON_KEY" -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"status":"em_atendimento"}'
```

**Webhook de mudança de status:** no painel do Supabase, *Database → Webhooks → Create a new hook*, tabela `chamados`, eventos `INSERT`/`UPDATE`, `POST` para a sua URL com um cabeçalho de segredo. O corpo traz `record` e `old_record` — compare `status` nos dois. Há também um exemplo comentado com `pg_net` em `supabase/v4.sql`. No app (demonstração e conta real), a tela de webhooks só registra disparos **simulados** com o payload que seria enviado; o disparo real é o Database Webhook manual acima.

## Supabase (backend real no ar)

A demo pública está conectada ao projeto Supabase **helpdesk-pro** (`xpgdnzollhgmyqzergpo`, região `sa-east-1`), com as tabelas `perfis`, `chamados`, `comentarios`, `historico`, `artigos` e `anexos`, RLS, Realtime e bucket de anexos. O `supabase/seed.sql` deste repositório traz os 45 artigos da base embutida para popular um projeto novo.

Na tela inicial, a conta real vem primeiro e sozinha; abaixo, recolhida, a demonstração:

1. **Conta real no Supabase** — entrar/criar conta com e-mail e senha; chamados, comentários, artigos e anexos usam o backend. Com a confirmação de e-mail ligada, o primeiro acesso libera pelo link do e-mail (confira spam/lixo eletrônico): os templates em português de `supabase/email-templates/` apontam para a rota própria `#/confirmar?token_hash=…&type=…`, onde só o clique no botão conclui (`verifyOtp`) — scanner de e-mail que pré-abre o link não consome a confirmação, e funciona em qualquer navegador. Convite e recuperação caem na tela de criar senha; confirmação entra direto com aviso. Links antigos do painel (retorno implícito `#access_token=…&type=invite`) também funcionam: o app captura o retorno antes de criar o cliente PKCE — que o descartava em silêncio, causa do antigo "link expirado toda hora" — e aplica a sessão com `setSession`, sem trocar outra conta aberta em silêncio. Link expirado mostra explicação no topo do login com reenvio, recuperação e entrada normal; validade única de **24 horas** no app e nos templates (painel: *Email OTP expiration* = 86400).
2. **Só quero conhecer — demonstração sem cadastro** — perfis de exemplo e dados apenas no navegador (`localStorage`), expandidos pelo botão. É o caminho rápido para recrutador.

As variáveis públicas do build de produção ficam em `.env.production`:

```bash
VITE_SUPABASE_URL=https://xpgdnzollhgmyqzergpo.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key pública do projeto>
```

A **anon key é pública por design**: ela identifica o projeto no navegador e não concede acesso administrativo. Quem protege os dados são as policies de Row Level Security. Nunca coloque `service_role` ou senha do banco no front-end.

Para rodar localmente com outro projeto Supabase:

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. No SQL Editor, rode a cadeia SQL **inteira e na ordem** do runbook em [`docs/backend.md`](docs/backend.md) — é a única fonte da ordem (schema → … → `supabase/v23-conversao-e-matriz.sql` por último). Não pare na v9 e **não reexecute arquivo antigo depois dos novos**: isso reabre furos de RLS (policy permissiva soma por OR). No projeto publicado, a cadeia já foi executada até a v22 (schema–v9 em 23/12/2026; v10–v18 em 24/12/2026; v19 e v20 em 26/12/2026; v21 e v22 em 27/12/2026; v23 aguardando execução — ver `SECURITY.md`).
3. Copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (Project Settings → API).
4. `npm run dev` — o login mostrará demonstração local e conta real.

Sem variáveis de ambiente, o app mostra apenas a **demonstração local**.

![Base de conhecimento](docs/screenshots/base-conhecimento.png)

## Decisões técnicas

As decisões grandes estão registradas como ADRs curtos em [`docs/adr/`](docs/adr/README.md) (demo × conta real, RLS como fronteira, outbox/mescla, sem backend próprio, e-mail transacional, matriz de permissões no servidor) — contexto, custo aceito e o que faria mudar de ideia.

- **Regras de negócio isoladas e puras** (`src/lib/domain.ts`): cálculo de SLA, transições de status, métricas e filtros não dependem de React nem de banco. Isso permite testar tudo com Vitest e trocar a camada de dados sem tocar nas regras.
- **Transições de status como máquina de estados**: o mapa `TRANSICOES` define o que é permitido a partir de cada status; transição inválida lança erro em vez de corromper o chamado. Resolver registra `resolvidoEm`; reabrir limpa — o tempo médio e o SLA são calculados a partir disso.
- **SLA em horas corridas por prioridade**, com alerta de risco aos 75% do prazo: é o momento em que o técnico ainda consegue agir antes de vencer.
- **Camada de dados plugável e modos coexistindo**: a interface fala só com uma abstração de repositório (`src/lib/repositorio.ts`). Na publicação pública, demonstração local (localStorage + seed) e Supabase (`src/lib/repositorioSupabase.ts`) ficam disponíveis ao mesmo tempo; a escolha vem do login/sessão, não só da presença das variáveis. No modo real há login, dados no Postgres, **Realtime** e anexos no Storage. As regras de domínio não mudam entre os modos.
- **Papel manda na experiência inteira**: `src/lib/papeis.ts` concentra quem pode gerenciar, quais telas cada papel acessa e quais chamados cada um enxerga; a navegação, a tela inicial, a busca, as notificações e os atalhos seguem o papel — na demo e na conta real.
- **Segurança no banco, não só na tela** (com a ressalva da v8 acima): `supabase/schema.sql` ativa Row Level Security em todas as tabelas — solicitante cria chamado e comenta, técnico muda status e atribui responsável, avaliação de satisfação passa por função controlada (`avaliar_chamado`).
- **Ordenação da fila pensada para triagem**: chamados ativos antes dos encerrados, depois por prioridade (crítica primeiro) e recência.
- **Período da tela Hoje com semântica explícita**: métricas e gráficos consideram os chamados *abertos* no período; o ranking de técnicos conta as *resoluções* cuja data caiu no período — é assim que um gestor lê "quem resolveu esta semana". Semana começa na segunda-feira.
- **Tudo que é regra da 4.0 é função pura testada** em `src/lib/` (expediente, triagem, macros, e-mail, catálogo, ativos, webhooks, regras, central de ajuda, auditoria, LGPD); as telas só exibem e chamam. O motor de regras é o mesmo código que caberia numa Edge Function.
- **Política de SLA explícita**: o padrão continua 24×7 (as métricas e testes anteriores não mudam); o modo comercial é opção. A primeira resposta sempre conta em horário comercial, porque é aí que alguém pode responder.
- **Automação sem laço e idempotente**: uma passada por evento, condições avaliadas sobre o chamado do evento, e a marca “Automação “Nome”” no histórico impede reaplicar regras por tempo — vale também no Supabase, onde o histórico persiste. Escritas do motor passam por uma fila para não competir entre si.
- **Recursos opcionais no banco**: o repositório Supabase detecta as colunas de `v4.sql` antes de usá-las; sem a migração, nada quebra.
- **Assistente sem fingir IA**: resumo, parecidos, sugestão e previsões são texto local explicável (extração, TF-IDF, médias) com fontes e qualidade medida nos dados — nada de chamar regra simples de inteligência artificial.
- **Isolamento multi-empresa em camadas**: regra pura no app (demo e conta real) e, com `v6.sql`, a mesma regra como policy de RLS no banco.
- **Triagem honesta**: regras por palavras com explicação, medida contra os chamados de exemplo e exibida com o número que deu — inclusive o da prioridade exata, que é baixo.
- **Reabertura como contador de domínio**: cada chamado registra quantas vezes foi resolvido e quantas voltou para a fila; a taxa de reabertura sai desses contadores, não de adivinhação sobre o histórico.

## Testes

956 testes unitários + 223 verificações de banco (`npm run test:banco`, Postgres local com RLS por papel). A base (113) cobre as regras principais, a lógica de UX (notificações, ações rápidas, validação de arrastar-e-soltar do quadro, avatares) e as regras de papel (quem gerencia, quem só vê os próprios chamados, telas permitidas por papel, resumo e linguagem simples do solicitante): prazos de SLA por prioridade, estados dentro/risco/vencido/cumprido/estourado, transições válidas e inválidas, registro de resolução e reabertura, métricas (tempo médio, % de SLA, taxa de reabertura, chamados por dia da semana, tempo médio por categoria), filtro de período (hoje/semana começando na segunda/mês/tudo), ranking de técnicos e filtros/busca/ordenação da fila. A 4.0 soma testes para cada regra pura nova: horas úteis (fim de semana, feriado, virada de dia, Páscoa 2026/2027), SLA comercial e primeira resposta, triagem (com limite mínimo de acurácia nos dados de exemplo), macros, parser de `.eml`, catálogo, ativos e garantia, webhooks, motor de regras (evento, tempo, idempotência, sem laço), central de ajuda e governança, auditoria, LGPD e persistência dos cadastros.

Os E2E da 4.0 (`e2e/v4.spec.ts`) cobrem: e-mail → chamado + macro em 1 clique + resposta como e-mail; resposta com `[CH-1045]` anexada e importação de `.eml`; triagem no novo chamado + log da automação + acurácia; pedido pelo catálogo; ativos e meus equipamentos; SLA comercial no Hoje e na auditoria; disparo de webhook simulado; central de ajuda pública (busca, voto, visualizações) e o link do login; exportar/apagar dados (LGPD); e a folha **Mais** no celular para técnico e solicitante.

A onda 3 soma testes de assistente (resumo, parecidos, sugestão com fontes, busca aproximada, previsões), multi-empresa (isolamento da solicitante, filtro do técnico, resumo por empresa), SSO (domínio, provedor sugerido, opções OAuth, tradução de erro) e marketplace (estados e conectar/desconectar). Os E2E da onda 3 (`e2e/onda3.spec.ts`) cobrem login sem SSO simulado (corporativo só na conta real), previsões no Hoje, resumo/parecidos/sugestão no detalhe, filtro por empresa + isolamento da solicitante, marketplace e busca aproximada.

```bash
npm test
# ✓ 956 testes unitários
npm run test:banco
# ✓ 223 verificações de banco (cadeia SQL + RLS por papel + matriz negativa pós-v21 + bucket pós-v22 + conversão/matriz v23, Postgres local)
npm run test:e2e
# ✓ 214 testes no navegador (incl. varredura axe em e2e/acessibilidade.spec.ts)
```

## Performance (medida, com orçamento)

O chunk principal — o que login e demonstração baixam antes de qualquer
clique — caiu de **1.031.531 B crus / ~308,6 kB gzip** (v8.16) para
**642.563 B / 203,9 kB gzip** (v8.17): cliente Supabase, seed da demo,
artigos da ajuda e o motor de sincronização viraram chunks carregados só
quando usados. A meta de referência (< 200 kB gzip) **não** foi alcançada:
o que resta é App + domínio + validação do estado persistido, e cortar
mais exige refatorar essa fronteira — registrado, não escondido.
Remedido na 8.29 (29/12/2026, detalhe em `docs/qualidade.md`): JS
principal 677.689 B crus / 216.577 B gzip (teto 680.000 / 218.000),
CSS 179.800 / 33.219 — dentro do orçamento, com folga pequena
demais para apertar o teto sem otimização de verdade.

Há um orçamento executável: `npm run build && npm run orcamento:bundle`
mede o JS/CSS principal (cru e gzip) e **falha** se passar do teto
(alcançado + ~5%, em `tools/orcamento-bundle.mjs`). O CI continua fora do
remoto (escopo `workflow`, ver abaixo) — e o workflow pronto
localmente nem roda este orçamento nem o `test:banco`: são
verificações locais, declaradas, não cobertura de CI.

Render com base grande (demo local, Chromium, medido): linhas da tabela e
cartões do kanban memoizados — "Mostrar mais" caiu de ~458 ms (1.000 linhas
exibidas, medição da lente) para ~90–175 ms; busca com debounce de 250 ms
e contagens dos filtros rápidos memoizadas — digitar com 3.000 chamados
fica em ~33 ms/tecla depois que o motor de regras assenta (a lente mediu
50–107 ms). O relógio de SLA saiu da raiz: o tique de 60 s só re-renderiza
quem mostra prazo. No banco, a v21 põe as policies na forma
`(select auth.uid())`/`(select helper())`: no harness local, `count(*)`
em 3.000 chamados caiu de 67,5 ms para 1,7 ms (solicitante) e de 31,4 ms
para 1,6 ms (técnico) — número de laboratório (PGlite), não promessa do
banco real.

## Acessibilidade (alvo WCAG 2.2 AA, escopo declarado)

Alvo: **WCAG 2.2 AA**. O que é verificado automaticamente:
`e2e/acessibilidade.spec.ts` roda **axe-core** (`@axe-core/playwright`,
tags `wcag2a/wcag2aa/wcag21a/wcag21aa/wcag22aa`) no login (inclusive com
erro de formulário), início/novo/detalhe do solicitante, hoje/fila/detalhe
do técnico e central de ajuda pública, falhando em violações
`serious`/`critical`; contraste dos tokens é calculado em teste unitário
(`src/lib/contraste.test.ts`: estrela vazia ≥ 3:1 e "Avalie o
atendimento" ≥ 4,5:1 nos dois temas). Erro de formulário segue um padrão
único (resumo focável "Há um problema" + erro inline com a mesma redação,
`aria-invalid`/`aria-describedby`, erro some ao corrigir, nada digitado é
apagado); trocar de tela move o foco para o título (`h1`).

O que isso **não** prova: o axe cobre só o verificável por máquina
(~30–40% dos critérios). Ordem de leitura com sentido, qualidade de texto
alternativo, fluxo completo só com teclado/leitor de tela real e aparelho
físico continuam dependendo de teste manual — conformidade total **não**
é declarada. Achou uma barreira? Abra uma issue no repositório descrevendo
a tela e o que travou.

## Estrutura

```
src/
  App.tsx              navegação, atalhos, tema e estado global
  useOperacao.ts       cadastros da 4.0 (macros, serviços, ativos, regras…) por escopo
  telas/               Login, Dashboard, ListaChamados, QuadroKanban,
                       InicioSolicitante, DetalheChamado, NovoChamado,
                       BaseConhecimento, BuscaGlobal, Notificacoes, Relatorio,
                       CaixaEmail, Macros, Catalogo, Ativos, Automacao,
                       Expediente, Integracoes, Auditoria, Privacidade,
                       CentralAjuda (pública), Governanca, Chat, Equipes,
                       Contratos, Aprovacoes, Relatorios, Empresas, Itil,
                       Plantao, Permissoes, Backup, Aplicativo
  componentes.tsx      badges, modais e peças compartilhadas
  toast.tsx            notificações de confirmação
  index.css            identidade visual (claro/escuro) e responsivo
  recursos.css         estilos das telas da 4.0
  onda2.css / onda3.css / onda4.css  estilos das ondas 2, 3 e 4
  lib/
    domain.ts          tipos e regras puras (SLA, status, métricas, filtros,
                       sugestão de artigos, satisfação, CSV)
    domain.test.ts     testes das regras
    fluxo.ts           ações rápidas e validação do quadro
    notificacoes.ts    geração e leitura das notificações
    avatar.ts          iniciais e cor determinística por nome
    ux.test.ts         testes da lógica de UX
    repositorio.ts     abstração de dados + implementação local (demo)
    papeis.ts          regras de papel: visibilidade, telas e linguagem simples do solicitante
    repositorioSupabase.ts  implementação Supabase (Auth, Realtime, Storage)
    supabase.ts        cliente Supabase (só com variáveis de ambiente)
    artigos.ts         base de conhecimento (45 artigos)
    seed.ts            chamados de exemplo realistas
    expediente.ts      expediente, feriados e aritmética de horas úteis
    triagem.ts         sugestão de categoria/prioridade, tom, urgência e acurácia
    macros.ts          variáveis e aplicação de macros
    email.ts           parser de .eml, e-mail → chamado, e-mail de saída
    catalogo.ts        serviços, formulários e montagem do pedido
    ativos.ts          equipamentos, garantia e reincidência
    webhooks.ts        eventos, payload e disparos simulados
    regras.ts          motor de regras (evento e tempo)
    helpcenter.ts      estatísticas, governança e rota pública
    auditoria.ts       trilha, filtros e CSV
    lgpd.ts            exportar e apagar dados do titular
    operacao.ts        persistência dos cadastros por escopo (demo/conta)
    assistente.ts      resumo extrativo, TF-IDF, busca aproximada, previsões
    empresas.ts        multi-empresa: isolamento, filtro e resumo
    sso.ts             login corporativo (provedores, domínio, OAuth)
    marketplace.ts     catálogo de integrações e estados honestos
    validacao.ts       schema profundo de backup/storage (tipos, enums, tetos)
    imagem.ts          magic bytes e teto de dimensões antes de decodificar
    arquivo.ts         conteúdo real de PDF/log (assinatura, anti-HTML disfarçado)
    auth.ts            sessão, cargo/empresa do perfil, recuperação de senha
supabase/
  schema.sql           tabelas, RLS, Realtime, bucket e trigger de perfil
  seed.sql             artigos da base de conhecimento
  v4.sql               colunas da 4.0 e auditoria por trigger (executado 23/12/2026)
  v6.sql               multi-empresa: tabela, empresa_id e RLS (executado 23/12/2026)
  v7.sql               ITIL, plantão e cargo fino: tabelas e RLS (executado 23/12/2026)
  v8-seguranca.sql     endurecimento das rodadas 1–2 (executado 23/12/2026)
  v9-seguranca.sql     segurança da rodada 3: cargo, quotas, auditoria (executado 23/12/2026)
  v10.sql              onda 1: nota interna/@menção, pai/filho, merge, CC, perfis.ativo + RLS (executado 24/12/2026)
  v11.sql              onda 2: aguardando solicitante, pausas SLA, tags, campos (executado 24/12/2026)
  v12.sql              onda 3: base governada, buscas, NPS/CES, loop + RLS (executado 24/12/2026)
  v13.sql              onda 4: status público, chat logado, CMDB, ordens, importados + RLS (executado 24/12/2026)
  v14.sql              onda 5: governança do assistente e retenção + RLS (executado 24/12/2026)
  v15-revisao-banco.sql revisão completa do banco: drift, auditor, cargo, índices (executado 24/12/2026)
  v16-completude.sql   cadastros da operação no banco: equipes, ativos, catálogo… (executado 24/12/2026)
  v17-validar-constraints.sql valida as constraints NOT VALID da cadeia, sem forçar dado (executado 24/12/2026; reexecutado após a v18)
  v18-auditoria-onda3.sql varredura v8.1–v8.9: aprovações, chat, cargos, LGPD (executado 24/12/2026)
  v19-perfil.sql       perfil: foto (bucket privado avatares) e nome editável (executado 26/12/2026)
  v20-cargo-admin.sql  RPC de admin para trocar cargo de pessoa (executado 26/12/2026)
  v21-performance-rls.sql índices de FK + policies (select auth.uid()) (executado 27/12/2026)
  v22-anexos-pdf-log.sql bucket anexos aceita PDF/texto além de imagem (executado 27/12/2026; cliente ligado na 8.23)
  v23-conversao-e-matriz.sql conversão vinculada + matriz no servidor (aguardando execução no painel)
docker/nginx.conf      servidor estático da imagem
Dockerfile, docker-compose.yml, .dockerignore
e2e/                   testes Playwright (fluxo principal, UX, papéis, mobile, 4.0, ondas 1–4, completude)
docs/screenshots/      capturas das telas para este README
```

## Segurança

Auditoria registrada em [`SECURITY.md`](SECURITY.md), com achados por
severidade. No projeto publicado, a cadeia SQL já foi executada até
`supabase/v22-anexos-pdf-log.sql` (schema–v9 em 23/12/2026; v10–v14, v15+v16 e
v17→v18→v17 em 24/12/2026; v19 e v20 em 26/12/2026; v21 e v22 em
27/12/2026; v23 aguardando execução). Para recriar o backend do zero, a ordem única e obrigatória está
em [`docs/backend.md`](docs/backend.md); reexecutar arquivo antigo depois
dos novos reabre furos. Histórico de versões em
[`CHANGELOG.md`](CHANGELOG.md); cada versão tem tag e release no GitHub.

## CI e licença

**CI:** ainda **não** há GitHub Actions rodando neste repositório. O workflow
(`ci.yml`: lint, typecheck do app + E2E + configs, testes unitários,
`npm audit --audit-level=high`, build e E2E no Playwright, com timeout e
concurrency — sem `test:banco` nem orçamento de bundle, que seguem
locais) está pronto localmente, mas subir arquivo em
`.github/workflows/` exige token com escopo `workflow`, que o token atual não
tem. Até lá, a suíte roda localmente antes de cada release — os números deste
README são dessa execução local.

**Licença:** MIT — ver [`LICENSE`](LICENSE). As licenças das dependências
diretas estão em [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).

## Galeria

![aplicativo mobile](docs/screenshots/aplicativo-mobile.png)
![ativos](docs/screenshots/ativos.png)
![auditora somente leitura](docs/screenshots/auditora-somente-leitura.png)
![automacao](docs/screenshots/automacao.png)
![caixa email](docs/screenshots/caixa-email.png)
![catalogo](docs/screenshots/catalogo.png)
![central ajuda](docs/screenshots/central-ajuda.png)
![chat](docs/screenshots/chat.png)
![tela Hoje no modo escuro](docs/screenshots/dashboard-escuro.png)
![empresas mobile](docs/screenshots/empresas-mobile.png)
![equipes](docs/screenshots/equipes.png)
![integracoes](docs/screenshots/integracoes.png)
![itil escuro](docs/screenshots/itil-escuro.png)
![itil mobile](docs/screenshots/itil-mobile.png)
![marketplace escuro](docs/screenshots/marketplace-escuro.png)
![novo chamado](docs/screenshots/novo-chamado.png)
![permissoes mobile](docs/screenshots/permissoes-mobile.png)
![relatorios mobile](docs/screenshots/relatorios-mobile.png)
![status publico](docs/screenshots/status-publico.png)
![cmdb](docs/screenshots/cmdb.png)
![cmdb escuro](docs/screenshots/cmdb-escuro.png)
![campo](docs/screenshots/campo.png)
![campo mobile](docs/screenshots/campo-mobile.png)
![fluxo visual](docs/screenshots/fluxo-visual.png)
![importar csv](docs/screenshots/importar-csv.png)

## Segundo cérebro (Obsidian)

Além deste repositório, o projeto tem um **segundo cérebro no Obsidian**:
93 notas ligadas entre si (produto, decisões, arquitetura, versões,
auditorias, concorrência, pendências, entrevista e operação), criado em
27/12/2026 a pedido do dono. Decisão do dono: o vault vive **separado**
deste repositório (não é commitado aqui inteiro) e é entregue como zip
(`helpdesk-pro-segundo-cerebro.zip`) para abrir no Obsidian. Este
repositório continua sendo a fonte do código, do histórico de versões
([`CHANGELOG.md`](CHANGELOG.md)), das decisões
([`docs/adr/`](docs/adr/README.md)) e da segurança
([`SECURITY.md`](SECURITY.md)); o vault é a camada de estudo e defesa do
projeto.

## Próximos passos

- Executar `supabase/v23-conversao-e-matriz.sql` no painel do Supabase (conferindo antes a matriz de permissões salva, para não sobrescrever edição do dono): conversão vinculada e matriz no servidor já estão prontas e provadas no harness local; até executar, o app converte do jeito antigo e avisa
- CI no GitHub Actions: o workflow está pronto localmente (lint, typecheck incluindo E2E, unitários, `npm audit`, build e Playwright), mas **não está rodando no repositório** — falta liberar o escopo `workflow` do token para subir `.github/workflows/ci.yml`. Hoje a verificação é local, antes de cada release
- Domínio próprio para o e-mail transacional: hoje o remetente de teste só entrega para o e-mail do dono do projeto; sem domínio verificado, confirmação/convite/recuperação para terceiros não sai de verdade
- Provedor de e-mail real (entrada e saída) via Edge Function — o núcleo puro já está em `src/lib/email.ts`; envolve custo/decisão, documentado antes de ligar
- Motor de regras rodando no servidor (Edge Function + Database Webhook/pg_cron) em vez do navegador do técnico — desenho em [`docs/adr/0004-sem-backend-proprio.md`](docs/adr/0004-sem-backend-proprio.md), sem simular que já roda lá
- Backup real do banco: o plano gratuito do Supabase não tem backup automático; o app exporta/restaura JSON dos cadastros locais e não finge substituir o backup do banco (plano pago ou dump agendado são decisão/custo)
- CAPTCHA no login/cadastro: exige chave própria (hCaptcha/Turnstile) configurada no painel do Supabase Auth; hoje o limite é o rate limit do Auth, com erro traduzido
- Habilitar o SSO Google/Microsoft no painel do Supabase, se quiser usar: o código já é real via Supabase Auth e o botão só aparece com o provedor ligado (8.18.1); falta criar as credenciais OAuth (Google Cloud Console / Microsoft Entra ID) e colar Client ID/Secret em *Authentication → Providers* — passo a passo acima
- Itens de custo real (WhatsApp oficial, telefonia, IA paga) seguem documentados para decisão — nenhum é ligado ou simulado por conta própria

---

Desenvolvido por **João Vitor Prudencio** — desenvolvedor júnior em Joinville/SC.
[GitHub](https://github.com/JoaoVitorPru) · [LinkedIn](https://www.linkedin.com/in/jo%C3%A3o-prudencio10) · [Portfólio](https://joaovitor-web.vercel.app)
