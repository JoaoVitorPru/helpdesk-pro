# HelpDesk Pro — Central de chamados de suporte de TI

Sistema de chamados de suporte técnico com controle de SLA, fluxo de atendimento e dashboard de métricas. Construído para demonstrar, na prática, como funciona a operação de um help desk: abertura de chamado pelo solicitante, triagem por prioridade, atribuição de técnico, atendimento com comentários e encerramento dentro do prazo.

**Demo:** **https://joaovitorpru.github.io/helpdesk-pro/** — escolha **Testar agora, sem cadastro** (perfis de exemplo locais) ou **Conta real no Supabase** (login e dados no backend). Recrutador não precisa confirmar e-mail para conhecer o sistema.

![Tela de login](docs/screenshots/login.png)

![Dashboard do técnico](docs/screenshots/dashboard.png)

![Tela da solicitante — Meus chamados](docs/screenshots/solicitante.png)

## O problema

Empresas pequenas e médias costumam controlar pedidos de suporte por e-mail, WhatsApp ou planilha. O resultado: chamado se perde, ninguém sabe o que é urgente, não há prazo de atendimento e o gestor não enxerga onde a fila trava. O HelpDesk Pro organiza esse fluxo em uma fila única, com prioridade, responsável e prazo (SLA) visíveis para todo mundo.

## Funcionalidades

- **Login com dois caminhos claros**: demonstração local sem cadastro (perfis de técnico/solicitante) e conta real no Supabase, lado a lado na mesma tela; marca, proposta de valor e números do sistema completam a primeira impressão
- **Experiência separada por papel, inclusive na demonstração**: o **técnico** vê a operação completa (dashboard, fila, quadro kanban, ações rápidas, relatório, escalonamento); a **solicitante** entra numa tela própria de quem pede ajuda — saudação, botão grande de abrir chamado, resumo simples (em andamento / aguardando avaliação / concluídos), **Meus chamados** com status em linguagem simples ("Aguardando atendimento", "Sendo atendido", "Concluído"), acompanhamento e comentários, avaliação ao resolver e artigos para tentar resolver sozinha. Ela só enxerga os próprios chamados, sem dashboard, fila geral nem botões de gestão — na conta real, o RLS do Supabase impõe a mesma regra no banco. Trocar de perfil na demo (sair e entrar com o outro) mostra os dois lados
- **Abertura de chamado** com título, descrição, categoria, prioridade e departamento, com validação de qualidade da descrição
- **Fila de chamados** com busca e filtros por status, prioridade, categoria e "só ativos" — ativos e mais urgentes primeiro
- **Fluxo de atendimento** com transições controladas: `Aberto → Em atendimento → Resolvido → Fechado` (com reabertura), sem pular etapas
- **SLA por prioridade** — Crítica 4h, Alta 8h, Média 24h, Baixa 72h — com estados *dentro do prazo*, *em risco* (≥75% do prazo consumido), *vencido*, *cumprido* e *estourado*
- **Atribuição de técnico** e histórico completo de eventos de cada chamado
- **Comentários** entre solicitante e técnico dentro do chamado
- **Dashboard de gestão** com filtro de período (hoje / esta semana / este mês / tudo) afetando todas as métricas:
  - **Alerta de SLA vencido** em destaque no topo, com os chamados mais atrasados clicáveis
  - Cartões de chamados ativos, SLA vencido/em risco, tempo médio de resolução, % de SLA cumprido e **taxa de reabertura** (qualidade, não só velocidade)
  - Fila priorizada e gráficos por prioridade e categoria
  - **Chamados abertos por dia da semana** — enxerga os dias de pico para montar escala
  - **Tempo médio de resolução por categoria** — mostra onde a fila trava
  - **Ranking de técnicos** por chamados resolvidos no período, com tempo médio de cada um
