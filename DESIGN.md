# DESIGN.md — identidade "balcão" (v8)

Ferramenta de trabalho calma para quem atende chamados o dia inteiro: papel quente,
tinta e o azul do microfone do emblema. Quem usa abre o app de manhã e fecha no fim do expediente; a tela
não pode competir com o chamado. A cor de ação é uma só, o resto é papel e tinta, e a cor
forte aparece quando algo pede atenção de verdade.

Fonte dos valores: `src/index.css` (`:root` e `:root[data-tema='escuro']`).
Regras de componente: `src/design.css` (última camada carregada em `src/main.tsx`).
Se este arquivo e o CSS divergirem, o CSS é o que roda; corrija um dos dois.

## Paleta

### Claro

| Token | Valor | Papel |
|---|---|---|
| `--fundo` | `#f6f4ee` | papel (fundo da página) |
| `--painel` | `#fffdf8` | painel, campo, modal |
| `--texto` | `#1e2622` | tinta (texto principal) |
| `--texto-suave` | `#5c665f` | texto de apoio |
| `--borda` | `#e2ddd0` | borda de painel e divisória |
| `--borda-campo` | `#7d837b` | contorno de campo (≥3:1, WCAG 1.4.11) |
| `--superficie-2` / `--hover` | `#f1eee5` / `#f1ede3` | faixa neutra, hover de linha |
| `--primaria` | `#2563eb` | azul do microfone do emblema (`#3b82f6`, um tom abaixo p/ AA): botão primário, link, foco |
| `--primaria-escura` | `#1d4ed8` | hover do primário |
| `--primaria-texto` | `#1d4ed8` | texto azul pequeno (link, código): `#2563eb` sobre `--superficie-2` dava 4,46:1, abaixo do AA — um tom abaixo desde a 8.29 |
| `--sobre-primaria` | `#ffffff` | texto sobre o primário |
| `--selecao-bg` | `#e3ecfd` | item selecionado (chip, filtro, seleção de texto) |
| `--sidebar` | `#efe9dc` | sidebar **clara**, barra do topo no mobile |
| `--sidebar-texto` | `#1e2622` | texto da sidebar (tinta) |
| `--sidebar-suave` | `#5c665f` | apoio na sidebar |
| `--sidebar-ativo` | `#e3dcc8` | fundo do item ativo (+ barra esquerda azul de 3px) |
| `--sidebar-hover` / `--sidebar-borda` | `#e8e1d1` / `#ddd5c3` | hover e separação |
| `--perigo` / `--perigo-texto` | `#b3261e` | erro, vencido, crítico |
| `--atencao` | `#935d00` | âmbar, só para exceção (risco de SLA) |

### Escuro

| Token | Valor |
|---|---|
| `--fundo` | `#141716` |
| `--painel` | `#1d2120` |
| `--texto` | `#ece9e0` |
| `--texto-suave` | `#a8aea6` |
| `--borda` | `#2e3331` |
| `--primaria` | `#60a5fa` (texto sobre ela: `--sobre-primaria: #0b1a33`) |
| `--primaria-escura` (hover) | `#7db4fb` |
| `--sidebar` | `#191d1c`, com borda direita `--sidebar-borda: #363c39` |
| `--sidebar-ativo` | `#262c2a` |
| `--perigo` / `--perigo-texto` | `#c4362c` (fundo, texto branco) / `#ff9a8f` (texto) |
| `--atencao` | `#e0b050` |

### Cores de status (badge)

Só texto colorido, **sem fundo**. A exceção é o vermelho: SLA vencido, prioridade crítica,
falhou. Ele tem fundo suave, e no máximo um badge com fundo aparece por linha.

| Família | Claro (texto) | Escuro (texto) | Fundo |
|---|---|---|---|
| neutro | `#5c665f` | `#a8aea6` | transparente |
| amarelo (atenção) | `#935d00` | `#e0b050` | transparente |
| laranja | `#a3410f` | `#f0a070` | transparente |
| vermelho (exceção) | `#a3261e` | `#ff9a8f` | `#f8e1dd` / `#3a2220` |
| azul | `#285a85` | `#8fbfe8` | transparente |
| roxo | `#65468f` | `#c3aef0` | transparente |
| verde | `#2e6b36` | `#8fd49c` | transparente |

