-- HelpDesk Pro — base de conhecimento inicial (gerado a partir de src/lib/artigos.ts).
-- 45 artigos de suporte nível 1/2, conteúdo genérico, sem dados pessoais.
-- Idempotente: não duplica artigos pelo título. Execute depois de supabase/schema.sql
-- (a partir da v15 também roda depois da cadeia inteira: validade tem default).

begin;

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Outlook pedindo senha toda hora', 'Microsoft 365',
  'Sintomas: o Outlook abre uma janela pedindo a senha repetidamente, mesmo digitando a senha certa, e o e-mail para de sincronizar.
Causa provável: credencial antiga salva no Windows ou perfil do Outlook corrompido.
1. Feche o Outlook por completo (verifique também na bandeja do sistema).
2. Abra o Painel de Controle › Gerenciador de Credenciais › Credenciais do Windows.
3. Remova todas as entradas que começam com “MicrosoftOffice” ou que citem o seu e-mail corporativo.
4. Abra o Outlook e entre novamente com seu e-mail e senha quando solicitado.
5. Se persistir, vá em Arquivo › Configurações da Conta › Sair e entre de novo.
6. Ainda com falha: no Painel de Controle abra “Email (Microsoft Outlook)” › Mostrar Perfis › Adicionar para criar um perfil novo.
7. Se a senha foi trocada recentemente, confirme que a nova senha funciona em outlook.office.com antes de tentar de novo.
Quando escalar: se a senha funciona no Outlook web mas o programa continua pedindo, abra um chamado com print da janela de login e informe se a senha foi trocada recentemente.',
  array['outlook', 'pede senha', 'pedindo senha', 'credencial', 'login', 'autenticação', 'e-mail não sincroniza', 'email nao sincroniza']
where not exists (select 1 from public.artigos where titulo = 'Outlook pedindo senha toda hora');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Impressora aparece como offline', 'Impressora',
  'Sintomas: a impressora aparece como “offline” no Windows e os documentos ficam parados na fila sem imprimir.
Causa provável: documento travado na fila, serviço de impressão parado ou perda de comunicação com a impressora na rede.
1. Confirme que a impressora está ligada, sem erro no painel e com cabo de rede ou Wi-Fi conectado.
2. No Windows, abra Configurações › Bluetooth e dispositivos › Impressoras e scanners e selecione a impressora.
3. Abra “Fila de impressão” e cancele todos os documentos travados.
4. Em “Propriedades da impressora”, desmarque “Usar impressora offline” (menu Impressora da fila).
5. Reinicie o serviço de impressão: pressione Win+R, digite services.msc, localize “Spooler de Impressão” e clique em Reiniciar.
6. Imprima uma página de teste. Se continuar offline, remova a impressora e adicione de novo pelo endereço IP.
7. Persistindo, anote o modelo e o IP exibidos no painel da impressora e abra um chamado.
Quando escalar: se outras pessoas também não imprimem nela ou o painel mostra erro, abra um chamado com modelo, localização e foto do painel.',
  array['impressora', 'offline', 'fila de impressão', 'não imprime', 'nao imprime', 'spooler', 'imprimir']
where not exists (select 1 from public.artigos where titulo = 'Impressora aparece como offline');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Wi-Fi caindo ou muito instável', 'Rede',
  'Sintomas: o Wi-Fi desconecta sozinho várias vezes ao dia ou a conexão fica muito lenta em certos lugares.
Causa provável: sinal fraco no local, economia de energia do adaptador ou instabilidade do ponto de acesso.
1. Verifique se outros aparelhos próximos também perdem conexão — se sim, o problema é na rede, não no seu computador.
2. Desligue e ligue o Wi-Fi do notebook (tecla de função ou ícone de rede na barra de tarefas).
3. Clique na rede, escolha “Esquecer” e conecte de novo informando a senha.
4. Aproxime-se do ponto de acesso mais próximo; paredes e elevadores enfraquecem o sinal.
5. Desative a economia de energia do adaptador: Gerenciador de Dispositivos › Adaptadores de rede › Propriedades › Gerenciamento de energia › desmarque “Permitir que o computador desligue este dispositivo”.
6. Abra o Prompt de Comando como administrador e execute: ipconfig /release e depois ipconfig /renew.
7. Se a queda se repetir, anote os horários e o local e abra um chamado para a equipe de redes.
Quando escalar: se várias pessoas no mesmo local perdem conexão juntas, abra um chamado com local, horários das quedas e nome da rede.',
  array['wifi', 'wi-fi', 'internet caindo', 'sem internet', 'conexão', 'conexao', 'rede sem fio', 'sinal fraco', 'desconecta']
where not exists (select 1 from public.artigos where titulo = 'Wi-Fi caindo ou muito instável');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Senha do Windows (AD) expirada ou conta bloqueada', 'Active Directory',
  'Sintomas: o Windows recusa o login dizendo que a senha expirou ou que a conta está bloqueada.
Causa provável: senha vencida pela política de segurança ou bloqueio por tentativas erradas, muitas vezes de um celular com a senha antiga salva.
1. Aguarde 15 minutos: contas bloqueadas por tentativas erradas costumam liberar sozinhas.
2. Se a senha expirou, na tela de login pressione Ctrl+Alt+Del › Alterar uma senha.
3. Crie uma senha nova com no mínimo 10 caracteres, misturando letras, números e símbolo, diferente das últimas usadas.
4. Atualize a senha salva em celular (e-mail, Wi-Fi corporativo) e em programas abertos — senha antiga nesses lugares é a principal causa de novo bloqueio.
5. Se continuar bloqueando sozinha, algum dispositivo está tentando entrar com a senha antiga: desconecte o celular do Wi-Fi corporativo e entre de novo.
6. Sem acesso nenhum? Abra um chamado informando seu nome e departamento; o técnico fará o desbloqueio após confirmar sua identidade.
Quando escalar: se a conta bloquear de novo sem você errar a senha, abra um chamado informando nome, departamento e em quais aparelhos seu e-mail está configurado.',
  array['senha expirada', 'senha expirou', 'conta bloqueada', 'bloqueio', 'active directory', 'login windows', 'trocar senha', 'esqueci a senha']
where not exists (select 1 from public.artigos where titulo = 'Senha do Windows (AD) expirada ou conta bloqueada');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Windows lento ou travando', 'Windows',
  'Sintomas: o computador demora para abrir programas, trava por alguns segundos ou o disco fica em 100% no Gerenciador de Tarefas.
Causa provável: programas demais abertos ou na inicialização, pouco espaço em disco ou atualização pendente.
1. Salve seu trabalho e reinicie o computador — muitas lentidões desaparecem com uma reinicialização (desligar não é o mesmo que reiniciar).
2. Abra o Gerenciador de Tarefas (Ctrl+Shift+Esc) e veja qual programa usa mais CPU, Memória ou Disco.
3. Feche programas que você não está usando, principalmente navegadores com muitas abas.
4. Na aba “Inicializar” do Gerenciador de Tarefas, desative programas desnecessários na partida.
5. Verifique o espaço livre: Configurações › Sistema › Armazenamento. Mantenha pelo menos 15% livre e use “Limpeza de disco” para temporários.
6. Instale as atualizações pendentes em Configurações › Windows Update e reinicie.
7. Se o disco aparecer em 100% o tempo todo ou a lentidão for constante, abra um chamado informando o modelo e há quanto tempo acontece.
Quando escalar: se a lentidão for constante mesmo após reiniciar, abra um chamado com modelo do computador, há quanto tempo acontece e print do Gerenciador de Tarefas.',
  array['lento', 'travando', 'travado', 'demorando', 'devagar', 'computador lento', 'pc lento', 'desempenho', 'memória', 'disco 100%']
where not exists (select 1 from public.artigos where titulo = 'Windows lento ou travando');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Teams sem áudio ou microfone não funciona', 'Microsoft 365',
  'Sintomas: na reunião do Teams você não ouve os outros, ninguém te ouve, ou o microfone aparece como indisponível.
Causa provável: dispositivo de áudio errado selecionado, permissão de microfone bloqueada ou fone com defeito.
1. Dentro da reunião, clique nos três pontos › Configurações do dispositivo e confirme o alto-falante e o microfone corretos.
2. Verifique se o microfone não está silenciado no Teams, no fone (botão físico) ou no Windows (ícone de volume).
3. Em Configurações do Windows › Privacidade e segurança › Microfone, permita o acesso para aplicativos e para o Teams.
4. Faça uma chamada de teste em Teams › Configurações › Dispositivos › Fazer uma chamada de teste.
5. Troque a porta USB do fone ou desconecte e conecte novamente; teste com outro fone para descartar defeito.
6. Feche o Teams por completo (ícone da bandeja › Sair) e abra de novo.
7. Se ainda falhar, informe o modelo do fone e se funciona em outros programas ao abrir o chamado.
Quando escalar: se o fone funciona em outros programas mas não no Teams, abra um chamado com modelo do fone e resultado da chamada de teste.',
  array['teams', 'sem áudio', 'sem audio', 'microfone', 'não ouço', 'nao ouco', 'não me ouvem', 'reunião', 'reuniao', 'fone', 'headset', 'caixa de som']
