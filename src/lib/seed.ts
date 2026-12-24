import { EMPRESA_POR_SOLICITANTE_SEED, type Chamado } from './domain';
import { VINCULOS_SEED } from './ativos';

export const TECNICOS = ['Alex Ribeiro', 'Marina Costa', 'Rafael Almeida', 'Beatriz Santos'];

const H = 60 * 60 * 1000;
const agora = Date.now();
const ha = (horas: number) => new Date(agora - horas * H).toISOString();

let seq = 0;
const id = () => `seed-${++seq}`;

/** Chamados de exemplo realistas de suporte de TI (dados fictícios). */
export function chamadosSeed(): Chamado[] {
  seq = 0;
  return comAvaliacoes(listaSeed()).map((c) => ({
    ...c,
    // Tags/campos de exemplo (onda 2) em dois chamados, para a fila mostrar.
    tags: c.codigo === 'CH-1048' ? ['vip'] : c.codigo === 'CH-1041' ? ['recorrente'] : [],
    camposPersonalizados: (c.codigo === 'CH-1048' ? { 'cp-impacto': 'Minha equipe' } : {}) as Record<string, string>,
    ativoId: (Object.hasOwn(VINCULOS_SEED, c.codigo) ? VINCULOS_SEED[c.codigo] : null) ?? null,
    empresaId: (Object.hasOwn(EMPRESA_POR_SOLICITANTE_SEED, c.solicitante) ? EMPRESA_POR_SOLICITANTE_SEED[c.solicitante] : undefined) ?? 'emp-vetor',
  }));
}

/** Notas variadas (5, 4, 3, 5, 2, 4, …) nos encerrados; alguns ficam sem avaliação. */
const NOTAS_SEED: (number | null)[] = [5, 4, 5, 3, 4, null, 5, 2, 4, 5, null];

function comAvaliacoes(lista: Chamado[]): Chamado[] {
  let i = 0;
  return lista.map((c) =>
    c.status === 'resolvido' || c.status === 'fechado'
      ? { ...c, satisfacao: NOTAS_SEED[i++ % NOTAS_SEED.length] }
      : { ...c, satisfacao: null },
  );
}