- **Dados de exemplo realistas** de suporte (Windows, Microsoft 365, impressora, rede, Active Directory, hardware): 20 chamados espalhados por ~25 dias, 4 técnicos com resoluções registradas e casos de reabertura, gerados com datas relativas para a demo nascer viva a qualquer momento
- **Base de conhecimento** com 45 artigos de suporte nível 1/2 em 10 categorias (Microsoft 365, Windows, Rede, Hardware, Impressora, Active Directory, Segurança, Telefonia, Sistemas/ERP e Backup), cada um com sintomas, causa provável, passo a passo e quando escalar; tela agrupada por categoria com contagem, mais consultados e busca; ao abrir um chamado, o sistema **sugere artigos pelo título/descrição/categoria** e permite encerrar ali mesmo se o artigo resolver — menos chamado repetido na fila
- **Anexo de imagem** no chamado e nos comentários (print do erro), com preview e ampliação
- **Avaliação de satisfação** de 1 a 5 estrelas pelo solicitante, com média no dashboard
- **Quadro kanban arrastar-e-soltar** por status (Aberto / Em atendimento / Resolvido / Fechado), respeitando a máquina de estados: coluna inválida sinaliza em vermelho e explica o que é permitido; alternativa por botões/teclado em cada cartão
- **Ações rápidas na fila e no quadro**: assumir o chamado e avançar o status sem abrir o detalhe, com **confirmação antes de fechar**
- **Notificações internas** (sininho com contador): chamado atribuído a você, SLA em risco/vencido e comentário novo, com lidas persistidas por usuário
- **Filtros salvos** na fila (inclui "Meus urgentes" e "Sem técnico" prontos)
- **Acabamento de produto**: ícones Lucide, tipografia Inter, avatares com iniciais coloridas, estados vazios ilustrados, skeleton de carregamento, animações suaves (desligadas com `prefers-reduced-motion`) e números do dashboard animados
- **Modo escuro** persistido, respeitando a preferência do sistema
- **Busca global (Ctrl+K)**, atalhos de teclado (`n`, `c`, `d`, `k`, `/`, `?`), toasts de confirmação e barra de SLA consumido no detalhe
- **Exportação CSV** da fila filtrada e do resumo do dashboard
- **Relatório do período imprimível** (mensal, semanal ou do dia): folha formatada com indicadores, distribuições, tempo médio por categoria, ranking de técnicos e chamados com SLA vencido — imprimir ou salvar em PDF direto do navegador
- **Escalonamento automático de SLA**: chamado de prioridade alta/crítica parado em *Aberto* após 25% do prazo consumido sobe de prioridade (alta → crítica) e a gestão é avisada por notificação interna, com registro no histórico do chamado; regra pura testada, aplicada uma única vez por chamado
- **Sugestão de resposta para o técnico**: no detalhe, o sistema reconhece o artigo da base relacionado ao chamado e monta um rascunho editável de resposta com os passos do artigo — sem API paga, o técnico revisa antes de enviar
- **PWA instalável**: manifest, ícones (incl. maskable e Apple touch), service worker com cache do app shell (abre offline; dados do Supabase nunca são cacheados), botão **Instalar app** (prompt nativo no Android/Chrome e passo a passo no iPhone) e metadados Open Graph para compartilhar o link
- **Mobile pensado para o polegar** (celular, ~390px): barra superior fina, navegação inferior com botão **Novo** central elevado, alvos de toque de 44px ou mais, letra nunca abaixo de 12px e campos com 16px (sem zoom automático do iPhone); na fila, busca em destaque e filtros numa **gaveta inferior** — o primeiro chamado aparece sem rolar; no quadro, **chips de status** guiam as colunas sem depender de arrastar; no detalhe, ações de status fixas acima da navegação; login compacto com os perfis visíveis sem rolar
- **Dois modos de operação na mesma publicação**: demonstração local (localStorage, sem cadastro) e **Supabase de verdade** — Postgres, Auth com e-mail/senha, Row Level Security por papel, Realtime e Storage para anexos (veja abaixo)
- Persistência local no navegador no modo demo, com botão para restaurar os dados de exemplo; sincronização entre abas com aviso em tempo real

![Fila de chamados](docs/screenshots/chamados.png)

![Quadro kanban](docs/screenshots/quadro.png)

![Notificações](docs/screenshots/notificacoes.png)

