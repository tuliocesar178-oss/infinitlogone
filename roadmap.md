# Roadmap

## Histórico de ofertas do motorista (29/12)
- [x] Histórico mostra somente ofertas aceitas; recusada, expirada e cancelada ficam de fora
- [x] Regra testada em tests/freight-offers.test.ts
- [ ] Conferir a tela no celular do motorista após publicação


## Zoom da navegação (27/12)
- [x] Controles de aproximar/afastar pausam explicitamente o acompanhamento; novas posições não desfazem exploração manual
- [x] Conferir botões, pinça de dois dedos, zoom preservado após atualização GPS e Recentralizar no navegador em 394×853, com mapa isolado sem alterar frete real
- [ ] Confirmar no celular do motorista após publicação; depende do aparelho físico

## Navegação dinâmica (27/12)
- [x] Seguir rumo confirmado com alternativa por deslocamento, estabilizar orientação parado e adaptar zoom à velocidade; preservar GPS, destinos, etapas e exploração manual
- [x] Conferir movimento sincronizado, curvas, zoom por velocidade, parada, GPS antigo e recentralização no Mapbox com viagem simulada isolada; sem enviar posições à operação
- [ ] Confirmar em deslocamento no aparelho do motorista após publicação; depende de GPS e celular reais

## Navegação centralizada (27/12)
- [x] Compactar instruções e painel, centralizar caminhão na área livre e manter controles acessíveis sem alterar GPS, destinos ou etapas
- [x] Conferir enquadramento, recentralização, arrastar mapa, três alturas do painel e legibilidade em 360/394 px e desktop; teste visual isolado sem posições enviadas; 9 testes passaram
- [ ] Conferir em viagem no celular do motorista após publicação; depende de aparelho físico e GPS real

## Câmera em celulares simples (25/12)
- [x] Substituir a abertura da câmera externa por captura interna leve em coleta, entrega, paradas, ocorrências e foto do veículo; preservar categorias, anexos e galeria; sem alterar fotos já enviadas
- [x] Conferir no navegador com câmera simulada: captura até 1600 px / 15 fps sem áudio, categoria Nota fiscal, várias fotos, permissão negada, galeria, liberação da câmera ao sair e ausência de prévias automáticas; 17 testes de categorias/veículo passaram
- [ ] Confirmar no celular simples do motorista: fecha ao abrir a câmera externa; depende do aparelho físico após publicação

## Cartões de fotos do motorista (24/12)
- [x] Substituir seletor por cartões nas evidências de coleta e entrega; clique abre captura na categoria escolhida, com galeria por cartão e contador de fotos selecionadas
- [x] Preservar categorias, múltiplos arquivos, substituição, remoção e envio existentes; 13 testes passaram; formulário de entrega conferido em 394 px nos temas claro e escuro, sem enviar arquivos nem concluir frete real
- [ ] Câmera física no Android/iPhone: depende de teste no aparelho; captura nativa solicitada com câmera traseira preferencial

## Reformulação visual da homepage (24/12)
- [x] Homepage pública: cabeçalho compacto, rastreamento, acessos por perfil, diferenciais e jornada ilustrativa; login, instalação e cadastros preservados
- [x] 360, 390, 430 px e desktop sem rolagem horizontal; validação, consulta real com código inexistente, três acessos ao login e instruções de instalação conferidos; 2 testes de formato passaram
- [ ] Contato comercial: aguardando WhatsApp ou link de suporte do usuário

