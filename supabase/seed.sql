-- HelpDesk Pro — base de conhecimento inicial (gerado a partir de src/lib/artigos.ts).
-- Conteúdo genérico, sem dados pessoais. Idempotente: não duplica artigos pelo título.
-- Execute no SQL Editor depois de supabase/schema.sql.

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Outlook pedindo senha toda hora', 'Microsoft 365',
  'Este problema costuma ser causado por credencial antiga salva no Windows ou por perfil do Outlook corrompido.
1. Feche o Outlook por completo (verifique também na bandeja do sistema).
2. Abra o Painel de Controle › Gerenciador de Credenciais › Credenciais do Windows.
3. Remova todas as entradas que começam com “MicrosoftOffice” ou que citem o seu e-mail corporativo.
4. Abra o Outlook e entre novamente com seu e-mail e senha quando solicitado.
5. Se persistir, vá em Arquivo › Configurações da Conta › Sair e entre de novo.
6. Ainda com falha: no Painel de Controle abra “Email (Microsoft Outlook)” › Mostrar Perfis › Adicionar para criar um perfil novo.
7. Se a senha foi trocada recentemente, confirme que a nova senha funciona em outlook.office.com antes de tentar de novo.',
  array['outlook', 'pede senha', 'pedindo senha', 'credencial', 'login', 'autenticação', 'e-mail não sincroniza', 'email nao sincroniza']
where not exists (select 1 from public.artigos where titulo = 'Outlook pedindo senha toda hora');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Impressora aparece como offline', 'Impressora',
  '1. Confirme que a impressora está ligada, sem erro no painel e com cabo de rede ou Wi-Fi conectado.
2. No Windows, abra Configurações › Bluetooth e dispositivos › Impressoras e scanners e selecione a impressora.
3. Abra “Fila de impressão” e cancele todos os documentos travados.
4. Em “Propriedades da impressora”, desmarque “Usar impressora offline” (menu Impressora da fila).
5. Reinicie o serviço de impressão: pressione Win+R, digite services.msc, localize “Spooler de Impressão” e clique em Reiniciar.
6. Imprima uma página de teste. Se continuar offline, remova a impressora e adicione de novo pelo endereço IP.
7. Persistindo, anote o modelo e o IP exibidos no painel da impressora e abra um chamado.',
  array['impressora', 'offline', 'fila de impressão', 'não imprime', 'nao imprime', 'spooler', 'imprimir']
where not exists (select 1 from public.artigos where titulo = 'Impressora aparece como offline');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Wi-Fi caindo ou muito instável', 'Rede',
  '1. Verifique se outros aparelhos próximos também perdem conexão — se sim, o problema é na rede, não no seu computador.
2. Desligue e ligue o Wi-Fi do notebook (tecla de função ou ícone de rede na barra de tarefas).
3. Clique na rede, escolha “Esquecer” e conecte de novo informando a senha.
4. Aproxime-se do ponto de acesso mais próximo; paredes e elevadores enfraquecem o sinal.
5. Desative a economia de energia do adaptador: Gerenciador de Dispositivos › Adaptadores de rede › Propriedades › Gerenciamento de energia › desmarque “Permitir que o computador desligue este dispositivo”.
6. Abra o Prompt de Comando como administrador e execute: ipconfig /release e depois ipconfig /renew.
7. Se a queda se repetir, anote os horários e o local e abra um chamado para a equipe de redes.',
  array['wifi', 'wi-fi', 'internet caindo', 'sem internet', 'conexão', 'conexao', 'rede sem fio', 'sinal fraco', 'desconecta']
where not exists (select 1 from public.artigos where titulo = 'Wi-Fi caindo ou muito instável');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Senha do Windows (AD) expirada ou conta bloqueada', 'Active Directory',
  'Contas de rede bloqueiam após várias tentativas erradas e as senhas expiram periodicamente por política de segurança.
1. Aguarde 15 minutos: contas bloqueadas por tentativas erradas costumam liberar sozinhas.
2. Se a senha expirou, na tela de login pressione Ctrl+Alt+Del › Alterar uma senha.
3. Crie uma senha nova com no mínimo 10 caracteres, misturando letras, números e símbolo, diferente das últimas usadas.
4. Atualize a senha salva em celular (e-mail, Wi-Fi corporativo) e em programas abertos — senha antiga nesses lugares é a principal causa de novo bloqueio.
5. Se continuar bloqueando sozinha, algum dispositivo está tentando entrar com a senha antiga: desconecte o celular do Wi-Fi corporativo e entre de novo.
6. Sem acesso nenhum? Abra um chamado informando seu nome e departamento; o técnico fará o desbloqueio após confirmar sua identidade.',
  array['senha expirada', 'senha expirou', 'conta bloqueada', 'bloqueio', 'active directory', 'login windows', 'trocar senha', 'esqueci a senha']