function listaSeed(): Chamado[] {
  return [
    {
      id: id(),
      codigo: 'CH-1048',
      titulo: 'Outlook não sincroniza e pede senha toda hora',
      descricao:
        'Desde hoje cedo o Outlook fica pedindo a senha da conta Microsoft 365 e não baixa e-mails novos. Já fechei e abri o programa duas vezes. Preciso enviar a planilha de fechamento até o meio-dia.',
      categoria: 'Microsoft 365',
      prioridade: 'alta',
      status: 'em_atendimento',
      solicitante: 'Fernanda Rocha',
      departamento: 'Financeiro',
      tecnico: 'Alex Ribeiro',
      criadoEm: ha(3),
      atualizadoEm: ha(1),
      resolvidoEm: null,
      reaberturas: 0,
      resolucoes: 0,
      comentarios: [
        {
          id: id(),
          autor: 'Alex Ribeiro',
          papel: 'tecnico',
          texto:
            'Oi, Fernanda! Suspeito de credencial antiga salva no Windows. Vou acessar sua máquina remotamente em 10 minutos para limpar o cofre de credenciais e reconfigurar a conta.',
          criadoEm: ha(2),
        },
        {
          id: id(),
          autor: 'Fernanda Rocha',
          papel: 'solicitante',
          texto: 'Perfeito, estou na minha mesa. Pode acessar quando quiser.',
          criadoEm: ha(1),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Fernanda Rocha', criadoEm: ha(3) },
        { id: id(), descricao: 'Atribuído para Alex Ribeiro', criadoEm: ha(2.5) },
        {
          id: id(),
          descricao: 'Status alterado de Aberto para Em atendimento',
          criadoEm: ha(2.5),
        },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1047',
      titulo: 'Impressora do 2º andar com atolamento constante',
      descricao:
        'A impressora multifuncional do segundo andar atola papel a cada 3 ou 4 folhas. Já retirei o papel preso seguindo o painel, mas volta a acontecer. Fila de impressão do setor está parada.',
      categoria: 'Impressora',
      prioridade: 'media',
      status: 'aberto',
      solicitante: 'Carlos Mendes',
      departamento: 'Administrativo',
      tecnico: null,
      criadoEm: ha(5),
      atualizadoEm: ha(5),
      resolvidoEm: null,
      reaberturas: 0,
      resolucoes: 0,
      comentarios: [],
      historico: [{ id: id(), descricao: 'Chamado aberto por Carlos Mendes', criadoEm: ha(5) }],
    },
    {
      id: id(),
      codigo: 'CH-1046',
      titulo: 'Usuário novo precisa de acesso ao sistema de vendas',
      descricao:
        'A colaboradora Larissa Prado começa amanhã no Comercial. Precisa de conta no Active Directory, e-mail Microsoft 365 e acesso ao grupo Vendas no sistema interno. Gestor aprovou por e-mail.',
      categoria: 'Active Directory',
      prioridade: 'media',
      status: 'aguardando_solicitante',
      solicitante: 'Patrícia Lima',
      departamento: 'Recursos Humanos',
      tecnico: 'Marina Costa',
      criadoEm: ha(9),
      atualizadoEm: ha(4),
      resolvidoEm: null,
      reaberturas: 0,
      resolucoes: 0,
      comentarios: [
        {
          id: id(),
          autor: 'Marina Costa',
          papel: 'tecnico',
          texto:
            'Oi, Patrícia! Conta criada no AD e caixa de e-mail provisionada. Falta só liberar o grupo Vendas: você consegue confirmar com o gestor dela e me avisar aqui? Enquanto isso o prazo fica pausado.',
          criadoEm: ha(4),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Patrícia Lima', criadoEm: ha(9) },
        { id: id(), descricao: 'Atribuído para Marina Costa', criadoEm: ha(8) },
        {
          id: id(),
          descricao: 'Status alterado de Aberto para Em atendimento',
          criadoEm: ha(8),
        },
        {
          id: id(),
          descricao: 'Status alterado de Em atendimento para Aguardando solicitante (relógio de SLA pausado)',
          criadoEm: ha(4),
        },
      ],
      pausasSla: [{ inicio: ha(4), fim: null }],
    },
    {
      id: id(),
      codigo: 'CH-1045',
      titulo: 'Internet caindo no setor de Expedição',
      descricao:
        'A conexão da Expedição cai várias vezes por hora desde ontem à tarde. O sistema de separação de pedidos trava junto. Outros setores parecem normais.',
      categoria: 'Rede',
      prioridade: 'critica',
      status: 'em_atendimento',
      solicitante: 'Anderson Silva',
      departamento: 'Expedição',
      tecnico: 'Rafael Almeida',
      criadoEm: ha(2),
      atualizadoEm: ha(0.4),
      resolvidoEm: null,
      reaberturas: 0,
      resolucoes: 0,
      comentarios: [
        {
          id: id(),
          autor: 'Rafael Almeida',
          papel: 'tecnico',
          texto:
            'Identifiquei o switch do setor reiniciando sozinho. Vou trocar a fonte e monitorar por 1 hora. Se cair de novo, substituímos o equipamento.',
          criadoEm: ha(0.5),
        },
        {
          id: id(),
          autor: 'Rafael Almeida',
          papel: 'tecnico',
          texto:
            'Nota interna: se o switch cair de novo, não adianta trocar a fonte outra vez — pedir a troca do equipamento. @Marina Costa, você tem um switch reserva no estoque?',
          criadoEm: ha(0.4),
          interna: true,
          mencoes: ['Marina Costa'],
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Anderson Silva', criadoEm: ha(2) },
        { id: id(), descricao: 'Atribuído para Rafael Almeida', criadoEm: ha(1.8) },
        {
          id: id(),
          descricao: 'Status alterado de Aberto para Em atendimento',
          criadoEm: ha(1.8),
        },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1044',
      titulo: 'Windows Update travado em 35% há dois dias',
      descricao:
        'Meu notebook mostra atualização do Windows parada em 35% desde segunda. Toda vez que reinicio ele tenta de novo e demora uns 20 minutos para ligar.',
      categoria: 'Windows',
      prioridade: 'baixa',
      status: 'aberto',
      solicitante: 'Lucas Ferreira',
      departamento: 'Marketing',
      tecnico: null,
      criadoEm: ha(58),
      atualizadoEm: ha(58),
      resolvidoEm: null,
      reaberturas: 0,
      resolucoes: 0,
      comentarios: [],
      historico: [{ id: id(), descricao: 'Chamado aberto por Lucas Ferreira', criadoEm: ha(58) }],
    },
    {
      id: id(),
      codigo: 'CH-1043',
      titulo: 'Senha expirada e conta bloqueada no login',
      descricao:
        'Tentei entrar de manhã e a conta bloqueou depois de algumas tentativas. A senha tinha expirado no fim de semana e eu não vi o aviso.',
      categoria: 'Active Directory',
      prioridade: 'alta',
      status: 'resolvido',
      solicitante: 'Mariana Duarte',
      departamento: 'Comercial',
      tecnico: 'Alex Ribeiro',
      criadoEm: ha(26),
      atualizadoEm: ha(24.8),
      resolvidoEm: ha(25),
      reaberturas: 0,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Alex Ribeiro',
          papel: 'tecnico',
          texto:
            'Conta desbloqueada no AD e senha temporária gerada. No próximo login o Windows vai pedir para você criar uma nova senha com pelo menos 10 caracteres.',
          criadoEm: ha(25),
        },
        {
          id: id(),
          autor: 'Mariana Duarte',
          papel: 'solicitante',
          texto: 'Consegui entrar, obrigada pela rapidez!',
          criadoEm: ha(24.8),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Mariana Duarte', criadoEm: ha(26) },
        { id: id(), descricao: 'Atribuído para Alex Ribeiro', criadoEm: ha(25.8) },
        {
          id: id(),
          descricao: 'Status alterado de Aberto para Em atendimento',
          criadoEm: ha(25.8),
        },
        {
          id: id(),
          descricao: 'Status alterado de Em atendimento para Resolvido',
          criadoEm: ha(25),
        },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1042',
      titulo: 'Teams sem áudio nas reuniões',
      descricao:
        'Nas chamadas do Teams eu ouço todo mundo, mas ninguém me ouve. O microfone do headset funciona no gravador do Windows. Já conferi as permissões do aplicativo.',
      categoria: 'Microsoft 365',
      prioridade: 'media',
      status: 'resolvido',
      solicitante: 'Thiago Barros',
      departamento: 'Comercial',
      tecnico: 'Beatriz Santos',
      criadoEm: ha(50),
      atualizadoEm: ha(38),
      resolvidoEm: ha(38),
      reaberturas: 1,
      resolucoes: 2,
      comentarios: [
        {
          id: id(),
          autor: 'Beatriz Santos',
          papel: 'tecnico',
          texto:
            'O Teams estava usando o microfone da webcam como padrão. Alterei para o headset nas configurações de dispositivos e fizemos um teste — áudio normalizado.',
          criadoEm: ha(44),
        },
        {
          id: id(),
          autor: 'Thiago Barros',
          papel: 'solicitante',
          texto: 'Voltou a falhar na reunião de hoje, o microfone sumiu de novo.',
          criadoEm: ha(40),
        },
        {
          id: id(),
          autor: 'Beatriz Santos',
          papel: 'tecnico',
          texto:
            'Era o driver do headset desatualizado sobrescrevendo a configuração. Atualizei o driver, fixei o dispositivo padrão e testamos em duas chamadas seguidas.',
          criadoEm: ha(38),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Thiago Barros', criadoEm: ha(50) },
        { id: id(), descricao: 'Atribuído para Beatriz Santos', criadoEm: ha(49) },
        {
          id: id(),
          descricao: 'Status alterado de Aberto para Em atendimento',
          criadoEm: ha(49),
        },
        {
          id: id(),
          descricao: 'Status alterado de Em atendimento para Resolvido',
          criadoEm: ha(44),
        },
        {
          id: id(),
          descricao: 'Status alterado de Resolvido para Em atendimento',
          criadoEm: ha(40),
        },
        {
          id: id(),
          descricao: 'Status alterado de Em atendimento para Resolvido',
          criadoEm: ha(38),
        },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1041',
      titulo: 'Notebook muito lento para abrir o Excel',
      descricao:
        'Planilhas que antes abriam em segundos agora levam mais de um minuto. O notebook tem 3 anos e o disco está quase cheio segundo o aviso do Windows.',
      categoria: 'Hardware',
      prioridade: 'baixa',
      status: 'em_atendimento',
      solicitante: 'Renata Alves',
      departamento: 'Financeiro',
      tecnico: 'Marina Costa',
      criadoEm: ha(80),
      atualizadoEm: ha(20),
      resolvidoEm: null,
      reaberturas: 0,
      resolucoes: 0,
      comentarios: [
        {
          id: id(),
          autor: 'Marina Costa',
          papel: 'tecnico',
          texto:
            'Disco mecânico com 92% de uso e pouca memória livre. Recomendei troca por SSD e mais 8 GB de RAM — aguardando aprovação da compra.',
          criadoEm: ha(20),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Renata Alves', criadoEm: ha(80) },
        { id: id(), descricao: 'Atribuído para Marina Costa', criadoEm: ha(78) },
        {
          id: id(),
          descricao: 'Status alterado de Aberto para Em atendimento',
          criadoEm: ha(78),
        },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1040',
      titulo: 'Wi-Fi caindo na sala de reuniões',
      descricao:
        'A conexão Wi-Fi da sala de reuniões cai várias vezes por hora desde ontem. A rede corporativa some e só aparece a rede de visitantes. Outros setores parecem normais.',
      categoria: 'Rede',
      prioridade: 'media',
      status: 'aberto',
      solicitante: 'Felipe Costa',
      departamento: 'Diretoria',
      tecnico: null,
      criadoEm: ha(28),
      atualizadoEm: ha(28),
      resolvidoEm: null,
      reaberturas: 0,
      resolucoes: 0,
      comentarios: [],
      historico: [{ id: id(), descricao: 'Chamado aberto por Felipe Costa', criadoEm: ha(28) }],
    },
    {
      id: id(),
      codigo: 'CH-1039',
      titulo: 'Tela azul ao conectar o segundo monitor',
      descricao:
        'Depois da atualização do Windows, toda vez que conecto o monitor externo via HDMI o Windows dá tela azul e reinicia. A atualização ficou travada e o notebook demora para ligar.',
      categoria: 'Windows',
      prioridade: 'alta',
      status: 'aberto',
      solicitante: 'Camila Ribeiro',
      departamento: 'Marketing',
      tecnico: null,
      criadoEm: ha(12),
      atualizadoEm: ha(12),
      resolvidoEm: null,
      reaberturas: 0,
      resolucoes: 0,
      comentarios: [],
      historico: [{ id: id(), descricao: 'Chamado aberto por Camila Ribeiro', criadoEm: ha(12) }],
    },
    {
      id: id(),
      codigo: 'CH-1038',
      titulo: 'Impressora de etiquetas imprimindo em branco',
      descricao:
        'A impressora de etiquetas da Expedição puxa a etiqueta mas sai em branco. Troquei o rolo e continua igual. Precisamos etiquetar os pedidos de hoje.',
      categoria: 'Impressora',
      prioridade: 'critica',
      status: 'resolvido',
      solicitante: 'Anderson Silva',
      departamento: 'Expedição',
      tecnico: 'Rafael Almeida',
      criadoEm: ha(74),
      atualizadoEm: ha(71),
      resolvidoEm: ha(71),
      reaberturas: 0,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Rafael Almeida',
          papel: 'tecnico',
          texto:
            'Cabeçote térmico sujo e sensor desalinhado. Fiz a limpeza, calibrei o sensor e imprimimos 20 etiquetas de teste sem falha.',
          criadoEm: ha(71),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Anderson Silva', criadoEm: ha(74) },
        { id: id(), descricao: 'Atribuído para Rafael Almeida', criadoEm: ha(73.5) },
        {
          id: id(),
          descricao: 'Status alterado de Aberto para Em atendimento',
          criadoEm: ha(73.5),
        },
        {
          id: id(),
          descricao: 'Status alterado de Em atendimento para Resolvido',
          criadoEm: ha(71),
        },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1037',
      titulo: 'OneDrive não sincroniza pasta compartilhada',
      descricao:
        'A pasta compartilhada do setor parou de sincronizar no meu computador. Aparece um X vermelho no ícone do OneDrive e os arquivos novos dos colegas não chegam.',
      categoria: 'Microsoft 365',
      prioridade: 'baixa',
      status: 'fechado',
      solicitante: 'Bruno Teixeira',
      departamento: 'Administrativo',
      tecnico: 'Beatriz Santos',
      criadoEm: ha(150),
      atualizadoEm: ha(120),
      resolvidoEm: ha(126),
      reaberturas: 0,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Beatriz Santos',
          papel: 'tecnico',
          texto:
            'Havia um arquivo com nome muito longo travando a fila. Renomeei, reiniciei a sincronização e a pasta voltou ao normal.',
          criadoEm: ha(126),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Bruno Teixeira', criadoEm: ha(150) },
        { id: id(), descricao: 'Atribuído para Beatriz Santos', criadoEm: ha(148) },
        {
          id: id(),
          descricao: 'Status alterado de Aberto para Em atendimento',
          criadoEm: ha(148),
        },
        {
          id: id(),
          descricao: 'Status alterado de Em atendimento para Resolvido',
          criadoEm: ha(126),
        },
        {
          id: id(),
          descricao: 'Status alterado de Resolvido para Fechado',
          criadoEm: ha(120),
        },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1036',
      titulo: 'Mouse sem fio parou de funcionar',
      descricao:
        'O mouse sem fio parou de responder de um dia para o outro. Troquei a pilha e testei em outra porta USB, continua sem funcionar. O teclado do mesmo kit está normal.',
      categoria: 'Hardware',
      prioridade: 'baixa',
      status: 'fechado',
      solicitante: 'Juliana Prado',
      departamento: 'Comercial',
      tecnico: 'Alex Ribeiro',
      criadoEm: ha(200),
      atualizadoEm: ha(190),
      resolvidoEm: ha(192),
      reaberturas: 0,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Alex Ribeiro',
          papel: 'tecnico',
          texto:
            'Teste em outra máquina confirmou defeito no botão do mouse. Substituído por um novo do estoque e o antigo foi para descarte.',
          criadoEm: ha(192),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Juliana Prado', criadoEm: ha(200) },
        { id: id(), descricao: 'Atribuído para Alex Ribeiro', criadoEm: ha(198) },
        {
          id: id(),
          descricao: 'Status alterado de Aberto para Em atendimento',
          criadoEm: ha(198),
        },
        {
          id: id(),
          descricao: 'Status alterado de Em atendimento para Resolvido',
          criadoEm: ha(192),
        },
        {
          id: id(),
          descricao: 'Status alterado de Resolvido para Fechado',
          criadoEm: ha(190),
        },
      ],
    },
  
    {
      id: id(),
      codigo: 'CH-1035',
      titulo: 'Ponto eletrônico sem comunicação com o servidor',
      descricao:
        'O relógio de ponto da portaria parou de enviar as marcações. Já foi resolvido uma vez trocando o cabo de rede, mas voltou a falhar nesta semana.',
      categoria: 'Rede',
      prioridade: 'alta',
      status: 'em_atendimento',
      solicitante: 'Patrícia Lima',
      departamento: 'Recursos Humanos',
      tecnico: 'Marina Costa',
      criadoEm: ha(147),
      atualizadoEm: ha(6),
      resolvidoEm: null,
      reaberturas: 1,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Marina Costa',
          papel: 'tecnico',
          texto:
            'Reabri o chamado: o problema não era o cabo, é a porta do switch que cai de forma intermitente. Vou migrar o ponto para outra porta e monitorar.',
          criadoEm: ha(100),
        },
        {
          id: id(),
          autor: 'Marina Costa',
          papel: 'tecnico',
          texto:
            'Ponto migrado para outra porta do switch hoje cedo. Vou monitorar as marcações até amanhã; se não cair de novo, encerro.',
          criadoEm: ha(6),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Patrícia Lima', criadoEm: ha(147) },
        { id: id(), descricao: 'Atribuído para Marina Costa', criadoEm: ha(146) },
        { id: id(), descricao: 'Status alterado de Aberto para Em atendimento', criadoEm: ha(146) },
        { id: id(), descricao: 'Status alterado de Em atendimento para Resolvido', criadoEm: ha(140) },
        { id: id(), descricao: 'Status alterado de Resolvido para Em atendimento', criadoEm: ha(100) },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1034',
      titulo: 'Impressora fiscal não emite cupom',
      descricao:
        'A impressora fiscal da loja parou de emitir cupom no meio do movimento. O sistema mostra erro de comunicação com a porta serial.',
      categoria: 'Impressora',
      prioridade: 'alta',
      status: 'fechado',
      solicitante: 'Carlos Mendes',
      departamento: 'Comercial',
      tecnico: 'Rafael Almeida',
      criadoEm: ha(219),
      atualizadoEm: ha(210),
      resolvidoEm: ha(213),
      reaberturas: 0,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Rafael Almeida',
          papel: 'tecnico',
          texto:
            'Cabo serial com mau contato. Substituí o cabo, reinstalei o driver e emitimos cupons de teste sem erro.',
          criadoEm: ha(213),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Carlos Mendes', criadoEm: ha(219) },
        { id: id(), descricao: 'Atribuído para Rafael Almeida', criadoEm: ha(218) },
        { id: id(), descricao: 'Status alterado de Aberto para Em atendimento', criadoEm: ha(218) },
        { id: id(), descricao: 'Status alterado de Em atendimento para Resolvido', criadoEm: ha(213) },
        { id: id(), descricao: 'Status alterado de Resolvido para Fechado', criadoEm: ha(210) },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1033',
      titulo: 'Computador reinicia sozinho durante o uso',
      descricao:
        'O desktop do setor reinicia sem aviso algumas vezes por dia, principalmente com várias planilhas abertas. Perdi trabalho duas vezes.',
      categoria: 'Windows',
      prioridade: 'media',
      status: 'fechado',
      solicitante: 'Renata Alves',
      departamento: 'Financeiro',
      tecnico: 'Alex Ribeiro',
      // Fechado antigo de propósito: é o exemplo da retenção LGPD (>12 meses).
      criadoEm: ha(9600),
      atualizadoEm: ha(9570),
      resolvidoEm: ha(9575),
      reaberturas: 0,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Alex Ribeiro',
          papel: 'tecnico',
          texto:
            'Teste de memória apontou um módulo com defeito. Substituí o pente, rodei o diagnóstico completo e a máquina ficou estável.',
          criadoEm: ha(9575),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Renata Alves', criadoEm: ha(9600) },
        { id: id(), descricao: 'Atribuído para Alex Ribeiro', criadoEm: ha(9599) },
        { id: id(), descricao: 'Status alterado de Aberto para Em atendimento', criadoEm: ha(9599) },
        { id: id(), descricao: 'Status alterado de Em atendimento para Resolvido', criadoEm: ha(9575) },
        { id: id(), descricao: 'Status alterado de Resolvido para Fechado', criadoEm: ha(9570) },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1032',
      titulo: 'Caixa de e-mail compartilhada não aparece no Outlook',
      descricao:
        'A caixa compartilhada do setor não aparece mais no meu Outlook depois da troca de computador. Preciso dela para responder os clientes.',
      categoria: 'Microsoft 365',
      prioridade: 'baixa',
      status: 'fechado',
      solicitante: 'Juliana Prado',
      departamento: 'Comercial',
      tecnico: 'Marina Costa',
      criadoEm: ha(363),
      atualizadoEm: ha(310),
      resolvidoEm: ha(313),
      reaberturas: 0,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Marina Costa',
          papel: 'tecnico',
          texto:
            'Permissão da caixa compartilhada reaplicada no Microsoft 365 e perfil do Outlook recriado. Caixa visível e enviando normalmente.',
          criadoEm: ha(313),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Juliana Prado', criadoEm: ha(363) },
        { id: id(), descricao: 'Atribuído para Marina Costa', criadoEm: ha(360) },
        { id: id(), descricao: 'Status alterado de Aberto para Em atendimento', criadoEm: ha(360) },
        { id: id(), descricao: 'Status alterado de Em atendimento para Resolvido', criadoEm: ha(313) },
        { id: id(), descricao: 'Status alterado de Resolvido para Fechado', criadoEm: ha(310) },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1031',
      titulo: 'Monitor com faixa vertical na tela',
      descricao:
        'Apareceu uma faixa colorida no meio do monitor que não some. Testei em outro computador e a faixa acompanha o monitor.',
      categoria: 'Hardware',
      prioridade: 'alta',
      status: 'resolvido',
      solicitante: 'Lucas Ferreira',
      departamento: 'Marketing',
      tecnico: 'Beatriz Santos',
      criadoEm: ha(435),
      atualizadoEm: ha(428),
      resolvidoEm: ha(428),
      reaberturas: 0,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Beatriz Santos',
          papel: 'tecnico',
          texto:
            'Defeito no painel confirmado. Monitor substituído por um do estoque e o defeituoso encaminhado para garantia.',
          criadoEm: ha(428),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Lucas Ferreira', criadoEm: ha(435) },
        { id: id(), descricao: 'Atribuído para Beatriz Santos', criadoEm: ha(434) },
        { id: id(), descricao: 'Status alterado de Aberto para Em atendimento', criadoEm: ha(434) },
        { id: id(), descricao: 'Status alterado de Em atendimento para Resolvido', criadoEm: ha(428) },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1030',
      titulo: 'Acesso negado à pasta do setor no servidor',
      descricao:
        'Depois da reorganização dos setores, perdi o acesso à pasta compartilhada da minha equipe. Aparece mensagem de permissão negada.',
      categoria: 'Active Directory',
      prioridade: 'media',
      status: 'fechado',
      solicitante: 'Bruno Teixeira',
      departamento: 'Administrativo',
      tecnico: 'Marina Costa',
      criadoEm: ha(507),
      atualizadoEm: ha(494),
      resolvidoEm: ha(497),
      reaberturas: 0,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Marina Costa',
          papel: 'tecnico',
          texto:
            'Usuário incluído no grupo de acesso correto no Active Directory. Acesso à pasta restabelecido e testado com o solicitante.',
          criadoEm: ha(497),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Bruno Teixeira', criadoEm: ha(507) },
        { id: id(), descricao: 'Atribuído para Marina Costa', criadoEm: ha(506) },
        { id: id(), descricao: 'Status alterado de Aberto para Em atendimento', criadoEm: ha(506) },
        { id: id(), descricao: 'Status alterado de Em atendimento para Resolvido', criadoEm: ha(497) },
        { id: id(), descricao: 'Status alterado de Resolvido para Fechado', criadoEm: ha(494) },
      ],
    },
    {
      id: id(),
      codigo: 'CH-1029',
      titulo: 'Ramal telefônico sem tom de discagem',
      descricao:
        'O ramal da recepção ficou mudo. O aparelho liga, mas não dá tom nem recebe ligações internas.',
      categoria: 'Rede',
      prioridade: 'baixa',
      status: 'resolvido',
      solicitante: 'Fernanda Rocha',
      departamento: 'Financeiro',
      tecnico: 'Alex Ribeiro',
      criadoEm: ha(603),
      atualizadoEm: ha(543),
      resolvidoEm: ha(543),
      reaberturas: 0,
      resolucoes: 1,
      comentarios: [
        {
          id: id(),
          autor: 'Alex Ribeiro',
          papel: 'tecnico',
          texto:
            'Porta do switch de voz desativada após manutenção. Reativei a porta, testei ligações internas e externas e o ramal voltou.',
          criadoEm: ha(543),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Fernanda Rocha', criadoEm: ha(603) },
        { id: id(), descricao: 'Atribuído para Alex Ribeiro', criadoEm: ha(600) },
        { id: id(), descricao: 'Status alterado de Aberto para Em atendimento', criadoEm: ha(600) },
        { id: id(), descricao: 'Status alterado de Em atendimento para Resolvido', criadoEm: ha(543) },
      ],
    },
  ];
}