## Reservas de frete com início na data agendada (24/12)
- [x] Regras no banco: frete imediato ou agendado, bloqueio de início e de rastreamento antes da data, reagendamento auditado, liberação antecipada e reatribuição com justificativa, lembretes sem duplicar, alerta de atraso; teste no banco sem gravar passou
- [x] Aplicativo do motorista: aba Minhas Reservas (aceitas e disponíveis), INICIAR FRETE bloqueado até a liberação com a mensagem exigida, reserva fora de frete em andamento, Rotas, navegação e rastreamento, selo de reserva nas ofertas; 7 testes; conferido em 360 px com motorista de teste (bloqueio, liberação, início), dados de teste removidos
- [ ] Não conferidos na tela: aceite de uma reserva pela oferta (conferido só no banco), reagendamento e liberação antecipada aparecendo ao vivo, lembretes no celular
- [x] Regras das telas prontas e testadas (src/lib/reservations.ts, 11 testes): estados, bloqueio, mensagem exigida, horário de Brasília, indicadores, validação do cadastro
- [x] Operação: escolha Imediato/Agendado no cadastro do frete (com aviso de liberação e recusa sem datas), painel Reserva no detalhe do frete (reagendar, liberar início antecipado e reatribuir com justificativa), regras ajustáveis na Administração, indicadores de reservas no Painel Operacional, sem alerta de GPS para reserva não iniciada; 4 testes novos; telas conferidas com administrador de teste e frete de teste, sem gravar (pedidos interceptados); dados de teste removidos
- [ ] Não conferidos com gravação real: publicar um frete agendado de ponta a ponta (avisa motoristas reais), reagendar/liberar/reatribuir gravando de verdade (regras conferidas antes só no teste do banco), botão Reatribuir com motorista confirmado, texto das notificações de reserva no celular
- [ ] Verificação automática dos lembretes: liga sozinha com reserva confirmada e desliga sem nenhuma (conferido); envio real de um lembrete ainda não conferido
- [x] Momento da liberação: algumas horas antes (resposta do usuário); 2 horas antes da coleta, confirmado pelo usuário

## Fluxo financeiro e pagamento de fretes (17/12)
- [x] Regras no banco: conferência operacional, aprovação com documentos obrigatórios, registro de pagamento com comprovante, bloqueio de duplicidade, estorno e reabertura como eventos separados, histórico que as telas não editam
- [x] Comprovante: 7 dias na linha do tempo; depois, financeiro e administrador abrem pelo Histórico (resposta do usuário); nada é apagado
- [x] Conferência de entregas (operação), Financeiro com linha do tempo por etapas, PAGAR FRETE, Histórico com filtros, busca e exportação, linha do tempo no detalhe do frete, status para o motorista
- [x] 14 testes de regras; teste no banco sem gravar (permissões de financeiro, motorista e cliente, documentos obrigatórios, aprovação, duplicidade, 7 dias, estorno); telas conferidas com usuário de teste em computador e celular; dados de teste removidos
- [ ] Clique em "Aprovar entrega" não foi feito na tela (avisaria o financeiro real); a aprovação foi conferida no banco
- [ ] Tela com perfil só Financeiro e só Logística não conferida (teste usou administrador); as permissões desses perfis foram conferidas no banco
- [ ] Pagamento parcial: desligado (opcional no documento) — aguarda decisão do usuário
- [ ] Observações do motorista na entrega: o app ainda não coleta esse campo
- [ ] Atualização da linha do tempo: a cada 20 segundos, não instantânea
- [ ] Quem confere: administrador e logística; supervisor e operacional ficam de fora por não terem acesso aos arquivos da entrega — aguarda decisão do usuário

## Oferta completa de frete para motoristas (15/12)
- [x] Tela da oferta com valor, rota, requisitos do veículo (obrigatório/preferencial), carga, documentos, pagamento e contatos, só com dados do cadastro
- [x] Compatibilidade do veículo conferida no banco em todo aceite; escolha de veículo; exceção da equipe com justificativa
- [x] Aceite só pela oferta completa, com confirmação de leitura; recusa com motivo opcional
- [x] Motorista sem veículo cadastrado aceita com aviso (confirmado pelo usuário)
- [x] 12 testes de regras; teste no banco sem gravar (bloqueio, preferencial, exceção, aceite único, sem valores comerciais); tela conferida em celular de 360 px com motorista de teste: lista sem aceite direto, veículo incompatível bloqueado, troca para veículo compatível e aceite; dados de teste removidos
- [ ] Não conferidos na tela: liberação de exceção pela equipe, marcação de preferencial no cadastro do frete, fotos da carga, notificação em celular real
- [ ] Aceite de contraproposta pela lista ainda não passa pela confirmação de leitura (o banco confere o veículo)