where not exists (select 1 from public.artigos where titulo = 'Senha do Windows (AD) expirada ou conta bloqueada');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Windows lento ou travando', 'Windows',
  '1. Salve seu trabalho e reinicie o computador — muitas lentidões desaparecem com uma reinicialização (desligar não é o mesmo que reiniciar).
2. Abra o Gerenciador de Tarefas (Ctrl+Shift+Esc) e veja qual programa usa mais CPU, Memória ou Disco.
3. Feche programas que você não está usando, principalmente navegadores com muitas abas.
4. Na aba “Inicializar” do Gerenciador de Tarefas, desative programas desnecessários na partida.
5. Verifique o espaço livre: Configurações › Sistema › Armazenamento. Mantenha pelo menos 15% livre e use “Limpeza de disco” para temporários.
6. Instale as atualizações pendentes em Configurações › Windows Update e reinicie.
7. Se o disco aparecer em 100% o tempo todo ou a lentidão for constante, abra um chamado informando o modelo e há quanto tempo acontece.',
  array['lento', 'travando', 'travado', 'demorando', 'devagar', 'computador lento', 'pc lento', 'desempenho', 'memória', 'disco 100%']
where not exists (select 1 from public.artigos where titulo = 'Windows lento ou travando');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Teams sem áudio ou microfone não funciona', 'Microsoft 365',
  '1. Dentro da reunião, clique nos três pontos › Configurações do dispositivo e confirme o alto-falante e o microfone corretos.
2. Verifique se o microfone não está silenciado no Teams, no fone (botão físico) ou no Windows (ícone de volume).
3. Em Configurações do Windows › Privacidade e segurança › Microfone, permita o acesso para aplicativos e para o Teams.
4. Faça uma chamada de teste em Teams › Configurações › Dispositivos › Fazer uma chamada de teste.
5. Troque a porta USB do fone ou desconecte e conecte novamente; teste com outro fone para descartar defeito.
6. Feche o Teams por completo (ícone da bandeja › Sair) e abra de novo.
7. Se ainda falhar, informe o modelo do fone e se funciona em outros programas ao abrir o chamado.',
  array['teams', 'sem áudio', 'sem audio', 'microfone', 'não ouço', 'nao ouco', 'não me ouvem', 'reunião', 'reuniao', 'fone', 'headset', 'caixa de som']
where not exists (select 1 from public.artigos where titulo = 'Teams sem áudio ou microfone não funciona');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'VPN não conecta', 'Rede',
  '1. Confirme que sua internet funciona abrindo um site qualquer antes de ligar a VPN.
2. Feche o cliente de VPN por completo e abra novamente.
3. Confira usuário e senha: use as mesmas credenciais da rede corporativa e verifique se a senha não expirou (veja o artigo sobre senha expirada).
4. Se a VPN usa código de verificação em duas etapas, confira se o relógio do celular está no horário automático.
5. Troque de rede (por exemplo, use o roteador do celular) — algumas redes domésticas e públicas bloqueiam VPN.
6. Desative temporariamente outro programa de VPN ou proxy que possa estar instalado.
7. Reinicie o computador e tente de novo; se a mensagem de erro se repetir, tire uma captura de tela e anexe ao chamado.',
  array['vpn', 'acesso remoto', 'home office', 'não conecta', 'nao conecta', 'trabalho remoto', 'tunel', 'túnel']
where not exists (select 1 from public.artigos where titulo = 'VPN não conecta');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'OneDrive não sincroniza', 'Microsoft 365',
  '1. Clique no ícone da nuvem do OneDrive perto do relógio e veja a mensagem: ela indica se está pausado, sem login ou com erro.
2. Se estiver pausado, clique em “Retomar sincronização”.
3. Confira o espaço disponível na nuvem e no disco do computador — sem espaço, a sincronização para.
4. Verifique nomes de arquivos: caracteres como \ / : * ? " < > | e nomes muito longos impedem o envio. Renomeie os arquivos indicados.
5. Feche o arquivo se ele estiver aberto em outro programa e aguarde alguns minutos.
6. Reinicie o OneDrive: ícone da nuvem › Ajuda e Configurações › Sair do OneDrive e abra-o pelo menu Iniciar.
7. Persistindo, redefina com Win+R e o comando: %localappdata%\Microsoft\OneDrive\onedrive.exe /reset (aguarde alguns minutos até o ícone reaparecer).',
  array['onedrive', 'sincroniza', 'sincronização', 'sincronizacao', 'nuvem', 'arquivos', 'pausado', 'sharepoint', 'pasta']