where not exists (select 1 from public.artigos where titulo = 'Teams sem áudio ou microfone não funciona');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'VPN não conecta', 'Rede',
  'Sintomas: o cliente de VPN mostra erro ao conectar ou conecta e cai em seguida, impedindo o acesso aos sistemas da empresa.
Causa provável: senha expirada, código de verificação fora de sincronia ou rede doméstica/pública bloqueando a VPN.
1. Confirme que sua internet funciona abrindo um site qualquer antes de ligar a VPN.
2. Feche o cliente de VPN por completo e abra novamente.
3. Confira usuário e senha: use as mesmas credenciais da rede corporativa e verifique se a senha não expirou (veja o artigo sobre senha expirada).
4. Se a VPN usa código de verificação em duas etapas, confira se o relógio do celular está no horário automático.
5. Troque de rede (por exemplo, use o roteador do celular) — algumas redes domésticas e públicas bloqueiam VPN.
6. Desative temporariamente outro programa de VPN ou proxy que possa estar instalado.
7. Reinicie o computador e tente de novo; se a mensagem de erro se repetir, tire uma captura de tela e anexe ao chamado.
Quando escalar: se o erro se repetir em outra rede, abra um chamado com print da mensagem de erro e horário da tentativa.',
  array['vpn', 'acesso remoto', 'home office', 'não conecta', 'nao conecta', 'trabalho remoto', 'tunel', 'túnel']
where not exists (select 1 from public.artigos where titulo = 'VPN não conecta');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'OneDrive não sincroniza', 'Microsoft 365',
  'Sintomas: arquivos ficam com ícone de erro ou de sincronização eterna, e o que você salva no computador não aparece para os colegas.
Causa provável: sincronização pausada, falta de espaço na nuvem ou no disco, ou nome de arquivo com caracteres não permitidos.
1. Clique no ícone da nuvem do OneDrive perto do relógio e veja a mensagem: ela indica se está pausado, sem login ou com erro.
2. Se estiver pausado, clique em “Retomar sincronização”.
3. Confira o espaço disponível na nuvem e no disco do computador — sem espaço, a sincronização para.
4. Verifique nomes de arquivos: caracteres como \ / : * ? " < > | e nomes muito longos impedem o envio. Renomeie os arquivos indicados.
5. Feche o arquivo se ele estiver aberto em outro programa e aguarde alguns minutos.
6. Reinicie o OneDrive: ícone da nuvem › Ajuda e Configurações › Sair do OneDrive e abra-o pelo menu Iniciar.
7. Persistindo, redefina com Win+R e o comando: %localappdata%\Microsoft\OneDrive\onedrive.exe /reset (aguarde alguns minutos até o ícone reaparecer).
Quando escalar: se aparecer erro de permissão ou o arquivo for de uma pasta compartilhada do setor, abra um chamado com o nome do arquivo e print do ícone de erro.',
  array['onedrive', 'sincroniza', 'sincronização', 'sincronizacao', 'nuvem', 'arquivos', 'pausado', 'sharepoint', 'pasta']
where not exists (select 1 from public.artigos where titulo = 'OneDrive não sincroniza');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Monitor sem imagem ou tela preta', 'Hardware',
  'Sintomas: o monitor fica com tela preta, mostra “sem sinal” ou apaga enquanto o computador continua ligado.
Causa provável: cabo de vídeo mal encaixado, entrada de vídeo errada selecionada ou driver de vídeo travado.
1. Veja se o monitor está ligado na tomada e se a luz de energia acende.
2. Confira se o cabo de vídeo (HDMI, DisplayPort ou VGA) está bem encaixado nas duas pontas — tire e recoloque.
3. No menu do monitor (botões físicos), selecione a entrada de vídeo correta (HDMI 1, DisplayPort etc.).
4. Se o computador liga mas a tela fica preta, pressione Win+Ctrl+Shift+B para reiniciar o driver de vídeo.
5. Em notebook com monitor externo, pressione Win+P e escolha “Estender” ou “Duplicar”.
6. Teste outro cabo ou outra entrada do monitor para descartar defeito no cabo.
7. Se o computador não dá sinal nenhum (sem ventoinha, sem luz), anote o patrimônio e abra um chamado.
Quando escalar: se o computador não der sinal nenhum (sem luz, sem ventoinha), abra um chamado com o número de patrimônio e o que foi testado.',
  array['monitor', 'sem imagem', 'tela preta', 'tela apagada', 'sem sinal', 'hdmi', 'display', 'vídeo', 'video']
where not exists (select 1 from public.artigos where titulo = 'Monitor sem imagem ou tela preta');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'E-mail importante caiu na caixa de spam', 'Microsoft 365',
  'Sintomas: um e-mail esperado não aparece na caixa de entrada e foi parar no lixo eletrônico, ou nem chegou.
Causa provável: o filtro antispam classificou a mensagem como suspeita ou o remetente caiu em quarentena.
1. Abra a pasta “Lixo Eletrônico” (ou “Junk”) e localize a mensagem.
2. Clique com o botão direito na mensagem › Lixo Eletrônico › “Não é lixo eletrônico” (ou “Nunca bloquear remetente”).
3. Para garantir as próximas mensagens, adicione o remetente à lista de remetentes seguros: Início › Lixo Eletrônico › Opções › Remetentes Seguros.
4. Se a mensagem não está nem na caixa de entrada nem no spam, verifique a pasta “Outros” e a busca em todas as pastas.
5. Mensagens retidas pelo filtro corporativo ficam em quarentena: acesse security.microsoft.com/quarantine para liberá-las, se tiver permissão.
6. Cuidado: se o e-mail pede senha, pagamento ou clique em link suspeito, NÃO libere — encaminhe ao suporte como suspeito.
7. Se o e-mail esperado nunca chega, abra um chamado com o endereço do remetente e a data aproximada do envio.
Quando escalar: se o e-mail nunca chega de um remetente importante, abra um chamado com endereço do remetente e data aproximada do envio — e nunca libere mensagem que pede senha ou pagamento.',
  array['spam', 'lixo eletrônico', 'lixo eletronico', 'e-mail não chega', 'email nao chega', 'não recebi', 'nao recebi', 'quarentena', 'remetente']
where not exists (select 1 from public.artigos where titulo = 'E-mail importante caiu na caixa de spam');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Teclado ou mouse sem fio parou de responder', 'Hardware',
  'Sintomas: teclado ou mouse sem fio para de responder de repente, ou responde com atraso e falhas.
Causa provável: pilha ou bateria fraca, receptor USB mal posicionado ou pareamento Bluetooth perdido.
1. Troque as pilhas ou carregue o dispositivo; bateria fraca é a causa mais comum.
2. Verifique se a chavinha liga/desliga do teclado ou mouse está na posição ligado.
3. Mude o receptor USB para outra porta, de preferência direto no computador (sem hub ou extensor).
4. Em dispositivos Bluetooth: Configurações › Bluetooth e dispositivos, remova o dispositivo e faça o pareamento de novo.
5. Afaste o receptor de objetos metálicos e de roteadores que causem interferência.
6. Reinicie o computador e teste novamente; se possível, teste o dispositivo em outro computador.
Quando escalar: se não funcionar nem em outro computador com pilhas novas, abra um chamado com modelo do dispositivo para avaliação de troca.',
  array['teclado', 'mouse', 'sem fio', 'bluetooth', 'pilha', 'bateria', 'não responde', 'nao responde', 'receptor usb', 'cursor']
where not exists (select 1 from public.artigos where titulo = 'Teclado ou mouse sem fio parou de responder');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Excel travando ou “Não respondendo”', 'Microsoft 365',
  'Sintomas: o Excel mostra “Não respondendo”, demora para recalcular ou fecha sozinho ao abrir uma planilha.
