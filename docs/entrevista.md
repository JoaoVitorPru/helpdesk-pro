# HelpDesk Pro — guia de apresentação (entrevista)

Material para apresentar o projeto ao vivo, atualizado na **v8.30.0**
(30/12/2026, Onda 7 do sprint — documentação conferida contra o
código; o roteiro nasceu na Onda 5, v8.28.0, e ganhou a Onda 6). Demo:
https://joaovitorpru.github.io/helpdesk-pro/ · Código:
https://github.com/JoaoVitorPru/helpdesk-pro

Números conferidos rodando as suítes nesta versão: **956 testes
unitários + 214 de ponta a ponta (E2E) + 223 verificações de banco**
(cadeia SQL inteira em Postgres local, RLS por papel). Base de
conhecimento: **45 artigos**. Chamados de exemplo na demo: **20**,
todos os status, datas relativas à abertura da demo.

## O que mudou desde a v8.11 (para quem viu a versão antiga)

- **Identidade** (8.12): emblema headset + azul do microfone no app,
  favicon/PWA, widget e nos 6 templates de e-mail. Sem o "H", sem o
  verde antigo.
- **Login simplificado** (8.13–8.18.1): conta real primeiro e sozinha,
  demonstração recolhida embaixo ("Só quero conhecer"); convite cai em
  "Criar sua senha", link expirado mostra saída clara, validade de 24h
  unificada; botão Google/Microsoft só aparece se o provedor estiver
  habilitado de verdade no Supabase (hoje nenhum está — SSO depende de
  credenciais OAuth do dono, documentado, não simulado).
- **Apresentação de boas-vindas** (8.19–8.22.1): três slides antes do
  cadastro, com celular 3D arrastável; quem já tem conta não vê de novo.
- **Meu perfil** (8.14): foto, nome, troca de senha e tema; na demo a
  edição fica local e rotulada.
- **Anexos PDF e log** (8.23): validação pela assinatura real do arquivo
  (PDF `%PDF-`, log como texto sem binário), teto de 5 MB, bucket
  privado com URL assinada na conta real; na demo, teto menor, declarado na tela, de armazenamento local. SQL `supabase/v22` executado no banco real. Limite: o upload de PDF/log logado na conta real ainda não foi confirmado ponta a ponta.
- **Configurações sem duplicação** (8.24): cada configuração num lugar só, linguagem simples para o solicitante em tudo.
- **Conversão vinculada + matriz no servidor** (8.25): chamado
  convertido de e-mail/chat fica no nome de quem pediu, na conta confirmada dele
  (nunca por e-mail digitado); a matriz de permissões passa a apertar a
  escrita também no servidor, sem liberar mais do que o cargo já permite.
  **Limite declarado:** o SQL `supabase/v23-conversao-e-matriz.sql` está
  versionado e testado localmente, mas **ainda não foi executado no
  Supabase real** — é um passo do dono no painel. Até lá, o app converte
  do jeito antigo e avisa na tela.
- **Novo chamado no celular** (8.26) e correções de rede/empresa
  fictícia da demo (8.26.1/8.26.2) achadas testando na conta real.
- **Widget com rota própria** (8.27): `widget.html` fora do hash, sem
  login e sem cliente Supabase; embute em iframe no GitHub Pages e no
  Docker (nginx libera só ela). Fechou um furo de clickjacking da
  exceção de hash antiga.
- **Seed coerente conferido** (8.28): cada pessoa da demo tem um
  departamento só e os ativos vinculados contam a mesma história dos
  chamados — com teste garantindo.
- **Qualidade dura** (8.29): cobertura de `src/lib` em 75,5% com piso
  travado, axe em 31 telas/estados (6 violações graves corrigidas),
  carga local com 10.000 chamados e defeitos provados por teste
  antes da correção (MFA que podia entrar sem código num caminho
  estreito, "há NaN dias", flush pessoal atrasando chamado).
- **Documentação conferida** (8.30): README, SECURITY, docs e segundo
  cérebro contra o código, com lente independente — números velhos
  corrigidos, nenhum limite escondido.

## Apresentação de 2 minutos (ordem para decorar, não as palavras)

Ordem: **solicitante → técnico → um diferencial → segurança/testes**.
Antes: abrir a demo, restaurar os dados de exemplo se já mexeu, deixar
na tela de entrada. Se os slides de boas-vindas aparecerem, pular.

**0:00–0:20 — Abertura (tela de entrada).**
"Eu tô buscando minha primeira vaga em tecnologia, em suporte ou
desenvolvimento júnior. Então eu construí o sistema que eu quero
operar: um help desk completo. Tem dois caminhos: conta real no
Supabase e demonstração sem cadastro, com dados de exemplo no
navegador. Vou mostrar primeiro pelo lado de quem pede ajuda."
Entrar como **Fernanda Rocha** (solicitante, Financeiro).