## Motoristas online no cadastro (15/12)
- [x] Inicialização online/disponível em todos os cadastros novos, sem alterar aprovação ou motoristas existentes
- [x] Convites e edições não sobrescrevem disponibilidade manual
- [x] Teste transacional: cadastro online com aprovação pendente; edição preserva offline; dados de teste desfeitos. 11 testes de cadastro/disponibilidade passaram

## Painel Operacional unificado (14/12)
- [x] Um único acesso no menu; Torre e Dashboard redirecionam para o painel (perfis com acesso ao painel)
- [x] Visão geral (12 indicadores clicáveis), mapa com filtros e ampliação, quadro de 10 etapas com filtros, alertas por prioridade, indicadores gerenciais com período, atalhos, áreas recolhíveis, Modo TV
- [x] 22 testes novos (83 no conjunto); tela conferida como administrador de teste em computador e celular, motorista bloqueado; acesso de teste removido
- [ ] Atualização ao vivo dos novos indicadores (frete novo, oferta, disponibilidade do motorista) — não conferida na tela: exigiria alterar registros reais
- [x] Perfil Financeiro: entrada direta no Financeiro, menu só Financeiro/Faturamento e redirecionamento dos acessos operacionais
- [x] Quadro sem arrastar cartões (confirmado pelo usuário); etapa real, alterações pelos detalhes do frete
- [ ] Remover telas antigas (ops.central, ops.index) — só depois da confirmação do usuário

## Repetir frete e Fretes fixos (08/12)
- [x] Botão Repetir frete na listagem e nos detalhes; cadastro único preenchido, sem datas, motorista, documentos ou histórico
- [x] Vínculo interno com o frete de origem e aviso "criado com base no frete #X" nos detalhes
- [x] Fretes fixos: salvar, listar, reutilizar, atualizar e excluir modelo (tabela nova, só equipe)
- [x] 7 testes novos; tela conferida: entregue e cancelado repetidos, peso/veículo alterados, clique duplo gerou um único rascunho, original intacto, celular sem rolagem lateral; rascunho PED-63311632 e modelos de teste excluídos
- [ ] Publicar um frete repetido de ponta a ponta — avisa motoristas reais; aguarda autorização do usuário

## Seletor automático de veículos com valores ANTT (08/12)
- [x] Configuração padrão por categoria (capacidades de mercado confirmadas pelo usuário), cálculo em lote, sugerido, incompatibilidade, memória de cálculo e resumo
- [x] 23 testes; tela conferida com rota real SP–Campinas (97,3 km): 17 cartões com valor antes da seleção, 2 leituras ANTT no total, incompatível/sugerido, resumo, memória de cálculo, celular sem rolagem lateral; nenhum frete salvo

## Ocorrências na Torre após finalizar frete (02/12)
- [x] Filtrar entregues/finalizados/completed/cancelados e ocorrências resolvidas/encerradas dos indicadores, alertas e cartões ativos; histórico preservado
- [x] 42 testes passaram; build OK; consulta identificou três ocorrências abertas de fretes entregues
- [ ] Conferir Torre com sessão operacional — sessão própria tem perfil motorista e redireciona para /driver; não alterei permissões nem fretes reais