As variáveis `--b-*-bg` continuam existindo (usadas em ~60 seletores), mas valem
`transparent`, exceto a vermelha. Para "selecionado" use `--selecao-bg`, não `--b-azul-bg`.

### Contraste (WCAG 2.2, calculado)

| Par | Claro | Escuro |
|---|---|---|
| texto / fundo | 14,09:1 | 14,86:1 |
| texto / painel | 15,24:1 | 13,40:1 |
| texto-suave / fundo | 5,42:1 | 7,96:1 |
| texto-suave / painel | 5,87:1 | 7,18:1 |
| texto-suave / hover de linha | 5,10:1 | 6,35:1 |
| texto sobre primária | 5,17:1 (branco/`#2563eb`) | 6,83:1 (`#0b1a33`/`#60a5fa`) |
| texto sobre primária no hover | 6,70:1 | 8,10:1 |
| primária como texto / painel | 5,08:1 (sobre o fundo, 4,70:1) | 6,40:1 (sobre o fundo, 7,10:1) |
| texto da sidebar / sidebar | 12,81:1 | 14,02:1 |
| suave da sidebar / sidebar | 4,93:1 | 7,51:1 |
| texto / item ativo da nav | 11,31:1 | 11,72:1 |
| perigo como texto / painel | 6,43:1 | 7,96:1 (`#ff9a8f`) |
| branco sobre perigo | 6,54:1 | 5,37:1 |
| atenção / painel · fundo · hover | 5,20 · 5,02 · 4,72:1 | 8,13:1 |
| badge vermelho / fundo suave | 5,89:1 | 7,18:1 |
| badges azul / roxo / verde / laranja no painel | 7,14 / 7,31 / 6,31 / 6,22:1 | 8,36 / 8,24 / 9,35 / 7,72:1 |
| borda de campo / campo (não texto) | 3,82:1 | — |
| toast (papel sobre tinta) | 14,09:1 | 14,86:1 |
| avatares (branco sobre os 8 tons) | 5,90 a 7,76:1 | iguais |

Evite: `--texto-suave` sobre `--sidebar-ativo` dá 4,36:1. Texto de item ativo é sempre tinta.

## Tipografia

- Família: **Figtree Variable** (`@fontsource-variable/figtree`, pesos 300–900), servida
  pelo bundle. Fallback: `system-ui`. Token `--fonte`.
- Escala curta, sem meio-pixel:

| Token | px | Uso |
|---|---|---|
| `--fs-apoio` | 13 | metadado, rótulo, badge, cabeçalho de tabela |
| `--fs-corpo` | 15 | texto, botão, campo, célula (base do `:root`) |
| `--fs-secao` | 17 | título de painel/seção (h2), número secundário |
| `--fs-titulo` | 22 | título de tela (h1) |
| `--fs-destaque` | 28 | raro: login, número principal |

  Aliases antigos (`--fs-h1`, `--fs-h2`, `--fs-pequeno`, `--fs-mini`) apontam para a
  escala; não use em código novo.
- **Exceção documentada:** campos ficam com 16px no mobile (≤820px), para o iOS não dar
  zoom ao focar (`font-size: max(16px, 1em)`).
- Hierarquia pelo peso e pelo espaço: h1 700, h2 650, primário 650, corpo 400.
  Com só 2px entre corpo e seção, quem marca a diferença é o peso.
- Números tabulares (`font-variant-numeric: tabular-nums`) em tabela, contador, métrica,
  tempo e código de chamado (lista em `design.css`).
- `text-wrap: balance` em títulos, `pretty` em parágrafos.
- Rótulo em **caixa normal**, sem caixa-alta espaçada.

## Espaço, raio, sombra

- Espaçamento: entre seções 24–32px (`--esp-secao: 28px` abaixo do cabeçalho; `gap: 24px`
  em `.grade-2`, `.grade-detalhe`, `.coluna`). Painel `--esp-painel: 20px`.
