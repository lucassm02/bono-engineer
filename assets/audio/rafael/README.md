# Rádio do Rafael

O Bono usa uma voz por idioma e reproduz a gravação na velocidade original. O pacote PT-BR usa as gravações do Rafael, da Cartesia. A transmissão de referência aprovada está em `calls/56-drill-baseline.wav`.

| Diretório ou arquivo | Conteúdo |
| --- | --- |
| `originals/calls/` e `originals/tasks/` | WAVs de voz limpa para futuras mixagens |
| `calls/` e `calls.json` | Transmissões aprovadas e as chaves exatas que o engenheiro emite durante o jogo |
| `tasks/clips/` e `tasks/catalog.json` | Fragmentos mixados, com a chave de reprodução, o texto falado e a origem de cada gravação |
| `originals/radio-fragments/` e `radio-fragments/` | Tomadas limpas e mixadas do motor de rádio, com chave, texto falado, origem e interpretação no catálogo |
| `radio-opening.wav` e `radio-close.wav` | Bip enviado pelo usuário com a pausa aprovada e fechamento com chiado |
| `examples/` | Três tarefas completas para comparar a mixagem |

## Como acrescentar uma chamada

1. Guarde a voz limpa em WAV PCM mono, 16 bits, 24 kHz. Use Rafael, Sonic 3.6, português brasileiro, velocidade 1,2 e volume 1,7. Ajuste a interpretação à fala. Correções e alertas pedem calma e clareza. Elogios e orientações de foco admitem um tom positivo.
2. Para uma chamada inteira, rode `node packages/web/scripts/radio-voices/mix-call.mjs NOME.wav` na raiz do projeto. Compare a mixagem com a chamada 56. Ela usa corte de graves a 300 Hz, atenuação dos agudos perto de 3,7 kHz, compressão leve, voz 2 dB abaixo da primeira mixagem e chiado de fundo. Em uma transmissão completa, use os mesmos arquivos de abertura e fechamento. Nos fragmentos, aplique apenas o tratamento de voz e o chiado.
3. Registre chamadas inteiras em `calls.json`. Use `"task": true` para uma tarefa. Para um fragmento exclusivo do rádio, salve a tomada limpa em `originals/radio-fragments/`, rode `node packages/web/scripts/radio-voices/mix-call.mjs NOME.wav --fragment` e registre a chave em `radio-fragments/catalog.json`. Para fragmentos de tarefas, atualize o dicionário e seu catálogo.
4. Na raiz do repositório, rode `npm run radio:recordings`. O comando recompõe os dois pacotes e seus índices a partir das fontes locais. Comite fontes, índices e WAVs gerados juntos. A reprodução dá preferência à frase inteira e usa um único bip quando precisa juntar fragmentos. O servidor verifica o SHA-256 do pacote de tarefas antes de disponibilizá-lo.

## Essencial e Detalhado no GT7

Os avisos de ganho por setor juntam o prefixo do setor com um valor gravado em décimos.
Na bandeirada, o rádio pode acrescentar que a última volta foi a melhor ou citar o número de
uma volta anterior, até a volta 25. A transmissão composta usa um único bip de abertura e o
mesmo fechamento com chiado do restante do pacote.

Essencial é o padrão. Em Aprender pista ele prioriza o aviso de freada e permite até uma chamada por curva. Detalhado permite até três e acrescenta orientações de soltura, rolagem e retomada quando a referência, os pedais e a janela de áudio permitem. Em Ganhar tempo, o teto passa de uma para duas correções por volta. O Detalhado também pode confirmar que os pneus entraram na faixa depois de um alerta de frio.

As cinco ações de pedal têm chamadas completas. “Solta o freio” dura 1,62 s e “Volta no acelerador” dura 1,86 s, incluindo o bip e o fechamento. Com fim de zona conhecido, o Bono verifica se a gravação cabe até esse limite. Sem fim explícito, usa o tempo até o ponto mais 750 ms. A latência de saída também entra na decisão.

Há gravações completas para as três intensidades de freada nas seis distâncias de 50 a 300 m, em passos de 50 m. Há também uma tomada específica de 80% em 100 m. A chamada imediata “Freia” dura 1,38 s com o bip e excede a janela final de 0,80 s mesmo sem latência de saída.
