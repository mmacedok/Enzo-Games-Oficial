// ============================================================================
// Esquema do banco (Postgres: Neon/Netlify DB em produção, PGlite no
// computador e nos testes). Tempos em milissegundos (Date.now()).
// Um comando por item: o driver HTTP do Neon roda um de cada vez.
// Só crie coisas com IF NOT EXISTS: o esquema roda a cada início do servidor.
// ============================================================================
module.exports = [
    `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        google_id TEXT UNIQUE NOT NULL,
        email TEXT NOT NULL,
        display_name TEXT NOT NULL,
        avatar_url TEXT,
        role TEXT NOT NULL DEFAULT 'player',
        created_at BIGINT NOT NULL,
        last_login_at BIGINT NOT NULL
    )`,
    // Fala do balão na Ficha do Leitor (pública; null = fala sorteada do Enzo).
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS fala TEXT',
    // Censura (tarja do Cabo Côco) liberada para esta conta. Só o admin muda, pelo terminal (`censura on|off`).
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS censura_liberada BOOLEAN NOT NULL DEFAULT FALSE',
    // Tag "os de verdade": o admin liga na ficha da conta; quem tem escolhe entre as versões (Revs) dos capítulos (api/revs.js).
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS de_verdade BOOLEAN NOT NULL DEFAULT FALSE',
    // cargo da equipe: 'moderador' | 'admin' (o dono vem de ADMIN_EMAILS; ver api/cargos.js)
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS cargo TEXT',
    // função Autor: publica gibis e mexe nos capítulos em que tem crédito (capitulo_autores)
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS autor BOOLEAN NOT NULL DEFAULT FALSE',
    // nome que a equipe escolheu para a conta (o login do Google não sobrescreve); nome_google guarda o original
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS nome_google TEXT',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS nome_editado BOOLEAN NOT NULL DEFAULT FALSE',
    'CREATE INDEX IF NOT EXISTS idx_users_last_login ON users(last_login_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_users_created ON users(created_at)',
    // id = HMAC-SHA256 do token do cookie: vazar o banco não entrega sessões.
    `CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at BIGINT NOT NULL,
        created_at BIGINT NOT NULL
    )`,
    // lembrar = "chave do aparelho": guardada no localStorage, só serve para pedir uma sessão nova quando o cookie some (api/auth.js, /api/auth/restaurar).
    'ALTER TABLE sessions ADD COLUMN IF NOT EXISTS lembrar BOOLEAN NOT NULL DEFAULT FALSE',
    'CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at)',
    'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)',
    // verified = passou pelo anti-cheat. Recordes trazidos do localStorage
    // (convidado) ficam com verified = false: contam no perfil, não no ranking.
    `CREATE TABLE IF NOT EXISTS game_scores (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        game_id TEXT NOT NULL,
        score INTEGER NOT NULL,
        duration_ms BIGINT NOT NULL,
        verified BOOLEAN NOT NULL DEFAULT TRUE,
        client_metadata TEXT,
        created_at BIGINT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS idx_game_leaderboard ON game_scores(game_id, verified, score DESC)',
    'CREATE INDEX IF NOT EXISTS idx_user_best_score ON game_scores(user_id, game_id, score DESC)',
    'CREATE INDEX IF NOT EXISTS idx_game_scores_created ON game_scores(created_at DESC)',
    `CREATE TABLE IF NOT EXISTS game_runs (
        run_token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        game_id TEXT NOT NULL,
        started_at BIGINT NOT NULL,
        expires_at BIGINT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS idx_game_runs_user ON game_runs(user_id, started_at)',
    'CREATE INDEX IF NOT EXISTS idx_game_runs_expires ON game_runs(expires_at)',
    `CREATE TABLE IF NOT EXISTS reading_progress (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        comic_id TEXT NOT NULL,
        chapter_id TEXT NOT NULL,
        last_page INTEGER NOT NULL DEFAULT 0,
        zoom_level REAL NOT NULL DEFAULT 1.0,
        completed BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at BIGINT NOT NULL,
        PRIMARY KEY (user_id, comic_id, chapter_id)
    )`,
    `CREATE TABLE IF NOT EXISTS user_achievements (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        achievement_id TEXT NOT NULL,
        unlocked_at BIGINT NOT NULL,
        PRIMARY KEY (user_id, achievement_id)
    )`,
    // Histórico do painel admin (quem mexeu em quê).
    `CREATE TABLE IF NOT EXISTS admin_log (
        id TEXT PRIMARY KEY,
        admin_id TEXT,
        acao TEXT NOT NULL,
        alvo TEXT,
        detalhe TEXT,
        created_at BIGINT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS idx_admin_log_created ON admin_log(created_at)',
    // De onde vieram as ações sensíveis (api/acessos.js). Some sozinho depois de 60 dias.
    `CREATE TABLE IF NOT EXISTS acessos (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        ip TEXT,
        pais TEXT,
        estado TEXT,
        cidade TEXT,
        evento TEXT NOT NULL,
        pagina TEXT,
        created_at BIGINT NOT NULL
    )`,
    // Operadora do IP (ex.: Claro, Vivo); coluna acrescentada depois da tabela já estar no ar.
    'ALTER TABLE acessos ADD COLUMN IF NOT EXISTS operadora TEXT',
    // Coordenadas aproximadas do IP (mapa-radar do terminal admin).
    'ALTER TABLE acessos ADD COLUMN IF NOT EXISTS aparelho TEXT',
    'ALTER TABLE acessos ADD COLUMN IF NOT EXISTS lat REAL',
    'ALTER TABLE acessos ADD COLUMN IF NOT EXISTS lon REAL',
    'CREATE INDEX IF NOT EXISTS idx_acessos_user ON acessos(user_id, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_acessos_ip ON acessos(ip, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_acessos_created ON acessos(created_at)',
    // Gibis com `hidden: true` no catálogo que um admin já revelou (comando `reveal` do terminal).
    `CREATE TABLE IF NOT EXISTS gibis_revelados (
        comic_id TEXT PRIMARY KEY,
        created_at BIGINT NOT NULL
    )`,
    // Estado de cada capítulo (api/lancamentos.js): publicar, agendar ou esconder sem deploy.
    `CREATE TABLE IF NOT EXISTS lancamentos (
        comic_id TEXT NOT NULL,
        chapter_id TEXT NOT NULL,
        estado TEXT NOT NULL,
        publicar_em BIGINT,
        publicado_em BIGINT,
        aviso BOOLEAN NOT NULL DEFAULT FALSE,
        atualizado_por TEXT,
        atualizado_em BIGINT NOT NULL,
        PRIMARY KEY (comic_id, chapter_id)
    )`,
    // Acesso antecipado: leitores específicos que veem um capítulo ainda escondido ou agendado (api/lancamentos.js).
    `CREATE TABLE IF NOT EXISTS lancamentos_acesso (
        comic_id TEXT NOT NULL,
        chapter_id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        dado_em BIGINT NOT NULL,
        PRIMARY KEY (comic_id, chapter_id, user_id)
    )`,
    // Cartas dos Leitores (api/comentarios.js). censuras = JSON [[inicio, fim], ...];
    // apagar é "soft delete" (apagado_em), para o histórico saber o que saiu.
    `CREATE TABLE IF NOT EXISTS comments (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        comic_id TEXT NOT NULL,
        chapter_id TEXT NOT NULL,
        texto TEXT NOT NULL,
        censuras TEXT,
        apagado_em BIGINT,
        apagado_por TEXT,
        created_at BIGINT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS idx_comments_capitulo ON comments(comic_id, chapter_id, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_comments_usuario ON comments(user_id, created_at)',
    // Baralho Enzo (api/baralho.js). Sem transações (o driver do Neon roda um
    // comando por vez): cada operação com dinheiro é UM comando (CTE), com a
    // condição de saldo no próprio UPDATE.
    `CREATE TABLE IF NOT EXISTS carteira (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        creditos BIGINT NOT NULL DEFAULT 0 CHECK (creditos >= 0),
        po BIGINT NOT NULL DEFAULT 0 CHECK (po >= 0),
        boas_vindas BOOLEAN NOT NULL DEFAULT FALSE,
        created_at BIGINT NOT NULL
    )`,
    // Todo ganho e gasto: moeda = 'creditos' | 'po'; motivo = partida, compra, po, admin.
    `CREATE TABLE IF NOT EXISTS extrato (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        moeda TEXT NOT NULL,
        delta BIGINT NOT NULL,
        motivo TEXT NOT NULL,
        ref TEXT,
        created_at BIGINT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS idx_extrato_usuario ON extrato(user_id, created_at)',
    // Inventário = pacotes com aberto_em IS NULL. resultado = JSON com os ids das cartas.
    `CREATE TABLE IF NOT EXISTS pacotes (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tipo TEXT NOT NULL,
        origem TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        aberto_em BIGINT,
        resultado TEXT
    )`,
    'CREATE INDEX IF NOT EXISTS idx_pacotes_usuario ON pacotes(user_id, aberto_em)',
    // Pacote diário: último dia (AAAA-MM-DD, Brasília) e dias seguidos.
    'ALTER TABLE carteira ADD COLUMN IF NOT EXISTS diario_dia TEXT',
    'ALTER TABLE carteira ADD COLUMN IF NOT EXISTS diario_seq INTEGER NOT NULL DEFAULT 0',
    // Presentes de uma vez só por conta (PRESENTES_UNICOS e 'visitante').
    `CREATE TABLE IF NOT EXISTS presentes (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        presente_id TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        PRIMARY KEY (user_id, presente_id)
    )`,
    // Pacotes de boas-vindas abertos por visitante sem login. id = código guardado no
    // navegador; ao entrar, as cartas vão para a conta (uma vez: resgatado_por).
    // resultado = JSON [{ tipo, cartas: [ids] }].
    `CREATE TABLE IF NOT EXISTS pacotes_visitante (
        id TEXT PRIMARY KEY,
        resultado TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        resgatado_por TEXT REFERENCES users(id) ON DELETE SET NULL,
        resgatado_em BIGINT
    )`,
    'CREATE INDEX IF NOT EXISTS idx_pacotes_visitante_data ON pacotes_visitante(created_at)',
    `CREATE TABLE IF NOT EXISTS colecao (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        card_id TEXT NOT NULL,
        qtd INTEGER NOT NULL CHECK (qtd >= 1),
        primeira_em BIGINT NOT NULL,
        PRIMARY KEY (user_id, card_id)
    )`,
    // ---- Batalha dos Torados online (api/tcg.js) ----------------------------
    // Sala com código: some em 15 min se ninguém entrar.
    `CREATE TABLE IF NOT EXISTS tcg_salas (
        codigo TEXT PRIMARY KEY,
        criador TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        deck TEXT NOT NULL,
        criado_em BIGINT NOT NULL,
        expira_em BIGINT NOT NULL,
        partida_id TEXT
    )`,
    'CREATE INDEX IF NOT EXISTS idx_tcg_salas_criador ON tcg_salas(criador)',
    // A limpeza apaga por expira_em (api/tcg.js) e isso roda a cada sala/partida criada.
    'CREATE INDEX IF NOT EXISTS idx_tcg_salas_expira ON tcg_salas(expira_em)',
    // estado = partida completa, com a sorte: NUNCA sai do servidor (o navegador recebe visaoDe).
    // versao sobe a cada jogada e trava duas jogadas ao mesmo tempo (UPDATE ... WHERE versao = ?).
    `CREATE TABLE IF NOT EXISTS tcg_partidas (
        id TEXT PRIMARY KEY,
        jogador_a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        jogador_b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        deck_a TEXT NOT NULL,
        deck_b TEXT NOT NULL,
        estado TEXT NOT NULL,
        versao INTEGER NOT NULL DEFAULT 0,
        regras INTEGER NOT NULL,
        prazo BIGINT NOT NULL,
        estouros_a INTEGER NOT NULL DEFAULT 0,
        estouros_b INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'jogando',
        vencedor INTEGER,
        motivo TEXT,
        criado_em BIGINT NOT NULL,
        atualizado_em BIGINT NOT NULL
    )`,
    // Deck customizado de cada jogador (montado com a coleção; api/tcg.js, /api/tcg/deck).
    `CREATE TABLE IF NOT EXISTS tcg_deck_custom (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        cartas TEXT NOT NULL,
        atualizado_em BIGINT NOT NULL
    )`,
    // Deck listado ("Decks de players"): nome, descrição curta e se outros jogadores podem ver e copiar.
    'ALTER TABLE tcg_deck_custom ADD COLUMN IF NOT EXISTS nome TEXT',
    'ALTER TABLE tcg_deck_custom ADD COLUMN IF NOT EXISTS descricao TEXT',
    'ALTER TABLE tcg_deck_custom ADD COLUMN IF NOT EXISTS publico BOOLEAN NOT NULL DEFAULT FALSE',
    'ALTER TABLE tcg_deck_custom ADD COLUMN IF NOT EXISTS publicado_em BIGINT',
    'ALTER TABLE tcg_deck_custom ADD COLUMN IF NOT EXISTS copias INTEGER NOT NULL DEFAULT 0',
    'CREATE INDEX IF NOT EXISTS idx_tcg_deck_publico ON tcg_deck_custom(publico, publicado_em)',
    // Decks postados pelo admin em "Decks de players" (oficiais): vários, independentes do deck pessoal de cada conta.
    `CREATE TABLE IF NOT EXISTS tcg_decks_postados (
        id TEXT PRIMARY KEY,
        autor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        nome TEXT NOT NULL,
        descricao TEXT NOT NULL DEFAULT '',
        cartas TEXT NOT NULL,
        copias INTEGER NOT NULL DEFAULT 0,
        criado_em BIGINT NOT NULL
    )`,
    // Quando o deck da sala/partida é o customizado (deck = 'custom'), a lista de cartas vai junto (foto do momento).
    'ALTER TABLE tcg_salas ADD COLUMN IF NOT EXISTS lista TEXT',
    'ALTER TABLE tcg_partidas ADD COLUMN IF NOT EXISTS lista_a TEXT',
    'ALTER TABLE tcg_partidas ADD COLUMN IF NOT EXISTS lista_b TEXT',
    // Revanche: cada jogador marca que quer; com os dois, nasce outra partida (lados trocados) em revanche_id.
    'ALTER TABLE tcg_partidas ADD COLUMN IF NOT EXISTS revanche_a BOOLEAN NOT NULL DEFAULT FALSE',
    'ALTER TABLE tcg_partidas ADD COLUMN IF NOT EXISTS revanche_b BOOLEAN NOT NULL DEFAULT FALSE',
    'ALTER TABLE tcg_partidas ADD COLUMN IF NOT EXISTS revanche_id TEXT',
    // Comentários da partida (chat de quem joga e de quem assiste): só existem enquanto ela dura,
    // o servidor apaga tudo quando a partida termina (api/tcg.js, registrarResultado).
    `CREATE TABLE IF NOT EXISTS tcg_comentarios (
        n BIGSERIAL PRIMARY KEY,
        partida_id TEXT NOT NULL REFERENCES tcg_partidas(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        nome TEXT NOT NULL,
        lado INTEGER,
        texto TEXT NOT NULL,
        criado_em BIGINT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS idx_tcg_comentarios_partida ON tcg_comentarios(partida_id, n)',
    'CREATE INDEX IF NOT EXISTS idx_tcg_partidas_a ON tcg_partidas(jogador_a, status)',
    'CREATE INDEX IF NOT EXISTS idx_tcg_partidas_b ON tcg_partidas(jogador_b, status)',
    'CREATE INDEX IF NOT EXISTS idx_tcg_partidas_criado ON tcg_partidas(criado_em)',
    // A limpeza apaga as partidas terminadas por atualizado_em (api/tcg.js, limpar()).
    'CREATE INDEX IF NOT EXISTS idx_tcg_partidas_atualizado ON tcg_partidas(atualizado_em)',
    // n = versão da partida depois da jogada; eventos completos (filtrados por jogador na leitura).
    `CREATE TABLE IF NOT EXISTS tcg_jogadas (
        partida_id TEXT NOT NULL REFERENCES tcg_partidas(id) ON DELETE CASCADE,
        n INTEGER NOT NULL,
        jogador INTEGER NOT NULL,
        jogada TEXT NOT NULL,
        eventos TEXT NOT NULL,
        automatica BOOLEAN NOT NULL DEFAULT FALSE,
        criado_em BIGINT NOT NULL,
        PRIMARY KEY (partida_id, n)
    )`,
    // Fica para sempre (pequeno): a partida e as jogadas somem 7 dias depois do fim.
    `CREATE TABLE IF NOT EXISTS tcg_resultados (
        partida_id TEXT PRIMARY KEY,
        vencedor TEXT,
        perdedor TEXT,
        decks TEXT NOT NULL,
        turnos INTEGER NOT NULL,
        motivo TEXT,
        fim_em BIGINT NOT NULL
    )`,
    // Os dois jogadores (o empate não tem vencedor/perdedor, mas conta no placar).
    'ALTER TABLE tcg_resultados ADD COLUMN IF NOT EXISTS jogador_a TEXT',
    'ALTER TABLE tcg_resultados ADD COLUMN IF NOT EXISTS jogador_b TEXT',
    'CREATE INDEX IF NOT EXISTS idx_tcg_resultados_vencedor ON tcg_resultados(vencedor)',
    'CREATE INDEX IF NOT EXISTS idx_tcg_resultados_perdedor ON tcg_resultados(perdedor)',
    // visto_em: a tela de espera de quem criou a sala renova; a lista de salas abertas só mostra
    // sala com dono esperando de verdade (quem fechou a aba some da lista em segundos).
    'ALTER TABLE tcg_salas ADD COLUMN IF NOT EXISTS visto_em BIGINT',
    // Visualizações de capítulo por leitor (api/leituras.js): só a equipe vê.
    `CREATE TABLE IF NOT EXISTS leituras (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        comic_id TEXT NOT NULL,
        chapter_id TEXT NOT NULL,
        visualizacoes INTEGER NOT NULL DEFAULT 1,
        primeira_em BIGINT NOT NULL,
        ultima_em BIGINT NOT NULL,
        PRIMARY KEY (user_id, comic_id, chapter_id)
    )`,
    'CREATE INDEX IF NOT EXISTS idx_leituras_ultima ON leituras(ultima_em)',
    // Áreas interativas das páginas (api/areas.js; formato em docs/PAINEL-90.md). caixa, acoes e opcoes = JSON.
    `CREATE TABLE IF NOT EXISTS areas (
        id TEXT PRIMARY KEY,
        comic_id TEXT NOT NULL,
        chapter_id TEXT NOT NULL,
        pagina INTEGER NOT NULL,
        caixa TEXT NOT NULL,
        nome TEXT NOT NULL,
        opcoes TEXT NOT NULL,
        acoes TEXT NOT NULL,
        ativo BOOLEAN NOT NULL DEFAULT TRUE,
        inicia BIGINT,
        termina BIGINT,
        criado_por TEXT,
        criado_em BIGINT NOT NULL,
        atualizado_em BIGINT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS idx_areas_capitulo ON areas(comic_id, chapter_id, pagina)',
    // Quem fez cada capítulo (api/autores.js). papel = "Roteiro", "Arte"... (texto livre, opcional).
    `CREATE TABLE IF NOT EXISTS capitulo_autores (
        comic_id TEXT NOT NULL,
        chapter_id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        papel TEXT,
        ordem INTEGER NOT NULL DEFAULT 0,
        criado_em BIGINT NOT NULL,
        PRIMARY KEY (comic_id, chapter_id, user_id)
    )`,
    'CREATE INDEX IF NOT EXISTS idx_capitulo_autores_user ON capitulo_autores(user_id)',
    // Monitor (api/eventos.js): tudo o que se faz no site, com ou sem login. Bruto por 90 dias, sem IP.
    `CREATE TABLE IF NOT EXISTS eventos (
        id BIGSERIAL PRIMARY KEY,
        tipo TEXT NOT NULL,
        visitante TEXT NOT NULL,
        sessao TEXT NOT NULL,
        user_id TEXT,
        pagina TEXT,
        comic_id TEXT,
        chapter_id TEXT,
        n INTEGER,
        alvo TEXT,
        valor INTEGER,
        aparelho TEXT,
        origem TEXT,
        created_at BIGINT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS idx_eventos_created ON eventos(created_at)',
    'CREATE INDEX IF NOT EXISTS idx_eventos_tipo ON eventos(tipo, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_eventos_capitulo ON eventos(comic_id, chapter_id, created_at)',
    // Contagem por dia (dia = AAAA-MM-DD em Fortaleza), para sempre. chave = detalhe do tipo ('' se não tem).
    `CREATE TABLE IF NOT EXISTS eventos_dia (
        dia TEXT NOT NULL,
        tipo TEXT NOT NULL,
        comic_id TEXT NOT NULL DEFAULT '',
        chapter_id TEXT NOT NULL DEFAULT '',
        chave TEXT NOT NULL DEFAULT '',
        total BIGINT NOT NULL DEFAULT 0,
        soma BIGINT NOT NULL DEFAULT 0,
        PRIMARY KEY (dia, tipo, comic_id, chapter_id, chave)
    )`,
    // Feedback dos leitores (api/feedback.js). estado = JSON do retrato da página; remetente = conta ou aparelho.
    `CREATE TABLE IF NOT EXISTS feedbacks (
        id TEXT PRIMARY KEY,
        tipo TEXT NOT NULL,
        texto TEXT NOT NULL,
        estado TEXT NOT NULL,
        remetente TEXT NOT NULL,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        versao TEXT,
        criado_em BIGINT NOT NULL,
        feito_em BIGINT
    )`,
    'CREATE INDEX IF NOT EXISTS idx_feedbacks_criado ON feedbacks(criado_em)',
];
