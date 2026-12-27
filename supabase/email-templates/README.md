# E-mails do Supabase Auth — HelpDesk Pro

Templates em português, na identidade do app (papel quente, azul do
microfone do emblema `#2563eb`, cabeçalho papel `#efe9dc`), HTML de
tabelas com estilos inline (compatível com Gmail, Outlook e Apple Mail),
responsivos e com modo escuro onde o cliente de e-mail suporta. Cada
arquivo traz o assunto na primeira linha, em comentário.

O cabeçalho usa o emblema oficial (headset do ícone do app, sem o "H"
antigo): imagem `emblema-email.png` hospedada na demo publicada
(`https://joaovitorpru.github.io/helpdesk-pro/icones/emblema-email.png`),
gerada por `tools/gerar-emblema.py`. Se o domínio do app mudar, troque o
endereço da imagem nos 6 arquivos antes de colar no painel.

## Como o link funciona (desde a v8.13)

Os 5 templates com link **não** usam `{{ .ConfirmationURL }}` (que
verifica no GET: scanner/prefetch de e-mail consumia o link antes da
pessoa clicar). O botão aponta para a rota própria do app:

```
{{ .SiteURL }}#/confirmar?token_hash={{ .TokenHash }}&type=<tipo>
```

Abrir o link só mostra a tela de confirmação; a verificação
(`verifyOtp`) acontece no clique do botão. Funciona em qualquer
navegador, mesmo diferente do que pediu o e-mail. Convite e recuperação
caem na tela de criar senha; confirmação entra direto.

**Validade única: 24 horas** (links e código de reautenticação) — é o que
app e templates dizem. Para ser verdade, o painel precisa estar com
**Email OTP expiration = 86400**
(Authentication → Sign In / Providers → Email). Só o link mais novo
vale: pedir outro e-mail invalida o anterior.

## Onde colar no painel

Supabase Dashboard → projeto **helpdesk-pro** → **Authentication** →
**Email Templates**. Para cada template abaixo: copie o assunto
indicado, cole o conteúdo inteiro do arquivo no corpo e salve.

| Arquivo | Template no painel | Assunto | `type` do link |
| --- | --- | --- | --- |
| `confirmar-conta.html` | Confirm signup | Confirme sua conta no HelpDesk Pro | `signup` |
| `recuperar-senha.html` | Reset password | Redefina sua senha do HelpDesk Pro | `recovery` |
| `convite.html` | Invite user | Seu convite para o HelpDesk Pro | `invite` |
| `trocar-email.html` | Change email address | Confirme a troca de e-mail no HelpDesk Pro | `email_change` |
| `link-magico.html` | Magic link | Seu link de acesso ao HelpDesk Pro | `magiclink` |
| `reautenticacao.html` | Reauthentication | Confirme que é você no HelpDesk Pro | — (só código, sem link) |

## Quem dispara cada um hoje

- **Com gatilho no app/painel hoje:** confirmar conta (cadastro), recuperar
  senha (*Esqueci minha senha*) e convite (enviado pelo painel; o aceite
  cai na tela de criar senha do app).
- **Sem gatilho no app hoje — só via painel/futuro, sem tela no app hoje:**
  link mágico (`link-magico.html`), troca de e-mail (`trocar-email.html`)
  e reautenticação (`reautenticacao.html`). Os templates ficam prontos e
  colados no painel para quando essas telas existirem; ninguém recebe
  esses e-mails pelo fluxo atual do app. A reautenticação é **só o
  código** (`{{ .Token }}`), sem botão nem link — link verificaria no GET
  e seria consumido por scanner de e-mail, padrão abolido na 8.13.

## Variáveis usadas

- `{{ .SiteURL }}` + `{{ .TokenHash }}` — link de ação dos 5 templates
  com link (botão e endereço alternativo).
- `{{ .NewEmail }}` — novo endereço, no template de troca de e-mail.
- `{{ .Token }}` — código de 6 dígitos, no template de reautenticação.

Não troque essas variáveis por texto fixo: é o Supabase que preenche
cada uma na hora do envio.

## Conferência rápida depois de colar

1. Authentication → Sign In / Providers → Email: **Confirm email**
   continua ligado e **Email OTP expiration = 86400**.
2. Authentication → URL Configuration: **Site URL sem barra no final**
   (os templates montam `{{ .SiteURL }}#/confirmar?…`) e Redirect URLs
   com o endereço publicado do app.