- Largura de leitura: `--largura-leitura: 760px` em formulário e texto corrido
  (`.form-novo`, descrição, artigo, corpo de e-mail, comentário). Cabeçalho de tela até 64ch.
- Raio: `--raio: 8px` em painel, botão, campo, modal e toast. `--raio-p: 6px` em item
  pequeno (chip, badge com fundo, kbd, miniatura). **Pill (999px) só** em avatar (círculo),
  contador e no trilho do interruptor. Trilhas finas de progresso usam 2px.
- Sombra: **nenhuma em card ou painel** (só borda de 1px). Sombra só em overlay: modal,
  menu, toast, popover de notificações, busca rápida, gaveta de filtros e botão flutuante
  "voltar ao topo". Anel de 2px (foco, avatar, contador) é contorno e pode ficar.

## Componentes

- **Painel/card:** fundo `--painel`, borda 1px `--borda`, raio 8. Card só onde se clica
  ou onde há agrupamento de verdade; o resto vira lista com divisória e respiro. Card
  clicável responde no hover pela borda (`--borda-campo`), sem levantar nem ganhar sombra.
- **Botão primário:** um por tela. Fundo azul, peso 650, altura mínima 40px. No hover
  escurece; ao pressionar, `scale(0.98)` em 120ms. Esse press é exclusivo dele.
- **Botão secundário:** transparente com borda `--borda`; no hover ganha `--hover`.
  Ações menores são link (`.link-acao`) ou ficam no menu.
- **Badge:** ponto de 7px na cor + texto (`.badge::before`), sem pill. Badge com ícone
  não leva ponto. Fundo só na exceção vermelha.
- **Ícone:** só onde ajuda a varrer a tela (nav, botão de ação). Nada de ícone decorativo em
  título de painel.
- **Selo Demo** (`SeloDemo` / `TituloComSelo` em `componentes.tsx`, estilo `.selo-simulado`): um só,
  ao lado do h1 (fora do heading, para não mudar o nome dele). Texto "Demo" em 13px, borda 1px
  `--borda-campo`, raio 6, cor `--texto-suave`, sem fundo e sem caixa-alta. A explicação vai no
  `title`, em `aria-describedby` e numa nota que abre ao tocar (no celular não há hover); Esc e
  clique fora fecham. Substitui o parágrafo de simulação. Ação simulada dentro da tela continua
  rotulada junto dela ("(simulação)" no marketplace, selo "simulado" na fala do chat e na
  prévia do e-mail de saída). Não há SSO simulado.
- **Aviso necessário** (`.aviso-simulacao`): só quando o usuário precisa saber algo para
  agir (ex.: somente leitura por cargo). Texto curto, faixa neutra `--superficie-2` com
  borda 1px, sem fundo roxo e sem faixa lateral.
- **Sidebar:** clara no tema claro. Item ativo com fundo `--sidebar-ativo`, barra esquerda
  azul de 3px e ícone azul (essa barra lateral é a única permitida). No escuro, a
  borda direita separa a sidebar do fundo.
- **Navegação (v8):** técnico tem 5 destinos sempre visíveis (Hoje, Chamados, Entrada, Base,
  Busca rápida) e 3 hubs em acordeão (Operação, Gestão, Configuração), fechados por padrão;
  o hub da tela ativa abre sozinho e o estado fica em `helpdesk-pro-nav-hubs-v8`. Solicitante:
  Início, Serviços, Novo chamado (botão primário no topo da nav) e Ajuda. Telas pessoais
  (Meu perfil primeiro), tema, atalhos e sair ficam no menu da conta do rodapé (sempre
  visível em 1440×900) e na folha "Mais" do celular.
  Contador na nav só para exceção acionável (e-mail novo + chat aguardando na Entrada;
  aprovações pendentes, que sobem para o título do hub quando ele está fechado).
  Seletor de empresa só no topo das telas que ele filtra. Estrutura em `src/lib/papeis.ts`
  (`HUBS_TECNICO`, `CONTA_*`, `TELAS_COM_FILTRO_EMPRESA`); estilos em `design.css`.
