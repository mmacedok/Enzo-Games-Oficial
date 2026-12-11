# Enzo OS anos 90: áreas interativas e monitor

Painel da equipe (`admin.html`) com cara de computador de escritório dos anos 90. Este documento é o
contrato entre servidor, leitor e painel.

## 1. Áreas interativas

Caixa (normalmente invisível) desenhada em cima de uma página de gibi. Quando o leitor dispara o
gatilho, as ações rodam em ordem. Ficam no banco (tabela `areas`): salvar vale na hora, sem deploy, e
dá para criar antes de o capítulo ir ao ar.

### Formato (igual na API, no editor e no leitor)
```js
{
  id, comicId, chapterId,      // série: 'capitulo-3' / 'capitulo-3-unico'; spin-off: 'degustador' / '2'
  pagina,                      // -1 = capa; 0 = primeira página
  caixa: { x, y, l, a },       // % da imagem (0 a 100): esquerda, topo, largura, altura
  forma: 'retangulo' | 'elipse',
  nome,                        // só o painel vê (até 60)
  rotulo,                      // dica / leitor de tela (até 80, pode ser '')
  gatilho: 'clique' | 'duplo' | 'segurar' | 'passar' | 'aparecer',
  visual: 'invisivel' | 'brilho' | 'pulsar' | 'contorno',   // brilho = só ao passar o mouse
  cursor: 'mao' | 'lupa' | 'interrogacao' | 'normal',
  repeticao: 'sempre' | 'sessao' | 'uma-vez',
  publico: 'todos' | 'logados' | 'visitantes',
  inicia, termina,             // ms ou null
  ativo,                       // boolean
  acoes: [ { tipo, atraso, ...campos } ]   // 1 a 12; atraso em ms depois da ação anterior (0 a 60000)
}
```

### Ações
| tipo | campos |
|---|---|
| `som` | `arquivo`, `volume` 0–1, `repetir` bool, `aoRepetir`: `parar` \| `reiniciar` \| `sobrepor` |
| `musica` | `arquivo`, `volume`, `repetir`; trilha de fundo até trocar de capítulo (uma por vez, com fade) |
| `trilha` | `arquivo`, `volume`, `repetir`, `ate` (última página em que toca). Som grudado na página: ver abaixo. Sozinha na área; a caixa vira a página inteira |
| `parar-som` | (para sons e trilha) |
| `imagem` | `arquivo`, `modo`: `janela` \| `na-area` \| `tela-cheia`, `entrada`: `surgir` \| `pular` \| `girar` \| `deslizar` \| `susto`, `duracao` ms (0 = até fechar), `legenda` |
| `video` | `arquivo` (mp4/webm) ou `youtube` (id de 11 letras), `modo`: `janela` \| `tela-cheia` |
| `texto` | `texto` (até 500), `estilo`: `balao` \| `recordatorio` \| `grito` \| `bilhete` \| `erro-95`, `titulo`, `duracao` |
| `ir-pagina` | `pagina` (rola até ela, mesmo capítulo) |
| `ir-capitulo` | `comicId`, `chapterId`, `pagina` (opcional) |
| `link` | `url` (`https://...` ou página do site como `personagens.html#enzo`), `novaAba` bool |
| `efeito` | `efeito`: `tremer` \| `flash` \| `escuro` \| `negativo` \| `confete` \| `macarrao` \| `neve` \| `glitch` \| `zoom`, `duracao` |
| `vibrar` | `duracao` (celular) |
| `conquista` | `conquista` (id de js/conquistas.js) |
| `senha` | `pergunta`, `resposta`, `erro`; as ações seguintes só rodam se acertar. A resposta nunca sai do servidor: o leitor recebe só `pergunta` e `erro` e as ações seguintes chegam depois do acerto |
| `escolha` | `pergunta`, `opcoes`: 2 a 6 de `{ texto, acoes }` (cada botão roda as próprias ações; depois segue a lista) |
| `sorteio` | `opcoes`: 2 a 6 de `{ acoes }`; roda uma ao acaso |
| `copiar` | `texto` (vai para a área de transferência), `aviso` |
| `mostrar-area` | `area` (id de outra área do mesmo capítulo que estava escondida com `ativo` = true e `oculta` = true) |

Trilha da página: começa quando a página aparece e o volume acompanha o quanto dela está na tela (some com ela), com o
som abafando e o tom mudando com a distância (Doppler, por atraso variável no Web Audio). Uma página inteira à vista =
volume cheio. O leitor tem um botão para desligar; antes do primeiro toque o navegador não deixa tocar e o botão avisa.
No editor fica no quadro "Trilha sonora desta página", não em uma caixa.

`oculta` (bool, na área): começa desligada e só funciona depois que outra área a revela.

`arquivo` é sempre um caminho `assets/...` do próprio site (png, jpg, webp, gif, mp3, ogg, wav, m4a, mp4, webm).

`esperar` (bool, em `som`, `imagem`, `video` e `texto`): a próxima ação só roda quando esta terminar ou for fechada.
`senha` pública traz `passo` (índice na lista original); no máximo 80 áreas por capítulo.

