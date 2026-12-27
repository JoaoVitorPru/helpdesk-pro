// Motor da sincronização da conta real (chunk LAZY). Reúne as funções de
// rede/mescla que o useOperacao usa — todas puxam o cliente Supabase — num
// ponto só, carregado por import() quando a conta real entra. A demo nunca
// baixa este chunk. As partes que a edição precisa de imediato ficam em
// ./syncLeve.
export {
  apagarNoBanco,
  carregarBackend,
  enviarParteBackend,
  mesclarConversas,
  mesclarOnda3,
  mesclarOnda4,
  mesclarOnda5,
  novoResultadoEnvio,
  sondarBackend,
} from './sincronizacao';
export {
  baseDaParte,
  carregarContextoV16,
  carregarFiltrosBanco,
  carregarLidasBanco,
  carregarParteV16,
  enviarFiltrosBanco,
  enviarLidasBanco,
  enviarParteV16,
  enviarVotoBanco,
  mesclarParteV16,
} from './sincronizacaoV16';