## Rastreamento ultrafluido em tempo real (02/12)
- [x] Auditar captura, transmissão, assinaturas e atualização dos mapas; GPS preso à home, snapshots divergentes, regressão temporal e refetch excessivo identificados
- [x] Captura compartilhada no layout para todos os fretes ativos; fila local AES-GCM e confirmação atômica/idempotente; posições em canais privados por frete (aviso sem dados + leitura RLS curta), sem consulta completa por GPS
- [x] Interpolação apenas entre amostras confirmadas, relógio/cadência e menor arco; rejeição temporal no servidor e mapas, indicadores de GPS antigo e conexão
- [x] Dados ao vivo e diagnóstico administrativo com captura/envio/servidor/mapa/animação; relógio do mapa ajustado ao servidor, relógio do dispositivo ainda não compensado
- [x] 26 testes passaram; duas viagens isoladas, um watcher ativo entre telas, quatro posições offline recuperadas, ACK duplicado e antigo, rejeição de terceiro/métricas/aprovação; mapa administrativo recebeu amostras e exibiu movimento, sem erro de execução; testes removidos
- [ ] Conferir acompanhamento ponta a ponta no portal com sessão de cliente — sessão própria tem perfil motorista e redireciona; requer sessão de cliente autorizada
- [ ] Medir GPS e rede por 30 minutos em Android real, inclusive celular básico, tela bloqueada, vários motoristas e latência mediana/P95 — depende de aparelhos e deslocamento; metas não declaradas atingidas
- [ ] Transmissão direta de coordenadas via WebSocket antes de gravação — protocolo seguro disponível usa Broadcast privado sem dados seguido de leitura curta; otimização direta ainda não implementada
- [ ] Implementar Fused Location/foreground service no Android — bloqueado: motoristas usam o PWA e o projeto nativo existente não foi localizado pelo usuário

## Cadastro de fretes em página única (29/11)
- [x] Reorganizar cliente, obra, endereços, agendamento, carga, veículos, carrocerias, ANTT, documentos e distribuição na página existente
- [x] Preservar gravação e regras; retomada usa o mesmo UUID e não reenvia ofertas publicadas; preenchimento guardado por usuário/aba, arquivos precisam ser selecionados novamente após recarga
- [x] 38 testes; computador/tablet/celular sem rolagem horizontal; cliente e obra, CEP/pontos, rota rodoviária de 98,8 km, Truck de 3 eixos, ANTT 1045,51, valores 2500/1800 e anexo lidos após salvar
- [x] Publicação autorizada PED-0408259C com cinco ofertas; encerrado pela tela existente, frete e cinco ofertas confirmados cancelados

## Histórico completo do cliente (29/11)
- [x] Histórico com todas as situações, filtros (situação, obra, período, código), detalhes e carregamento progressivo; 9 testes
- [ ] Conferir visualmente na conta do Tulio — entrada na conta dele foi recusada anteriormente
- [x] Fretes excluídos sem conclusão continuam ocultos (confirmado pelo usuário)

## Senha de clientes pela equipe (29/11)
- [x] Alterar senha na aba Clientes com confirmação, permissões admin/operacional e histórico sem senha; 10 testes
- [ ] Testar troca e login real de um cliente — sem conta de cliente de teste autorizada; não alterei senhas reais

## Disponibilidade do motorista (17/11)
- [x] Diagnosticar falha silenciosa e indicação desatualizada
- [x] Botão Ficar online/offline com confirmação real; aprovação e regras de ofertas preservadas; 4 testes
- [ ] Validar alternância numa conta de motorista — acesso à conta de teste recusado

## Publicação do frete (17/11)
- [x] Botão desativado sem aviso quando valor do motorista fica abaixo do piso ANTT; agora explica o motivo
- [x] Publicação autorizada PED-0408259C acima do piso e cinco ofertas confirmadas; teste cancelado depois

## Resultado do teste push (17/11)
- [x] Identificar testes aceitos pelo provedor marcados incorretamente como ignorados por concorrência
- [x] Reutilizar resultado persistido sem reenviar nem sobrescrever sucesso
- [x] Sete testes passaram; teste real da conta autenticada retornou um envio aceito e zero falhas
- [ ] Confirmar exibição no celular após publicação — depende do dispositivo físico