**0:20–0:50 — Solicitante.**
"A Fernanda não vê fila de ninguém nem número de gestão — só os
chamados dela, em linguagem simples. Ela tem um em atendimento, do
Outlook pedindo senha, e um resolvido esperando ela avaliar."
Abrir **Novo chamado**, digitar um título tipo "Outlook pede senha":
"Antes de abrir, o sistema sugere artigo da base de conhecimento. Se o
artigo resolver, nem vira chamado — é menos fila repetida pro suporte."
Fechar sem enviar. Sair e entrar como **Alex Ribeiro** (técnico).

**0:50–1:30 — Técnico.**
"Do lado do técnico é outra tela: primeiro o que precisa dele agora.
SLA é o prazo prometido por prioridade — crítica 4 horas, alta 8,
média 24, baixa 72. O padrão conta 24×7; dá pra mudar pra horário
comercial com feriados, e a primeira resposta conta sempre em horário
comercial. Verde dentro do prazo, amarelo em risco, vermelho vencido."
Abrir o **CH-1045** (internet caindo na Expedição, crítico):
"Aqui tem a conversa com o solicitante e, separado, a nota interna da
equipe, com menção pra colega. Nota interna o solicitante nunca vê —
nem na tela, nem no banco."

**1:30–2:00 — Segurança e testes.**
"Por trás é React + TypeScript e Supabase: Postgres com RLS, que é a
regra de quem vê o quê dentro do banco, não só escondendo botão. São
956 testes unitários, 214 de ponta a ponta e 223 verificações do banco.
E o que é simulação está rotulado como simulação — caixa de e-mail e
webhook na demo não fingem ser integração real; o caminho pra ligar de
verdade está documentado."

## Tour guiado da demo (5–8 minutos, se pedirem para explorar)

1. **Entrada** — conta real primeiro, demonstração recolhida embaixo;
   botão corporativo só aparece com provedor SSO habilitado (nenhum
   hoje). Perfis de exemplo: Alex (técnico/admin), Fernanda
   (solicitante), Beatriz (atendente), Clara (auditora somente-leitura).
2. **Fernanda** — início com os chamados dela; **CH-1048** em
   atendimento (Outlook); **CH-1029** resolvido aguardando avaliação;
   novo chamado com sugestão de artigo e anexo (imagem, PDF ou log).
3. **Alex, tela Hoje** — vencidos e em risco primeiro; fila e quadro
   kanban (não pula etapa: aberto → em atendimento → resolvido →
   fechado, com pausa aguardando solicitante no **CH-1046**, relógio de
   SLA parado).
4. **CH-1045** — nota interna com @menção que a Fernanda não vê;
   histórico completo; ativo vinculado (switch da Expedição).
5. **Base de conhecimento** — 45 artigos, central de ajuda pública sem
   login; dá pra transformar chamado resolvido em artigo.
6. **Configurações** — cada assunto num lugar só: SLA, permissões (matriz),
   equipes, automação/regras, integrações dizendo o que é de verdade, o que é simulação e o que depende de custo.
7. **Widget** — botão "Falar com a TI" embutível (`widget.html`),
   conversa vira chamado; sem login fica neste navegador, e a tela diz
   isso.
8. **Relatórios/dashboard** — tempo médio, reabertura e satisfação
   juntos (velocidade sozinha engana), exportação CSV e impressão/PDF pelo navegador.

## Perguntas prováveis, resposta curta

**"Isso foi feito com IA?"**
"Usei IA como par de programação, sim, inclusive o Claude Code. Eu
direcionei: defini o problema, pedi em etapas, testei cada entrega,
reprovei o que não estava bom e pedi correção. Não digitei cada linha,
mas sei explicar o que o sistema faz, por que cada decisão foi tomada
e onde eu mexeria se quebrasse. As decisões estão registradas em ADRs
no repositório." (Não fingir que fez tudo na mão; não se encolher.)

**"Como os dados ficam protegidos se a chave vai no front?"**
"A chave do front é a pública, feita pra isso. Quem protege é o RLS:
cada tabela só entrega a linha que aquele usuário pode ver, pelo papel
dele. A chave secreta nunca vai pro navegador. Tem 223 verificações
rodando a cadeia SQL inteira num Postgres local, incluindo tentativa
de leitura cruzada entre papéis."

**"Demo e conta real são o mesmo código?"**
"São. O que muda é o repositório de dados: na demo, navegador; na conta
real, Supabase. Regra de negócio é a mesma, e teste garante que a
solicitante não vê dashboard nem chamado dos outros nos dois modos."

**"O e-mail funciona?"**
"Os templates e o fluxo de confirmação funcionam, com confirmação de
e-mail ligada por decisão minha. O envio hoje usa o remetente de teste
gratuito, que só entrega pra mim — pra entregar pra terceiros falta o
domínio próprio com SPF/DKIM/DMARC, que é custo e decisão documentados,
não simulados."

