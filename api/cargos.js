// ============================================================================
// Funções da equipe. Quem está em ADMIN_EMAILS é o "dono" (sempre administrador, ninguém muda).
//   Administrador (users.cargo = 'admin')      tudo; só o dono dá ou tira
//   Moderador     (users.cargo = 'moderador')  cartas dos leitores (tarja e apagar), leitores, Monitor, lançamentos,
//                                              e lê capítulos escondidos (?previa=1)
//   Autor         (users.autor)                publica capítulos e mexe só nos que têm o crédito dele: páginas, áreas
//                                              interativas, lançamento e números (api/autores.js)
// Autor é à parte: a mesma pessoa pode ser moderadora e autora. O selo de cada função aparece no site (js/selos.js).
// Sem dependências, para o api/auth.js e o api/admin.js usarem sem importar um ao outro.
// ============================================================================
const CARGOS = ['moderador', 'admin'];

const emailDe = (usuario) => String(usuario?.email || '').toLowerCase();
const ehDono = (config, usuario) => Boolean(usuario?.email) && config.admins.has(emailDe(usuario));
const ehAdmin = (config, usuario) => ehDono(config, usuario) || usuario?.cargo === 'admin';
const ehModerador = (config, usuario) => !ehAdmin(config, usuario) && usuario?.cargo === 'moderador';
const ehAutor = (usuario) => usuario?.autor === true;
/** 'dono' | 'admin' | 'moderador' | null */
const cargoDe = (config, usuario) => (ehDono(config, usuario) ? 'dono' : ehAdmin(config, usuario) ? 'admin' : ehModerador(config, usuario) ? 'moderador' : null);
/** Selos públicos da conta (a linha precisa de email, cargo e autor): ['admin' | 'moderador', 'autor']. */
const selosDe = (config, usuario) => [
    ...(ehAdmin(config, usuario) ? ['admin'] : ehModerador(config, usuario) ? ['moderador'] : []),
    ...(ehAutor(usuario) ? ['autor'] : []),
];

module.exports = { CARGOS, ehDono, ehAdmin, ehModerador, ehAutor, cargoDe, selosDe };