## Áudio no chat (17/11)
- [x] Corrigir gravação real, prévia, envio e reprodução na conversa existente
- [x] Preservar privacidade por participante com armazenamento privado, políticas restritivas e validação do vínculo
- [x] Oito testes passaram; áudio de microfone simulado enviado, reproduzido e lido após recarregar em conversa autenticada, sem erros
- [ ] Validar microfone físico e fluxo completo no celular — depende de aparelho real; conferência móvel encontrou navegação lateral reduzindo a área do chat
- [ ] Validar leitura pelo destinatário e rejeição de terceiro — depende de sessões autorizadas desses participantes

## Histórico de fretes do cliente (17/11)
- [x] Identificar fretes concluídos do Tulio ocultos por exclusão operacional
- [x] Preservar concluídos no histórico e comprovantes sem reativar rotas ou mudar propriedade
- [x] Seis testes passaram; consulta confirmou os dois fretes concluídos; atualização sem erros
- [ ] Conferir visualização autenticada do Tulio — autorização para entrar na conta recusada; sessão própria não tem acesso aos fretes dele

## Acesso da cliente Geisiane (17/11)
- [x] Vincular a conta existente somente ao cadastro geisiane sem duplicar ou alterar senha
- [x] Corrigir leituras e permissões para identidade operacional vinculada
- [x] Seis testes passaram; portal abriu como Geisiane e leitura da Alfa foi negada
- [ ] Entrar com senha no app publicado — depende da confirmação do e-mail pela cliente e da publicação; senha preservada

## Mapa automático dos endereços (17/11)
- [x] Localizar automaticamente coleta/entrega com debounce e alternativas CEP/bairro/cidade
- [x] Abrir mapa em escala local, indicar precisão e preservar confirmação manual
- [x] 24 testes; Santa Luzia e Belo Horizonte localizados automaticamente sem erro em computador/celular
- [ ] Testar arraste físico no celular — depende de aparelho real

## Ícone das notificações (17/11)
- [x] Separar logo colorida e símbolo monocromático transparente para notificações
- [x] Atualizar o worker existente sem apagar inscrições nem pedir nova permissão
- [x] Cinco testes passaram; logo, símbolo e worker servidos corretamente; build sem erros
- [ ] Conferir aparência final no Android — depende de celular físico; a identificação do Chrome é controlada pelo sistema

## Categorias de fotos do motorista (02/11)
- [x] Ampliar seleção existente com seis categorias, preservando opções originais e etapas
- [x] Preservar múltiplos arquivos, autoria e visualização privada; 11 testes de categorias/upload e 11 de etapas/completude passaram; políticas de anexos e arquivos conferidas
- [x] Sessão de motorista confirmou oito opções, duas fotos simultâneas, orientação do canhoto e tela 390x844 sem rolagem horizontal; não confirmou entrega
- [ ] Validar gravação real e leitura pelo cliente — depende de frete e imagens de teste autorizados; não anexar imagens artificiais à operação real
- [ ] Validar câmera física e substituição de imagens já enviadas — câmera requer celular; motorista não tem permissão atual de alterar anexos enviados (pode substituir seleção antes de enviar)
- [ ] Publicar alterações das fotos — publicação recusada pelo usuário; aguardar nova autorização

## Integração do mapa operacional (02/11)
- [x] Compartilhar consultas, atualizações e regras entre Rotas ativas e Rastreamento
- [x] Adicionar filtros, indicadores, seleção e acompanhamento com GPS e trajetos reais
- [x] 122 testes passaram; sessão administrativa confirmou seleção, acompanhamento, filtros e mapas nas três telas sem erro; tela 654x639 sem rolagem horizontal
- [ ] Verificar deslocamento GPS em tempo real no celular — depende de motorista em operação com GPS ativo; registros disponíveis estavam desatualizados
- [x] Publicação solicitada para infinitlogone.lovable.app; conclusão do deploy não confirmada

