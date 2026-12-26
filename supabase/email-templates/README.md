# E-mails do Supabase Auth — HelpDesk Pro

Templates em português, na identidade v8 do app (papel quente, azul do microfone do emblema
`#2563eb`, cabeçalho papel `#efe9dc`), HTML de tabelas com estilos inline
(compatível com Gmail, Outlook e Apple Mail), responsivos e com modo escuro
onde o cliente de e-mail suporta. Cada arquivo traz o assunto na primeira
linha, em comentário.

O cabeçalho usa o emblema oficial (headset do ícone do app, sem o "H"
antigo): imagem `emblema-email.png` hospedada na demo publicada
(`https://joaovitorpru.github.io/helpdesk-pro/icones/emblema-email.png`),
gerada por `tools/gerar-emblema.py`. Se o domínio do app mudar, troque o
endereço da imagem nos 6 arquivos antes de colar no painel.

## Onde colar no painel

Supabase Dashboard → projeto **helpdesk-pro** → **Authentication** →
**Email Templates**. Para cada template abaixo: copie o assunto indicado,
cole o conteúdo inteiro do arquivo no corpo e salve.

| Arquivo | Template no painel | Assunto |
| --- | --- | --- |
| `confirmar-conta.html` | Confirm signup | Confirme sua conta no HelpDesk Pro |
| `recuperar-senha.html` | Reset password | Redefina sua senha do HelpDesk Pro |
| `convite.html` | Invite user | Você foi convidado para o HelpDesk Pro |
| `trocar-email.html` | Change email address | Confirme a troca de e-mail no HelpDesk Pro |
| `link-magico.html` | Magic link | Seu link de acesso ao HelpDesk Pro |
| `reautenticacao.html` | Reauthentication | Confirme que é você no HelpDesk Pro |

## Variáveis usadas

- `{{ .ConfirmationURL }}` — link de ação (botão e endereço alternativo).
- `{{ .NewEmail }}` — novo endereço, no template de troca de e-mail.
- `{{ .Token }}` — código de 6 dígitos, no template de reautenticação.

Não troque essas variáveis por texto fixo: é o Supabase que preenche cada uma
na hora do envio.

## Conferência rápida depois de colar

1. Authentication → Providers → Email: **Confirm email** continua ligado.
2. Authentication → URL Configuration: Site URL e Redirect URLs apontam para
   o endereço publicado do app (é para lá que os links dos e-mails voltam).
3. Crie uma conta de teste com um e-mail seu e confira a caixa de entrada:
   assunto, botão, link alternativo e o aviso de validade.
4. Peça "Esqueci minha senha" e confira o e-mail de recuperação do mesmo jeito.
