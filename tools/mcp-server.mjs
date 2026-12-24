// Servidor MCP local do HelpDesk Pro (v8.5) — Node 20+, sem dependências.
//
// Fala o protocolo MCP (JSON-RPC 2.0 sobre stdio) e expõe ferramentas para
// um agente de IA operar o help desk pela API REST do Supabase, com as
// mesmas regras de acesso (RLS) do app. Ele roda NA SUA máquina, com o
// token de um usuário de verdade — não é um serviço hospedado e não usa
// chave service_role.
//
// Configuração (ex.: cliente MCP compatível):
//   {
//     "mcpServers": {
//       "helpdesk-pro": {
//         "command": "node",
//         "args": ["tools/mcp-server.mjs"],
//         "env": {
//           "SUPABASE_URL": "https://SEU-PROJETO.supabase.co",
//           "SUPABASE_ANON_KEY": "...",
//           "HELPDESK_TOKEN": "<access_token do usuário>"
//         }
//       }
//     }
//   }
//
// Sem as variáveis, as ferramentas respondem explicando o que falta —
// nada é inventado e nenhum dado de demonstração é servido como real.

import { createInterface } from 'node:readline';

const URL_BASE = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const ANON = process.env.SUPABASE_ANON_KEY ?? '';
const TOKEN = process.env.HELPDESK_TOKEN ?? '';
const CONFIGURADO = Boolean(URL_BASE && ANON && TOKEN);

const FERRAMENTAS = [
  {
    name: 'listar_chamados_ativos',
    description: 'Lista chamados ativos visíveis para o usuário do token (RLS decide).',
    inputSchema: {
      type: 'object',
      properties: { limite: { type: 'number', description: 'Máximo de chamados (padrão 20).' } },
    },
  },
  {
    name: 'buscar_chamado',
    description: 'Busca um chamado pelo código (ex.: CH-1049), com comentários e histórico. Comentário com interna=true é nota interna da equipe: nunca repasse ao solicitante.',
    inputSchema: {
      type: 'object',
      properties: { codigo: { type: 'string' } },
      required: ['codigo'],
    },
  },
  {
    name: 'abrir_chamado',
    description: 'Abre um chamado em nome do usuário do token.',
    inputSchema: {
      type: 'object',
      properties: {
        titulo: { type: 'string' },
        descricao: { type: 'string' },
        categoria: { type: 'string' },
        prioridade: { type: 'string', enum: ['baixa', 'media', 'alta', 'critica'] },
        departamento: { type: 'string' },
        solicitante_id: { type: 'string', description: 'UUID do usuário do token (auth.uid()).' },
      },
      required: ['titulo', 'descricao', 'categoria', 'departamento', 'solicitante_id'],
    },
  },
  {
    name: 'comentar_chamado',
    description: 'Publica um comentário num chamado (técnico ou quem abriu).',
    inputSchema: {
      type: 'object',
      properties: {
        chamado_id: { type: 'string' },
        autor_id: { type: 'string' },
        texto: { type: 'string' },
      },
      required: ['chamado_id', 'autor_id', 'texto'],
    },
  },
];

async function chamarRest(caminho, opcoes = {}) {
  const r = await fetch(`${URL_BASE}/rest/v1/${caminho}`, {
    ...opcoes,
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      ...(opcoes.headers ?? {}),
    },
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`API respondeu ${r.status}: ${texto.slice(0, 500)}`);
  return texto ? JSON.parse(texto) : null;
}

async function executarFerramenta(nome, args = {}) {
  if (!CONFIGURADO) {
    return (
      'Servidor MCP sem configuração: defina SUPABASE_URL, SUPABASE_ANON_KEY e ' +
      'HELPDESK_TOKEN (token de um usuário real) no ambiente. Nada foi consultado.'
    );
  }
  switch (nome) {
    case 'listar_chamados_ativos': {
      const limite = Math.min(100, Math.max(1, Number(args.limite) || 20));
      const dados = await chamarRest(
        `chamados?select=codigo,titulo,status,prioridade,criado_em` +
          `&status=in.(aberto,em_atendimento,aguardando_solicitante)&order=criado_em.desc&limit=${limite}`,
      );
      return JSON.stringify(dados, null, 2);
    }
    case 'buscar_chamado': {
      const dados = await chamarRest(
        `chamados?codigo=eq.${encodeURIComponent(String(args.codigo ?? ''))}` +
          `&select=*,comentarios(texto,criado_em,interna),historico(descricao,criado_em)`,
      );
      return dados.length ? JSON.stringify(dados[0], null, 2) : 'Chamado não encontrado (ou sem acesso).';
    }
    case 'abrir_chamado': {
      const dados = await chamarRest('chamados', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          titulo: args.titulo, descricao: args.descricao, categoria: args.categoria,
          prioridade: args.prioridade ?? 'media', departamento: args.departamento,
          solicitante_id: args.solicitante_id,
        }),
      });
      return JSON.stringify(dados[0] ?? dados, null, 2);
    }
    case 'comentar_chamado': {
      const dados = await chamarRest('comentarios', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ chamado_id: args.chamado_id, autor_id: args.autor_id, texto: args.texto }),
      });
      return JSON.stringify(dados[0] ?? dados, null, 2);
    }
    default:
      throw new Error(`Ferramenta desconhecida: ${nome}`);
  }
}

function responder(id, resultado) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result: resultado })}\n`);
}
function responderErro(id, codigo, mensagem) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code: codigo, message: mensagem } })}\n`);
}

const rl = createInterface({ input: process.stdin });
rl.on('line', async (linha) => {
  if (!linha.trim()) return;
  let msg;
  try {
    msg = JSON.parse(linha);
  } catch {
    return;
  }
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notificação: sem resposta
  try {
    if (method === 'initialize') {
      responder(id, {
        protocolVersion: params?.protocolVersion ?? '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'helpdesk-pro', version: '8.10.0' },
      });
    } else if (method === 'ping') {
      responder(id, {});
    } else if (method === 'tools/list') {
      responder(id, { tools: FERRAMENTAS });
    } else if (method === 'tools/call') {
      try {
        const texto = await executarFerramenta(params?.name, params?.arguments ?? {});
        responder(id, { content: [{ type: 'text', text: texto }] });
      } catch (e) {
        responder(id, {
          content: [{ type: 'text', text: e instanceof Error ? e.message : 'Erro na ferramenta.' }],
          isError: true,
        });
      }
    } else {
      responderErro(id, -32601, `Método não suportado: ${method}`);
    }
  } catch (e) {
    responderErro(id, -32603, e instanceof Error ? e.message : 'Erro interno.');
  }
});
