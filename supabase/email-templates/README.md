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
