// O que cada objeto do quarto faz. O quarto é a página inicial (classico.html da raiz); SITE = raiz do site, QUARTO = esta pasta.
export const SITE = '/';
export const QUARTO = '/quarto/';

export const GAMES = {
    'italos-surfer': { title: "Italo's Surfer", url: `${SITE}italos-surfer.html` },
    degustador: { title: 'Degustador da Noite', url: `${QUARTO}tv/jogo.html?jogo=degustador` },
    cacada: { title: 'Caçada ao Inominável', url: `${QUARTO}tv/jogo.html?jogo=cacada` },
    flappy: { title: 'Flappy Enzo', url: `${QUARTO}tv/jogo.html?jogo=flappy` },
};

export const VIDEOS = {
    'macarronada-cosmica': { title: 'Macarronada Cósmica', url: `${SITE}assets/midia/videos/macarronada-cosmica.mp4` },
    'degustador-cidade': { title: 'Degustador da Noite', url: `${SITE}assets/midia/videos/degustador-cidade.mp4` },
};

export const MUSIC = `${SITE}assets/audio/musicas.json`;

// view: câmera do GLB (cam) ou direção e distância a partir do centro do objeto (x direita, y cima, z porta).
export const SPOTS = {
    tv: {
        label: 'TV e Super Nintendo', objects: ['click_tv', 'click_console'], view: { cam: 'cam_tv' },
        text: 'Escolha um cartucho para jogar na TV.',
    },
    videos: {
        label: 'Fitas de vídeo', objects: ['click_vhs', 'click_videocassete'], view: { of: 'click_vhs', dir: [1, 0.55, 0.12], distance: 1.35 },
        text: 'Escolha uma fita. Ela passa na TV.',
    },
    estante: {
        label: 'Estante de gibis', objects: ['click_estante'], view: { cam: 'cam_estante' },
        text: 'Todos os gibis do Enzo Games e dos spin-offs.',
        links: [['Ler os gibis', `${SITE}reader.html`], ['Lista de capítulos', `${SITE}classico.html`]],
    },
    mesa: {
        label: 'Mesa de desenho e mural', objects: ['click_mural', 'click_mesa'], view: { of: 'click_mural', dir: [-1, 0.12, 0.28], distance: 1.45, drop: 0.2 },
        text: 'Quem é quem no universo Enzo Games.',
        links: [['Ver personagens', `${SITE}personagens.html`]],
    },
    musica: {
        label: 'Toca-discos', objects: ['click_tocadiscos'], view: { of: 'click_tocadiscos', dir: [0.3, 0.55, 1], distance: 1.05 },
        text: '',
    },
    baralho: {
        label: 'Baralho Enzo', objects: ['click_baralho'], view: { of: 'click_baralho', dir: [-0.35, 1, 0.6], distance: 0.95 },
        text: 'Suas cartas ficam na sua ficha (precisa entrar com o Google).',
        frame: ['Abrir o Baralho', `${QUARTO}tv/jogo.html?jogo=baralho`],
    },
};

export const CLARABOIA = { label: 'Claraboia', view: { cam: 'cam_claraboia' }, text: 'A tarde caindo lá fora.' };
