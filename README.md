# HelpDesk Pro — Central de chamados de suporte de TI

Sistema de chamados de suporte técnico com controle de SLA, fluxo de atendimento e dashboard de métricas. Construído para demonstrar, na prática, como funciona a operação de um help desk: abertura de chamado pelo solicitante, triagem por prioridade, atribuição de técnico, atendimento com comentários e encerramento dentro do prazo.

**Demo:** **https://joaovitorpru.github.io/helpdesk-pro/** — entre com o perfil de exemplo **João Prudencio (técnico)** ou **Fernanda Rocha (solicitante)**, sem cadastro.

![Dashboard](docs/screenshots/dashboard.png)

## O problema

Empresas pequenas e médias costumam controlar pedidos de suporte por e-mail, WhatsApp ou planilha. O resultado: chamado se perde, ninguém sabe o que é urgente, não há prazo de atendimento e o gestor não enxerga onde a fila trava. O HelpDesk Pro organiza esse fluxo em uma fila única, com prioridade, responsável e prazo (SLA) visíveis para todo mundo.

## Funcionalidades

- **Login de demonstração** com perfis de técnico e solicitante (sem fricção para testar)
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
- Persistência local no navegador, com botão para restaurar os dados de exemplo

![Fila de chamados](docs/screenshots/chamados.png)

![Detalhe do chamado](docs/screenshots/detalhe.png)

## Stack

- **React 19 + TypeScript** — interface e tipagem
- **Vite** — build e servidor de desenvolvimento
- **Vitest** — testes automatizados das regras de negócio
- CSS próprio, sem biblioteca de componentes — layout responsivo pensado para uso diário em desktop e celular

## Como rodar

```bash
npm install
npm run dev      # ambiente de desenvolvimento
npm test         # testes das regras de negócio
npm run build    # build de produção
```

## Decisões técnicas

- **Regras de negócio isoladas e puras** (`src/lib/domain.ts`): cálculo de SLA, transições de status, métricas e filtros não dependem de React nem de banco. Isso permite testar tudo com Vitest e trocar a camada de dados sem tocar nas regras.
- **Transições de status como máquina de estados**: o mapa `TRANSICOES` define o que é permitido a partir de cada status; transição inválida lança erro em vez de corromper o chamado. Resolver registra `resolvidoEm`; reabrir limpa — o tempo médio e o SLA são calculados a partir disso.
- **SLA em horas corridas por prioridade**, com alerta de risco aos 75% do prazo: é o momento em que o técnico ainda consegue agir antes de vencer.
- **Demo sem backend, de propósito**: os dados vivem em `localStorage` com seed realista, para qualquer recrutador abrir o link e testar em segundos, sem criar conta. A arquitetura já separa domínio, seed e interface — a evolução natural é plugar **Supabase (Postgres + Auth)** mantendo as mesmas regras, trocando apenas a camada de persistência.
- **Ordenação da fila pensada para triagem**: chamados ativos antes dos encerrados, depois por prioridade (crítica primeiro) e recência.
- **Período do dashboard com semântica explícita**: métricas e gráficos consideram os chamados *abertos* no período; o ranking de técnicos conta as *resoluções* cuja data caiu no período — é assim que um gestor lê "quem resolveu esta semana". Semana começa na segunda-feira.
- **Reabertura como contador de domínio**: cada chamado registra quantas vezes foi resolvido e quantas voltou para a fila; a taxa de reabertura sai desses contadores, não de adivinhação sobre o histórico.

## Testes

21 testes cobrindo as regras principais: prazos de SLA por prioridade, estados dentro/risco/vencido/cumprido/estourado, transições válidas e inválidas, registro de resolução e reabertura, métricas (tempo médio, % de SLA, taxa de reabertura, chamados por dia da semana, tempo médio por categoria), filtro de período (hoje/semana começando na segunda/mês/tudo), ranking de técnicos e filtros/busca/ordenação da fila.

```bash
npm test
# ✓ src/lib/domain.test.ts (21 tests)
```

## Estrutura

```
src/
  App.tsx            telas: login, dashboard, fila, detalhe e novo chamado
  index.css          identidade visual e layout responsivo
  lib/
    domain.ts        tipos e regras de negócio (SLA, status, métricas, filtros)
    domain.test.ts   testes automatizados das regras
    seed.ts          chamados de exemplo realistas
docs/screenshots/    capturas das telas para este README
```

## Próximos passos

- Persistência e login reais com Supabase (Postgres + Auth + Row Level Security por papel)
- Notificações por e-mail na abertura e na mudança de status
- Base de conhecimento com artigos dos problemas mais recorrentes
- Exportação de relatórios (CSV/PDF) a partir do dashboard

---

Desenvolvido por **João Vitor Prudencio** — desenvolvedor júnior em Joinville/SC.
[GitHub](https://github.com/JoaoVitorPru) · [LinkedIn](https://www.linkedin.com/in/jo%C3%A3o-prudencio10) · [Portfólio](https://joaovitor-web.vercel.app)
