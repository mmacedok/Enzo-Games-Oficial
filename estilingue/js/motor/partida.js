// Simulação de uma fase: física (planck/Box2D), dano, poderes e fim de jogo.
// Sem DOM nem Math.random: o mesmo código roda no navegador e no robô de teste.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});
  const pl = () => globalThis.planck;

  const PASSO = 1 / 60;
  const ESTILINGUE = { x: 3, y: 3.2 };
  const ESQUERDA = ESTILINGUE.x - 4.6; // borda esquerda do mapa
  const ALCANCE = 2.2; // quanto o elástico estica (m)
  const V_MAX = 22; // velocidade com o elástico no máximo (m/s)
  const V_MIN_DANO = 1.7;
  const BONUS_HEROI_SOBRANDO = 10000;

  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  function sorteador(semente) {
    let a = semente >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class Partida {
    constructor(fase, mundo) {
      const { World, Vec2 } = pl();
      this.fase = fase;
      this.mundo = mundo;
      this.gravidade = mundo.gravidade ?? 10;
      this.vento = fase.vento ?? 0;
      this.rng = sorteador(fase.semente ?? 1);
      this.world = new World({ gravity: Vec2(0, -this.gravidade) });
      this.entidades = [];
      this.eventos = [];
      this.efeitos = []; // poderes em andamento
      this.zonas = []; // líquidos
      this.portais = [];
      this.moveis = [];
      this.mortos = [];
      this.teleportes = [];
      this.pontos = 0;
      this.tempo = 0;
      this.fila = fase.herois.slice();
      this.heroi = null; // herói em voo
      this.estado = 'mirando'; // mirando | voando | fim
      this.venceu = null;
      this.direita = 20;
      this.topo = 12;
      this.danoLigado = false;

      this._chao();
      for (const p of fase.pecas) this._peca(p);
      this.limite = this.direita + 1.8; // borda direita do mapa
      this._paredes();
      this._ouvirContatos();
      // Assenta as construções antes de a fase começar, sem dano.
      for (let i = 0; i < 90; i++) this.world.step(PASSO, 8, 3);
      this.eventos.length = 0;
      this.danoLigado = true;
      for (const e of this.entidades) if (e.tipo === 'esteira') this._acordarVizinhos(e.corpo);
      this.totais = this._totais();
    }

    // ---------- montagem ----------
    _chao() {
      const { Box, Vec2 } = pl();
      const corpo = this.world.createBody({ position: Vec2(30, -2) });
      corpo.createFixture(Box(80, 2), { friction: 0.8 });
      corpo.setUserData({ tipo: 'chao', vivo: true });
    }

    // Paredes invisíveis nas bordas da tela: nada sai do mapa.
    _paredes() {
      const { Box, Vec2 } = pl();
      for (const x of [ESQUERDA - 0.5, this.limite + 0.5]) {
        const corpo = this.world.createBody({ position: Vec2(x, 100) });
        corpo.createFixture(Box(0.5, 100), { friction: 0.3, restitution: 0.25 });
        corpo.setUserData({ tipo: 'chao', vivo: true });
      }
    }

    _registrar(ent, corpo) {
      ent.corpo = corpo;
      ent.vivo = true;
      corpo.setUserData(ent);
      this.entidades.push(ent);
      return ent;
    }

    _peca(p) {
      const { Box, Circle, Polygon, Vec2 } = pl();
      const raio = p.t === 'vilao' ? ET.VILOES[p.tipo].raio : 0.5;
      const largura = p.w ?? raio * 2;
      const altura = p.h ?? raio * 2;
      this.direita = Math.max(this.direita, p.x + largura / 2);
      this.topo = Math.max(this.topo, p.y + altura);

      if (p.t === 'bloco') {
        const m = ET.MATERIAIS[p.mat];
        const corpo = this.world.createBody({ type: 'dynamic', position: Vec2(p.x, p.y + p.h / 2), angle: p.ang ?? 0 });
        const [meiaL, meiaA] = [p.w / 2, p.h / 2];
        const forma = p.forma === 'circulo' ? Circle(meiaL)
          : p.forma === 'triangulo' ? Polygon([Vec2(-meiaL, -meiaA), Vec2(meiaL, -meiaA), Vec2(0, meiaA)])
            : Box(meiaL - 0.002, meiaA - 0.002);
        corpo.createFixture(forma, { density: m.densidade, friction: m.atrito, restitution: m.quique ?? 0.05 });
        if (p.forma === 'circulo') corpo.setAngularDamping(1.2);
        const vida = m.resistencia * (0.7 + 0.3 * Math.min(p.w * p.h, 4));
        return this._registrar({ tipo: 'bloco', mat: p.mat, w: p.w, h: p.h, forma: p.forma, arte: p.arte, vida, vidaMax: vida, pontos: m.pontos }, corpo);
      }
      if (p.t === 'vilao') return this._vilao(p.tipo, p.x, p.y);
      if (p.t === 'tnt') {
        const corpo = this.world.createBody({ type: 'dynamic', position: Vec2(p.x, p.y + 0.45) });
        corpo.createFixture(Box(0.45, 0.45), { density: 1, friction: 0.7 });
        return this._registrar({ tipo: 'tnt', w: 0.9, h: 0.9, vida: 7, vidaMax: 7, pontos: 1000 }, corpo);
      }
      if (p.t === 'terreno') {
        const corpo = this.world.createBody({ position: Vec2(p.x, p.y + p.h / 2), angle: p.ang ?? 0 });
        corpo.createFixture(Box(p.w / 2, p.h / 2), { friction: 0.8 });
        return this._registrar({ tipo: 'terreno', w: p.w, h: p.h }, corpo);
      }
      if (p.t === 'mola') {
        const corpo = this.world.createBody({ position: Vec2(p.x, p.y + 0.2), angle: p.ang ?? 0 });
        corpo.createFixture(Box(p.w / 2, 0.2), { friction: 0.4 });
        return this._registrar({ tipo: 'mola', w: p.w, h: 0.4, forca: p.forca ?? 15 }, corpo);
      }
      if (p.t === 'esteira') {
        const corpo = this.world.createBody({ position: Vec2(p.x, p.y + 0.25) });
        corpo.createFixture(Box(p.w / 2, 0.25), { friction: 0.9 });
        return this._registrar({ tipo: 'esteira', w: p.w, h: 0.5, vel: p.vel ?? 3 }, corpo);
      }
      if (p.t === 'movel') {
        const corpo = this.world.createBody({ type: 'kinematic', position: Vec2(p.x, p.y + p.h / 2) });
        corpo.createFixture(Box(p.w / 2, p.h / 2), { friction: 0.8 });
        const ent = this._registrar({ tipo: 'terreno', movel: true, w: p.w, h: p.h, x0: p.x, y0: p.y + p.h / 2, dx: p.dx ?? 0, dy: p.dy ?? 0, periodo: p.periodo ?? 4 }, corpo);
        this.moveis.push(ent);
        return ent;
      }
      if (p.t === 'pendulo') {
        // Bloco pendurado por uma corda num ponto fixo (lustres, caixas de guindaste).
        const { DistanceJoint } = pl();
        const ancora = this.world.createBody({ position: Vec2(p.x, p.y + p.corda) });
        const bola = this._peca(p.peca);
        const junta = this.world.createJoint(DistanceJoint({}, ancora, bola.corpo, Vec2(p.x, p.y + p.corda), bola.corpo.getPosition()));
        bola.corda = { x: p.x, y: p.y + p.corda, junta };
        this.topo = Math.max(this.topo, p.y + p.corda);
        return bola;
      }
      if (p.t === 'liquido') {
        this.zonas.push({ x: p.x, y: p.y, w: p.w, h: p.h, cor: p.cor });
        return null;
      }
      if (p.t === 'portal') {
        this.portais.push({ ax: p.x, ay: p.y, bx: p.bx, by: p.by, r: 0.9, espera: 0 });
        this.direita = Math.max(this.direita, p.bx + 1);
        this.topo = Math.max(this.topo, p.y + 1, p.by + 1);
        return null;
      }
      throw new Error('peça desconhecida: ' + p.t);
    }

    _vilao(tipo, x, yBase) {
      const { Polygon, Vec2 } = pl();
      const def = ET.VILOES[tipo];
      if (!def) throw new Error('vilão desconhecido: ' + tipo);
      const r = def.raio;
      const vertices = [];
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4;
        vertices.push(Vec2((Math.cos(a) * r) / Math.cos(Math.PI / 8), (Math.sin(a) * r) / Math.cos(Math.PI / 8)));
      }
      const corpo = this.world.createBody({ type: 'dynamic', position: Vec2(x, yBase + r), angularDamping: 2 });
      corpo.createFixture(Polygon(vertices), { density: def.chefe ? 1.4 : 1, friction: 0.8, restitution: 0.05 });
      return this._registrar({ tipo: 'vilao', vilao: tipo, def, r, vida: def.vida, vidaMax: def.vida, pontos: def.pontos, chefe: !!def.chefe, escudo: 0, usouTruque: false }, corpo);
    }

    _totais() {
      let viloes = 0;
      let blocos = 0;
      for (const e of this.entidades) {
        if (e.tipo === 'vilao') viloes += e.pontos;
        else if (e.pontos) blocos += e.pontos;
      }
      return { viloes, blocos };
    }

    // Pontuação para 2 e 3 estrelas: três pedem destruição boa e heróis sobrando.
    metas() {
      if (this.fase.metas) return this.fase.metas;
      const { viloes, blocos } = this.totais;
      const herois = this.fase.herois.length;
      const redondo = (n) => Math.round(n / 500) * 500;
      const duas = redondo(viloes + blocos * 0.25 + Math.max(0, herois - 3) * BONUS_HEROI_SOBRANDO + 5000);
      const tres = redondo(viloes + blocos * 0.4 + Math.max(1, herois - 2) * BONUS_HEROI_SOBRANDO);
      return [duas, Math.max(tres, duas + 4000)];
    }

    estrelas() {
      if (!this.venceu) return 0;
      const [duas, tres] = this.metas();
      return this.pontos >= tres ? 3 : this.pontos >= duas ? 2 : 1;
    }

    viloesVivos() {
      return this.entidades.reduce((n, e) => n + (e.vivo && e.tipo === 'vilao' ? 1 : 0), 0);
    }

    _emitir(tipo, dados) {
      this.eventos.push(Object.assign({ tipo }, dados));
    }

    // ---------- contatos e dano ----------
    _ouvirContatos() {
      this.world.on('pre-solve', (contato, anterior) => {
        const a = contato.getFixtureA().getBody();
        const b = contato.getFixtureB().getBody();
        const ea = a.getUserData();
        const eb = b.getUserData();
        if (!ea || !eb) return;
        if (!ea.vivo || !eb.vivo) {
          contato.setEnabled(false);
          return;
        }
        if ((ea.tipo === 'esteira' || eb.tipo === 'esteira') && this.danoLigado) {
          const esteira = ea.tipo === 'esteira' ? ea : eb;
          const normal = contato.getWorldManifold(null);
          const sinal = normal && normal.normal.y * (ea === esteira ? 1 : -1) < 0 ? -1 : 1;
          contato.setTangentSpeed(esteira.vel * sinal);
        }
        if (anterior.pointCount > 0) return; // só o instante da batida conta
        if (ea.fultonAte) ea.fultonAte = 0;
        if (eb.fultonAte) eb.fultonAte = 0;
        const wm = contato.getWorldManifold(null);
        if (!wm || !wm.points.length) return;
        const ponto = wm.points[0];
        const va = a.getLinearVelocityFromWorldPoint(ponto);
        const vb = b.getLinearVelocityFromWorldPoint(ponto);
        const batida = Math.abs((vb.x - va.x) * wm.normal.x + (vb.y - va.y) * wm.normal.y);
        const mola = ea.tipo === 'mola' ? ea : eb.tipo === 'mola' ? eb : null;
        if (mola) {
          const outro = mola === ea ? b : a;
          if (outro.isDynamic()) this.teleportes.push({ corpo: outro, mola });
          return;
        }
        if (batida < V_MIN_DANO || !this.danoLigado) return;
        if (ea.tipo === 'heroi') this._batidaHeroi(ea, eb, batida, ponto, contato);
        else if (eb.tipo === 'heroi') this._batidaHeroi(eb, ea, batida, ponto, contato);
        else {
          const ma = a.isDynamic() ? a.getMass() : Infinity;
          const mb = b.isDynamic() ? b.getMass() : Infinity;
          const massa = ma === Infinity ? mb : mb === Infinity ? ma : (ma * mb) / (ma + mb);
          const forca = (batida - V_MIN_DANO) * Math.min(massa, 7);
          // Chefe aguenta bem o próprio tombo e os escombros.
          this._ferir(ea, ea.chefe ? forca * 0.35 : forca, ponto);
          this._ferir(eb, eb.chefe ? forca * 0.35 : forca, ponto);
          if (batida > 4) this._emitir('batida', { x: ponto.x, y: ponto.y, forca: batida, mat: ea.mat || eb.mat });
        }
      });
    }

    _batidaHeroi(heroi, alvo, batida, ponto, contato) {
      const corpo = heroi.corpo;
      if (!heroi.bateu) {
        heroi.bateu = this.tempo;
        this._emitir('primeira-batida', { x: ponto.x, y: ponto.y });
      }
      const bonus = (alvo.mat && heroi.def.bonus[alvo.mat]) || 1;
      let forca = (batida - V_MIN_DANO) * corpo.getMass() * 0.85 * bonus;
      if (heroi.aura) forca = 200;
      else if (heroi.roda) forca = Math.max(forca, 34 * bonus);
      this._emitir('batida', { x: ponto.x, y: ponto.y, forca: batida, mat: alvo.mat });
      if (alvo.vida === undefined) return;
      const vidaAntes = alvo.vida;
      const bloqueado = alvo.tipo === 'vilao' && alvo.escudo > this.tempo;
      this._ferir(alvo, forca, ponto);
      if (bloqueado && heroi.aura) heroi.aura.ate = 0;
      // Quebrou: o herói atravessa, perdendo um pouco de velocidade.
      if (!alvo.vivo) {
        contato.setEnabled(false);
        const perda = heroi.aura ? 1 : Math.max(0.45, 1 - (vidaAntes / (forca + 1)) * 0.55);
        heroi.freio = (heroi.freio ?? 1) * perda;
      }
    }

    _ferir(ent, dano, ponto) {
      if (this.estado === 'fim' || !ent.vivo || ent.vida === undefined || dano <= 0) return;
      if (ent.tipo === 'vilao' && ent.escudo > this.tempo) {
        if (!ent.avisoEscudo || this.tempo - ent.avisoEscudo > 0.3) {
          ent.avisoEscudo = this.tempo;
          this._emitir('escudo', { x: ent.corpo.getPosition().x, y: ent.corpo.getPosition().y });
        }
        return;
      }
      // Nenhum golpe sozinho tira mais que 45% de um chefe.
      ent.vida -= ent.chefe ? Math.min(dano, ent.vidaMax * 0.45) : dano;
      ent.ferido = this.tempo;
      if (ent.vida <= 0) {
        ent.vivo = false;
        this.mortos.push(ent);
        return;
      }
      if (ent.chefe && !ent.usouTruque && ent.vida < ent.vidaMax * 0.5) {
        // Meia vida: o chefe se protege até o fim desta vez e usa o truque.
        ent.usouTruque = true;
        if (this.estado === 'voando') ent.escudo = Infinity;
        this.efeitos.push({ tipo: 'truque', chefe: ent, quando: this.tempo + 0.05 });
      }
    }

    _removerMortos() {
      if (this.estado === 'fim') {
        this.mortos.length = 0;
        return;
      }
      // A lista pode crescer enquanto é percorrida (TNT em cadeia).
      for (let i = 0; i < this.mortos.length; i++) {
        const ent = this.mortos[i];
        const p = ent.corpo.getPosition();
        const x = p.x;
        const y = p.y;
        this.pontos += ent.pontos || 0;
        this._acordarVizinhos(ent.corpo);
        this.world.destroyBody(ent.corpo);
        this._emitir('quebrou', { x, y, ent: ent.tipo, mat: ent.mat, pontos: ent.pontos, vilao: ent.vilao, w: ent.w, h: ent.h, r: ent.r });
        if (ent.tipo === 'tnt') this.explodir(x, y, 3.8, 13, 55);
      }
      this.mortos.length = 0;
    }

    _acordarVizinhos(corpo) {
      for (let c = corpo.getContactList(); c; c = c.next) c.other.setAwake(true);
    }

    explodir(x, y, raio, forca, dano) {
      const { Vec2 } = pl();
      this._emitir('explosao', { x, y, raio });
      for (const e of this.entidades) {
        if (!e.vivo || !e.corpo.isDynamic()) continue;
        const p = e.corpo.getPosition();
        const tamanho = e.r || Math.max(e.w || 0, e.h || 0) / 2;
        const d = Math.max(0, dist(x, y, p.x, p.y) - tamanho * 0.6);
        if (d >= raio) continue;
        const f = 1 - d / raio;
        const n = dist(x, y, p.x, p.y) || 1;
        const impulso = forca * f * Math.min(e.corpo.getMass(), 4);
        if (e.tipo !== 'heroi') {
          e.corpo.applyLinearImpulse(Vec2(((p.x - x) / n) * impulso, ((p.y - y) / n) * impulso + impulso * 0.25), p, true);
          this._ferir(e, dano * (0.35 + 0.65 * f), p);
        }
      }
    }

    // ---------- lançamento ----------
    proximo() {
      return this.fila[0] || null;
    }

    // puxada: vetor do estilingue até onde o herói foi arrastado (m).
    velocidade(px, py) {
      const n = Math.hypot(px, py);
      const k = n > ALCANCE ? ALCANCE / n : 1;
      return { x: -px * k * (V_MAX / ALCANCE), y: -py * k * (V_MAX / ALCANCE), px: px * k, py: py * k };
    }

    trajetoria(px, py, passos = 22) {
      const v = this.velocidade(px, py);
      const x0 = ESTILINGUE.x + v.px;
      const y0 = ESTILINGUE.y + v.py;
      const pontos = [];
      for (let i = 1; i <= passos; i++) {
        const t = i * 0.065;
        pontos.push({ x: x0 + v.x * t + 0.5 * this.vento * t * t, y: y0 + v.y * t - 0.5 * this.gravidade * t * t });
      }
      return pontos;
    }

    lancar(px, py) {
      const { Circle, Vec2 } = pl();
      if (this.estado !== 'mirando' || this.limpou || !this.fila.length) return false;
      const v = this.velocidade(px, py);
      if (Math.hypot(v.x, v.y) < 4) return false;
      for (const e of this.entidades) if (e.escudo === Infinity) e.escudo = 0;
      const id = this.fila.shift();
      const def = ET.HEROIS[id];
      const corpo = this.world.createBody({ type: 'dynamic', bullet: true, position: Vec2(ESTILINGUE.x + v.px, ESTILINGUE.y + v.py), angularDamping: 0.6 });
      corpo.createFixture(Circle(def.raio), { density: def.densidade, friction: 0.7, restitution: 0.25 });
      corpo.setLinearVelocity(Vec2(v.x, v.y));
      corpo.setAngularVelocity(-4);
      this.heroi = this._registrar({ tipo: 'heroi', id, def, r: def.raio, lancado: this.tempo, bateu: 0, usouPoder: false, parado: 0 }, corpo);
      this.estado = 'voando';
      this._emitir('lancou', { id });
      return true;
    }

    // ---------- poderes ----------
    // alvo: ponto tocado na tela, em metros.
    poder(alvoX, alvoY) {
      const { Vec2 } = pl();
      const h = this.heroi;
      if (this.estado !== 'voando' || !h || !h.vivo || h.usouPoder) return false;
      const p = h.corpo.getPosition();
      const v = h.corpo.getLinearVelocity();
      const x = p.x;
      const y = p.y;
      const rapidez = Math.hypot(v.x, v.y);
      const vx = rapidez < 0.01 ? 1 : v.x / rapidez;
      const vy = rapidez < 0.01 ? 0 : v.y / rapidez;
      const semAlvo = !Number.isFinite(alvoX) || !Number.isFinite(alvoY);
      if (semAlvo) {
        alvoX = x + vx * 6;
        alvoY = y + vy * 6;
      }
      if (h.id === 'hatsune' || h.id === 'agente101' || h.id === 'enzoultimate') {
        alvoX = Math.min(this.limite - 1.3, Math.max(ESQUERDA + 1.3, alvoX));
        alvoY = Math.min(this.topo + 4, Math.max(0.5, alvoY));
      }
      h.usouPoder = true;
      this._emitir('poder', { id: h.id, x, y, alvoX, alvoY, grito: h.def.poder });

      if (h.id === 'enzo') {
        this.explodir(x, y, 4.6, 12, 48);
        this._sumirHeroi();
      } else if (h.id === 'italo') {
        for (const e of this.entidades) {
          if (!e.vivo || e === h || !e.corpo.isDynamic()) continue;
          const q = e.corpo.getPosition();
          const d = dist(x, y, q.x, q.y);
          if (d > 9 || d < 0.01) continue;
          if (((q.x - x) * vx + (q.y - y) * vy) / d < 0.75) continue;
          const f = 1 - d / 11;
          const imp = 11 * f * Math.min(e.corpo.getMass(), 3.5);
          e.corpo.applyLinearImpulse(Vec2(vx * imp, vy * imp + imp * 0.2), q, true);
          this._ferir(e, e.mat === 'vidro' ? 60 : 9 * f, q);
        }
        this._emitir('latido', { x, y, dx: vx, dy: vy });
      } else if (h.id === 'degustador') {
        const tx = semAlvo ? x + vx * 30 : alvoX;
        const ty = semAlvo ? y + vy * 30 : alvoY;
        const esp = semAlvo ? 2.5 : 0.9;
        for (let i = 0; i < 7; i++) this.efeitos.push({ tipo: 'tiro', quando: this.tempo + i * 0.07, alvoX: tx + (this.rng() - 0.5) * esp, alvoY: ty + (this.rng() - 0.5) * esp });
      } else if (h.id === 'superkid') {
        const n = dist(x, y, alvoX, alvoY);
        const dx = n < 0.05 ? vx : (alvoX - x) / n;
        const dy = n < 0.05 ? vy : (alvoY - y) / n;
        h.aura = { vx: dx * 30, vy: dy * 30, ate: this.tempo + 0.85 };
        h.corpo.setGravityScale(0);
        h.corpo.setLinearVelocity(Vec2(h.aura.vx, h.aura.vy));
      } else if (h.id === 'hatsune') {
        const yTopo = Math.max(this.topo + 5, alvoY + 8);
        const c = this._invocar(alvoX, yTopo);
        this.efeitos.push({ tipo: 'sumir', ent: c, quando: this.tempo + 3.2 });
      } else if (h.id === 'robozao') {
        h.roda = true;
        h.rodaAte = this.tempo + 3.2;
        h.corpo.setLinearVelocity(Vec2(Math.max(v.x, 9), -20));
      } else if (h.id === 'torado') {
        for (let i = 0; i < 3; i++) this.efeitos.push({ tipo: 'encomenda', quando: this.tempo + i * 0.16 });
        h.corpo.setLinearVelocity(Vec2(v.x, Math.max(v.y, 0) + 5));
      } else if (h.id === 'agente101') {
        const presos = [];
        for (const e of this.entidades) {
          if (!e.vivo || e === h || !e.corpo.isDynamic() || e.corda) continue;
          const q = e.corpo.getPosition();
          if (dist(alvoX, alvoY, q.x, q.y) > 4.2) continue;
          e.balao = true;
          e.corpo.setAwake(true);
          e.corpo.setGravityScale(-0.75 - this.rng() * 0.25);
          presos.push(e);
        }
        this.efeitos.push({ tipo: 'soltar', presos, quando: this.tempo + 1.5 });
        this._emitir('fulton', { x: alvoX, y: alvoY });
      } else if (h.id === 'enzoultimate') {
        this.efeitos.push({ tipo: 'buraco', x: alvoX, y: alvoY, ate: this.tempo + 1.5, quando: this.tempo });
        this._sumirHeroi();
      }
      return true;
    }

    _sumirHeroi() {
      const h = this.heroi;
      if (!h || !h.vivo) return;
      h.vivo = false;
      const p = h.corpo.getPosition();
      this._emitir('sumiu', { x: p.x, y: p.y });
      this.world.destroyBody(h.corpo);
    }

    _invocar(x, y) {
      const { Circle, Vec2 } = pl();
      const corpo = this.world.createBody({ type: 'dynamic', bullet: true, position: Vec2(x, y) });
      corpo.createFixture(Circle(1.25), { density: 2.2, friction: 0.7, restitution: 0.15 });
      corpo.setLinearVelocity(Vec2(0, -17));
      const def = { bonus: {}, nome: 'Invocação' };
      return this._registrar({ tipo: 'heroi', id: 'criatura', def, r: 1.25, bateu: 0 }, corpo);
    }

    _atualizarEfeitos() {
      const { Vec2 } = pl();
      for (let i = this.efeitos.length - 1; i >= 0; i--) {
        const f = this.efeitos[i];
        if (this.tempo < f.quando) continue;
        let fim = true;
        if (f.tipo === 'tiro') this._tiro(f);
        else if (f.tipo === 'sumir') {
          if (f.ent.vivo) {
            f.ent.vivo = false;
            const p = f.ent.corpo.getPosition();
            this._emitir('sumiu', { x: p.x, y: p.y });
            this._acordarVizinhos(f.ent.corpo);
            this.world.destroyBody(f.ent.corpo);
          }
        } else if (f.tipo === 'encomenda') {
          const h = this.heroi;
          if (h && h.vivo) {
            const p = h.corpo.getPosition();
            const { Box } = pl();
            const corpo = this.world.createBody({ type: 'dynamic', bullet: true, position: Vec2(p.x, Math.max(0.4, p.y - h.r - 0.5)) });
            corpo.createFixture(Box(0.35, 0.35), { density: 2 });
            corpo.setLinearVelocity(Vec2(h.corpo.getLinearVelocity().x * 0.35, -11));
            const caixa = this._registrar({ tipo: 'encomenda', w: 0.7, h: 0.7 }, corpo);
            this.efeitos.push({ tipo: 'pavio', ent: caixa, quando: this.tempo + 0.02, limite: this.tempo + 2.5 });
          }
        } else if (f.tipo === 'pavio') {
          const e = f.ent;
          if (e.vivo) {
            const tocou = (() => {
              for (let c = e.corpo.getContactList(); c; c = c.next) {
                const o = c.other.getUserData();
                if (c.contact.isTouching() && o && o.vivo && o.tipo !== 'heroi' && o.tipo !== 'encomenda') return true;
              }
              return false;
            })();
            if (tocou || this.tempo > f.limite) {
              const p = e.corpo.getPosition();
              const x = p.x;
              const y = p.y;
              e.vivo = false;
              this.world.destroyBody(e.corpo);
              this.explodir(x, y, 3, 9, 34);
            } else fim = false;
          }
        } else if (f.tipo === 'soltar') {
          for (const e of f.presos) {
            if (!e.vivo) continue;
            e.balao = false;
            e.fultonAte = this.tempo + 2;
            e.corpo.setGravityScale(1.6);
            e.corpo.setAwake(true);
          }
        } else if (f.tipo === 'buraco') {
          if (this.tempo < f.ate) {
            fim = false;
            for (const e of this.entidades) {
              if (!e.vivo || !e.corpo.isDynamic()) continue;
              const q = e.corpo.getPosition();
              const d = dist(f.x, f.y, q.x, q.y);
              if (d > 6.5 || d < 0.3) continue;
              const m = e.corpo.getMass();
              const puxa = (this.gravidade + 14) * m * (1 - d / 9);
              e.corpo.setAwake(true);
              e.corpo.applyForceToCenter(Vec2(((f.x - q.x) / d) * puxa, ((f.y - q.y) / d) * puxa + this.gravidade * m * 0.8), true);
              const vel = e.corpo.getLinearVelocity();
              e.corpo.setLinearVelocity(Vec2(vel.x * 0.96, vel.y * 0.96));
            }
          } else this.explodir(f.x, f.y, 5, 14, 55);
        } else if (f.tipo === 'truque') this._truque(f.chefe);
        if (fim) this.efeitos.splice(i, 1);
      }
    }

    _tiro(f) {
      const { Vec2 } = pl();
      const h = this.heroi;
      if (!h || !h.vivo) return;
      const p = h.corpo.getPosition();
      const n = dist(p.x, p.y, f.alvoX, f.alvoY);
      const dx = n < 0.01 ? 1 : (f.alvoX - p.x) / n;
      const dy = n < 0.01 ? 0 : (f.alvoY - p.y) / n;
      const inicio = Vec2(p.x + dx * (h.r + 0.05), p.y + dy * (h.r + 0.05));
      const fimRaio = Vec2(p.x + dx * 40, p.y + dy * 40);
      let alvo = null;
      let ponto = fimRaio;
      this.world.rayCast(inicio, fimRaio, (fixture, onde, normal, fracao) => {
        const e = fixture.getBody().getUserData();
        if (!e || !e.vivo || e.tipo === 'heroi') return -1;
        alvo = e;
        ponto = Vec2(onde.x, onde.y);
        return fracao;
      });
      this._emitir('tiro', { x: inicio.x, y: inicio.y, bx: ponto.x, by: ponto.y });
      if (alvo && alvo.corpo && alvo.corpo.isDynamic()) {
        alvo.corpo.applyLinearImpulse(Vec2(dx * 2.2, dy * 2.2), ponto, true);
        this._ferir(alvo, 13, ponto);
      }
    }

    _espacoLivre(cx, cy, r, ignorar) {
      const { AABB, Vec2 } = pl();
      let livre = true;
      const m = r * 1.1 + 0.08;
      this.world.queryAABB(AABB(Vec2(cx - m, cy - m), Vec2(cx + m, cy + m)), (fix) => {
        const b = fix.getBody();
        const e = b.getUserData();
        if (b === ignorar || !e || !e.vivo) return true;
        livre = false;
        return false;
      });
      return livre;
    }

    _acharVaga(x, yBase, r, ignorar) {
      const m = r * 1.1 + 0.15;
      const minX = ESQUERDA + m;
      const maxX = this.limite - m;
      const bx = Math.min(maxX, Math.max(minX, x));
      const base0 = Math.max(0.1, yBase);
      for (let dy = 0; dy <= this.topo + 6; dy += 0.7) {
        const y = base0 + dy;
        for (const dx of [0, -1.2, 1.2]) {
          const cx = Math.min(maxX, Math.max(minX, bx + dx));
          if (this._espacoLivre(cx, y + r, r, ignorar)) return { x: cx, y };
        }
      }
      return { x: bx, y: Math.max(base0, this.topo + 2) };
    }

    _truque(chefe) {
      const { Vec2 } = pl();
      if (!chefe.vivo) return;
      const p = chefe.corpo.getPosition();
      const x = p.x;
      const y = p.y;
      const truque = chefe.def.truque;
      this._emitir('truque', { x, y, truque, vilao: chefe.vilao });
      if (truque === 'teleporta') {
        const vaga = this._acharVaga(this.direita - 1.5 - this.rng() * 3, Math.min(this.topo, y + 4) - chefe.r, chefe.r, chefe.corpo);
        chefe.corpo.setTransform(Vec2(vaga.x, vaga.y + chefe.r), 0);
        chefe.corpo.setLinearVelocity(Vec2(0, 0));
        chefe.corpo.setAwake(true);
      } else if (truque === 'invoca') {
        const rCria = ET.VILOES[chefe.def.cria].raio;
        for (const lado of [-1, 1]) {
          const vaga = this._acharVaga(x + lado * (chefe.r + rCria + 0.3), y + 1, rCria, null);
          const novo = this._vilao(chefe.def.cria, vaga.x, vaga.y);
          novo.corpo.setLinearVelocity(Vec2(lado * 1.5, 4));
          novo.escudo = this.tempo + 1.2;
        }
      }
    }

    // ---------- passo ----------
    passo() {
      if (this.estado === 'fim') return;
      const { Vec2 } = pl();
      this.tempo += PASSO;

      for (const m of this.moveis) {
        const fase = (this.tempo / m.periodo) * Math.PI * 2;
        const w = (Math.PI * 2) / m.periodo;
        m.corpo.setLinearVelocity(Vec2(m.dx * w * Math.cos(fase), m.dy * w * Math.cos(fase)));
      }

      const h = this.heroi;
      if (h && h.vivo) {
        if (this.vento && !h.bateu) h.corpo.applyForceToCenter(Vec2(this.vento * h.corpo.getMass(), 0), true);
        if (h.aura) {
          if (this.tempo > h.aura.ate) {
            h.aura = null;
            h.corpo.setGravityScale(1);
          } else {
            h.corpo.setLinearVelocity(Vec2(h.aura.vx, h.aura.vy));
          }
        }
        if (h.roda && h.bateu) {
          const v = h.corpo.getLinearVelocity();
          if (this.tempo < h.rodaAte) {
            h.corpo.setLinearVelocity(Vec2(15, Math.min(v.y, 2)));
            h.corpo.setAngularVelocity(-22);
          } else h.roda = false;
        }
      }

      if (this.zonas.length) this._boiar();
      this.world.step(PASSO, 8, 3);

      for (const e of this.entidades) {
        if (!e.vivo) continue;
        if (e.freio !== undefined) {
          const v = e.corpo.getLinearVelocity();
          e.corpo.setLinearVelocity(Vec2(v.x * e.freio, v.y * e.freio));
          e.freio = undefined;
        }
        if (e.fultonAte !== undefined && this.tempo >= e.fultonAte) {
          e.corpo.setGravityScale(1);
          e.fultonAte = undefined;
        }
      }

      this._molasEPortais();
      this._atualizarEfeitos();
      this._removerMortos();
      this._fim();
    }

    _boiar() {
      const { Vec2 } = pl();
      for (const e of this.entidades) {
        if (!e.vivo || !e.corpo.isDynamic()) continue;
        const p = e.corpo.getPosition();
        for (const z of this.zonas) {
          if (Math.abs(p.x - z.x) > z.w / 2 || p.y > z.y + z.h || p.y < z.y) continue;
          if (e.fultonAte !== undefined) {
            e.corpo.setGravityScale(1);
            e.fultonAte = undefined;
          }
          if (!e.corpo.isAwake()) continue;
          const v = e.corpo.getLinearVelocity();
          const empuxo = e.mat === 'pedra' || e.mat === 'aco' ? 0.7 : 1.35;
          e.corpo.applyForceToCenter(Vec2(0, this.gravidade * e.corpo.getMass() * empuxo), true);
          e.corpo.setLinearVelocity(Vec2(v.x * 0.97, v.y * 0.95));
          e.molhado = true;
        }
      }
    }

    _molasEPortais() {
      const { Vec2 } = pl();
      for (const t of this.teleportes) {
        const e = t.corpo.getUserData();
        if (!e || !e.vivo) continue;
        const ang = t.mola.corpo.getAngle() + Math.PI / 2;
        const v = t.corpo.getLinearVelocity();
        const forca = Math.max(t.mola.forca, Math.hypot(v.x, v.y) * 0.8);
        const nx = Math.cos(ang);
        const ny = Math.sin(ang);
        const lado = v.x * ny - v.y * nx; // componente ao longo da mola
        t.corpo.setLinearVelocity(Vec2(nx * forca + ny * lado, ny * forca - nx * lado));
        this._emitir('mola', { x: t.corpo.getPosition().x, y: t.corpo.getPosition().y });
      }
      this.teleportes.length = 0;

      const h = this.heroi;
      if (!h || !h.vivo) return;
      const p = h.corpo.getPosition();
      for (const portal of this.portais) {
        if (this.tempo < portal.espera) continue;
        if (dist(p.x, p.y, portal.ax, portal.ay) < portal.r) {
          h.corpo.setTransform(Vec2(portal.bx, portal.by), h.corpo.getAngle());
          portal.espera = this.tempo + 1;
          this._emitir('portal', { x: portal.bx, y: portal.by });
          break;
        }
      }
    }

    // Ainda há algo se mexendo de verdade?
    agitado() {
      return this.entidades.some((e) => {
        if (!e.vivo || e.tipo === 'heroi' || !e.corpo.isDynamic() || !e.corpo.isAwake() || e.corda) return false;
        const v = e.corpo.getLinearVelocity();
        return v.x * v.x + v.y * v.y > 0.36;
      });
    }

    _fim() {
      if (this.estado === 'fim') return;
      if (this.viloesVivos() === 0) {
        if (!this.limpou) this.limpou = this.tempo;
        else if (this.tempo - this.limpou > 1.6) this._terminar(true);
        return;
      }
      if (this.estado !== 'voando') return;
      const h = this.heroi;
      if (h && h.vivo) {
        const v = h.corpo.getLinearVelocity();
        h.parado = Math.hypot(v.x, v.y) < 0.7 ? h.parado + PASSO : 0;
        const acabou = h.parado > 0.7 || this.tempo - h.lancado > 10 || (h.bateu && !h.roda && this.tempo - h.bateu > 4.5);
        if (acabou && !this.efeitos.length) this._sumirHeroi();
        return;
      }
      if (this.efeitos.length) return;
      if (!this.saiu) this.saiu = this.tempo;
      const espera = this.tempo - this.saiu;
      if (espera < 0.6 || (this.agitado() && espera < 5)) return;
      this.saiu = 0;
      this.heroi = null;
      if (this.fila.length) {
        for (const e of this.entidades) if (e.escudo === Infinity) e.escudo = 0;
        this.estado = 'mirando';
        this._emitir('vez', { id: this.fila[0] });
      } else this._terminar(false);
    }

    _terminar(venceu) {
      this.estado = 'fim';
      this.venceu = venceu;
      this.restam = this.viloesVivos();
      this.danoLigado = false;
      if (venceu) {
        this.sobraram = this.fila.length;
        this.pontos += this.sobraram * BONUS_HEROI_SOBRANDO;
      }
      this._emitir('fim', { venceu });
    }
  }

  ET.Partida = Partida;
  ET.PASSO = PASSO;
  ET.ESTILINGUE = ESTILINGUE;
  ET.ESQUERDA = ESQUERDA;
  ET.ALCANCE = ALCANCE;
  ET.BONUS_HEROI_SOBRANDO = BONUS_HEROI_SOBRANDO;
})();
