# Spec do engenheiro de rádio do Bono

**Status:** implementada no app. A calibração de pneus, fases de classificação e janelas de
fala em sessão ao vivo segue pendente de validação com o PS5.

## Objetivo

Dar ao sim racer a instrução que ajuda na próxima ação, no momento em que ele pode usá-la.
Treino orienta e corrige. Classificação protege a concentração. Corrida avisa o que muda uma
decisão. Quando tudo corre bem, o piloto pode passar a volta inteira em silêncio.

Todos os modos, inclusive a análise e o resumo de fim de volta, funcionam **sem agente de IA
conectado**. O motor decide com regras determinísticas sobre telemetria, estado da sessão,
referência e preferências. As falas vêm de frases prontas, com campos calculados pelo Bono,
reproduzidas com clipes neurais pré-gerados e distribuídos com o app. O catálogo e a migração
estão na [spec de vozes neurais](neural-voices-spec.md). O coach conversacional é separado.

## Modos e configurações

**Detectar modo automaticamente** é opcional e vem desligado. Quando ligado, o rádio usa Corrida
nas provas detectadas e Treino nas outras sessões. Ao desativar, recupera o último modo manual.

| Modo | Antes da curva ou da volta | Durante | Depois |
|---|---|---|---|
| **Treino** | Conforme o perfil abaixo | Conforme o perfil abaixo | Correção, resumo ou silêncio conforme o perfil |
| **Classificação** | Temperatura dos pneus na preparação | Alertas críticos e tarefas aprovadas, se habilitadas nesse modo | Resultado curto na primeira janela livre, como “Melhorou dois décimos” |
| **Corrida** | Condição do próprio carro quando exigir ação | Autonomia, janela de box e desgaste estimado dos pneus | Mudança sustentada de ritmo ou lembrete breve de uma curva com perda recorrente |

Modo, referência e nível de fala são escolhas separadas. **Essencial** é o padrão.
**Detalhado** libera mais orientação elegível com as mesmas regras de prioridade e janela.
**Mudo** silencia o áudio e mantém o painel. A voz segue o idioma e usa o ritmo da gravação. Preservar volume, antecipação e seleção do aparelho
que toca o rádio. Permitir configurar a frequência do resumo e o reforço positivo separadamente.
O piloto seleciona o modo no app. As saídas do app e do Discord usam a configuração de rádio
gravada pelo servidor. Tarefas aprovadas falam em Treino por padrão. Quando a fase for desconhecida,
o rádio fica reservado a alertas críticos.

### Perfis de Treino

| Perfil | Comportamento |
|---|---|
| **Aprender pista** | Em curvas selecionadas, antecipar uma instrução de cada vez, como ponto de freada ou marcha. Usar a melhor volta pessoal compatível por padrão e permitir escolher replay ou volta importada. Se faltar uma referência, pedir uma primeira volta válida uma vez pelo rádio, em um momento livre, e mostrar o aviso no painel. |
| **Ganhar tempo** | Para quem já conhece a pista. Escolher uma prioridade por bloco, com opção de focar em até duas curvas. Intervir em erro relevante e ficar em silêncio nas passagens boas. |
| **Consistência** | Definir um ritmo-alvo ou uma execução para repetir. Medir dispersão e aderência à meta nas voltas válidas. Resumir no fim do bloco, sem comentar oscilações a cada passagem. |
| **Livre** | Tocar somente alertas essenciais do carro. Deixar a análise disponível sob demanda. |

### Planejamento das transmissões no Discord