Causa provável: planilha muito pesada com muitas fórmulas, suplemento com defeito ou arquivo com problema.
1. Aguarde 1 a 2 minutos: planilhas grandes recalculam e parecem travadas, mas podem estar processando.
2. Se continuar, salve uma cópia (se possível) e feche o Excel pelo Gerenciador de Tarefas (Ctrl+Shift+Esc).
3. Reabra o Excel mantendo a tecla Ctrl pressionada para entrar no Modo de Segurança e teste o arquivo.
4. Em Fórmulas › Opções de Cálculo, escolha “Manual” enquanto edita planilhas muito pesadas.
5. Desative suplementos: Arquivo › Opções › Suplementos › Gerenciar “Suplementos COM” › Ir… e desmarque os que não usa.
6. Em Arquivo › Informações › Recuperar Pastas de Trabalho Não Salvas, procure versões automáticas caso o arquivo tenha fechado.
7. Se o problema ocorre só com um arquivo, anexe a planilha ao chamado (sem dados sensíveis) para análise.
Quando escalar: se acontecer só com um arquivo específico, abra um chamado anexando a planilha (sem dados sensíveis) e informando o tamanho dela.',
  array['excel', 'planilha', 'não respondendo', 'nao respondendo', 'travando', 'fórmulas', 'formulas', 'travou', 'planilha pesada']
where not exists (select 1 from public.artigos where titulo = 'Excel travando ou “Não respondendo”');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Caixa de e-mail cheia, não recebe mensagens', 'Microsoft 365',
  'Sintomas: o Outlook avisa que a caixa de correio está quase cheia ou cheia, e quem envia e-mail para você recebe mensagem de devolução.
Causa provável: a caixa atingiu o limite de armazenamento da conta, geralmente por anexos grandes acumulados ao longo do tempo.
1. Veja quanto espaço está usando: no Outlook, Arquivo › Informações › Configurações da Caixa de Correio mostra o tamanho atual.
2. Esvazie a pasta “Itens Excluídos” e a pasta “Lixo Eletrônico” — o que está nelas também conta no limite.
3. Use Arquivo › Ferramentas › Limpeza da Caixa de Correio e clique em “Localizar itens maiores que” 5000 KB para achar os e-mails mais pesados.
4. Salve na sua pasta do OneDrive os anexos que precisa guardar e depois apague as mensagens originais.
5. Confira a pasta “Itens Enviados”: ela costuma acumular muitos anexos e é esquecida na limpeza.
6. Depois de excluir, vá em Pasta › Recuperar Itens Excluídos e limpe essa área também, para liberar o espaço de vez.
7. Aguarde alguns minutos e peça para alguém enviar um e-mail de teste para confirmar que voltou a receber.
Quando escalar: se mesmo após a limpeza a caixa continuar cheia, ou se você precisa de mais espaço por necessidade do trabalho, abra um chamado com um print do aviso de cota e o tamanho atual da caixa.',
  array['caixa cheia', 'caixa de correio cheia', 'cota de email', 'limite de armazenamento', 'nao recebe email', 'não recebe e-mail', 'outlook cheio', 'mailbox full', 'espaco email']
where not exists (select 1 from public.artigos where titulo = 'Caixa de e-mail cheia, não recebe mensagens');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Assinatura de e-mail não aparece ou está desatualizada', 'Microsoft 365',
  'Sintomas: os e-mails saem sem assinatura, com dados antigos (cargo, telefone, logo) ou com a assinatura diferente entre o computador e o celular.
Causa provável: a assinatura não está definida como padrão para novas mensagens e respostas, ou foi criada só em um dos aplicativos do Outlook.
1. No Outlook, abra Arquivo › Opções › Email › Assinaturas e verifique se existe uma assinatura cadastrada.
2. Na mesma tela, em “Escolher assinatura padrão”, selecione a assinatura tanto em “Novas mensagens” quanto em “Respostas/encaminhamentos”.
3. Se os dados estiverem errados, edite o texto ali mesmo e clique em OK; a mudança vale para os próximos e-mails.
4. Lembre que o Outlook na web (outlook.office.com) e o do celular têm configuração própria: ajuste em Configurações › Email › Redigir e responder.
5. Se o logo não aparece para quem recebe, remova a imagem e insira de novo pelo botão de imagem do editor, em vez de colar de outro lugar.
6. Feche e abra o Outlook e envie um e-mail de teste para você mesmo para conferir o resultado.
Quando escalar: se a empresa usa assinatura padronizada aplicada pelo TI e ela não aparece ou está com seus dados incorretos, abra um chamado informando o dado certo (cargo, telefone, setor) e anexe um print do e-mail enviado.',
  array['assinatura', 'assinatura de email', 'assinatura e-mail', 'assinatura nao aparece', 'rodape email', 'cargo errado', 'telefone errado', 'outlook assinatura']
where not exists (select 1 from public.artigos where titulo = 'Assinatura de e-mail não aparece ou está desatualizada');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Não consigo compartilhar arquivo ou pasta no OneDrive/SharePoint', 'Microsoft 365',
  'Sintomas: o botão de compartilhar fica cinza, aparece erro ao gerar o link, ou a pessoa que recebeu o link diz que não tem acesso.
Causa provável: falta de permissão para compartilhar aquele item ou política da empresa que restringe compartilhamento com pessoas de fora.
1. Abra o arquivo pelo navegador (onedrive.com ou o site do SharePoint) e tente compartilhar por lá; às vezes o problema é só no Explorador de Arquivos.
2. Ao clicar em Compartilhar, abra as configurações do link e escolha “Pessoas que você escolher”, digitando o e-mail exato de quem vai receber.
3. Confirme se o destinatário está usando a mesma conta que você digitou — muita gente tenta abrir com o e-mail pessoal.
4. Em pastas do SharePoint de outro setor, você pode não ser dono do conteúdo: veja em “Gerenciar acesso” quem são os proprietários e peça a eles.
5. Se o destinatário for externo à empresa e a opção não aparecer, provavelmente a política bloqueia; não tente contornar enviando por outro serviço.
6. Peça para a pessoa abrir o link em uma janela anônima do navegador e entrar com a conta correta.
Quando escalar: se você precisa compartilhar com alguém de fora por necessidade do trabalho, ou se o erro persiste com colegas internos, abra um chamado com o endereço do arquivo, o e-mail de quem deve receber e um print da mensagem de erro.',
  array['compartilhar', 'compartilhamento', 'onedrive', 'sharepoint', 'link de compartilhamento', 'pessoa externa', 'sem permissao', 'nao consigo compartilhar', 'enviar link']
where not exists (select 1 from public.artigos where titulo = 'Não consigo compartilhar arquivo ou pasta no OneDrive/SharePoint');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Word ou Excel não abre o arquivo (erro ou arquivo corrompido)', 'Microsoft 365',
  'Sintomas: ao abrir o documento aparece mensagem de arquivo corrompido, formato inválido, ou o programa abre em branco.
Causa provável: o arquivo foi danificado durante a cópia, o download ou a sincronização, ou está bloqueado pelo Modo de Exibição Protegida.
1. Se aparecer a faixa amarela “Modo de Exibição Protegida”, e o arquivo veio de fonte confiável, clique em “Habilitar Edição”.
2. Tente abrir o arquivo pelo navegador, no Office na web; ele costuma abrir arquivos que o aplicativo do computador recusa.
3. No Word ou Excel, use Arquivo › Abrir › Procurar, selecione o arquivo, clique na seta ao lado de “Abrir” e escolha “Abrir e Reparar”.
4. Se o arquivo está no OneDrive ou SharePoint, clique com o botão direito › Histórico de versões e restaure uma versão anterior.
5. Peça a quem enviou que mande o arquivo de novo; anexos que chegam cortados não se recuperam.
6. Verifique se a extensão está correta (.docx, .xlsx) — arquivos renomeados à mão às vezes perdem o formato.
7. Teste abrir outro arquivo qualquer: se nenhum abre, o problema é no Office, e vale reiniciar o computador antes de seguir.
Quando escalar: se nenhum arquivo abre ou se um documento importante não se recupera de jeito nenhum, abra um chamado com o nome e local do arquivo, a mensagem de erro exata e um print.',
  array['arquivo corrompido', 'word nao abre', 'excel nao abre', 'erro ao abrir', 'arquivo danificado', 'modo de exibicao protegido', 'docx', 'xlsx', 'nao abre arquivo']
where not exists (select 1 from public.artigos where titulo = 'Word ou Excel não abre o arquivo (erro ou arquivo corrompido)');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Papel atolado na impressora', 'Impressora',
  'Sintomas: a impressora para no meio do trabalho e mostra aviso de atolamento, ou dá para ver o papel preso.