![Relatório do período](docs/screenshots/relatorio.png)

![Detalhe do chamado](docs/screenshots/detalhe.png)

![Detalhe do chamado na visão da solicitante](docs/screenshots/solicitante-detalhe.png)

![Tela da solicitante no modo escuro](docs/screenshots/solicitante-escuro.png)

### No celular

![Dashboard do técnico no celular](docs/screenshots/mobile.png)

![Meus chamados da solicitante no celular](docs/screenshots/mobile-solicitante.png)

![Fila de chamados no celular](docs/screenshots/mobile-fila.png)

![Quadro no celular](docs/screenshots/mobile-quadro.png)

## Stack

- **React 19 + TypeScript** — interface e tipagem
- **Vite** — build e servidor de desenvolvimento
- **Supabase** — Postgres, Auth, Realtime, Storage e RLS; a demo pública já está conectada ao projeto real
- **Vitest** — 113 testes das regras de negócio, da lógica de UX e das regras de papel
- **Playwright** — 27 testes E2E (fluxo principal, login demo + conta real, experiências de técnico e solicitante, quadro, ações rápidas, notificações, confirmações, fluxo mobile em 390px com toque, PWA, relatório, escalonamento e sugestão de resposta)
- **Lucide** — ícones da interface
- CSS próprio, sem biblioteca de componentes — layout responsivo pensado para uso diário em desktop e celular, fonte **Inter** servida pelo próprio bundle

## Como rodar

```bash
npm install
npm run dev      # ambiente de desenvolvimento
npm test         # testes das regras de negócio (113)
npm run test:e2e # testes E2E no navegador (Playwright)
npm run build    # build de produção
```

## Supabase (backend real no ar)

A demo pública está conectada ao projeto Supabase **helpdesk-pro** (`xpgdnzollhgmyqzergpo`, região `sa-east-1`), com as tabelas `perfis`, `chamados`, `comentarios`, `historico`, `artigos` e `anexos`, RLS, Realtime e bucket de anexos. O `supabase/seed.sql` deste repositório traz os 45 artigos da base embutida para popular um projeto novo.

Na tela inicial há dois caminhos:

1. **Testar agora, sem cadastro** — perfis de exemplo e dados apenas no navegador (`localStorage`). É o caminho rápido para recrutador.
2. **Conta real no Supabase** — criar conta/entrar com e-mail e senha; chamados, comentários, artigos e anexos usam o backend. Se a confirmação de e-mail estiver ativa no projeto, o primeiro acesso só libera depois de clicar no link enviado (confira spam/lixo eletrônico); a demonstração continua disponível enquanto isso.

As variáveis públicas do build de produção ficam em `.env.production`:

```bash
VITE_SUPABASE_URL=https://xpgdnzollhgmyqzergpo.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key pública do projeto>
```

A **anon key é pública por design**: ela identifica o projeto no navegador e não concede acesso administrativo. Quem protege os dados são as policies de Row Level Security. Nunca coloque `service_role` ou senha do banco no front-end.

Para rodar localmente com outro projeto Supabase:

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. No SQL Editor, rode `supabase/schema.sql` e depois `supabase/seed.sql`.
3. Copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (Project Settings → API).
4. `npm run dev` — o login mostrará demonstração local e conta real.

Sem variáveis de ambiente, o app mostra apenas a **demonstração local**.

![Base de conhecimento](docs/screenshots/base-conhecimento.png)

## Decisões técnicas