### Testar no leitor
O editor abre `reader.html?previa=1&teste=…` num iframe e deixa em `window.EnzoTeste` o capítulo, as áreas (salvas ou não)
e as páginas a mostrar: só a da área, as vizinhas (trilha), todas com mudança ou o capítulo. Nada é contado nem gravado.

### Rotas
- `GET /api/site/areas?comic=&capitulo=` público: `{ areas }` ativas, dentro da data e do público, sem `nome`
  nem a `resposta` das senhas (nem as ações depois dela). Capítulo com linha `rascunho`/`agendado` futuro em
  `lancamentos`: só equipe e quem tem acesso antecipado recebem; os outros recebem lista vazia.
- `POST /api/site/areas/:id/senha` `{ resposta, passo }` → `{ certo, acoes }` (`passo` = índice da ação
  `senha`; ignora maiúsculas, acentos e espaços das pontas). Se `acoes` tiver outra senha, corta nela.
- `GET /api/admin/areas?comic=&capitulo=` tudo do capítulo; sem parâmetros: `{ resumo: [{ comicId, chapterId, total, ativas }] }`
- `POST /api/admin/areas` cria ou atualiza (com `id`) → `{ area }`. Vai ao `admin_log`.
- `POST /api/admin/areas/:id/apagar`
- `GET /api/admin/midia` → `{ arquivos: [{ path, tipo: 'imagem'|'som'|'video', nome, emUso, podeApagar }], configurado, modo }`
  (pastas `assets/interacoes` e `assets/audio/*`)
- `POST /api/admin/midia/arquivo` bytes crus, cabeçalho `X-Enzo-Upload: 1` → `{ sha, ext, tipo, bytes }` (máx. 15 MB, tipo pelos primeiros bytes)
- `POST /api/admin/midia/publicar` `{ arquivos: [{ sha, ext, nome }] }` → um commit só em
  `assets/interacoes/<nome>-<sha8>.<ext>` → `{ paths, modo }`
- `POST /api/admin/midia/apagar` `{ path }` (só `assets/interacoes/`, recusa 409 se alguma área usa)

## 2. Monitor

Todo mundo é contado, com ou sem login. Visitante = id aleatório do aparelho. Sem IP e sem texto digitado.

- `POST /api/eventos` `{ visitante, sessao, aparelho, origem, eventos: [{ tipo, pagina, comicId, chapterId, n, alvo, valor, ha }] }`
  até 30 por lote; `ha` = ms desde que aconteceu.
- Tipos: `pagina` (abriu página), `tempo` (segundos ativos), `capitulo` (abriu capítulo), `folha` (página `n` do
  gibi vista), `fim` (terminou), `area` (`alvo` = id da área), `clique` (`alvo` = rótulo do botão/link),
  `jogo`, `musica`, `busca`, `compartilhar`, `saida` (link externo), `erro` (erro de JavaScript), `outro`.
- `js/rastro.js` (todas as páginas públicas): `window.EnzoRastro.registrar(tipo, { comicId, chapterId, n, alvo, valor })`.
- `eventos` (bruto, 90 dias) e `eventos_dia` (contagem por dia, para sempre).
- `GET /api/admin/monitor/resumo|gibis|capitulo|acoes|aovivo|erros` (equipe), com `?dias=1|7|30|90` e `semEquipe=1`; `aovivo?depois=<id>` traz só o que é novo.

## 3. Funções, selos e autores

| Função | Onde fica | O que abre |
|---|---|---|
| Administrador | `users.cargo = 'admin'` (o dono vem de `ADMIN_EMAILS`) | tudo; só o dono cria ou tira administrador |
| Moderador | `users.cargo = 'moderador'` | cartas (tarja e apagar, menos as de administrador), banir e desbanir leitores (nunca alguém da equipe), leitores, Monitor do site, lançamentos, histórico disso |
| Autor | `users.autor` (junto com qualquer cargo) | publicar; páginas, áreas, lançamento e números **só dos capítulos em que tem crédito** |

- Rotas: `admin`, `moderador` e `autor` na definição da rota (api/handler.js). Quem confere o capítulo é
  `exigirAutoria` / `soMeus` (api/autores.js). Toda rota nova com `autor: true` precisa de uma das duas.
- Publicar (Autor): gibi novo; capítulo novo de gibi em que já tem crédito (a série principal conta como um
  gibi); substituir só o que é dele. O crédito de quem publicou entra sozinho.
- `POST /api/admin/users/:id/autor` `{ autor }` e `.../cargo` `{ cargo }` (administrador, no Perfil).
- `GET /api/site/autores?comic=&capitulo=` público, `GET /api/admin/autores` e `POST /api/admin/autores`
  `{ comic, capitulo, autores: [{ id, papel }] }` (administrador, em Gibis). Vários de uma vez:
  `POST /api/admin/autores/varios` `{ usuario, papel, capitulos: ['gibi/capítulo'] }` (soma, não tira ninguém).
- Selo público: a API manda `selos: ['admin' | 'moderador', 'autor']` em cartas, leitores, ficha, rankings e
  placar da Batalha; o desenho é `window.siteSelos(selos, curto)` (js/site.js). O quadro do fim do capítulo é js/autores.js.