Causa provável: papel úmido, amassado, de gramatura errada ou bandeja cheia demais.
1. Cancele o trabalho em andamento e desligue a impressora antes de mexer em qualquer parte interna.
2. Abra as tampas indicadas no painel e puxe o papel devagar, com as duas mãos, no sentido em que ele corre — puxar de lado rasga a folha.
3. Cuidado com o fusor (parte que esquenta, normalmente com aviso): espere esfriar alguns minutos antes de encostar.
4. Confira se não sobrou nenhum pedaço rasgado dentro da impressora; um fragmento pequeno já causa novo atolamento.
5. Retire o papel da bandeja, folheie o bloco para soltar as folhas e recoloque sem passar da marca de limite.
6. Ajuste as guias da bandeja para encostarem no papel sem apertar.
7. Ligue a impressora e imprima uma página de teste.
Quando escalar: se o aviso de atolamento continua sem papel visível, se algo quebrou ou se o problema se repete várias vezes por dia, abra um chamado com o modelo, o patrimônio da impressora e o código de erro do painel.',
  array['papel atolado', 'atolamento', 'papel preso', 'impressora travada', 'paper jam', 'atolou', 'enroscou papel', 'impressora nao puxa papel']
where not exists (select 1 from public.artigos where titulo = 'Papel atolado na impressora');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Impressão borrada, com falhas ou manchas', 'Impressora',
  'Sintomas: as páginas saem claras, com faixas em branco, listras, borrões ou manchas repetidas.
Causa provável: toner ou tinta acabando, cartucho mal encaixado, cabeça de impressão suja ou papel inadequado.
1. Veja no painel ou no computador o nível de toner/tinta; se estiver baixo, a troca resolve.
2. Retire o cartucho de toner, balance de um lado para o outro algumas vezes e encaixe de novo até ouvir o clique.
3. Em impressoras jato de tinta, rode a limpeza da cabeça de impressão pelo menu Manutenção do painel ou do programa da impressora.
4. Imprima a página de teste ou de diagnóstico da própria impressora para saber se o defeito é da impressora ou do arquivo.
5. Use papel seco e próprio para o modelo; papel úmido ou muito fino borra.
6. Confira se a qualidade não está em modo “Rascunho” ou “Economia de toner” nas preferências de impressão.
Quando escalar: se a falha continua com toner novo ou depois da limpeza, ou se a mancha aparece sempre no mesmo lugar, abra um chamado com o modelo da impressora e uma foto da página com defeito.',
  array['impressao borrada', 'impressão falhada', 'manchas', 'riscos na folha', 'toner', 'cartucho', 'impressao clara', 'qualidade de impressao', 'listras']
where not exists (select 1 from public.artigos where titulo = 'Impressão borrada, com falhas ou manchas');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Scanner não digitaliza para o computador ou e-mail', 'Impressora',
  'Sintomas: a multifuncional lê o documento, mas o arquivo não chega no e-mail ou na pasta, ou o computador não encontra o scanner.
Causa provável: destino de digitalização desatualizado, e-mail digitado errado, ou a multifuncional perdeu a conexão com a rede.
1. Confira no painel se o endereço de e-mail ou o destino escolhido está correto — um caractere errado já impede a entrega.
2. Procure o arquivo na pasta “Lixo Eletrônico” e na quarentena; e-mails vindos de impressora às vezes são filtrados.
3. Teste digitalizar uma única página em PDF com resolução padrão; arquivos muito grandes podem ser recusados pelo e-mail.
4. Verifique se a impressora consegue imprimir pela rede: se nem imprime, o problema é de conexão (veja o artigo sobre impressora offline).
5. Ao digitalizar pelo computador, abra o aplicativo “Fax e Scanner do Windows” ou o programa do fabricante e confira se o scanner aparece na lista.
6. Reinicie a multifuncional e o computador e tente outra vez.
Quando escalar: se o problema atinge mais pessoas do setor ou se a mensagem de erro do painel se repete, abra um chamado com o modelo, o patrimônio, o destino que está tentando usar e uma foto da mensagem no painel.',
  array['scanner', 'digitalizar', 'escanear', 'scan to email', 'digitalizar para email', 'pasta de digitalizacao', 'multifuncional', 'nao digitaliza', 'scan']
where not exists (select 1 from public.artigos where titulo = 'Scanner não digitaliza para o computador ou e-mail');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Computador sem internet no cabo de rede', 'Rede',
  'Sintomas: o ícone de rede mostra um X ou um globo, aparece “Rede não identificada” ou “Cabo de rede desconectado”.
Causa provável: cabo solto ou danificado, ponto de rede desativado ou o computador não recebeu endereço IP.
1. Veja se colegas próximos também estão sem internet; se estiverem, o problema é da rede e não do seu computador.
2. Confira o cabo nas duas pontas (computador e tomada da parede ou dock) e tire e recoloque até ouvir o clique.
3. Observe as luzes da porta de rede do computador: apagadas indicam cabo ou ponto sem sinal.
4. Teste outro cabo ou outro ponto de rede da mesa, se houver.
5. Se usa dock ou adaptador USB de rede, conecte o cabo direto no notebook ou reconecte o dock.
6. Abra o Prompt de Comando e execute ipconfig /release e depois ipconfig /renew para pedir um novo endereço.
7. Reinicie o computador e teste abrindo um site.
Quando escalar: se as luzes da porta continuam apagadas com outro cabo, ou se o problema atinge mais pessoas, abra um chamado com a identificação do ponto de rede (etiqueta na tomada), o patrimônio do computador e o resultado do ipconfig.',
  array['sem internet', 'cabo de rede', 'rede cabeada', 'ethernet', 'cabo desconectado', 'rede nao identificada', 'sem conexao', 'ponto de rede', 'rj45']
where not exists (select 1 from public.artigos where titulo = 'Computador sem internet no cabo de rede');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Alguns sites não abrem (erro de DNS)', 'Rede',
  'Sintomas: a internet funciona para alguns sites, mas outros mostram erros como “DNS_PROBE_FINISHED_NXDOMAIN” ou “Não foi possível encontrar o servidor”.
Causa provável: cache de DNS desatualizado no computador, endereço digitado errado ou instabilidade no servidor de DNS da rede.
1. Confira se o endereço do site está escrito corretamente e tente abrir pela pesquisa do navegador.
2. Teste o mesmo site em outro navegador e no celular (fora do Wi-Fi da empresa) para saber se o site está fora do ar.
3. Abra o Prompt de Comando e execute ipconfig /flushdns para limpar o cache de nomes.
4. Limpe o cache do navegador ou tente em uma janela anônima.
5. Se estiver na VPN, desconecte e conecte de novo; às vezes o DNS fica preso na conexão anterior.
6. Reinicie o computador e teste novamente.
Quando escalar: se o erro continua para sites de trabalho ou para vários colegas ao mesmo tempo, abra um chamado listando os endereços que não abrem, a mensagem de erro exata, o horário e se você estava na VPN ou no escritório.',
  array['dns', 'site nao abre', 'site não abre', 'dns_probe_finished', 'nao foi possivel encontrar o servidor', 'erro de dns', 'pagina nao carrega', 'navegador', 'flushdns']
where not exists (select 1 from public.artigos where titulo = 'Alguns sites não abrem (erro de DNS)');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Pasta compartilhada da rede não abre', 'Rede',
  'Sintomas: a unidade de rede aparece com X vermelho, pede usuário e senha, ou dá erro de caminho não encontrado.
Causa provável: o computador está fora da rede da empresa ou da VPN, a senha mudou recentemente, ou o mapeamento ficou desatualizado.
1. Se estiver em home office, conecte a VPN antes de abrir a pasta.
2. Clique duas vezes na unidade com X: muitas vezes ela só reconecta ao ser acessada.
3. Se trocou a senha da rede há pouco tempo, bloqueie a tela (Win+L) e entre de novo com a senha nova.
4. Tente abrir pelo caminho completo: pressione Win+R e digite o endereço da pasta (por exemplo \\servidor\setor) informado pelo TI.
5. Peça a um colega do mesmo setor para testar; se ele também não acessa, o problema é no servidor.
6. Reinicie o computador para refazer os mapeamentos automáticos.
Quando escalar: se o erro é de “acesso negado” veja o artigo sobre permissões; para outros erros, abra um chamado com o caminho da pasta, a mensagem exata, se estava na VPN e o horário.',
  array['pasta compartilhada', 'pasta de rede', 'unidade de rede', 'mapeamento', 'servidor de arquivos', 'caminho de rede', 'nao abre pasta', 'drive de rede', 'unidade mapeada']
where not exists (select 1 from public.artigos where titulo = 'Pasta compartilhada da rede não abre');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Tela azul do Windows (erro e reinicialização)', 'Windows',
  'Sintomas: o computador mostra uma tela azul com a mensagem “Seu PC encontrou um problema” e reinicia sozinho.