- **Seção recolhível** (`SecaoRecolhivel` em `componentes.tsx`, estilos `.secao-*` em
  `design.css`): acordeão do WAI-ARIA (heading com botão, `aria-expanded`), uma linha de
  resumo visível mesmo fechada, conteúdo montado só na primeira abertura, estado lembrado
  em `helpdesk-pro-secoes-v8`. `fixa` = exceção sempre aberta com borda âmbar (aprovação
  pendente que trava o chamado). Use para tudo que é secundário a uma tarefa principal.
- **Select com cara de texto** (`.select-texto`): valor editável em 1 clique sem caixa
  (lateral do detalhe: responsável, prioridade, categoria). Borda só no hover/foco.
- **Detalhe do chamado:** conversa na coluna principal (descrição, conversa, campo de
  resposta com borda de campo como elemento dominante; "Usar macro" e anexar dentro dele);
  lateral de 260–300px com dados em texto e as seções recolhidas. Status são botões
  secundários; o único primário é enviar. Solicitante: faixa de status simples, conversa,
  avaliação e "Detalhes do pedido" recolhido.
- **Selo de modo** (`.selo-modo`): "Demo" ou "Conta real", um só, ao lado da conta no rodapé
  (no celular, na barra superior). Mesmo desenho do selo Demo, sem ponto colorido.
- **Lista de títulos** (`.base-lista`, `.ajuda-lista`, `.catalogo-lista`): base, central pública e
  catálogo. Uma linha por item com divisória, sem card, sem ícone e sem badge; a categoria só
  aparece como texto de apoio quando a lista mistura categorias (resultado de busca). Buscar é a
  ação principal (campo de 52px); categorias são âncoras de texto. Administração (governança da
  base, gerenciar serviços) fica atrás de um `.link-acao` discreto, só para quem tem permissão.
