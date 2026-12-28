# ADR 0006 — Matriz de permissões no servidor: aperta, nunca afrouxa

**Contexto.** A matriz de cargos (31 permissões × 6 cargos) é editável na
tela e sincroniza com `cargos_permissoes` desde a v16, mas o servidor
decidia só pelo cargo fixo nas policies. Resultado desonesto nos dois
sentidos: retirar uma permissão na tela escondia no app e continuava
liberada para quem chamasse a API direto; conceder além do piso mostrava
a tela e o envio era descartado (a tela já travava as caixas conhecidas
e avisava). Na mesma onda, chamado convertido de e-mail/chat nascia no
nome de quem converteu, porque a policy de criação exige
`solicitante_id = auth.uid()` — quem pediu não via o chamado no portal.

**Decisão (v23, Onda 3 do sprint).** O servidor passa a consultar a
matriz, mas só no sentido seguro:

- `public.tenho_permissao(p)`: admin sempre pode (ninguém se tranca
  fora); os demais só se a linha do cargo em `cargos_permissoes` tiver a
  permissão; sem linha, não pode (fecha em vez de abrir). A matriz
  padrão é semeada pela v23 só onde não há linha — edição do admin
  nunca é sobrescrita.
- Policies **restritivas** (`AS RESTRICTIVE`, AND sobre as permissivas
  atuais) amarram a escrita das tabelas cuja permissão é inequívoca e
  cujo padrão da matriz já bate com o piso atual: caixa de e-mail,
  status, CMDB, ordens de campo, governança do assistente, retenção,
  solicitantes importados, contratos, regras de automação, catálogo,
  webhooks/integrações, equipes e a própria matriz.
- `public.criar_chamado_convertido(...)`: RPC estreita que exige o piso
  fixo (e-mail: admin/sênior/técnico; chat: + atendente) **e** a
  permissão na matriz. No e-mail, procura quem pediu em conta ativa com
  e-mail confirmado e nasce o chamado no nome dela (empresa/departamento
  do perfil dela); no chat, o dono é o `visitante_id` da conversa (conta
  autenticada), nunca o e-mail digitado nela. Sem conta, nasce no nome
  de quem converteu e devolve `vinculado=false` para a tela avisar.
  Idempotente pelo id reservado pelo cliente; o trigger de blindagem
  continua rodando no insert. Resíduos declarados: quem gerencia a caixa
  descobre ao converter se o remetente tem conta (é o que permite
  vincular; cada conversão é um chamado auditado), e abrir chamado no
  próprio nome pela API continua sendo direito de qualquer técnico — a
  matriz fecha a conversão vinculada e a caixa, não a abertura comum.
- Sem a v23 executada, o cliente detecta a RPC ausente e converte do
  jeito antigo, com o aviso. Recusa da RPC (cargo/matriz) **não** cai
  para o insert comum — isso furaria a permissão retirada.

**O que ficou fora, de propósito.** Leitura continua pelo piso de cargo
(restritiva de leitura mudaria o que cada cargo enxerga e quebraria
telas que leem para orientar). Tabelas com dono próprio (mensagens do
chat do visitante, filtros, votos, macros pessoais) e tabelas cujo piso
é mais largo que o padrão da matriz (ativos, artigos, empresas,
registros de backup — o sênior sincroniza backup sem ter
`backup.gerenciar` na matriz) ficam fora: amarrar essas sem redesenhar
o fluxo quebraria sincronização que hoje funciona. Conceder permissão
além do piso continua não liberando nada no servidor; para liberar de
verdade é policy nova, revisada — a tela diz isso.

**Custo aceito.** A matriz vira parte da fronteira: apagar a linha de um
cargo em `cargos_permissoes` (só admin escreve) fecha a escrita amarrada
daquele cargo até a linha voltar. E a v23, como toda a cadeia, só vale
no projeto publicado depois de executada no painel — até lá o app se
comporta como antes, dizendo isso.

**Mudaria se** houvesse backend próprio (ADR 0004): a checagem de
permissão viraria middleware da API e a matriz poderia mandar também na
leitura e no afrouxamento controlado.