Causa provável: driver com defeito, atualização instalada pela metade, dispositivo conectado com problema ou falha de hardware.
1. Antes de reiniciar, tire uma foto da tela com o celular, principalmente do “Código de parada” (stop code).
2. Desconecte dispositivos que não são essenciais (pen drive, HD externo, dock, impressora USB) e veja se o erro volta.
3. Lembre se algo foi instalado ou atualizado pouco antes do primeiro erro — essa informação ajuda muito o técnico.
4. Abra Configurações › Windows Update e instale as atualizações pendentes, inclusive as de drivers em “Opções avançadas › Atualizações opcionais”.
5. Salve seu trabalho com frequência enquanto o problema não é resolvido e mantenha os arquivos no OneDrive.
6. Abra o Prompt de Comando como administrador e execute sfc /scannow para verificar arquivos do sistema (pode levar alguns minutos).
Quando escalar: se a tela azul se repetir mais de uma vez ou o computador não conseguir mais iniciar, abra um chamado com a foto do código de parada, o patrimônio, a frequência e o que estava fazendo na hora.',
  array['tela azul', 'bsod', 'blue screen', 'reiniciou sozinho', 'erro critico', 'stop code', 'seu pc encontrou um problema', 'travou e reiniciou', 'tela azul da morte']
where not exists (select 1 from public.artigos where titulo = 'Tela azul do Windows (erro e reinicialização)');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Atualização do Windows travada ou com erro', 'Windows',
  'Sintomas: a atualização fica parada na mesma porcentagem por muito tempo, falha com um código de erro ou pede para reiniciar repetidamente.
Causa provável: falta de espaço em disco, download corrompido ou atualização que depende de outra ainda pendente.
1. Se a tela mostra “Trabalhando em atualizações”, não desligue: espere pelo menos 1 hora com o notebook na tomada.
2. Confira o espaço livre em Configurações › Sistema › Armazenamento; o Windows precisa de alguns GB livres para atualizar (veja o artigo sobre disco cheio).
3. Reinicie o computador pelo menu Iniciar › Ligar/Desligar › Reiniciar e tente a atualização de novo.
4. Rode o solucionador: Configurações › Sistema › Solução de problemas › Outras soluções de problemas › Windows Update › Executar.
5. Em Windows Update, anote o código de erro exibido (algo como 0x800f0922) ao lado da atualização que falhou.
6. Mantenha o computador ligado e conectado à rede da empresa ou à VPN por algumas horas; algumas atualizações vêm do servidor interno.
Quando escalar: se a mesma atualização falhar duas vezes, ou se o computador ficar preso em reinicialização, abra um chamado com o código de erro, o nome da atualização (KB…) e um print da tela do Windows Update.',
  array['windows update', 'atualizacao travada', 'atualização com erro', 'update parado', 'nao atualiza', 'erro 0x8', 'preparando o windows', 'atualizacao pendente', 'reiniciar para atualizar']
where not exists (select 1 from public.artigos where titulo = 'Atualização do Windows travada ou com erro');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Computador sem som', 'Windows',
  'Sintomas: nenhum som sai pelos alto-falantes ou fones, mesmo com o volume aparentemente alto.
Causa provável: dispositivo de saída errado selecionado, volume mudo em algum lugar ou fone mal conectado.
1. Clique no ícone de volume na barra de tarefas, confira que não está mudo e suba o volume.
2. No mesmo menu, clique na seta ao lado do volume e escolha o dispositivo certo (fone, caixa de som ou monitor).
3. Verifique o botão de volume físico do fone ou da caixa de som e se ela está ligada na tomada.
4. Desconecte e conecte o fone de novo; se for USB, troque de porta. Se for Bluetooth, confira se está pareado com este computador.
5. Abra Configurações › Sistema › Som › Mixer de volume e veja se o programa específico não está com o volume zerado.
6. Rode o solucionador: clique com o botão direito no ícone de volume › “Solucionar problemas de som”.
7. Reinicie o computador e teste com um vídeo qualquer.
Quando escalar: se nenhum dispositivo de áudio aparece na lista ou o som não volta nem com outro fone, abra um chamado com o patrimônio do computador, o modelo do fone e um print da tela de configurações de som.',
  array['sem som', 'sem audio', 'sem áudio', 'caixa de som', 'alto-falante', 'fone de ouvido', 'volume', 'audio nao funciona', 'nao sai som']
where not exists (select 1 from public.artigos where titulo = 'Computador sem som');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Disco cheio: liberar espaço no Windows', 'Windows',
  'Sintomas: o Windows avisa que há pouco espaço, o disco C aparece em vermelho e programas ficam lentos ou não salvam arquivos.
Causa provável: acúmulo de downloads, arquivos temporários, lixeira cheia ou arquivos grandes guardados só no computador.
1. Esvazie a Lixeira: clique com o botão direito no ícone dela na área de trabalho › Esvaziar Lixeira.
2. Abra a pasta Downloads, ordene por tamanho e apague instaladores e arquivos que não precisa mais.
3. Vá em Configurações › Sistema › Armazenamento › Arquivos temporários, marque os itens sugeridos e clique em Remover arquivos.
4. Ative o “Sensor de Armazenamento” na mesma tela para o Windows limpar temporários automaticamente.
5. No OneDrive, clique com o botão direito nas pastas grandes e escolha “Liberar espaço”: os arquivos continuam na nuvem, mas deixam de ocupar o disco.
6. Em Armazenamento › Aplicativos instalados, veja se há programas que você não usa; peça ao TI para remover os que exigem permissão de administrador.
Quando escalar: se mesmo após a limpeza o disco continuar acima de 90%, ou se você não sabe o que está ocupando espaço, abra um chamado com um print da tela de Armazenamento e o patrimônio do computador.',
  array['disco cheio', 'pouco espaco', 'pouco espaço em disco', 'liberar espaco', 'disco c cheio', 'armazenamento cheio', 'limpeza de disco', 'hd cheio', 'ssd cheio']
where not exists (select 1 from public.artigos where titulo = 'Disco cheio: liberar espaço no Windows');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Notebook não liga', 'Hardware',
  'Sintomas: ao apertar o botão de ligar, nada acontece — sem luz, sem barulho de ventoinha e sem imagem.
Causa provável: bateria totalmente descarregada, carregador com problema ou o notebook travado em estado de suspensão.
1. Ligue o carregador na tomada e no notebook, espere 10 a 15 minutos e tente ligar de novo.
2. Confira se a luz do carregador ou da entrada de energia acende; teste outra tomada, sem filtro de linha ou extensão.
3. Desconecte todos os periféricos (dock, monitor, pen drive, mouse) e tente ligar só com o carregador.
4. Segure o botão de ligar por 15 a 20 segundos para forçar o desligamento completo, solte e aperte de novo normalmente.
5. Se o notebook parece ligar (luz acesa) mas a tela fica preta, conecte um monitor externo para ver se há imagem.
6. Se tiver acesso a outro carregador do mesmo modelo, teste com ele.
Quando escalar: se nenhuma luz acende mesmo com outro carregador, ou se houve queda, líquido derramado ou cheiro de queimado, abra um chamado com o modelo, o patrimônio e o que aconteceu antes do problema. Não tente abrir o equipamento.',
  array['notebook nao liga', 'notebook não liga', 'nao liga', 'nao acende', 'sem energia', 'botao power', 'laptop nao liga', 'tela preta', 'morto']
where not exists (select 1 from public.artigos where titulo = 'Notebook não liga');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Bateria do notebook não carrega', 'Hardware',
  'Sintomas: o ícone de bateria mostra “Conectado, não carregando”, a porcentagem não sobe ou a bateria dura muito pouco.
Causa provável: carregador mal encaixado ou de potência insuficiente, recurso de proteção da bateria ativado ou bateria desgastada.
1. Verifique se o cabo está bem encaixado no notebook, na fonte e na tomada; tente outra tomada.
2. Use o carregador original do notebook — carregadores de celular ou de outro modelo podem não ter potência suficiente.
3. Se carrega pelo USB-C, teste outra porta USB-C do notebook; nem todas aceitam carga.
4. Alguns notebooks limitam a carga em 80% para preservar a bateria: abra o programa do fabricante e veja se esse modo está ativo.
5. Desligue o notebook, deixe carregando por 30 minutos desligado e veja se a porcentagem sobe.
6. Instale as atualizações do Windows e do fabricante, que às vezes trazem correções de firmware de bateria.
Quando escalar: se a bateria estiver estufada, esquentando muito ou o notebook não carregar nem desligado, pare de usar o carregador e abra um chamado com o modelo, o patrimônio e uma foto do aviso de bateria.',
  array['bateria nao carrega', 'bateria não carrega', 'conectado nao carregando', 'carregador', 'bateria', 'notebook descarrega', 'bateria viciada', 'fonte notebook', 'carregamento']