## Separação dos valores de frete (02/11)
- [x] Corrigir criação, despacho, negociação, aceite e pagamentos com valores independentes
- [x] Proteger consultas do motorista contra exposição comercial e sinalizar valores antigos pendentes
- [x] Corrigir telas financeiras/relatórios; 112 testes passaram, consulta comercial negada e oferta real de 1800 conferida sem exposição de 3700
- [ ] Validar criação, despacho, aceite e pagamento ponta a ponta — depende de sessão administrativa autorizada e frete de teste; não aceitar ofertas expiradas nem alterar operações reais
- [x] Publicação solicitada para infinitlogone.lovable.app; conclusão do deploy ainda não confirmada

## Modo de testes temporário (28/10)
- [x] Centralizar configuração administrativa, leitura autenticada e auditoria; preservar segurança e aprovação de motoristas
- [x] Integrar cadastro operacional, veículos, obras/rascunhos, fretes, edição de endereços, coleta/entrega e descrição/respostas de ocorrências ao modo central
- [x] Identificar pendências cadastrais e rota não calculada; preservar métricas ausentes e retomada de obras sem cliente
- [x] Executar 44 testes/98 assertivas de regras; sessão real de motorista lê estado, não pode ativar nem acessar rascunhos da equipe e é redirecionada da Administração
- [ ] Ativar e testar gravações completas, edição, coleta/entrega sem anexos, desativação e auditoria administrativa — bloqueado por falta de conta administrativa indicada/autorizada; solicitada, pergunta ignorada; modo permanece desligado
- [ ] Conferir Torre, rastreamento, financeiro, relatórios e portal com registros incompletos reais; completar cobertura dos cadastros públicos — depende de ativação administrativa e sessões dos perfis; credenciais de acesso continuam obrigatórias
- [ ] Validar PostgreSQL em todos os inserts/updates liberados e corrigir eventuais bloqueios; não declarar fluxos aprovados antes da execução com sessão administrativa

## Cadastro operacional por telefone, sem SMS (28/10)
- [x] Separar cadastro e conta preservando UUIDs e relacionamentos em drivers/clients; identidade operacional não cria usuário Auth
- [x] Cadastro/consulta/edição de motorista e cliente, telefone normalizado, contatos empresariais e rejeição de duplicidades
- [x] Ativação administrativa implementada com e-mail real, senha, claim exclusivo e associação ao mesmo UUID; sem SMS nem confirmação fictícia de telefone
- [x] Restringir ofertas automáticas a aprovados, validar aprovação na gravação/aceite e push; aprovações administrativas protegidas
- [x] Validar 15 testes; criar motorista/cliente sem e-mail, reabrir edição de cliente, detectar duplicidade e selecionar cliente no novo frete; edição motorista confirmada na base e cadastro em tela pequena simulado
- [ ] Validar ativação/login completo e associação a conta já existente — falta identidade real autorizada para teste; não criar contas fictícias com e-mail inventado
- [ ] Acesso por telefone/senha sem confirmação — autenticação atual não oferece fluxo comprovado sem confirmação; cadastro funciona, acesso usa e-mail real
- [ ] Validar isolamento completo em conta operacional/cliente, uploads e Android/iPhone físicos — faltam sessões específicas e dispositivos reais

## CEP e localização de coleta/entrega (28/10)
- [x] Corrigir sobrescrita de CEP, preservar zeros e separar aviso postal da validação operacional
- [x] Abrir mapas independentes ao selecionar endereço, manter dados manuais e confirmar pontos
- [x] Conferir persistência e recálculo real: rascunho de teste PED-AF742109 reaberto/editado; rota de 1 km para 0,5 km, KM percorrido nulo, nenhuma oferta enviada
- [x] Validar 23 testes e fluxo autenticado em computador/celular simulado: CEP zero inicial, CEP inválido, mapas, confirmação, salvar e reabrir
- [ ] Testar indisponibilidade de consulta e arraste físico no celular — clique/reposição verificados; dispositivo real indisponível