| Momento e contexto | O que falar | O que usar se a janela encurtar |
|---|---|---|
| Conexão de voz pronta | Uma confirmação de rádio no menu ou com o carro parado fora de uma prova. Repetir ao entrar em outro canal elegível ou reativar a saída. | Aguardar a próxima oportunidade segura. Na prova, a chamada de largada continua a confirmar a presença. |
| Treino · Aprender pista | Antes da curva, ponto de freada ou marcha. Em Detalhado, usar soltura, rolagem e retomada quando houver referência compatível. Respeitar o formato de freada escolhido. | Trocar o percentual pela chamada qualitativa quando só a curta couber. Encerrar a oportunidade se o pedal já mudou ou o ponto passou. |
| Treino · Ganhar tempo | Depois de um erro claro, mencionar curva, causa e ação. Depois da volta, combinar ganho, elogio habilitado e foco da próxima passagem. | Preservar curva e ação na correção. No resumo curto, dar preferência a uma melhora confirmada num ponto recorrente ou à ação para a próxima volta. |
| Treino · Consistência | No fim do bloco, dizer a dispersão e quantas voltas respeitaram a meta. | Dizer somente a aderência à meta. |
| Classificação | Na volta de saída, preparação dos pneus. Na volta rápida, itens críticos e tarefas explicitamente aprovadas. Depois da linha, resultado curto na primeira janela livre. | Preservar a volta rápida em silêncio enquanto a janela estiver ocupada. |
| Corrida | Largada, combustível que muda a estratégia, pneus e box, última volta e bandeirada. Usar ritmo e foco de curva apenas quando já passaram pelos critérios de persistência da prova. | Priorizar a estratégia sobre os comentários. Na bandeirada, falar posição e comentário se houver áudio completo. Com cobertura parcial, manter bandeirada e posição, ou só bandeirada. |

A duração vem dos clipes resolvidos no pacote da voz, contando bip, intervalos e chiado
final. O motor soma a latência de saída e a idade da telemetria antes de comparar com o
tempo até a próxima ação. As versões curtas preservam a informação acionável quando a
versão completa excede o orçamento. O histórico registra os fragmentos realmente escolhidos.

O pacote usa o bip aprovado no início e o fechamento aprovado no fim da transmissão.
Cada fragmento reutilizável leva o filtro e o chiado de fundo da mixagem de referência.
O empacotamento aplica a abertura e o fechamento uma vez à sequência inteira.

No pacote Rafael medido, a confirmação leva 1,64 s. Uma correção de aceleração na
curva 12 leva 5,26 s com causa e ação, ou 3,75 s com curva e ação. Um resumo real
da sessão de Lago Maggiore leva 8,62 s com elogio, comparação e foco, ou 4,22 s
com só o foco. O motor ainda reserva margem antes do próximo ponto de atenção.

O lote fechado da Rafael cobre as 20 posições de chegada e as 60 combinações
de percentual e distância de freada. Bandeirada, posição e encerramento normal
duram de 3,05 s a 3,92 s. As chamadas percentuais duram de 2,96 s a 4,14 s,
antes da margem de reação e da latência. A janela determina quando manter a
freada qualitativa, mesmo com o formato percentual selecionado.

#### Aprender pista

- Nas instruções de freada, **Básicas** usa a intensidade qualitativa. **Detalhadas** diz o
  pico do pedal da referência arredondado a dezenas de pontos percentuais, por exemplo
  “Cinquenta por cento de freio em cem metros”. Quando o pico não é confiável ou a frase
  longa não cabe, usa a instrução básica se ainda houver tempo.

- Alinhar a posição atual com a referência. Combinar distância, velocidade atual, duração
  estimada da frase e tempo de reação para programar a chamada.
- Usar “Freio na placa dos 200” somente quando houver um marco cadastrado e validado para aquele
  ponto. Usar distância ou o comando curto quando só houver dados do traçado.
- Descartar a chamada se o ponto já passou ou se a fala acabaria tarde demais. Reduzir a
  frequência nas curvas acertadas de forma repetida. Permitir reativar a ajuda nas curvas escolhidas.

#### Ganhar tempo

- Comparar as passagens alinhadas por distância com tolerância para a velocidade de entrada,
  as condições e a precisão do replay. Uma linha diferente ou mais volante, isoladamente,
  é insuficiente para apontar erro. Exigir efeito observável na saída, no delta, na curva
  seguinte ou na estabilidade.
- **Intervenção imediata:** usar só quando houver confiança alta e tempo para agir. Exemplo:
  “Alivia o acelerador”, se o piloto ainda estiver no gás e a aproximação indicar que precisa aliviar.
- **Correção posterior:** esperar o carro endireitar ou uma reta. Para freio forte ou prolongado,
  excesso de volante ou linha que abre, selecionar a causa mais bem sustentada e uma ação.
  Exemplo: “Na T4 você segurou o freio. Na próxima, comece a soltar quando virar”.
