# ADR 0003 — Outbox persistente, mescla de 3 vias e trava otimista

**Contexto.** Cadastros da operação (equipes, macros, catálogo…) são
editados na tela e precisam subir para o banco sem perder edição quando
a rede cai, a aba fecha ou outro aparelho edita ao mesmo tempo. Chamado,
por outro lado, é editado por várias pessoas ao mesmo tempo.

**Decisão.** Três mecanismos, um por tipo de dado:

- **Cadastros**: outbox persistente por escopo (`src/lib/outbox.ts`) —
  edição enfileira, flush em ordem causal, backoff determinístico,
  falha permanente vira registro de recusada com aviso, nada é
  descartado em silêncio (nem no teto da fila, nem na tela de erro).
  Na carga, mescla de 3 vias (base × local × remoto) decide item a item;
  remoção só por operação explícita, para item apagado não ressuscitar.
- **Chamado**: trava otimista no `atualizado_em` — UPDATE só grava na
  versão em que a edição se baseou; conflito vira mensagem clara com o
  digitado preservado, separado de "sem permissão".
- **Criação/comentário**: id gerado no cliente e reaproveitado no retry;
  timeout depois do commit bate na PK e conta como sucesso, sem duplicar.
  Falha depois do ponto de não-retorno vira aviso junto do que salvou,
  nunca erro que convide a repetir.

**Custo aceito.** A fila vive no `localStorage` (~5 MB): quota cheia é
avisada, não silenciosa. Sync de cadastro ainda envia a parte inteira
(mescla é na carga) — aba aberta há horas pode sobrescrever edição de
outro aparelho; registrado como limitação, correção desenhada é enviar
só o que difere da base.

**Mudaria se** o volume pedisse colaboração em tempo real nos cadastros:
aí entraria Realtime também neles, com a mesma mescla.