## Dashboard comparativo de KM por obra (20/10)
- [x] KPIs (KM total, obras, fretes, média, obra maior, vs. período anterior) dentro do módulo de Relatórios existente
- [x] Gráfico de barras por obra (KM/fretes/média, clique filtra) e evolução por dia/semana/mês com seleção de obras
- [x] Comparação com período anterior equivalente, detalhamento expansível por obra e filtros de veículo/origem/destino
- [x] Regra de KM: efetivo medido primeiro, planejado marcado como estimado, cancelados fora dos totais; 12 testes passam
- [ ] Validar exportação Excel/PDF e impressão com volume real de fretes — depende de mais fretes concluídos com KM medido

## Central de ocorrências do motorista (20/10)
- [x] Ampliar registros existentes com categorias, estados, prioridades, histórico e notificações autorizadas
- [x] Integrar formulário mobile, anexos privados, localização opcional e rascunho offline com retentativa idempotente
- [x] Disponibilizar acompanhamento e resposta na operação, navegação e painéis existentes
- [x] Validar 32 testes de regras/notificações, leitura autenticada do histórico, categorias e rejeição de registro não autorizado
- [ ] Validar envio, anexos e resposta ponta a ponta — depende de frete ativo atribuído autorizado para teste; nenhum disponível, sem alterar operações reais
- [ ] Validar câmera, GPS e recebimento push em celular físico — depende de dispositivos reais e publicação do transporte existente

## Central de painéis KPI para TV (20/10)
- [x] Expandir painel existente com rotas/entregas, ocorrências, programação e desempenho
- [x] Definir KPIs sem duplicidade, períodos e prazos contratados separados da previsão GPS
- [x] Integrar seleção de rotas reais, motorista, cliente, obra e histórico existente
- [x] Configurar critérios de desvio, parada e ausência de GPS com histórico e ações autorizadas
- [x] Adicionar apresentação com intervalo inicial de 20 segundos, pausa, filtros persistentes e conexão real
- [x] Validar acesso autenticado, 19 regras de cálculo, interações e apresentação em Full HD/4K sem erros de execução
- [ ] Validar desvio/parada com deslocamento físico e tratamento completo de ocorrência — depende de telemetria real contínua e ocorrência autorizada para teste; não alterar operações reais durante validação

- [x] Corrigir tela desconectada do serviço de navegação; validar acesso autenticado, cálculo rodoviário real, mapa e orientação de GPS negado; deslocamento e sincronização física continuam pendentes abaixo

- [x] Notificações no celular: diagnosticar e reutilizar inscrições, PWA e eventos existentes
- [x] Permissão explícita, preferências por evento e teste restrito ao dispositivo autenticado
- [x] Implementar envio por eventos, acesso atual dos destinatários, proteção de dados e prevenção de duplicidade
- [ ] Publicar endpoint e validar eventos automáticos — aguarda solicitação de publicação; transporte aponta ao site publicado
- [ ] Validar inscrição real, envio, abertura e despacho/aceite — navegador de testes retorna permissão negada mesmo com concessão; depende de navegador/celular compatível
- [ ] Validar recebimento físico Android/iPhone, bateria e sem conexão — depende de celulares reais
- [ ] Aviso de prazo sem aceite e retentativas de transporte — dependem de mecanismo de execução adiada; nenhum agendamento permanente foi criado

- [x] Endereços completos com número/sem número, pesquisa e confirmação manual
- [x] Persistir precisão e invalidar rotas ao criar/editar endereços
- [x] Testar validação e geocodificação real em desktop/mobile: números 100 e 1000 retornam pontos distintos; 13 testes passam
- [ ] Validar gravação ponta a ponta e recálculo após edição de um frete autorizado, sem alterar fretes reais durante testes

- [x] Corrigir geometria, desenho persistente e enquadramento da rota Mapbox
- [x] Separar diagnóstico GPS/sincronização e mostrar horário somente após confirmação
- [x] Validar linha rodoviária real e restauração de estilo; testar recálculo sem duplicação e troca de destino
- [ ] Confirmar gravação GPS real e atualização na Torre/Cliente — bloqueado pela ausência de GPS físico e permissão de localização no navegador de testes