- Priorizar padrões recorrentes para o feedback de treino. Um erro isolado pode justificar uma
  intervenção se for claro, relevante e ainda corrigível. Guardar ocorrências menores para revisão.

#### Resumo e elogios

- Permitir resumo **por volta, por bloco ou sob demanda**. Se habilitado, falar na primeira
  janela livre depois da linha. Adiar ou descartar se a próxima curva já exigir atenção.
- Em volta válida, selecionar um ganho relevante e, se houver, uma próxima ação. Exemplo:
  “Você melhorou da T1 à T3. Na próxima, foque na soltura na T4”. Usar a volta-base do bloco
  para medir melhora e a referência ou meta para medir distância até o objetivo.
- Evitar repetir no resumo a correção já falada naquela volta. Sem mudança relevante, silêncio.
  Elogio genérico é separado, desligado por padrão e com intervalo quando habilitado. “Boa
  volta” pode acompanhar uma melhora ou uma volta dentro da tolerância da meta.

## Eventos de pilotagem

Registrar o trecho de início e fim, curva, duração, evidências, confiança e ação aplicável.
Mostrar no resumo da volta e permitir abrir os traços relevantes. O marcador no gráfico é
opcional. Diagnósticos prováveis ficam na revisão. O rádio usa apenas eventos de confiança
alta, depois que o carro endireitar, com no máximo uma chamada por passagem pela curva.

| Evento | Evidência para a regra | Distinção |
|---|---|---|
| **Saída de frente** | Volante mantido ou aumentado, resposta de guinada menor que a esperada para velocidade e comando, e linha abrindo | Separar de troca de direção, zebra e escolha de uma linha alternativa que funciona |
| **Saída de traseira** | Rotação maior que a esperada para o comando, corroborada por deslocamento lateral ou contravolante | Patinagem longitudinal sozinha é insuficiente. Usar velocidade e orientação quando disponíveis |
| **Travamento dianteiro** | Roda dianteira perde rotação em relação à velocidade do carro durante a freada, por tempo suficiente | Evento separado de sair de frente e de perder tração ao acelerar |
| **Perda de tração na saída** | Escorregamento longitudinal sob aceleração e, quando disponível, intervenção do controle de tração | Reservar “saiu de traseira” para quando houver também evidência de deslizamento lateral |

## Alertas do carro e de corrida

### Prioridade e cotas

Um aviso de curva em Corrida com ponto de freada conhecido fica agendado para a próxima passagem.
O motor estima o tempo até lá pelo ritmo recente em trechos de 100 m e pela velocidade atual.
Pode usar uma oportunidade antecipada a até 20 segundos da freada. Na aproximação direta, busca
disparar dentro dos últimos 8 segundos, com o áudio terminando pelo menos 2 segundos antes da freada.
Quando há tempo para duas chamadas, “Última volta” pode vir primeiro e o aviso de curva pode sair
assim que o rádio ficar livre. Em todos os modos, uma reta estável com ponto de freada de referência
usa 250 ms de folga. As demais janelas usam 600 ms.

| Faixa | Como o motor decide |
|---|---|
| Protegida | Box na volta planejada, parada imediata por combustível, autonomia crítica, desgaste no limite e bandeirada. Essas chamadas têm regras próprias de frequência e preservam suas exigências de janela. |
| Alta | Preparação do box planejado, estratégia de combustível e pneus que pede atenção, última volta e perda ou melhora significativa com evidência. Em Treino, freada e marcha relevantes, intervenção imediata e tarefa aprovada ganham precedência quando têm prazo útil. |
| Normal | Largada, saudações, confirmações, autonomia informativa, aquecimento, incentivo opcional, metas, resumos e pequenas variações. |

Em Corrida, até três falas normais e cinco no total entre as falas normais e de prioridade alta.
A janela é móvel. Cada fala libera sua vaga depois de três voltas ou cinco minutos, o que vier
primeiro. As chamadas de prioridade alta podem usar a reserva. As falas protegidas têm frequência
própria. Áudio indisponível e avisos restritos ao painel não consomem a cota.

