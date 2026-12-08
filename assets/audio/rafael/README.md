# Rádio do Rafael

O Bono usa uma voz por idioma e reproduz a gravação na velocidade original. O pacote PT-BR usa as gravações do Rafael, da Cartesia. A transmissão de referência aprovada está em `calls/56-drill-baseline.wav`.

| Diretório ou arquivo | Conteúdo |
| --- | --- |
| `originals/calls/` e `originals/tasks/` | WAVs de voz limpa para futuras mixagens |
| `calls/` e `calls.json` | Transmissões aprovadas e as chaves exatas que o engenheiro emite durante o jogo |
| `tasks/clips/` e `tasks/catalog.json` | Fragmentos mixados, com a chave de reprodução, o texto falado e a origem de cada gravação |
| `radio-opening.wav` e `radio-close.wav` | Bip enviado pelo usuário com a pausa aprovada e fechamento com chiado |
| `examples/` | Três tarefas completas para comparar a mixagem |

## Como acrescentar uma chamada

1. Guarde a voz limpa em WAV PCM mono, 16 bits, 24 kHz. Nas gravações atuais, a Cartesia usou Rafael, Sonic 3.6, português, velocidade 1,2, volume 1,7 e emoção neutra. Esses são parâmetros de produção.
2. Compare a mixagem com a chamada 56. Ela usa corte de graves a 300 Hz, atenuação dos agudos perto de 3,7 kHz, compressão leve, voz 2 dB abaixo da primeira mixagem e chiado de fundo. Em uma transmissão completa, use os mesmos arquivos de abertura e fechamento. Nos fragmentos, aplique apenas o tratamento de voz e o chiado.
3. Para uma frase inteira, coloque o WAV em `calls/` e registre o arquivo e a sequência de chaves em `calls.json`. Use `"task": true` para uma tarefa. Para um novo fragmento, atualize o dicionário de tarefas, o catálogo e o WAV correspondente.
4. Na raiz do repositório, rode `npm run radio:recordings`. O comando recompõe os dois pacotes e seus índices a partir das fontes locais. Comite fontes, índices e WAVs gerados juntos. A reprodução dá preferência à frase inteira e usa um único bip quando precisa juntar fragmentos. O servidor verifica o SHA-256 do pacote de tarefas antes de disponibilizá-lo.

## Essencial e Detalhado no GT7

Essencial é o padrão. Em Aprender pista ele prioriza o aviso de freada e permite até uma chamada por curva. Detalhado permite até três e acrescenta orientações de soltura, rolagem e retomada quando a referência, os pedais e a janela de áudio permitem. Em Ganhar tempo, o teto passa de uma para duas correções por volta. O Detalhado também pode confirmar que os pneus entraram na faixa depois de um alerta de frio.

Das cinco ações de pedal além da freada, três têm uma transmissão aprovada. “Vai soltando o freio” dura 1,86 s, “Deixa rolar” dura 1,46 s e “Acelera aos poucos” dura 2,02 s. A duração inclui bip e fechamento. A janela sem fim de zona explícito é o tempo até o ponto mais 750 ms. Com fim de zona conhecido, o Bono usa o tempo até esse limite. A latência de saída também entra na decisão.

As próximas tomadas são `originals/calls/57-release-brake.wav` (“Solta o freio”, 1,04 s) e `originals/calls/58-back-on-throttle.wav` (“Volta no acelerador”, 1,28 s). Reservando 0,46 s de abertura e 0,12 s de fechamento, as transmissões ficam em cerca de 1,62 s e 1,86 s antes de qualquer corte de silêncio. Ouvir em replay ou no PS5, na velocidade de aproximação real, antes de promover as duas tomadas ao catálogo.

Há uma lacuna independente no Essencial. Das 18 combinações de intensidade e distância de freada, o pacote tem tomadas completas para freada forte em 150 m e toque no freio em 50 m. Também há uma tomada específica de 80% em 100 m. “Freia” dura 1,38 s com o bip, enquanto a janela final da regra permite no máximo 0,80 s sem latência. Priorizar chamadas de distância com antecedência e avaliar uma variante curta para o aviso imediato.