where not exists (select 1 from public.artigos where titulo = 'Bateria do notebook não carrega');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Pen drive ou dispositivo USB não é reconhecido', 'Hardware',
  'Sintomas: ao conectar o pen drive ou outro dispositivo USB, nada aparece, ou surge o aviso “Dispositivo USB não reconhecido”.
Causa provável: porta com mau contato, dispositivo com defeito ou bloqueio de dispositivos de armazenamento por política da empresa.
1. Tire o dispositivo e conecte em outra porta, de preferência direto no computador, sem hub ou extensor.
2. Teste o mesmo dispositivo em outro computador para saber se o defeito é nele.
3. Abra o Explorador de Arquivos e veja em “Este Computador” se o pen drive aparece com outra letra.
4. Em HD externo, use o cabo original e, se ele tiver fonte própria, confira se está ligada.
5. Reinicie o computador com o dispositivo desconectado e conecte de novo depois que o Windows carregar.
6. Se aparecer aviso de que dispositivos de armazenamento estão bloqueados, é política de segurança da empresa — não tente contornar.
Quando escalar: se precisa usar um dispositivo USB por necessidade de trabalho e ele está bloqueado, ou se nenhuma porta reconhece nada, abra um chamado com o tipo de dispositivo, a mensagem exibida e o patrimônio do computador.',
  array['pen drive', 'pendrive', 'usb', 'dispositivo nao reconhecido', 'hd externo', 'porta usb', 'nao aparece', 'usb não reconhecido', 'dispositivo usb']
where not exists (select 1 from public.artigos where titulo = 'Pen drive ou dispositivo USB não é reconhecido');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Acesso negado a pasta ou sistema da empresa', 'Active Directory',
  'Sintomas: ao abrir uma pasta, sistema ou site interno aparece “Acesso negado”, “Você não tem permissão” ou erro 403.
Causa provável: seu usuário não faz parte do grupo que libera aquele recurso, ou a permissão foi dada há pouco e ainda não foi aplicada.
1. Confirme que está logado com o seu usuário da empresa e não com uma conta pessoal ou de outra pessoa.
2. Se a permissão foi liberada recentemente, bloqueie a tela (Win+L) e entre de novo, ou reinicie o computador — o acesso novo só vale após novo login.
3. Pergunte a um colega do mesmo setor se ele consegue acessar; isso ajuda a saber se é algo só seu.
4. Verifique se o endereço está correto; atalhos antigos podem apontar para pastas que mudaram de lugar.
5. Identifique o responsável pelo conteúdo (gestor ou dono da pasta), pois normalmente é ele quem autoriza o acesso.
Quando escalar: abra um chamado com o caminho da pasta ou nome do sistema, o print da mensagem e a aprovação do seu gestor ou do dono do recurso. Sem aprovação, o TI não pode liberar o acesso.',
  array['acesso negado', 'sem permissao', 'sem permissão', 'permissao de pasta', 'nao tenho acesso', 'liberar acesso', 'grupo de acesso', 'access denied', 'nao autorizado']
where not exists (select 1 from public.artigos where titulo = 'Acesso negado a pasta ou sistema da empresa');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Trocou de celular e perdeu o autenticador (MFA)', 'Active Directory',
  'Sintomas: depois de trocar, formatar ou perder o celular, o login pede aprovação no aplicativo autenticador que não existe mais.
Causa provável: o MFA ficou vinculado ao aparelho antigo e não foi transferido para o novo.
1. Se ainda tem o celular antigo funcionando, não apague nada: use-o para entrar e cadastrar o novo aparelho antes.
2. Com acesso, entre em mysignins.microsoft.com/security-info, clique em “Adicionar método de entrada” e configure o Authenticator no celular novo.
3. Veja se você cadastrou outro método antes, como SMS ou ligação; na tela de login, clique em “Entrar de outra maneira”.
4. Depois que o novo aparelho funcionar, remova o celular antigo da lista de métodos.
5. Se perdeu o celular sem ter outro método, não tente criar conta nova nem usar o login de colega: só o TI pode redefinir o MFA.
6. Nunca passe códigos de verificação para ninguém por telefone ou mensagem, nem para quem diz ser do suporte.
Quando escalar: sem nenhum método funcionando, abra um chamado (ou ligue para o suporte de outro aparelho) informando seu nome, departamento e quando trocou de celular. O técnico vai confirmar sua identidade antes de redefinir o MFA.',
  array['mfa', 'autenticador', 'authenticator', 'celular novo', 'troquei de celular', 'dois fatores', '2fa', 'codigo de verificacao', 'perdi o celular', 'autenticacao multifator']
where not exists (select 1 from public.artigos where titulo = 'Trocou de celular e perdeu o autenticador (MFA)');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Recebi um e-mail suspeito (phishing)', 'Segurança',
  'Sintomas: chegou um e-mail com tom de urgência, pedindo senha, pagamento, atualização de cadastro ou para clicar em link ou abrir anexo inesperado.
Causa provável: tentativa de golpe para roubar credenciais ou instalar programa malicioso, muitas vezes imitando bancos, fornecedores ou a própria empresa.
1. Não clique em links, não abra anexos e não responda a mensagem.
2. Passe o mouse sobre o link, sem clicar, e veja o endereço real que aparece; domínios estranhos ou parecidos com o original são sinal de golpe.
3. Confira o endereço completo do remetente, não só o nome exibido.
4. Se a mensagem parece vir de alguém conhecido, confirme com a pessoa por outro canal (telefone, Teams), nunca respondendo o próprio e-mail.
5. Use o botão “Relatar” ou “Reportar phishing” do Outlook para enviar a mensagem à equipe de segurança.
6. Depois de reportar, apague a mensagem da caixa de entrada.
Quando escalar: se você clicou no link, abriu o anexo ou digitou alguma senha, siga o artigo “Cliquei em link suspeito” e abra um chamado imediatamente, informando o horário e o remetente do e-mail.',
  array['phishing', 'email suspeito', 'e-mail suspeito', 'golpe', 'fraude', 'link estranho', 'pedindo senha', 'reportar email', 'spam perigoso']
where not exists (select 1 from public.artigos where titulo = 'Recebi um e-mail suspeito (phishing)');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Antivírus alertou sobre ameaça ou arquivo bloqueado', 'Segurança',
  'Sintomas: aparece um aviso do antivírus dizendo que encontrou uma ameaça, colocou um arquivo em quarentena ou bloqueou um download.
Causa provável: o antivírus identificou um arquivo ou site perigoso, ou, mais raramente, marcou como suspeito um arquivo legítimo.
1. Não feche o aviso sem ler: tire um print mostrando o nome da ameaça e o arquivo afetado.
2. Deixe o antivírus agir normalmente — não restaure o arquivo da quarentena nem tente desativar a proteção.
3. Lembre de onde veio o arquivo (e-mail, site, pen drive) e o que você fazia no momento do alerta.
4. Se o arquivo veio de pen drive ou HD externo, retire o dispositivo e não o use em outro computador até o TI avaliar.
5. Abra Segurança do Windows › Proteção contra vírus e ameaças › Histórico de proteção para ver os detalhes do alerta.
6. Se o arquivo era de trabalho e você tem certeza da origem, peça ao remetente uma nova cópia por canal oficial e aguarde a análise do TI.
Quando escalar: sempre que o alerta se repetir, o computador ficar estranho (lento, janelas abrindo sozinhas) ou você precisar de um arquivo que foi bloqueado, abra um chamado com o print do alerta, a origem do arquivo e o horário.',
  array['antivirus', 'antivírus', 'ameaca detectada', 'ameaça', 'virus', 'arquivo bloqueado', 'quarentena', 'defender', 'malware', 'alerta de seguranca']
where not exists (select 1 from public.artigos where titulo = 'Antivírus alertou sobre ameaça ou arquivo bloqueado');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Cliquei em link suspeito ou baixei anexo estranho', 'Segurança',
  'Sintomas: você clicou em um link, abriu um anexo ou digitou sua senha em uma página e depois percebeu que podia ser golpe.