where not exists (select 1 from public.artigos where titulo = 'OneDrive não sincroniza');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Monitor sem imagem ou tela preta', 'Hardware',
  '1. Veja se o monitor está ligado na tomada e se a luz de energia acende.
2. Confira se o cabo de vídeo (HDMI, DisplayPort ou VGA) está bem encaixado nas duas pontas — tire e recoloque.
3. No menu do monitor (botões físicos), selecione a entrada de vídeo correta (HDMI 1, DisplayPort etc.).
4. Se o computador liga mas a tela fica preta, pressione Win+Ctrl+Shift+B para reiniciar o driver de vídeo.
5. Em notebook com monitor externo, pressione Win+P e escolha “Estender” ou “Duplicar”.
6. Teste outro cabo ou outra entrada do monitor para descartar defeito no cabo.
7. Se o computador não dá sinal nenhum (sem ventoinha, sem luz), anote o patrimônio e abra um chamado.',
  array['monitor', 'sem imagem', 'tela preta', 'tela apagada', 'sem sinal', 'hdmi', 'display', 'vídeo', 'video']
where not exists (select 1 from public.artigos where titulo = 'Monitor sem imagem ou tela preta');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'E-mail importante caiu na caixa de spam', 'Microsoft 365',
  '1. Abra a pasta “Lixo Eletrônico” (ou “Junk”) e localize a mensagem.
2. Clique com o botão direito na mensagem › Lixo Eletrônico › “Não é lixo eletrônico” (ou “Nunca bloquear remetente”).
3. Para garantir as próximas mensagens, adicione o remetente à lista de remetentes seguros: Início › Lixo Eletrônico › Opções › Remetentes Seguros.
4. Se a mensagem não está nem na caixa de entrada nem no spam, verifique a pasta “Outros” e a busca em todas as pastas.
5. Mensagens retidas pelo filtro corporativo ficam em quarentena: acesse security.microsoft.com/quarantine para liberá-las, se tiver permissão.
6. Cuidado: se o e-mail pede senha, pagamento ou clique em link suspeito, NÃO libere — encaminhe ao suporte como suspeito.
7. Se o e-mail esperado nunca chega, abra um chamado com o endereço do remetente e a data aproximada do envio.',
  array['spam', 'lixo eletrônico', 'lixo eletronico', 'e-mail não chega', 'email nao chega', 'não recebi', 'nao recebi', 'quarentena', 'remetente']
where not exists (select 1 from public.artigos where titulo = 'E-mail importante caiu na caixa de spam');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Teclado ou mouse sem fio parou de responder', 'Hardware',
  '1. Troque as pilhas ou carregue o dispositivo; bateria fraca é a causa mais comum.
2. Verifique se a chavinha liga/desliga do teclado ou mouse está na posição ligado.
3. Mude o receptor USB para outra porta, de preferência direto no computador (sem hub ou extensor).
4. Em dispositivos Bluetooth: Configurações › Bluetooth e dispositivos, remova o dispositivo e faça o pareamento de novo.
5. Afaste o receptor de objetos metálicos e de roteadores que causem interferência.
6. Reinicie o computador e teste novamente; se possível, teste o dispositivo em outro computador.',
  array['teclado', 'mouse', 'sem fio', 'bluetooth', 'pilha', 'bateria', 'não responde', 'nao responde', 'receptor usb', 'cursor']
where not exists (select 1 from public.artigos where titulo = 'Teclado ou mouse sem fio parou de responder');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Excel travando ou “Não respondendo”', 'Microsoft 365',
  '1. Aguarde 1 a 2 minutos: planilhas grandes recalculam e parecem travadas, mas podem estar processando.
2. Se continuar, salve uma cópia (se possível) e feche o Excel pelo Gerenciador de Tarefas (Ctrl+Shift+Esc).
3. Reabra o Excel mantendo a tecla Ctrl pressionada para entrar no Modo de Segurança e teste o arquivo.
4. Em Fórmulas › Opções de Cálculo, escolha “Manual” enquanto edita planilhas muito pesadas.
5. Desative suplementos: Arquivo › Opções › Suplementos › Gerenciar “Suplementos COM” › Ir… e desmarque os que não usa.
6. Em Arquivo › Informações › Recuperar Pastas de Trabalho Não Salvas, procure versões automáticas caso o arquivo tenha fechado.
7. Se o problema ocorre só com um arquivo, anexe a planilha ao chamado (sem dados sensíveis) para análise.',
  array['excel', 'planilha', 'não respondendo', 'nao respondendo', 'travando', 'fórmulas', 'formulas', 'travou', 'planilha pesada']
where not exists (select 1 from public.artigos where titulo = 'Excel travando ou “Não respondendo”');