- **Início do solicitante (v8.14, pedido do dono no celular):** saudação com avatar e uma frase
  de situação (só quando diz algo útil), convite da ação principal em painel ("Precisa de
  ajuda?" + primário **Novo chamado**, largura total no celular), **Meus chamados** em painel
  com linhas tocáveis e divisória, estado vazio acolhedor (`EstadoVazio` compacto, sem texto
  longo) e ajuda como **cartões tocáveis** (`.cartao-artigo`: ícone da categoria em quadrado
  suave, título, categoria, seta; 1 coluna no celular, 2 no computador) — o mesmo cartão nas
  sugestões do Novo chamado. Link azul cru não é lista de ação. Um primário por tela continua.
- **Perfil (v8.14):** "Meu perfil" no menu da conta/folha Mais, para os dois papéis. Foto grande
  (88px) com Trocar/Remover secundários, nome com o único primário (Salvar nome, desabilitado
  sem mudança), e-mail somente leitura, senha com confirmação (secundário) e tema em controle
  segmentado Claro/Escuro. Painéis empilhados na largura de leitura, sem card dentro de card.
  Avatar mostra a foto quando há (contexto nome→URL em `componentes.tsx`, cobre sidebar, folha
  Mais, comentários, listas e saudação); sem foto ou com erro de carga, iniciais com a cor
  determinística de sempre.
- **Login** (`.acesso-*`, 8.13/8.14): marca + uma frase e h1 "Entrar". A **conta real vem
  primeiro e sozinha** — e-mail, senha e o único primário **Entrar**; *Esqueci minha senha* e
  *Criar conta* como links discretos, e o SSO corporativo (Google/Microsoft) discreto abaixo,
  **só quando o provedor está habilitado de verdade no Supabase** (8.18.1: o app lê
  `GET /auth/v1/settings` do Auth e falha fechado — provedor desligado, nenhum botão;
  em 27/12/2026 Google/Microsoft estavam desligados no projeto publicado, então não aparecia):
  é **real** via Supabase Auth, só falta habilitar o provedor no painel — sem SSO simulado.
  A demonstração local sem cadastro fica **recolhida abaixo**, atrás do botão **Só quero
  conhecer**, que expande os perfis de exemplo. Sem abas e sem formulário de e-mail da demo.
  Mesma ordem no computador e no celular (empilhada), sem rolar para achar a ação principal.
- **Celular:** barra inferior com Hoje/Início · Chamados/Serviços · Novo (central) ·
  Entrada/Ajuda · Mais. A folha "Mais" é agrupada por hub + Conta, sem descrição por item.
  Topo mínimo: nome da tela (via `data-titulo`, sem duplicar o h1) + selo + sino.
- **Foco:** `outline: 2px solid var(--foco)` com offset de 2px em tudo. Em campos, o
  offset é 1px e a borda também fica azul. `accent-color` azul em checkbox e rádio.
- **Toast:** tinta sobre papel (no escuro, o inverso). O de erro usa fundo `--perigo`. Some em 3 s
  (erro 6 s, com Desfazer 10 s). No celular fica acima da barra inferior; com uma folha aberta
  (Mais, filtros, modal) sobe para o topo, mostra só o mais recente e a folha desce para não ser coberta.
- **Caixa de e-mail / chat:** lista à esquerda (uma linha por item, sem formulário) e leitura à
  direita; até 900px vira lista → detalhe com "voltar". Decidir (converter, anexar, responder) é o
  único primário, e só aparece na leitura.
- **Notificações:** repetições do mesmo tipo viram uma linha ("4 chamados com SLA vencido") que leva
  à fila, com "Ver os N" para abrir cada aviso. Abrir o painel marca tudo como lido. O contador para
  em "9+" no desenho, e o leitor de tela ouve o número real.
- **Movimento:** transições de 120 a 160ms `ease-out`, só em cor, borda, fundo e no press do
  primário. Com `prefers-reduced-motion` tudo zera (index.css + design.css).

## Marca

- **Emblema único:** o headset cheio do ícone do app (tiara grossa, almofadas
  arredondadas, haste do microfone com ponta), sem monograma "H" em lugar
  nenhum — pedido do dono em 25/12/2026, que também trocou a cor
  principal do site pelo azul do microfone. Emblema nas cores originais
  do ícone: ladrilho navy (`--emblema-fundo: #101c2c`), headset branco
  e microfone `#3b82f6` (`--emblema-microfone`). A cor de ação é esse
  azul um tom abaixo no claro (`--primaria: #2563eb`, branco sobre ela
  5,17:1; o `#3b82f6` puro daria 3,68:1) e clareado no escuro
  (`#60a5fa`). No tema escuro o ladrilho vira `#1d4ed8` (o navy some no
  fundo) e o microfone clareia para `#bfdbfe` — adaptações só de
  contraste, declaradas.
- **Fonte única da geometria** (grade 48×48): `MarcaIcone` em
  `src/componentes.tsx` (login, sidebar, central de ajuda, status público,
  widget, relatório, carregamento), `public/icones/emblema.svg` e
  `tools/gerar-emblema.py`, que gera favicon, ícones PWA/maskable,
  apple-touch, splash iOS (papel + ladrilho) e `emblema-email.png` usado
  nos templates de `supabase/email-templates/`. Mudou um, mude os três e
  rode o script.

## O que NÃO fazer

- Gradiente decorativo, inclusive a grade sutil de fundo. Só o skeleton de carregamento
  pode usar gradiente.
- Fileira de KPI cards (rótulo pequeno, número grande, subtexto). Até 3 números em faixa
  de texto.
- Badge pill pastel, três badges por linha, cor para tudo.
- Ícone decorativo em título de painel ou card.
- Subtítulo didático genérico abaixo do h1 ("Visão geral de…"). Subtítulo só quando
  ensina algo novo.
- Faixa colorida em um lado de caixa (alerta, card, aviso). Use borda inteira ou fundo.
- Sombra ou hover que "levanta" card. Navy ou roxo como cor de interface
  (navy só no ladrilho do emblema; azul só o do microfone, como ação).
- Rótulo em caixa-alta espaçada. Meio-pixel em `font-size`. Raio fora de 8/6 (fora a exceção
  da pill).
- Cor hex solta em CSS novo: use token. Se faltar token, crie em `index.css` e registre aqui.
