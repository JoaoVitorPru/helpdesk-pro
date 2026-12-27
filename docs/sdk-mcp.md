# SDK e MCP do HelpDesk Pro (desde a v8.5)

Duas formas de operar o HelpDesk Pro por fora do app, sem custo novo e sem
serviço hospedado novo. As duas falam com a **API REST que o Supabase gera
(PostgREST)** e respeitam as mesmas regras de acesso (RLS) do app: o token
do usuário define o que ele vê e altera. Nunca use a chave `service_role`
fora do servidor.

> Honestidade: não há pacote publicado no npm nem servidor MCP hospedado.
> O SDK é um arquivo de exemplo para copiar (`examples/sdk-exemplo.mjs`) e o
> MCP é um servidor **local** (`tools/mcp-server.mjs`, Node puro, sem
> dependências) que roda na máquina de quem usa, com o token dessa pessoa.

## SDK (exemplo em JavaScript)

```bash
SUPABASE_URL=https://SEU-PROJETO.supabase.co \
SUPABASE_ANON_KEY=... \
HELPDESK_EMAIL=voce@empresa.com HELPDESK_SENHA=... \
node examples/sdk-exemplo.mjs
```

Sem as variáveis, o exemplo só explica o que falta — nada é enviado.

Métodos do cliente de exemplo (`HelpDeskPro`):

| Método | O que faz | Quem pode (RLS) |
|---|---|---|
| `HelpDeskPro.entrar({url, anonKey, email, senha})` | Login e-mail/senha, devolve cliente com o token do usuário | Qualquer conta |
| `listarAtivos(limite)` | Chamados ativos visíveis | Técnico vê todos; solicitante só os próprios |
| `buscarPorCodigo('CH-1049')` | Um chamado com comentários e histórico | Quem pode ler o chamado |
| `abrirChamado({...})` | Abre chamado em nome do usuário do token | Autenticado, sempre em nome dele |
| `comentar(chamadoId, autorId, texto)` | Publica comentário | Técnico ou quem abriu |

O contrato completo (endpoints, payloads, webhook) está na tela
**API e webhooks** do app e no `README.md`.

## Servidor MCP local

Para um agente de IA compatível com MCP operar o help desk:

```json
{
  "mcpServers": {
    "helpdesk-pro": {
      "command": "node",
      "args": ["tools/mcp-server.mjs"],
      "env": {
        "SUPABASE_URL": "https://SEU-PROJETO.supabase.co",
        "SUPABASE_ANON_KEY": "...",
        "HELPDESK_TOKEN": "<access_token de um usuário real>"
      }
    }
  }
}
```

Ferramentas expostas:

| Ferramenta | O que faz |
|---|---|
| `listar_chamados_ativos` | Lista chamados ativos visíveis para o token |
| `buscar_chamado` | Um chamado pelo código, com comentários e histórico |
| `abrir_chamado` | Abre chamado em nome do usuário do token |
| `comentar_chamado` | Publica comentário num chamado |

Sem `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`HELPDESK_TOKEN`, o servidor sobe,
lista as ferramentas e cada chamada responde explicando a configuração que
falta — nenhum dado de demonstração é servido como se fosse real.

Teste rápido sem cliente MCP:

```bash
printf '%s\n%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  | node tools/mcp-server.mjs
```

## Limites (o que isto não é)

- Não é API própria versionada: o contrato é o esquema do banco via
  PostgREST, com RLS. Mudança de esquema muda a API.
- Não há chaves de API por integração nem rate limit próprio; vale o do
  Supabase e o token de cada usuário (que expira e precisa renovar).
- Os cadastros da operação (macros, catálogo, equipes etc.) sincronizam
  com o banco desde a 8.8 (`supabase/v16-completude.sql`, executado no
  projeto publicado) — não vivem só neste navegador. O SDK/MCP de exemplo
  só expõe chamados e comentários; consultar os cadastros é pela API REST
  direto, com as mesmas policies de RLS.
- O MCP não decide nada sozinho: quem chama a ferramenta é o agente/cliente
  MCP, com as permissões do token configurado.