Causa provável: e-mail ou mensagem de phishing feita para roubar credenciais ou instalar programa malicioso.
1. Mantenha a calma e aja rápido: quanto antes o TI souber, menor o estrago.
2. Desconecte o computador da rede — tire o cabo e desligue o Wi-Fi —, mas não desligue o computador.
3. Se digitou sua senha na página, troque-a a partir de outro dispositivo confiável (celular nos dados móveis, por exemplo), seguindo a orientação do suporte.
4. Não apague o e-mail nem o arquivo baixado: eles ajudam a equipe a entender o que aconteceu.
5. Anote o horário, o remetente e o que você fez (clicou, baixou, abriu, digitou senha).
6. Avise o suporte por telefone ou pelo celular, já que o computador estará fora da rede.
Quando escalar: sempre. Esse caso é incidente de segurança e deve ser comunicado na hora, com o horário, o remetente, o link ou nome do arquivo e se alguma senha foi digitada. Não tenha receio de avisar: reportar rápido é o que protege a empresa.',
  array['cliquei no link', 'link suspeito', 'anexo suspeito', 'baixei arquivo', 'golpe', 'phishing', 'digitei minha senha', 'virus', 'incidente de seguranca']
where not exists (select 1 from public.artigos where titulo = 'Cliquei em link suspeito ou baixei anexo estranho');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Ramal sem tom ou mudo', 'Telefonia',
  'Sintomas: ao tirar o fone do gancho não há tom de discagem, o visor está apagado ou mostra mensagem de erro.
Causa provável: cabo de rede ou de energia solto, porta de rede sem sinal ou o aparelho perdeu o registro na central.
1. Veja se o visor do telefone está aceso; se estiver apagado, o aparelho está sem energia.
2. Confira o cabo de rede do telefone e, se houver, a fonte de energia; tire e recoloque até ouvir o clique.
3. Verifique o cabo espiral do fone, que se solta com facilidade nas duas pontas.
4. Teste o viva-voz: se ele funciona e o fone não, o problema está no fone ou no cabo espiral.
5. Se o computador está ligado ao telefone (cabo passando pelo aparelho), confira se o computador tem internet; se não tiver, o ponto de rede pode estar com problema.
6. Reinicie o telefone tirando o cabo de rede ou de energia por 10 segundos e espere ele carregar por completo.
Quando escalar: se o visor mostra erro de registro ou o aparelho não volta após reiniciar, abra um chamado com o número do ramal, o modelo do aparelho, a mensagem do visor e a localização da mesa.',
  array['ramal', 'telefone mudo', 'sem tom', 'telefone sem linha', 'aparelho ip', 'telefone fixo', 'ramal nao funciona', 'sem sinal de discagem', 'telefone ip']
where not exists (select 1 from public.artigos where titulo = 'Ramal sem tom ou mudo');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Softphone não registra ou não faz ligação', 'Telefonia',
  'Sintomas: o softphone mostra status “Não registrado”, “Offline” ou fica vermelho, e as ligações não saem nem chegam.
Causa provável: falta de conexão com a central (VPN desligada, rede instável) ou configuração da conta alterada.
1. Confira se a internet está funcionando e, em home office, se a VPN está conectada, quando o softphone depende dela.
2. Feche o softphone por completo, inclusive pelo ícone perto do relógio, e abra novamente.
3. Verifique se o fone ou headset está selecionado nas configurações de áudio do aplicativo.
4. Se a senha da rede foi trocada há pouco e o softphone usa o mesmo login, saia e entre de novo no aplicativo.
5. Teste em outra rede (por exemplo, o roteador do celular); algumas redes domésticas bloqueiam esse tipo de tráfego.
6. Reinicie o computador e confira o status antes de ligar.
Quando escalar: se o status continuar como não registrado, abra um chamado com o número do ramal, um print da tela de status ou erro, o horário e se você estava no escritório ou em casa. Nunca envie a senha da conta no chamado.',
  array['softphone', 'ramal no computador', 'nao registra', 'sem registro', 'telefone no pc', 'ligacao nao completa', 'voip', 'sip', 'app de telefonia']
where not exists (select 1 from public.artigos where titulo = 'Softphone não registra ou não faz ligação');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Ligação caindo ou com eco/ruído', 'Telefonia',
  'Sintomas: a ligação cai no meio, a voz chega picotada ou robótica, ou um dos lados escuta eco ou chiado.
Causa provável: rede instável ou sobrecarregada, headset com problema ou volume do alto-falante alto demais gerando eco.
1. Anote se o problema acontece em todas as ligações ou só com um número específico; isso muda totalmente a investigação.
2. Se usa viva-voz e o outro lado escuta eco, abaixe o volume ou use fone de ouvido.
3. Teste outro headset ou troque a porta USB do fone atual.
4. No softphone, prefira cabo de rede ao Wi-Fi; se precisar usar Wi-Fi, fique perto do ponto de acesso.
5. Durante as ligações, pause downloads grandes, sincronizações e vídeos que consomem a rede.
6. Feche o aplicativo de telefonia, abra de novo e faça uma ligação de teste para outro ramal.
Quando escalar: se o problema persistir, abra um chamado com o número do ramal, os horários e números das ligações com falha, se acontece no telefone de mesa ou no softphone e se outros colegas notam o mesmo.',
  array['ligacao caindo', 'ligação cai', 'eco', 'ruido', 'chiado', 'voz picotando', 'audio cortando', 'chamada ruim', 'qualidade da ligacao']
where not exists (select 1 from public.artigos where titulo = 'Ligação caindo ou com eco/ruído');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Sistema/ERP lento ou travando', 'Sistemas',
  'Sintomas: o ERP demora muito para abrir telas, salvar ou pesquisar, ou fica com a mensagem “Não respondendo”.
Causa provável: lentidão geral no servidor, rede instável, consulta muito pesada ou o computador sobrecarregado.
1. Pergunte aos colegas se o sistema está lento para eles também; se estiver para todos, provavelmente é no servidor.
2. Espere alguns minutos antes de clicar de novo: cliques repetidos enquanto processa podem duplicar lançamentos.
3. Em pesquisas e relatórios, use filtros menores (período curto, cliente específico) em vez de buscar tudo.
4. Feche outros programas pesados e abas do navegador que não estão em uso.
5. Se estiver em home office, confira a qualidade da conexão e da VPN.
6. Saia do sistema da forma correta, feche e entre novamente; se travou de vez, reinicie o computador.
Quando escalar: se a lentidão persistir ou afetar várias pessoas, abra um chamado com o nome da tela ou rotina, o horário em que começou, se colegas também foram afetados e um print de qualquer mensagem exibida.',
  array['erp', 'sistema lento', 'sistema travando', 'sistema nao responde', 'tela congelada', 'demora para carregar', 'lentidao no sistema', 'sistema caiu', 'travou']
where not exists (select 1 from public.artigos where titulo = 'Sistema/ERP lento ou travando');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Erro ao lançar pedido ou emitir documento no ERP', 'Sistemas',
  'Sintomas: ao salvar um pedido, faturar ou emitir um documento aparece mensagem de erro, rejeição ou campo obrigatório não preenchido.
Causa provável: dado de cadastro incompleto ou incorreto (cliente, produto, tributação), falta de permissão para a operação ou instabilidade na comunicação com serviço externo.
1. Leia a mensagem com calma: muitas indicam exatamente o campo ou cadastro com problema.
2. Confira o cadastro do cliente ou fornecedor (CNPJ/CPF, endereço, inscrição estadual) e do produto envolvido.
3. Verifique se datas, quantidades e valores estão dentro do esperado, sem campos em branco.
4. Antes de tentar de novo, pesquise se o pedido ou documento não foi gerado mesmo com o erro, para evitar duplicidade.
5. Se o erro fala em permissão ou acesso, a operação pode não estar liberada para o seu perfil; fale com seu gestor.
6. Em erro de comunicação com a SEFAZ ou outro serviço externo, aguarde alguns minutos e tente novamente.
Quando escalar: se o erro continuar depois de conferir os cadastros, abra um chamado com o número do pedido ou documento, o print da mensagem completa, o horário e os passos que fez até o erro aparecer.',
  array['erro no erp', 'erro ao lancar', 'pedido nao salva', 'nota fiscal', 'emitir nota', 'erro de validacao', 'documento rejeitado', 'faturamento', 'erro ao emitir']
where not exists (select 1 from public.artigos where titulo = 'Erro ao lançar pedido ou emitir documento no ERP');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Relatório não gera ou sai em branco', 'Sistemas',
  'Sintomas: o relatório fica carregando sem terminar, dá erro, ou abre sem nenhuma informação.
