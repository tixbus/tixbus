## Hi there 👋

<!--
**tixbus/tixbus** is a ✨ _special_ ✨ repository because its `README.md` (this file) appears on your GitHub profile.

Here are some ideas to get you started:

- 🔭 I’m currently working on ...
- 🌱 I’m currently learning ...
- 👯 I’m looking to collaborate on ...
- 🤔 I’m looking for help with ...
- 💬 Ask me about ...
- 📫 How to reach me: ...
- 😄 Pronouns: ...
- ⚡ Fun fact: ...
-->

### Calendário de operação URBS

`urbs-service-days.json` contém somente datas concretas confirmadas nos boletins/avisos da URBS ou da Prefeitura de Curitiba. Cada registro usa data ISO, tipo de tabela (`1` útil, `2` sábado, `3` domingo/feriado), fonte oficial, data de publicação e rótulo; `lines` permite uma tabela diferente por código municipal. `holiday: true` identifica feriado civil independentemente da tabela.

O calendário é consultado ao abrir/retomar o TixBus, com última cópia válida preservada; as tabelas ordinárias continuam quando não há exceção cadastrada. Não reaproveite automaticamente o calendário de outro ano nem aplique avisos URBS à AMEP. Quando houver apenas avisos de horários individualizados, não invente equivalência dia útil/sábado/domingo: confirme a tabela correspondente. Em caso de boletim posterior, atualize o registro com a fonte mais recente. Para validar: `node tests/service-calendar.test.mjs`.

### Busca na tela inicial

A busca de linhas (número ou nome, inclusive códigos AMEP) e a busca de terminais/estações-tubo são independentes: somente uma consulta fica ativa por vez. A pesquisa de linhas não inclui paradas; a pesquisa de estações e terminais apresenta os resultados próprios da URBS e da AMEP, com as opções de linha e sentido ao selecionar uma estação. Os filtros por categoria ficam disponíveis na lista de linhas. Para validar: `node tests/home-search.test.mjs`.

### Identidade compartilhada URBS/AMEP

A linha 206 Barreirinha / São José é um único serviço confirmado nas duas bases: [URBS](https://www.urbs.curitiba.pr.gov.br/portal/horario-de-onibus/?dia=2&linha=206) e [AMEP](https://www.amep.pr.gov.br/linhasehorarios). O catálogo e a busca mantêm somente o cadastro prata da URBS, com o GPS e o percurso urbano, e preservam os documentos oficiais da AMEP na ficha de horários (também a tabela de férias anunciada para 28/12/2026). A referência interna antiga AMEP-206 permanece para compatibilidade de links/pontos fixados e os favoritos de linha passam a usar 206. Não se mesclam automaticamente outros números iguais sem verificação.

### Aparência Full Black

O botão de aparência no cabeçalho abre as opções Sistema, Claro, Escuro e Full Black (AMOLED). A escolha fica salva no dispositivo. Sistema usa Full Black quando a preferência do sistema é escura, e Claro caso contrário. Preferências Claro/Escuro já salvas continuam válidas. O modo Full Black usa fundo preto absoluto e cartões em cinza quase preto, preservando as cores das linhas, os mapas e a navegação.

Teste: `node tests/theme.test.mjs`.

O modo Escuro e Full Black também usam a marca monocromática no cabeçalho e no ícone da aba do navegador. O modo Claro conserva a marca original. O modo Sistema acompanha a preferência do dispositivo. O ícone de instalação (manifesto e tela inicial do sistema) continua original, pois é gerenciado pelo sistema operacional.

Teste da marca: `node tests/theme-branding.test.mjs`.

### Painéis de horários e rotas simplificados

O compartilhamento fica no cabeçalho da linha. Os botões duplicados de ponto próximo, fotos, fixação e saídas da tabela não aparecem nos horários; fotos do percurso, paradas, conexões e favoritos existentes são preservados. A lista repetida de terminais é omitida no percurso. Os controles do mapa 2D/3D e tema continuam na navegação GPS, não no formulário de rota.

A primeira abertura oferece a autorização de avisos quando a plataforma permite. Com a localização autorizada, o ponto mais próximo é acompanhado durante a consulta da linha, respeitando escolhas manuais e o sentido. Os alertas URBS continuam condicionados a GPS recente e confiável, proximidade do ponto e chegada futura; o acompanhamento em segundo plano usa Web Push nos dispositivos compatíveis. A busca de rotas inclui paradas e terminais AMEP e URBS, preserva as coordenadas dos endereços e locais selecionados e usa o planejamento existente; a geocodificação externa depende de seus provedores.

Teste: `node tests/passenger-ui.test.mjs`.

### Avisos em segundo plano

`backend/tixbus-push` contém a função Supabase, o esquema privado de acompanhamento e a projeção de ETA. O job `tixbus-background-arrivals` é executado por minuto e só chama a função quando existem acompanhamentos; usa a mesma função URBS com o controle de frequência existente. A assinatura Web Push e o identificador da parada ficam no servidor por até 30 minutos após a última confirmação; a posição do passageiro permanece no aparelho. O aplicativo cancela a consulta ao sair da linha enquanto visível. Desativar avisos em segundo plano pela aparência ou pela permissão do sistema. iOS exige instalação na Tela de Início; WebView sem PushManager depende de integração nativa.

Teste: `node tests/background-alerts.test.mjs`.