**"Qual foi a parte mais difícil?"**
"Ligar o backend real e defender o que eu achava que estava pronto.
Uma segunda revisão achou defeito sério depois de eu já ter declarado
a primeira completa — mudei o método: hoje eu digo exatamente o que
testei antes de dizer que está pronto.
Teve também o chamado que não abria na minha conta real porque o app
mandava a empresa fictícia da demo pro banco — achei reproduzindo a
cadeia SQL local com o payload exato."

**"O que falta / próximo passo?"**
"Executar o SQL v23 no painel (conversão vinculada e matriz no
servidor já estão prontas e testadas localmente), domínio de e-mail,
backup real do banco, CAPTCHA e SSO — tudo item de custo ou credencial
minha, listado no README. CI no GitHub falta um escopo do token."

**"Por que React e TypeScript?"**
"React pela interface em componentes; TypeScript porque pega erro de
tipo antes de rodar, o que ajuda num sistema com muita regra — status,
prioridade, papel. O modo strict está ligado."

**"Isso roda no celular?"**
"Sim: navegação inferior, botão de novo chamado no centro, letra
legível sem zoom, e vira aplicativo instalável (PWA) com atalhos e
funcionamento offline do shell. A tela de novo chamado foi refeita a
partir de teste no meu iPhone; as correções de contraste e alvo de
toque da 8.29 foram provadas por teste automatizado, ainda não
vistas no aparelho."

**"Me mostra uma policy de RLS."**
A de leitura de comentários: técnico lê tudo; solicitante só lê o que
não é nota interna e é de chamado que ele pode ver —
`using (eh_tecnico() or (not interna and pode_ver_chamado(chamado_id)))`.
`using` filtra o que a consulta enxerga; `with check` valida o que a
gravação pode criar (na criação, `autor_id = auth.uid()`, ninguém
escreve no nome de outro). E policy permissiva soma por OR: uma policy
frouxa antiga reabre o que a nova fechou — por isso a cadeia SQL roda
inteira e na ordem, e reexecutar arquivo antigo depois dos novos é
proibido no runbook.

**"E a chave secreta (service_role)?"**
Ela ignora o RLS inteiro, então nunca vai pro navegador nem pro
repositório. Se uma tabela ficasse sem RLS, a chave pública leria tudo
dela — por isso tem verificação de que toda tabela tem RLS ligado e
nenhuma policy é `true` pra todo mundo.

**"Por que Supabase e não um backend próprio?"**
Custo zero e foco: GitHub Pages + plano gratuito. As regras são
funções puras testadas; o desenho de quando houver servidor (Edge
Function + webhook, pg_cron) está no ADR 0004, sem fingir que já roda.
O custo aceito: sem ninguém logado, regra por tempo não dispara.

**"Um usuário liga: o Outlook pede senha toda hora. E aí?"**
Antes do sistema: confirmar o sintoma (só no Outlook ou no webmail
também?), quando começou, se trocou a senha recentemente — credencial
antiga salva no Windows é causa clássica. Limpar o cofre de
credenciais, reconfigurar a conta, testar envio e recebimento com o
usuário na linha. Se for conta bloqueada ou problema no servidor de
e-mail, escala com o que já foi testado anotado no chamado. É o
CH-1048 da demo, aliás.

**"Uma decisão da IA que você pegou errada?"**
Duas: eu declarei uma revisão de segurança completa e uma segunda
revisão achou furo sério — mudei o método. E o app mandava a empresa
fictícia da demonstração pro banco real, então chamado na minha conta
não abria; achei reproduzindo a cadeia SQL local com o pedido exato e
corrigi com teste. IA acelera, mas quem responde pelo resultado sou eu.

**"Se a v23 não foi executada, por que não executou ainda?"**
Porque é passo no painel do banco real: antes de rodar, confiro a
matriz de permissões salva pra não sobrescrever edição minha. O SQL
está versionado, é idempotente e passa nas 223 verificações locais;
enquanto não roda, o app avisa e converte do jeito antigo. Preferi
deixar o passo explícito a rodar SQL no banco real sem conferir.


## O que não falar

- Não dizer que fez tudo sozinho na mão, nem que tem cliente usando —
  é projeto pessoal de portfólio, sem cliente.
- Não inventar número: os conferidos são 956 + 214 + 223, 45 artigos,
  20 chamados de exemplo, SLA 4h/8h/24h/72h (padrão 24×7, opção de horário comercial).
- Formação é **curso técnico de Análise e Desenvolvimento de Sistemas
  do SENAI** (concluído em dezembro de 2025) — não é graduação.
- Não prometer o que depende de painel/custo: v23 executada, e-mail
  pra terceiros, SSO ligado, backup automático.