No perfil Ganhar tempo, a cota por volta admite uma correção normal em Essencial ou duas em
Detalhado, com uma vaga extra para uma perda importante. Com diagnóstico de alta confiança,
uma correção recebe prioridade quando a causa custa pelo menos 450 ms, quando custa 275 ms
numa perda de zona de 900 ms ou mais, ou quando um erro recorrente custa pelo menos 250 ms
numa perda de 600 ms ou mais. Ela pode aguardar até 25 segundos por uma janela. Uma melhora
numa fraqueza repetida exige duas passagens comparáveis com perdas de pelo menos 200 ms
e uma recuperação de pelo menos 160 ms em relação à melhor delas. Em Aprender pista, o erro
de freada tem precedência quando a marcha também saiu errada.

Nos descartes por janela ou prazo, o log registra a duração da menor versão, a margem total
necessária e a melhor janela observada sob aquele motivo. Os descartes por cota registram a
ocupação. A decisão inclui a prioridade aplicada e, quando houver, o peso do candidato.

Esses limites iniciais usam 17 corridas arquivadas de duas a quatro voltas e os logs da sessão
de Treino de 8 a 9 de dezembro em Lago Maggiore. As provas arquivadas antecedem os logs do
rádio e somam 54 voltas sem parada registrada, portanto a calibração das cotas e do box em pista
depende de novas corridas com log de reprodução.

### Quando falar

- **Presença.** Confirmar o rádio uma vez por tentativa nas primeiras amostras do grid ou da
  largada lançada, com áudio disponível. A passagem pela linha de largada é a última oportunidade.
  A indicação no painel acompanha a saída, a conexão de voz do Discord e o sinal de telemetria.
- **Ritmo e curva em Corrida.** Comparar duas voltas válidas do mesmo stint com a mediana das
  três anteriores. Em provas de até seis voltas, comparar duas voltas válidas consecutivas quando
  pelo menos dois setores confirmarem a mudança. Voltas com impacto registrado ficam fora da
  sequência. Um lembrete de curva pede duas passagens com
  perda relevante ou o mesmo evento de alta confiança. Manter duas voltas entre comentários
  comuns. Perda significativa, melhora sustentada e queda de ritmo confirmada podem falar na
  volta seguinte quando houver janela e vaga.
- **Ritmo estável.** Em provas de oito voltas ou mais, uma confirmação após a metade da prova
  exige três voltas limpas consecutivas no mesmo stint e pelo menos 45 segundos sem falas.
- **Última volta.** Em uma corrida identificada, avisar uma vez na primeira janela segura da última
  volta. Dar espaço às chamadas recentes para evitar recados seguidos.
- **Bandeirada.** Começar a fala ao detectar o cruzamento da linha de chegada e usar a posição
  disponível naquele instante. O resultado oficial continua a ser registrado quando o jogo
  estabiliza a classificação.
- **Incentivo após perder posição.** Opção desligada por padrão. Quando uma perda de posição
  confirmada coincide com um erro detectado ou impacto, aguardar uma janela livre para a fala.
  Fazer no máximo duas chamadas por tentativa, com pelo menos um minuto entre elas.
- **Janela de box.** Avisar uma vez na volta anterior e uma vez na volta registrada pelo piloto
  em Pré-corrida. A segunda chamada usa a primeira janela livre, mesmo com a cota cheia. A
  oportunidade termina ao passar a volta ou após detectar a entrada nos boxes. A autonomia e o
  consumo projetado ainda podem recomendar uma parada antecipada. Se a corrida
  for mais longa que a vida estimada dos pneus, avisar da preparação em cerca de quatro voltas
  e sugerir a parada quando a estimativa cair para duas.

- **Pneus frios:** após sair dos boxes ou iniciar a sessão, usar temperatura por roda e faixa
  validada para a condição disponível. Avisar uma vez se o frio persistir: “Pneus frios.
  Aqueça progressivamente”. “Pneus na faixa” é opcional e depende de estabilização. Reaproveitar
  a escala configurável do painel como ponto de partida. Se a faixa não for confiável, mostrar
  os valores no painel. Usar persistência e histerese para evitar alternância perto do limite.
