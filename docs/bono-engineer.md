# Bono Engineer

**Seu engenheiro de pista no sim racing.** O Bono acompanha a pilotagem em tempo real e ajuda a escolher o que treinar na próxima volta.

## Sombra do Engenheiro

![Logo do Bono Engineer, a Sombra do Engenheiro](../packages/web/public/bono-engineer.svg)

A **Sombra do Engenheiro** é a silhueta geométrica do engenheiro de pista de perfil, com topete, óculos e headset de rádio. A marca usa marfim (`#f8f3e7`) sobre azul-noite (`#040b17`). A interface usa grafite (`#0b1118`) e ciano (`#66e4f6`) nos controles. Os tempos usam algarismos tabulares para facilitar a leitura de relance.

A assinatura completa identifica o projeto na documentação, no site e no app. O [símbolo vetorial](../packages/web/public/favicon.svg) aparece no favicon, no PWA e nos ícones do Windows, incluindo o instalador e a bandeja. Os arquivos [brand.ts](../packages/shared/src/brand.ts) e [brand-artwork.ts](../packages/shared/src/brand-artwork.ts) definem a marca. Use `npm run brand:icons` para gerar o SVG da assinatura e os ícones web e Windows.

## Integrações de telemetria

Gran Turismo 7 no PlayStation é a integração disponível. A tela de conexão concentra a descoberta do console e as opções de pacote. O modo demonstração é identificado separadamente. O campo `telemetrySource` em `/api/status` distingue a fonte configurada do estado da conexão.

Antes de atualizar, feche o app anterior pela bandeja. Na primeira abertura, o Bono Engineer copia o histórico e as preferências locais para as novas pastas, preservando os arquivos de origem. Se usava a opção de iniciar com o Windows, confira a opção no menu da bandeja após a instalação.

Para integrar o próximo simulador:

1. Isole a leitura bruta por fonte. Cada adaptador é responsável pelo protocolo, pela cadência e pelo estado de conexão. O GT7 segue com UDP, descoberta do PlayStation e gravações `.gt7rec`.
2. Faça o motor receber amostras normalizadas, com unidades explícitas e canais indisponíveis representados como ausentes. Mapa, delta, referência e rádio só devem ativar funções para as quais a fonte fornece os sinais necessários.
3. Registre a origem de sessões, carros, traçados e referências. Trate os registros existentes como GT7 e mantenha a demonstração separada. Inclua a origem nas chaves de catálogo para evitar colisões entre códigos de carros e pistas de jogos diferentes.
4. Exponha a seleção de fonte quando o segundo adaptador estiver funcional. Teste com gravações reais de cada integração antes de habilitar comparações ou referências compartilhadas.
