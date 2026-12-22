import type { Chamado } from './domain';

export const TECNICOS = ['João Prudencio', 'Marina Costa', 'Rafael Almeida', 'Beatriz Santos'];

const H = 60 * 60 * 1000;
const agora = Date.now();
const ha = (horas: number) => new Date(agora - horas * H).toISOString();

let seq = 0;
const id = () => `seed-${++seq}`;

/** Chamados de exemplo realistas de suporte de TI (dados fictícios). */
export function chamadosSeed(): Chamado[] {
  seq = 0;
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
      tecnico: 'João Prudencio',
      criadoEm: ha(3),
      atualizadoEm: ha(1),
      resolvidoEm: null,
      comentarios: [
        {
          id: id(),
          autor: 'João Prudencio',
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
        { id: id(), descricao: 'Atribuído para João Prudencio', criadoEm: ha(2.5) },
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
      comentarios: [],
      historico: [{ id: id(), descricao: 'Chamado aberto por Carlos Mendes', criadoEm: ha(5) }],
    },
    {
      id: id(),
      codigo: 'CH-1046',
      titulo: 'Usuário novo precisa de acesso ao sistema de vendas',
      descricao:
        'A colaboradora Juliana Prado começa amanhã no Comercial. Precisa de conta no Active Directory, e-mail Microsoft 365 e acesso ao grupo Vendas no sistema interno. Gestor aprovou por e-mail.',
      categoria: 'Active Directory',
      prioridade: 'media',
      status: 'em_atendimento',
      solicitante: 'Patrícia Lima',
      departamento: 'Recursos Humanos',
      tecnico: 'Marina Costa',
      criadoEm: ha(9),
      atualizadoEm: ha(4),
      resolvidoEm: null,
      comentarios: [
        {
          id: id(),
          autor: 'Marina Costa',
          papel: 'tecnico',
          texto:
            'Conta criada no AD e caixa de e-mail provisionada. Falta só liberar o grupo Vendas — aguardando o gestor confirmar no sistema.',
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
      ],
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
      atualizadoEm: ha(0.5),
      resolvidoEm: null,
      comentarios: [
        {
          id: id(),
          autor: 'Rafael Almeida',
          papel: 'tecnico',
          texto:
            'Identifiquei o switch do setor reiniciando sozinho. Vou trocar a fonte e monitorar por 1 hora. Se cair de novo, substituímos o equipamento.',
          criadoEm: ha(0.5),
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
      criadoEm: ha(30),
      atualizadoEm: ha(30),
      resolvidoEm: null,
      comentarios: [],
      historico: [{ id: id(), descricao: 'Chamado aberto por Lucas Ferreira', criadoEm: ha(30) }],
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
      tecnico: 'João Prudencio',
      criadoEm: ha(26),
      atualizadoEm: ha(25),
      resolvidoEm: ha(25),
      comentarios: [
        {
          id: id(),
          autor: 'João Prudencio',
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
        { id: id(), descricao: 'Atribuído para João Prudencio', criadoEm: ha(25.8) },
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
      atualizadoEm: ha(44),
      resolvidoEm: ha(44),
      comentarios: [
        {
          id: id(),
          autor: 'Beatriz Santos',
          papel: 'tecnico',
          texto:
            'O Teams estava usando o microfone da webcam como padrão. Alterei para o headset nas configurações de dispositivos e fizemos um teste — áudio normalizado.',
          criadoEm: ha(44),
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
      titulo: 'Wi-Fi não conecta na sala de reuniões',
      descricao:
        'Na sala de reuniões do térreo o notebook não encontra a rede corporativa, só a rede de visitantes. Nos outros lugares conecta normal.',
      categoria: 'Rede',
      prioridade: 'media',
      status: 'aberto',
      solicitante: 'Felipe Costa',
      departamento: 'Diretoria',
      tecnico: null,
      criadoEm: ha(28),
      atualizadoEm: ha(28),
      resolvidoEm: null,
      comentarios: [],
      historico: [{ id: id(), descricao: 'Chamado aberto por Felipe Costa', criadoEm: ha(28) }],
    },
    {
      id: id(),
      codigo: 'CH-1039',
      titulo: 'Tela azul ao conectar o segundo monitor',
      descricao:
        'Toda vez que conecto o monitor externo via HDMI o Windows dá tela azul e reinicia. Sem o monitor funciona normalmente o dia todo.',
      categoria: 'Windows',
      prioridade: 'alta',
      status: 'aberto',
      solicitante: 'Camila Ribeiro',
      departamento: 'Marketing',
      tecnico: null,
      criadoEm: ha(12),
      atualizadoEm: ha(12),
      resolvidoEm: null,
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
      tecnico: 'João Prudencio',
      criadoEm: ha(200),
      atualizadoEm: ha(190),
      resolvidoEm: ha(192),
      comentarios: [
        {
          id: id(),
          autor: 'João Prudencio',
          papel: 'tecnico',
          texto:
            'Teste em outra máquina confirmou defeito no botão do mouse. Substituído por um novo do estoque e o antigo foi para descarte.',
          criadoEm: ha(192),
        },
      ],
      historico: [
        { id: id(), descricao: 'Chamado aberto por Juliana Prado', criadoEm: ha(200) },
        { id: id(), descricao: 'Atribuído para João Prudencio', criadoEm: ha(198) },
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
  ];
}