- **Temperatura alta:** avisar só quando persistir e mudar uma decisão. Variações pequenas
  ficam no painel.
- **Combustível:** reaproveitar consumo por volta, autonomia e distância restante. Com amostra
  confiável, anunciar quando a projeção mudar uma decisão: “Nesse ritmo, falta combustível para
  terminar. Economize nesta volta”. Se a distância restante for desconhecida, limitar-se à
  autonomia quando ela puder ser estimada. Corrida funciona sem volta de referência.
- **Tráfego e incidentes online:** item de pesquisa. O feed atual do Bono não fornece posição
  nem incidentes de adversários. “Carro fora da pista à frente”, bandeiras e tráfego lado a lado
  só entram após validar uma fonte adicional, incluindo posição, latência e comportamento online.

## Política de decisão e entrega

1. **Validar entradas.** Conferir fase, idade das amostras, canais exigidos e compatibilidade da
   referência. Suprimir a regra dependente quando faltar dado. Limpar pendências ao trocar de
   contexto, pausar ou perder o sinal.
2. **Confirmar a condição.** Aplicar tolerância, janela mínima e histerese quando pertinente.
   Calibrar limiares com gravações. Distância e tempo de fala devem acompanhar o ritmo atual.
3. **Selecionar uma fala.** Ordenar candidatos por alerta crítico, decisão de estratégia,
   instrução acionável, feedback e resumo. Aplicar modo, preferências, limite por curva e
   intervalo por tipo. Empates usam uma ordem estável.
4. **Checar a janela.** Falar só se a chamada couber e ainda estiver válida. Uma chamada urgente
   pode substituir uma dica pendente. Usar o aparelho de áudio selecionado. Se não houver
   reprodução local disponível, manter a informação no painel.
5. **Registrar a decisão.** Guardar regra, instante ou distância, evidências, referência, frase
   escolhida e motivo quando a chamada for descartada. Separar a decisão do motor da reprodução
   de áudio. Com os mesmos dados e configuração, o replay produz as mesmas decisões.

## Integração e sequência de entrega

1. Reusar os controles e a reprodução do rádio em `packages/web/src/state/engineer.ts`,
   as chamadas em `packages/web/src/lib/engineerRadio.ts` e os contratos em
   `packages/shared/src/live.ts`. Separar o agendador de fala das regras para testar cada parte.
2. Entregar os modos, nível Essencial, pneus frios e autonomia. Reusar a faixa de pneus em
   `packages/web/src/lib/tyreColor.ts` e as estimativas em `packages/web/src/lib/fuel.ts`.
3. Ligar os perfis e o resumo às marcas de referência em
   `packages/core/src/analysis-service/engineer-marks.ts` e ao treino de curvas existente.
4. Validar eventos em voltas gravadas e exibir na revisão. Habilitar voz depois de calibrar
   confiança e janela de fala. Incidentes online seguem como pesquisa separada.

## Critérios de aceite

- Reprocessar a mesma gravação com a mesma configuração e obter a mesma sequência de decisões,
  com regras, instantes e frases verificáveis. Operar com rede externa indisponível.
- Em Aprender pista, verificar aviso antecipado, redução da frequência após acertos e descarte de
  aviso atrasado. Sem referência compatível, nenhum ponto de freada é anunciado.
- Em Ganhar tempo, comparar uma passagem limpa com um erro recorrente e um erro acionável.
  Confirmar silêncio na limpa, uma ação por vez e ausência de repetição no resumo.
- Em Trial Mountain com o Huracán Gr.4, usar a **T2 da 2:04,856** como caso de possível saída de
  frente, a **T4** como caso de soltura tardia e a **T9** como caso de sinal de travamento.
  Validar saída de traseira com replay confirmado e uma passagem limpa de controle.
- Em Classificação, verificar pneus na preparação, silêncio na volta rápida e resultado após
  a linha em janela livre. Testar a linha de chegada perto de uma curva.
- Em Corrida sem referência, verificar autonomia e pneus, mudança relevante de condição e
  supressão com amostra velha. Testar repetição na faixa de temperatura, falta de duração de
  prova, concorrência de alertas e ausência de dados sobre adversários.