Causa provável: filtros que não retornam dados, período grande demais, bloqueador de pop-up impedindo a abertura ou falta de permissão para aqueles dados.
1. Revise os filtros: datas, empresa, filial e status precisam corresponder a registros que realmente existem.
2. Teste com um período menor, como uma semana, para ver se o relatório traz alguma informação.
3. Se o relatório abre em nova janela ou baixa um PDF, verifique se o navegador bloqueou o pop-up (ícone na barra de endereço) e permita para o site do sistema.
4. Confira a pasta Downloads: às vezes o arquivo foi gerado e só não abriu sozinho.
5. Tente exportar em outro formato (Excel em vez de PDF, por exemplo).
6. Compare com um colega: se para ele o mesmo filtro traz dados, pode ser diferença de permissão do seu usuário.
Quando escalar: se o relatório continuar em branco com filtros que deveriam trazer dados, abra um chamado com o nome do relatório, os filtros usados, o horário e um print da tela.',
  array['relatorio', 'relatório', 'relatorio em branco', 'relatorio nao gera', 'sem dados', 'exportar relatorio', 'pdf em branco', 'filtro de relatorio', 'impressao de relatorio']
where not exists (select 1 from public.artigos where titulo = 'Relatório não gera ou sai em branco');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Recuperar arquivo excluído ou sobrescrito', 'Backup',
  'Sintomas: um arquivo sumiu, foi apagado sem querer ou foi salvo por cima com conteúdo errado.
Causa provável: exclusão acidental, arquivo movido para outra pasta ou alteração salva sobre a versão correta.
1. Procure o arquivo na Lixeira do computador e, se encontrar, clique com o botão direito › Restaurar.
2. Use a busca do Explorador de Arquivos pelo nome; arquivos arrastados sem querer costumam estar em uma pasta vizinha.
3. Se estava no OneDrive ou SharePoint, abra a lixeira pelo site (onedrive.com › Lixeira, ou a Lixeira do site do SharePoint).
4. Para arquivo sobrescrito na nuvem, clique com o botão direito › Histórico de versões e restaure a versão anterior.
5. Em pastas da rede, clique com o botão direito na pasta › Propriedades › Versões Anteriores, quando disponível, e copie a versão desejada para outro lugar antes de substituir.
6. Não fique salvando novas versões por cima até resolver; isso pode dificultar a recuperação.
Quando escalar: se não encontrou o arquivo por esses caminhos, abra um chamado o quanto antes com o nome do arquivo, o caminho onde estava, a data e hora aproximadas da última versão boa e o que aconteceu. Quanto mais rápido, maior a chance de recuperar pelo backup.',
  array['recuperar arquivo', 'arquivo excluido', 'apaguei arquivo', 'arquivo sobrescrito', 'versao anterior', 'restaurar arquivo', 'lixeira', 'backup', 'perdi arquivo']
where not exists (select 1 from public.artigos where titulo = 'Recuperar arquivo excluído ou sobrescrito');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Backup falhou ou não rodou', 'Backup',
  'Sintomas: o programa de backup mostra falha, avisa que a última cópia é antiga, ou chegou e-mail de alerta de backup não concluído.
Causa provável: computador desligado ou fora da rede no horário agendado, destino sem espaço, ou arquivos em uso durante a cópia.
1. Confira a data e a hora da última cópia bem-sucedida na tela do programa de backup.
2. Verifique se o computador estava ligado e conectado à rede (ou à VPN) no horário agendado; o backup não roda com ele desligado ou em suspensão.
3. Se o destino é um HD externo, confira se está conectado e com espaço livre.
4. Feche arquivos grandes abertos, como planilhas e bancos de dados locais, que podem impedir a cópia.
5. Se o programa permitir, clique em “Executar agora” e acompanhe até o fim.
6. Anote o código ou mensagem de erro que aparecer no histórico do backup.
Quando escalar: se a falha se repetir por mais de um dia ou se você recebeu alerta de backup de servidor, abra um chamado com o print do erro, a data da última cópia boa e o nome do computador ou servidor afetado.',
  array['backup falhou', 'backup nao rodou', 'erro de backup', 'copia de seguranca', 'cópia de segurança', 'falha no backup', 'backup atrasado', 'rotina de backup', 'job de backup']
where not exists (select 1 from public.artigos where titulo = 'Backup falhou ou não rodou');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Câmera não funciona em reunião', 'Hardware',
  'Sintomas: na reunião a câmera aparece preta, com aviso de “câmera não encontrada”, ou o botão de vídeo fica desativado.
Causa provável: outro programa está usando a câmera, a permissão de privacidade está bloqueada ou a tampa ou tecla física da câmera está fechada.
1. Verifique se a câmera do notebook não tem tampa deslizante fechada ou tecla de desligar câmera (muitos modelos têm um ícone de câmera nas teclas F).
2. Feche outros programas que podem estar usando a câmera, como outra plataforma de reunião ou o aplicativo Câmera.
3. Na reunião, abra as configurações de dispositivo e escolha a câmera certa, principalmente se há webcam externa e câmera integrada.
4. Em Configurações do Windows › Privacidade e segurança › Câmera, permita o acesso para aplicativos e para o programa de reunião.
5. Abra o aplicativo Câmera do Windows para testar: se ali também não funciona, o problema não é na reunião.
6. Com webcam USB, troque de porta ou reconecte; depois feche e abra o programa de reunião.
7. Reinicie o computador e teste antes da próxima reunião.
Quando escalar: se a câmera não aparece nem no aplicativo Câmera do Windows, abra um chamado com o modelo do notebook ou da webcam, a mensagem de erro e um print das configurações de dispositivo.',
  array['camera', 'câmera', 'webcam', 'camera nao funciona', 'video reuniao', 'teams camera', 'tela preta camera', 'sem video', 'camera bloqueada']
where not exists (select 1 from public.artigos where titulo = 'Câmera não funciona em reunião');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Programa não abre ou fecha sozinho', 'Windows',
  'Sintomas: ao clicar no ícone o programa não abre, abre e fecha em seguida, ou fecha sozinho durante o uso.
Causa provável: processo anterior ainda preso na memória, atualização incompleta, arquivo de configuração corrompido ou incompatibilidade após atualização do Windows.
1. Abra o Gerenciador de Tarefas (Ctrl+Shift+Esc), procure o programa na lista, clique em “Finalizar tarefa” e tente abrir de novo.
2. Reinicie o computador; muitos casos se resolvem só com isso.
3. Veja se o problema começou após alguma atualização do Windows ou do próprio programa e anote a data.
4. Verifique se o programa tem atualização disponível no menu Ajuda ou na Central de Software da empresa.
5. Para programas da loja ou do Office, use Configurações › Aplicativos › Aplicativos instalados › três pontos › Opções avançadas › Reparar.
6. Teste abrir um arquivo diferente no programa para saber se o problema é do arquivo ou do aplicativo.
Quando escalar: se o programa continuar sem abrir, ou se for preciso reinstalar algo que exige administrador, abra um chamado com o nome e versão do programa, a mensagem de erro (print) e quando o problema começou.',
  array['programa nao abre', 'programa fecha sozinho', 'aplicativo fecha', 'app trava', 'parou de funcionar', 'crash', 'nao inicia', 'erro ao abrir programa', 'fecha do nada']
where not exists (select 1 from public.artigos where titulo = 'Programa não abre ou fecha sozinho');

insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
select 'Compartilhar tela no Teams não funciona', 'Microsoft 365',
  'Sintomas: o botão de compartilhar está desativado, os participantes veem tela preta ou congelada, ou o compartilhamento cai logo depois de começar.
Causa provável: permissão de apresentador restrita na reunião, Teams desatualizado ou rede lenta demais para transmitir a tela.
1. Confirme com o organizador se você está como apresentador; em algumas reuniões só ele pode compartilhar.
2. Em vez de compartilhar a tela inteira, tente compartilhar só a janela do programa — e o contrário, se a janela não funcionar.
3. Se os outros veem tela preta, minimize vídeos e janelas com conteúdo protegido e compartilhe de novo.
4. Com mais de um monitor, confira se escolheu o monitor certo na hora de compartilhar.
5. Atualize o Teams em Configurações e mais (três pontos) › Verificar se há atualizações.
6. Desligue sua câmera durante a apresentação para aliviar a rede, especialmente em Wi-Fi fraco.
7. Feche o Teams pelo ícone da bandeja › Sair, abra de novo e entre na reunião.
Quando escalar: se não consegue compartilhar nem em uma reunião de teste criada por você, abra um chamado com a versão do Teams, um print do erro ou do botão desativado e o horário da reunião em que falhou.',
  array['compartilhar tela', 'teams', 'apresentar tela', 'tela preta teams', 'nao consigo compartilhar', 'compartilhamento de tela', 'reuniao', 'apresentar', 'botao compartilhar']
where not exists (select 1 from public.artigos where titulo = 'Compartilhar tela no Teams não funciona');

commit;