3. Se o SMTP é o Resend, desligue open/click tracking do domínio — o
   rastreio reescreve links e pode consumir a confirmação.
4. Crie uma conta de teste com um e-mail seu: o botão deve abrir a tela
   "Confirmar seu e-mail" do app (não entrar direto), e o clique no
   botão dela conclui e entra.
5. Peça "Esqueci minha senha" e confira o e-mail de recuperação do
   mesmo jeito (cai na tela de criar a nova senha).

## Onda 2 (v8.17) — o que mudou e o que reaplicar no painel

*Estado: os 6 templates foram reaplicados no painel do projeto publicado
em 26–27/12/2026. A lista abaixo fica como registro do que mudou e do
roteiro para reaplicar num projeto novo.*

Mudanças nos 6 arquivos (reaplicar **os 6** no painel, um a um, conferindo a
pré-visualização antes de salvar — em especial a saudação com nome):

- **Rodapé com contraste**: `#7a837c` (3,85:1, abaixo do mínimo de 4,5:1 para
  texto pequeno) → `#5c665f` (**5,87:1** no claro; no escuro o rodapé já era
  `#a8aea6` sobre `#1d2120` = 7,18:1).
- **Pré-header com enchimento**: sequência invisível `&zwnj;&nbsp;` após o
  texto, para o cliente de e-mail não completar a prévia com o começo do
  corpo ("HelpDesk Pro Central de suporte…").
- **Botão no Outlook clássico**: os 5 templates com botão ganharam o
  equivalente VML (`v:roundrect`, só o Outlook/Windows lê) ao redor do link
  normal — sem VML o Outlook ignorava padding/borda e o botão encolhia.
  Nos demais clientes nada muda.
- **Nome e contexto** (só onde o Supabase entrega a variável):
  `confirmar-conta.html` saúda com `{{ .Data.nome }}` quando existe (o
  cadastro do app grava `nome` nos metadados); `convite.html` diz quem
  convida em termos honestos ("a equipe de suporte") e usa `.Data.nome` se
  o convite um dia for enviado com metadados — convite pelo painel não
  carrega quem convidou, então nenhum nome de pessoa é inventado;
  `recuperar-senha.html` nomeia a conta (`{{ .Email }}`) e diz que foi
  pedido agora; `trocar-email.html` serve aos dois endereços (antigo e
  novo) e avisa que, se não foi a pessoa, a conta pode estar comprometida.
- **"Não responda" removido**: o rodapé agora diz a verdade — responder não
  chega a ninguém — e aponta o canal real (abrir chamado na central / canal
  que a pessoa já usa). Com domínio próprio (abaixo), trocar por um
  `suporte@` real com Reply-To.
- **Validade do código de reautenticação**: continua 24h porque é o mesmo
  ajuste único (`Email OTP expiration = 86400`) de todos os links — encurtar
  o código encurta confirmação/convite/recuperação junto. O texto agora
  declara isso e pede uso imediato. Trade-off consciente: reconsiderar
  (ex.: 1h para tudo, com reenvio fácil) quando existir tela de
  reautenticação de verdade no app.
- **Sem versão texto puro**: o painel do Supabase só aceita o HTML do
  template (não há campo separado de texto). Mitigação atual: HTML leve,
  nenhuma informação essencial só na imagem. Texto puro equivalente vira
  requisito se um dia o envio sair por SMTP/provedor próprio.

## Identidade que falta (decisão/custo — nada gasto)

Hoje o remetente é o de teste do Resend (`onboarding@resend.dev`), que **só
entrega para o e-mail do dono do projeto**: confirmação, convite e
recuperação para terceiros não saem de verdade, e remetente × link
(`github.io`) × imagem em domínios diferentes têm cara de golpe. Nenhum
template conserta isso. Fechar exige decisão do dono:

1. **Domínio próprio do HelpDesk** (não usar o do Encomendinha) —
   custo típico de dezenas de R$/ano.
2. **SPF + DKIM + DMARC alinhados** nesse domínio no provedor (Resend ou
   outro), DKIM ≥1024 bits (2048 recomendado), DMARC com relatório `rua`.
3. **SMTP customizado no Supabase Auth** com esse remetente, tracking de
   links desligado, e alinhar imagem/link/remetente no mesmo domínio.
4. `Reply-To`/caixa `suporte@` real no lugar do aviso atual do rodapé.

Enquanto isso não existe, o honesto é o que está: limitação declarada aqui
e no README do projeto, sem prometer envio que não acontece.