- [x] Integrar navegação interna Mapbox com instruções, progresso, recálculo e ETA
- [x] Oferecer escolha Google Maps/Waze sem alterar o estado do frete
- [x] Validar acesso real do motorista, Directions e links; testar regras de etapas e progresso e permissão GPS negada
- [ ] Validar deslocamento real, voz, troca de apps, sincronização na Torre/Cliente e tela bloqueada — depende de Android/iPhone físico e GPS real

- [x] Adaptar catálogo de pesados à referência com pisos ANTT calculados antes da seleção
- [x] Integrar configurações/carrocerias cadastradas e preservar seleção e auditoria do frete
- [x] Validar comparação, recálculo e seleção em computador e celular
- [ ] Completar eixos e capacidades dos veículos reais — depende dos dados da equipe; nenhum veículo completo cadastrado

- [x] Corrigir e validar carregamento do chat no portal do motorista

- [x] Criar rota protegida `/painel-operacao`
- [x] Adicionar acesso no menu de Administração e Logística
- [x] Exibir indicadores, fretes, atrasos e ocorrências com dados reais
- [x] Integrar mapa, filtros, detalhes e chat existentes
- [x] Adicionar atualização ao vivo, rotação e modo TV
- [x] Validar visual e funcionamento em desktop e celular
- [x] Mostrar somente clientes cadastrados na seleção de cliente responsável

- [x] Reorganizar o rastreamento do cliente com motorista, veículo e atualização ao vivo
- [x] Vincular evidências reais às etapas do frete e registrar autor, horário e localização
- [x] Exibir linha do tempo com fotos e documentos no rastreamento do cliente
- [x] Unificar rastreamento e Central de Documentos sem duplicar arquivos
- [x] Reforçar acesso às evidências apenas ao cliente proprietário, motorista atribuído e equipe
- [x] Validar atualizações ao vivo e visualização em desktop e celular
- [x] Exibir nomes reais dos integrantes da equipe no chat do motorista
- [x] Unificar chats individuais por par de usuários, preservando históricos e acesso autorizado
- [x] Manter grupo OPERAÇÃO separado e referências de fretes nas mensagens
- [x] Validar busca, mensagens não lidas e acesso entre perfis
- [x] Adicionar Mapa Logístico Premium com pré-visualização sem alterar o design ativo
- [x] Persistir escolha administrativa e permitir restaurar o design anterior
- [x] Validar rastreio público, aparência e preservação dos portais internos

## Navegação profissional (plano 19/10)
- [x] Fase 1: câmera seguindo o veículo, botão da etapa na navegação (chegada à coleta/fotos, checklist, iniciar viagem, preparar entrega, comprovantes), detalhes expansíveis
- [ ] Fase 2: documentos por categoria (NF, CT-e, MDF-e, canhoto), exigências por frete, exceções autorizadas
- [ ] Fase 3: fotos sem internet com envio posterior
- [ ] Teste em celular real (GPS, câmera, tela bloqueada)

- [x] Navegação: painel retrátil, caminhão no mapa, zoom com pausa do acompanhamento, instrução com rua
- [x] Corrigir erro de gravação do tempo estimado (número inteiro)
- [ ] Validar caminhão, rota encurtando e gravação da posição em celular real (depende de GPS físico)

## Foto do veículo (15/12)
- [x] Foto por veículo com envio pelo motorista (câmera/galeria, prévia, troca, remoção) e pela equipe
- [x] Frete registra o veículo do motorista ao aceitar/designar e acompanha troca autorizada
- [x] Área "Seu motorista e veículo" no acompanhamento do cliente
- [x] Foto do veículo nas telas de Motoristas, Veículos e detalhes do frete
- [ ] Teste da câmera em celular real
- [ ] Aguardando resposta: quem cadastra o veículo dos motoristas sem veículo vinculado