- **Regras de negócio isoladas e puras** (`src/lib/domain.ts`): cálculo de SLA, transições de status, métricas e filtros não dependem de React nem de banco. Isso permite testar tudo com Vitest e trocar a camada de dados sem tocar nas regras.
- **Transições de status como máquina de estados**: o mapa `TRANSICOES` define o que é permitido a partir de cada status; transição inválida lança erro em vez de corromper o chamado. Resolver registra `resolvidoEm`; reabrir limpa — o tempo médio e o SLA são calculados a partir disso.
- **SLA em horas corridas por prioridade**, com alerta de risco aos 75% do prazo: é o momento em que o técnico ainda consegue agir antes de vencer.
- **Camada de dados plugável e modos coexistindo**: a interface fala só com uma abstração de repositório (`src/lib/repositorio.ts`). Na publicação pública, demonstração local (localStorage + seed) e Supabase (`src/lib/repositorioSupabase.ts`) ficam disponíveis ao mesmo tempo; a escolha vem do login/sessão, não só da presença das variáveis. No modo real há login, dados no Postgres, **Realtime** e anexos no Storage. As regras de domínio não mudam entre os modos.
- **Papel manda na experiência inteira**: `src/lib/papeis.ts` concentra quem pode gerenciar, quais telas cada papel acessa e quais chamados cada um enxerga; a navegação, a tela inicial, a busca, as notificações e os atalhos seguem o papel — na demo e na conta real.
- **Segurança no banco, não só na tela**: `supabase/schema.sql` ativa Row Level Security em todas as tabelas — solicitante cria chamado e comenta, técnico muda status e atribui responsável, avaliação de satisfação passa por função controlada (`avaliar_chamado`).
- **Ordenação da fila pensada para triagem**: chamados ativos antes dos encerrados, depois por prioridade (crítica primeiro) e recência.
- **Período do dashboard com semântica explícita**: métricas e gráficos consideram os chamados *abertos* no período; o ranking de técnicos conta as *resoluções* cuja data caiu no período — é assim que um gestor lê "quem resolveu esta semana". Semana começa na segunda-feira.
- **Reabertura como contador de domínio**: cada chamado registra quantas vezes foi resolvido e quantas voltou para a fila; a taxa de reabertura sai desses contadores, não de adivinhação sobre o histórico.

## Testes

113 testes cobrindo as regras principais, a lógica de UX (notificações, ações rápidas, validação de arrastar-e-soltar do quadro, avatares) e as regras de papel (quem gerencia, quem só vê os próprios chamados, telas permitidas por papel, resumo e linguagem simples do solicitante): prazos de SLA por prioridade, estados dentro/risco/vencido/cumprido/estourado, transições válidas e inválidas, registro de resolução e reabertura, métricas (tempo médio, % de SLA, taxa de reabertura, chamados por dia da semana, tempo médio por categoria), filtro de período (hoje/semana começando na segunda/mês/tudo), ranking de técnicos e filtros/busca/ordenação da fila.

```bash
npm test
# ✓ 113 testes (domain.test.ts + ux.test.ts + completude.test.ts + papeis.test.ts)
npm run test:e2e
# ✓ 27 testes no navegador (fluxo principal, login demo + conta real, papéis técnico/solicitante, quadro, ações rápidas, notificações, confirmações, mobile, PWA, relatório, escalonamento e sugestão de resposta)
```

## Estrutura

```
src/
  App.tsx              navegação, atalhos, tema e estado global
  telas/               Login, Dashboard, ListaChamados, QuadroKanban,
                       InicioSolicitante, DetalheChamado, NovoChamado,
                       BaseConhecimento, BuscaGlobal, Notificacoes, Relatorio
  componentes.tsx      badges, modais e peças compartilhadas
  toast.tsx            notificações de confirmação
  index.css            identidade visual (claro/escuro) e responsivo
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
supabase/
  schema.sql           tabelas, RLS, Realtime, bucket e trigger de perfil
  seed.sql             artigos da base de conhecimento
e2e/                   testes Playwright (fluxo principal + UX)
docs/screenshots/      capturas das telas para este README
```

## Próximos passos

- Notificações por e-mail na abertura e na mudança de status
- Papel de técnico definido só no servidor em produção (hoje a criação de conta permite escolher, para facilitar a demonstração)
- Deploy automático com GitHub Actions (pendente de escopo `workflow` no token)

---

Desenvolvido por **João Vitor Prudencio** — desenvolvedor júnior em Joinville/SC.
[GitHub](https://github.com/JoaoVitorPru) · [LinkedIn](https://www.linkedin.com/in/jo%C3%A3o-prudencio10) · [Portfólio](https://joaovitor-web.vercel.app)
