// Desenho da fase no canvas: cenário, estilingue, peças, personagens e efeitos.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});
  const TAU = Math.PI * 2;
  const FONTE = "'Bangers', 'Impact', sans-serif";
  const TINTA = '#1b120c';
  // assets/ui/estilingue.png: base no chão; `pontas` = onde o elástico amarra, relativo ao ponto de tiro.
  const FORQUILHA = { larg: 1.85, alt: 3.7, esquerda: -0.91, pontas: { frente: [-0.53, 0.1], tras: [0.53, 0.13] } };

  class Desenho {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');
      this.parts = [];
      this.textos = [];
      this.tracos = [];
      this.ondas = [];
      this.tremor = 0;
      this.relogio = 0;
      this.falas = [];
      this.proximaFala = 3;
      this._ceuCache = null;
      this.redimensionar();
    }

    redimensionar() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Pixels reais da tela (celulares têm 2,6 a 3 por ponto); só aparelho fraco desenha menor.
      const fraco = navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
      const dpr = Math.min(window.devicePixelRatio || 1, fraco ? 2 : 3);
      this.W = w;
      this.H = h;
      this.canvas.width = Math.round(this.W * dpr);
      this.canvas.height = Math.round(this.H * dpr);
      this.dpr = dpr;
      this._ceuCache = null;
    }

    iniciar(partida) {
      this.partida = partida;
      this.parts.length = this.textos.length = this.tracos.length = this.ondas.length = this.falas.length = 0;
      this.tremor = 0;
      this.proximaFala = 2.5;
    }

    // ---------- câmera ----------
    camera() {
      const p = this.partida;
      const xmin = ET.ESQUERDA;
      const xmax = p.limite;
      const ymin = -1.8;
      const ymax = Math.max(p.topo + 2.5, 13);
      const escala = Math.max(1, Math.min(this.W / (xmax - xmin), this.H / (ymax - ymin)));
      const sobra = this.W - (xmax - xmin) * escala;
      return { escala, ox: sobra / 2 - xmin * escala, oy: this.H + ymin * escala };
    }

    paraMundo(sx, sy) {
      const c = this.camera();
      return { x: (sx - c.ox) / c.escala, y: (c.oy - sy) / c.escala };
    }

    paraTela(wx, wy) {
      const c = this.camera();
      return { x: c.ox + wx * c.escala, y: c.oy - wy * c.escala, escala: c.escala };
    }

    // ---------- eventos da simulação ----------
    evento(ev) {
      if (ev.tipo === 'batida') {
        if (ev.forca > 5) this.poeira(ev.x, ev.y, 3, ev.mat ? ET.MATERIAIS[ev.mat].cor : '#d8c7a8');
        if (ev.forca > 13) this.tremor = Math.max(this.tremor, 5);
      } else if (ev.tipo === 'quebrou') {
        const mat = ET.MATERIAIS[ev.mat];
        if (ev.ent === 'bloco') {
          this.cacos(ev.x, ev.y, mat.cor, 9);
          if (Math.random() < 0.22) this.texto(ev.x, ev.y + 0.6, mat.grito, '#fff', 0.7);
        } else if (ev.ent === 'vilao') {
          this.poeira(ev.x, ev.y, 14, '#fff');
          this.estrelinhas(ev.x, ev.y);
          this.texto(ev.x, ev.y + 0.4, ['POW!', 'SOC!', 'EITA!', 'NHAC!', 'PÁ!'][Math.floor(Math.random() * 5)], '#ffe14a', 1.1);
        }
        if (ev.pontos) this.texto(ev.x, ev.y - 0.3, '+' + ev.pontos, ev.ent === 'vilao' ? '#7dff6b' : '#fff', 0.55);
      } else if (ev.tipo === 'explosao') {
        this.ondas.push({ x: ev.x, y: ev.y, r: 0.3, max: ev.raio, cor: '#ffb02e', t: 0, dur: 0.45, molho: true });
        this.poeira(ev.x, ev.y, 18, '#ff7b25');
        this.texto(ev.x, ev.y - 0.5, 'CABRUM!', '#ffd02e', 1.3);
        this.tremor = 16;
      } else if (ev.tipo === 'poder') {
        this.texto(ev.x, ev.y + 1.5, ev.grito, ET.HEROIS[ev.id].cor, 0.95, 1.4);
      } else if (ev.tipo === 'latido') {
        for (let i = 0; i < 4; i++) this.ondas.push({ x: ev.x + ev.dx * i * 1.9, y: ev.y + ev.dy * i * 1.9, r: 0.3, max: 1.2 + i * 0.6, cor: '#fff176', t: -i * 0.06, dur: 0.4 });
        this.tremor = 8;
      } else if (ev.tipo === 'tiro') {
        this.tracos.push({ x: ev.x, y: ev.y, bx: ev.bx, by: ev.by, t: 0 });
        this.poeira(ev.bx, ev.by, 3, '#ffb02e');
      } else if (ev.tipo === 'fulton') {
        this.ondas.push({ x: ev.x, y: ev.y, r: 0.3, max: 4.2, cor: '#ffffff', t: 0, dur: 0.6 });
      } else if (ev.tipo === 'sumiu') this.poeira(ev.x, ev.y, 10, '#f4ead2');
      else if (ev.tipo === 'mola') this.texto(ev.x, ev.y + 0.5, 'BOIÓÓÓING!', '#ff6ad5', 0.9);
      else if (ev.tipo === 'portal') {
        this.ondas.push({ x: ev.x, y: ev.y, r: 0.2, max: 2, cor: '#b388ff', t: 0, dur: 0.4 });
        this.texto(ev.x, ev.y + 1, 'VUUUSH!', '#c9a7ff', 0.9);
      } else if (ev.tipo === 'escudo') this.texto(ev.x, ev.y + 1.2, '( BLOQUEADO )', '#8be9ff', 0.7);
      else if (ev.tipo === 'truque') {
        const escudoTxt = ev.vilao === 'degustadorChefe' ? 'ESCUDO DE PARÊNTESES!' : 'ESCUDO!';
        const nome = { escudo: escudoTxt, teleporta: 'SUMIU!', invoca: 'CHEGA MAIS!' }[ev.truque];
        this.texto(ev.x, ev.y + 2, nome, '#ff5252', 1, 1.6);
        this.poeira(ev.x, ev.y, 16, '#b388ff');
      }
    }

    poeira(x, y, n, cor) {
      const limite = 120;
      for (let i = 0; i < n && this.parts.length < limite; i++) {
        const a = Math.random() * TAU;
        const v = 0.8 + Math.random() * 3;
        this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 0.1 + Math.random() * 0.22, cor, t: 0, dur: 0.35 + Math.random() * 0.4, g: 1, redondo: true });
      }
    }

    cacos(x, y, cor, n) {
      const limite = 120;
      for (let i = 0; i < n && this.parts.length < limite; i++) {
        this.parts.push({ x, y, vx: (Math.random() - 0.5) * 8, vy: Math.random() * 6, r: 0.08 + Math.random() * 0.16, cor, t: 0, dur: 0.7 + Math.random() * 0.5, g: 12, giro: Math.random() * TAU, redondo: false });
      }
    }

    estrelinhas(x, y) {
      const limite = 120;
      for (let i = 0; i < 6 && this.parts.length < limite; i++) {
        const a = (i / 6) * TAU;
        this.parts.push({ x, y, vx: Math.cos(a) * 4, vy: Math.sin(a) * 4, r: 0.18, cor: '#ffe14a', t: 0, dur: 0.6, g: 3, estrela: true });
      }
    }

    texto(x, y, txt, cor, tam = 1, dur = 1) {
      this.textos.push({ x, y, txt, cor, tam, t: 0, dur, ang: (Math.random() - 0.5) * 0.25 });
    }

    // ---------- quadro ----------
    quadro(dt, mira) {
      const p = this.partida;
      const ctx = this.ctx;
      this.relogio += dt;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const cam = this.camera();
      this.cenario(cam);

      let tx = 0;
      let ty = 0;
      if (this.tremor > 0.3) {
        tx = (Math.random() - 0.5) * this.tremor;
        ty = (Math.random() - 0.5) * this.tremor;
        this.tremor *= Math.pow(0.002, dt);
      }
      ctx.save();
      ctx.translate(cam.ox + tx, cam.oy + ty);
      ctx.scale(cam.escala, -cam.escala); // mundo com y para cima

      this.chao(cam);
      this.zonas(false);
      this.portais();
      for (const e of p.entidades) if (e.vivo && e.corda) this.corda(e);
      for (const e of p.entidades) {
        if (!e.vivo) continue;
        if (e.tipo === 'bloco') this.bloco(e);
        else if (e.tipo === 'terreno') this.terreno(e);
        else if (e.tipo === 'mola') this.mola(e);
        else if (e.tipo === 'esteira') this.esteira(e);
        else if (e.tipo === 'tnt') this.comCorpo(e, () => this.foto('blocos/tnt', e.w, e.h, '#d32f2f'));
        else if (e.tipo === 'encomenda') this.comCorpo(e, () => this.foto('objetos/encomenda', e.w, e.h, '#b98a54'));
      }
      this.estilingueAtras(mira);
      this.fila(mira);
      for (const e of p.entidades) {
        if (!e.vivo) continue;
        if (e.tipo === 'vilao') this.vilao(e);
        else if (e.tipo === 'heroi') this.heroi(e);
      }
      this.estilingueFrente(mira);
      this.zonas(true);
      this.efeitosPoder();
      this.particulas(dt);
      this.falasVilao(dt);
      if (mira) this.trajetoria(mira);
      ctx.restore();
      this.textosNaTela(cam, dt, tx, ty);
    }

    cenario(cam) {
      const ctx = this.ctx;
      const m = this.partida.mundo;
      const chave = `${this.H}:${m.ceu[0]}:${m.ceu[1]}`;
      if (!this._ceuCache || this._ceuCache.chave !== chave) {
        const grad = ctx.createLinearGradient(0, 0, 0, this.H);
        grad.addColorStop(0, m.ceu[0]);
        grad.addColorStop(1, m.ceu[1]);
        this._ceuCache = { chave, grad };
      }
      ctx.fillStyle = this._ceuCache.grad;
      ctx.fillRect(0, 0, this.W, this.H);
      const img = ET.img(m.fundo);
      if (img) {
        // A arte foi composta para a planta da fase: base na linha do chão, largura da tela.
        const larg = Math.max(this.W, (cam.oy * img.width) / img.height);
        const alt = (larg * img.height) / img.width;
        ctx.drawImage(img, (this.W - larg) / 2, cam.oy - alt, larg, alt);
      }
    }

    chao(cam) {
      const ctx = this.ctx;
      const m = this.partida.mundo;
      const x0 = (-cam.ox - 40) / cam.escala;
      const larg = (this.W + 80) / cam.escala;
      ctx.fillStyle = m.chao[1];
      ctx.fillRect(x0, -8, larg, 8);
      this.ladrilho(x0, 0, larg, 1.8);
      ctx.lineWidth = 0.09;
      ctx.strokeStyle = TINTA;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 + larg, 0);
      ctx.stroke();
    }

    // Faixa do piso do mundo repetida a partir da linha `topo` para baixo.
    ladrilho(x0, topo, larg, alt) {
      const ctx = this.ctx;
      const img = ET.img(this.partida.mundo.piso);
      if (!img) return;
      const passo = (img.width / img.height) * 1.8;
      ctx.save();
      ctx.translate(0, topo);
      ctx.scale(1, -1);
      ctx.beginPath();
      ctx.rect(x0, 0, larg, alt);
      ctx.clip();
      for (let x = Math.floor(x0 / passo) * passo; x < x0 + larg; x += passo) {
        for (let y = 0; y < alt; y += 1.8) ctx.drawImage(img, x, y, passo + 0.02, 1.8);
      }
      ctx.restore();
    }

    zonas(frente) {
      const ctx = this.ctx;
      for (const z of this.partida.zonas) {
        ctx.globalAlpha = frente ? 0.45 : 0.7;
        ctx.fillStyle = z.cor;
        ctx.beginPath();
        ctx.moveTo(z.x - z.w / 2, z.y);
        for (let i = 0; i <= 24; i++) {
          const x = z.x - z.w / 2 + (i / 24) * z.w;
          ctx.lineTo(x, z.y + z.h + Math.sin(this.relogio * 3 + x * 2) * 0.09);
        }
        ctx.lineTo(z.x + z.w / 2, z.y);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    portais() {
      const ctx = this.ctx;
      for (const p of this.partida.portais) {
        for (const [x, y, cor] of [[p.ax, p.ay, '#7c4dff'], [p.bx, p.by, '#ff9100']]) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(this.relogio * 2.5);
          for (let i = 0; i < 4; i++) {
            ctx.strokeStyle = i % 2 ? '#fff' : cor;
            ctx.lineWidth = 0.13;
            ctx.beginPath();
            ctx.arc(0, 0, p.r * (1 - i * 0.2), i, i + 4.6);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    corda(e) {
      const ctx = this.ctx;
      const p = e.corpo.getPosition();
      ctx.strokeStyle = TINTA;
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      ctx.moveTo(e.corda.x, e.corda.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.fillStyle = '#555';
      ctx.fillRect(e.corda.x - 0.3, e.corda.y - 0.1, 0.6, 0.3);
    }

    comCorpo(e, desenhar) {
      const ctx = this.ctx;
      const p = e.corpo.getPosition();
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(e.corpo.getAngle());
      desenhar(ctx);
      ctx.restore();
      if (e.balao) this.balao(p.x, p.y);
    }

    balao(x, y) {
      const ctx = this.ctx;
      ctx.strokeStyle = TINTA;
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.15, y + 1.2);
      ctx.stroke();
      ctx.fillStyle = '#ef5350';
      ctx.beginPath();
      ctx.ellipse(x + 0.15, y + 1.6, 0.34, 0.42, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    bloco(e) {
      const formato = e.forma === 'circulo' ? 'bola' : Math.max(e.w, e.h) >= Math.min(e.w, e.h) * 2 ? 'viga' : 'caixa';
      const cor = ET.MATERIAIS[e.mat].cor;
      this.comCorpo(e, (ctx) => {
        const w = e.w / 2;
        const h = e.h / 2;
        const img = !e.arte && formato === 'viga' && ET.img(`blocos/${e.mat}-viga`);
        if (img) this.viga(img, e.w, e.h);
        else this.foto(e.arte ? `objetos/${e.arte}` : `blocos/${e.mat}-${formato}`, e.w, e.h, cor, e.forma);
        const dano = 1 - e.vida / e.vidaMax;
        if (dano > 0.12) {
          ctx.save();
          this.contorno(w, h, e.forma);
          ctx.clip();
          this.rachaduras(ctx, w, h, dano);
          ctx.restore();
        }
      });
    }

    contorno(w, h, forma) {
      const ctx = this.ctx;
      ctx.beginPath();
      if (forma === 'circulo') ctx.arc(0, 0, w, 0, TAU);
      else if (forma === 'triangulo') {
        ctx.moveTo(-w, -h);
        ctx.lineTo(w, -h);
        ctx.lineTo(0, h);
        ctx.closePath();
      } else ctx.rect(-w, -h, w * 2, h * 2);
    }

    // Imagem preenchendo a peça; sem imagem, a silhueta lisa.
    foto(nome, larg, alt, cor, forma) {
      const ctx = this.ctx;
      const img = ET.img(nome);
      if (img) {
        ctx.save();
        ctx.scale(1, -1);
        ctx.drawImage(img, -larg / 2, -alt / 2, larg, alt);
        ctx.restore();
        return;
      }
      ctx.fillStyle = cor;
      ctx.strokeStyle = TINTA;
      ctx.lineWidth = 0.07;
      this.contorno(larg / 2, alt / 2, forma);
      ctx.fill();
      ctx.stroke();
    }

    // Viga em três partes: pontas inteiras e miolo repetido. Em pé, gira 90°.
    viga(img, larg, alt) {
      const ctx = this.ctx;
      const comp = Math.max(larg, alt);
      const esp = Math.min(larg, alt);
      const ponta = img.height / 2;
      const miolo = img.width - ponta * 2;
      const capa = esp / 2;
      const passo = (miolo / img.height) * esp;
      ctx.save();
      ctx.scale(1, -1);
      if (alt > larg) ctx.rotate(-Math.PI / 2);
      for (let x = -comp / 2 + capa; x < comp / 2 - capa - 0.01; x += passo) {
        const trecho = Math.min(passo, comp / 2 - capa - x);
        ctx.drawImage(img, ponta, 0, (miolo * trecho) / passo, img.height, x, -esp / 2, trecho + 0.02, esp);
      }
      ctx.drawImage(img, 0, 0, ponta, img.height, -comp / 2, -esp / 2, capa, esp);
      ctx.drawImage(img, img.width - ponta, 0, ponta, img.height, comp / 2 - capa, -esp / 2, capa, esp);
      ctx.restore();
    }

    rachaduras(ctx, w, h, dano) {
      ctx.strokeStyle = TINTA;
      ctx.lineWidth = 0.045;
      ctx.beginPath();
      const n = dano > 0.55 ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const sx = i % 2 ? 1 : -1;
        const sy = i < 2 ? 1 : -1;
        ctx.moveTo(sx * w, sy * h * 0.3);
        ctx.lineTo(sx * w * 0.45, sy * h * 0.1);
        ctx.lineTo(sx * w * 0.3, sy * h * 0.55);
        ctx.lineTo(0, sy * h * 0.15);
      }
      ctx.stroke();
    }

    terreno(e) {
      const cores = this.partida.mundo.chao;
      this.comCorpo(e, (ctx) => {
        ctx.fillStyle = cores[1];
        ctx.fillRect(-e.w / 2, -e.h / 2, e.w, e.h);
        this.ladrilho(-e.w / 2, e.h / 2, e.w, e.h);
        ctx.strokeStyle = TINTA;
        ctx.lineWidth = 0.09;
        ctx.strokeRect(-e.w / 2, -e.h / 2, e.w, e.h);
      });
    }

    mola(e) {
      this.comCorpo(e, (ctx) => {
        ctx.strokeStyle = '#555';
        ctx.lineWidth = 0.1;
        ctx.beginPath();
        for (let x = -e.w / 2 + 0.2; x < e.w / 2; x += 0.55) {
          ctx.moveTo(x, -0.2);
          ctx.lineTo(x + 0.25, 0.05);
        }
        ctx.stroke();
        ctx.fillStyle = '#ff4fb8';
        ctx.strokeStyle = TINTA;
        ctx.lineWidth = 0.07;
        ctx.beginPath();
        ctx.roundRect(-e.w / 2, 0, e.w, 0.22, 0.1);
        ctx.fill();
        ctx.stroke();
      });
    }

    esteira(e) {
      this.comCorpo(e, (ctx) => {
        ctx.fillStyle = '#37393f';
        ctx.strokeStyle = TINTA;
        ctx.lineWidth = 0.07;
        ctx.beginPath();
        ctx.roundRect(-e.w / 2, -0.25, e.w, 0.5, 0.25);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffca28';
        const desloc = (((this.relogio * e.vel) % 0.8) + 0.8) % 0.8;
        const s = Math.sign(e.vel);
        for (let x = -e.w / 2 + 0.2 + desloc; x < e.w / 2 - 0.3; x += 0.8) {
          ctx.beginPath();
          ctx.moveTo(x - 0.12 * s, 0.14);
          ctx.lineTo(x + 0.16 * s, 0);
          ctx.lineTo(x - 0.12 * s, -0.14);
          ctx.fill();
        }
      });
    }

    // Desenha um sprite centrado em (0,0), com o eixo y já invertido para o mundo.
    sprite(nome, lado, cor, base) {
      const ctx = this.ctx;
      const img = ET.img(nome);
      ctx.save();
      ctx.scale(1, -1);
      if (img) {
        const k = lado / Math.max(img.width, img.height);
        const w = img.width * k;
        const h = img.height * k;
        ctx.drawImage(img, -w / 2, base === undefined ? -h / 2 : base - h, w, h);
      } else {
        const r = lado / 2.3;
        ctx.fillStyle = cor;
        ctx.strokeStyle = TINTA;
        ctx.lineWidth = 0.08;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff';
        for (const x of [-0.3, 0.3]) {
          ctx.beginPath();
          ctx.arc(x * r, -r * 0.2, r * 0.24, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = TINTA;
        ctx.fillRect(-r * 0.4, r * 0.35, r * 0.8, r * 0.12);
      }
      ctx.restore();
    }

    heroi(e) {
      const ctx = this.ctx;
      const p = e.corpo.getPosition();
      if (e.id === 'criatura') {
        this.comCorpo(e, () => this.sprite('efeitos/invocacao', e.r * 2.6, '#00e5ff'));
        return;
      }
      if (e.aura) {
        for (let i = 3; i >= 1; i--) {
          ctx.fillStyle = `rgba(255,213,79,${0.18 * i})`;
          ctx.beginPath();
          ctx.arc(p.x - (e.aura.vx / 30) * i * 0.6, p.y - (e.aura.vy / 30) * i * 0.6, e.r * (1.5 - i * 0.15), 0, TAU);
          ctx.fill();
        }
      }
      if (e.roda && e.bateu) {
        for (let i = 1; i < 6; i++) {
          ctx.fillStyle = i % 2 ? '#ff6d00' : '#ffca28';
          ctx.beginPath();
          ctx.arc(p.x - i * 0.5, p.y - e.r * 0.5 + Math.random() * 0.25, e.r * (0.55 - i * 0.07), 0, TAU);
          ctx.fill();
        }
      }
      const voando = e.bateu && !e.roda ? 'parado' : 'voo';
      this.comCorpo(e, () => this.sprite(`herois/${e.id}-${voando}`, e.r * 2.6, e.def.cor));
    }

    vilao(e) {
      const ctx = this.ctx;
      const p = e.corpo.getPosition();
      const ferido = e.ferido && this.partida.tempo - e.ferido < 0.25;
      const respira = 1 + Math.sin(this.relogio * 3 + p.x) * 0.025;
      const machucado = (ferido || e.vida < e.vidaMax * 0.7) && ET.img(`${e.def.sprite}-dano`);
      this.comCorpo(e, () => {
        ctx.translate(0, -e.r);
        ctx.scale(ferido ? 1.12 : 1 / respira, ferido ? 0.88 : respira);
        ctx.translate(0, e.r);
        const nome = machucado ? `${e.def.sprite}-dano` : e.def.sprite;
        this.sprite(nome, e.r * (e.chefe ? 2.6 : 2.75), e.chefe ? '#8e24aa' : '#8bc34a', e.r + 0.04);
      });
      if (e.chefe) {
        const w = e.r * 2;
        const y = p.y + e.r * 1.6;
        ctx.fillStyle = TINTA;
        ctx.fillRect(p.x - w / 2 - 0.08, y - 0.08, w + 0.16, 0.38);
        ctx.fillStyle = '#e53935';
        ctx.fillRect(p.x - w / 2, y, w * Math.max(0, e.vida / e.vidaMax), 0.22);
      }
      if (e.escudo > this.partida.tempo) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(0.01, -0.01);
        ctx.font = `${e.r * 320}px ${FONTE}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#8be9ff';
        ctx.strokeStyle = TINTA;
        ctx.lineWidth = 10;
        for (const [txt, x] of [['(', -e.r * 130], [')', e.r * 130]]) {
          ctx.strokeText(txt, x, 0);
          ctx.fillText(txt, x, 0);
        }
        ctx.restore();
      }
    }

    estilingueAtras(mira) {
      this.forquilha();
      this.amarra(mira, FORQUILHA.pontas.tras);
    }

    // O braço da esquerda é redesenhado por cima, para o herói ficar entre os dois.
    estilingueFrente(mira) {
      const ctx = this.ctx;
      const s = ET.ESTILINGUE;
      ctx.save();
      ctx.beginPath();
      ctx.rect(s.x + FORQUILHA.esquerda, s.y - 1.1, FORQUILHA.larg * 0.4, 2);
      ctx.clip();
      this.forquilha();
      ctx.restore();
      this.amarra(mira, FORQUILHA.pontas.frente);
      if (mira && this.partida.estado === 'mirando') {
        ctx.fillStyle = '#4e2a14';
        ctx.beginPath();
        ctx.arc(s.x + mira.px * 1.2, s.y + mira.py * 1.2, 0.2, 0, TAU);
        ctx.fill();
      }
    }

    forquilha() {
      const ctx = this.ctx;
      const img = ET.img('ui/estilingue');
      if (!img) return;
      ctx.save();
      ctx.translate(ET.ESTILINGUE.x + FORQUILHA.esquerda, FORQUILHA.alt);
      ctx.scale(1, -1);
      ctx.drawImage(img, 0, 0, FORQUILHA.larg, FORQUILHA.alt);
      ctx.restore();
    }

    amarra(mira, [dx, dy]) {
      this.elastico(mira, ET.ESTILINGUE.x + dx, ET.ESTILINGUE.y + dy);
    }

    elastico(mira, x, y) {
      if (this.partida.estado !== 'mirando') return;
      const ctx = this.ctx;
      const s = ET.ESTILINGUE;
      ctx.strokeStyle = '#6d2c12';
      ctx.lineWidth = 0.17;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(s.x + (mira ? mira.px * 1.2 : 0), s.y + (mira ? mira.py * 1.2 : -0.25));
      ctx.stroke();
    }

    fila(mira) {
      const p = this.partida;
      const ctx = this.ctx;
      const s = ET.ESTILINGUE;
      const espera = p.fila.length - (p.estado === 'mirando' ? 1 : 0);
      const passo = Math.min(0.8, 2.2 / Math.max(1, espera - 1));
      p.fila.forEach((id, i) => {
        const def = ET.HEROIS[id];
        ctx.save();
        if (i === 0 && p.estado === 'mirando') ctx.translate(s.x + (mira ? mira.px : 0), s.y + (mira ? mira.py : 0));
        else {
          const k = p.estado === 'mirando' ? i - 1 : i;
          const pulo = Math.max(0, Math.sin(this.relogio * 4 + k * 1.7)) * 0.12;
          ctx.translate(s.x - 1.5 - k * passo, def.raio + pulo);
        }
        this.sprite(`herois/${id}-parado`, def.raio * 2.6, def.cor);
        ctx.restore();
      });
    }

    trajetoria(mira) {
      if (this.partida.estado !== 'mirando') return;
      const ctx = this.ctx;
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = TINTA;
      ctx.lineWidth = 0.04;
      this.partida.trajetoria(mira.px, mira.py).forEach((q, i) => {
        ctx.beginPath();
        ctx.arc(q.x, q.y, Math.max(0.06, 0.15 - i * 0.004), 0, TAU);
        ctx.fill();
        ctx.stroke();
      });
    }

    efeitosPoder() {
      const ctx = this.ctx;
      for (const f of this.partida.efeitos) {
        if (f.tipo !== 'buraco') continue;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.fillStyle = 'rgba(40,0,70,0.5)';
        ctx.beginPath();
        ctx.arc(0, 0, 1.5 + Math.sin(this.relogio * 20) * 0.15, 0, TAU);
        ctx.fill();
        ctx.rotate(-this.relogio * 9);
        ctx.strokeStyle = '#ffab40';
        ctx.lineWidth = 0.12;
        for (let i = 0; i < 5; i++) {
          ctx.rotate(TAU / 5);
          ctx.beginPath();
          ctx.arc(1.2, 0, 1.6, 1.8, 3.6);
          ctx.stroke();
        }
        this.sprite('efeitos/fx-almondega', 1.9, '#8d4a2b');
        ctx.restore();
      }
    }

    particulas(dt) {
      const ctx = this.ctx;
      for (let i = this.ondas.length - 1; i >= 0; i--) {
        const o = this.ondas[i];
        o.t += dt;
        if (o.t < 0) continue;
        const k = o.t / o.dur;
        if (k >= 1) {
          this.ondas.splice(i, 1);
          continue;
        }
        const r = o.r + (o.max - o.r) * (1 - (1 - k) * (1 - k));
        ctx.globalAlpha = 1 - k;
        if (o.molho) {
          const quadro = ET.img(`efeitos/fx-explosao-macarronada-${1 + Math.min(3, Math.floor(k * 4))}`);
          if (quadro) {
            ctx.save();
            ctx.translate(o.x, o.y);
            ctx.scale(1, -1);
            ctx.globalAlpha = Math.min(1, (1 - k) * 2);
            ctx.drawImage(quadro, -r, -r, r * 2, r * 2);
            ctx.restore();
          }
        }
        ctx.strokeStyle = o.cor;
        ctx.lineWidth = 0.3 * (1 - k) + 0.05;
        ctx.beginPath();
        ctx.arc(o.x, o.y, r, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      for (let i = this.tracos.length - 1; i >= 0; i--) {
        const t = this.tracos[i];
        t.t += dt;
        if (t.t > 0.12) {
          this.tracos.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = '#ff6d00';
        ctx.lineWidth = 0.16;
        ctx.beginPath();
        ctx.moveTo(t.x, t.y);
        ctx.lineTo(t.bx, t.by);
        ctx.stroke();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 0.05;
        ctx.stroke();
      }
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const q = this.parts[i];
        q.t += dt;
        if (q.t >= q.dur) {
          this.parts.splice(i, 1);
          continue;
        }
        q.vy -= q.g * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        ctx.globalAlpha = 1 - (q.t / q.dur) ** 2;
        ctx.fillStyle = q.cor;
        ctx.strokeStyle = TINTA;
        ctx.lineWidth = 0.03;
        ctx.beginPath();
        if (q.estrela) {
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * TAU + q.t * 6;
            const r = k % 2 ? q.r * 0.45 : q.r * 1.3;
            ctx.lineTo(q.x + Math.cos(a) * r, q.y + Math.sin(a) * r);
          }
          ctx.closePath();
        } else if (q.redondo) ctx.arc(q.x, q.y, q.r, 0, TAU);
        else {
          const a = q.giro + q.t * 9;
          ctx.moveTo(q.x + Math.cos(a) * q.r * 1.4, q.y + Math.sin(a) * q.r * 1.4);
          ctx.lineTo(q.x + Math.cos(a + 2.2) * q.r, q.y + Math.sin(a + 2.2) * q.r);
          ctx.lineTo(q.x + Math.cos(a + 4.1) * q.r, q.y + Math.sin(a + 4.1) * q.r);
          ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // Balões com as falas dos vilões, de vez em quando.
    falasVilao(dt) {
      const p = this.partida;
      this.proximaFala -= dt;
      if (this.proximaFala <= 0 && p.estado === 'mirando') {
        this.proximaFala = 4 + Math.random() * 4;
        const vivos = p.entidades.filter((e) => e.vivo && e.tipo === 'vilao');
        const chefe = vivos.find((e) => e.chefe);
        const e = chefe && Math.random() < 0.6 ? chefe : vivos[Math.floor(Math.random() * vivos.length)];
        if (e) this.falas.push({ e, txt: e.def.falas[Math.floor(Math.random() * e.def.falas.length)], t: 0 });
      }
      const ctx = this.ctx;
      for (let i = this.falas.length - 1; i >= 0; i--) {
        const f = this.falas[i];
        f.t += dt;
        if (f.t > 2.4 || !f.e.vivo) {
          this.falas.splice(i, 1);
          continue;
        }
        const pos = f.e.corpo.getPosition();
        ctx.save();
        ctx.translate(pos.x, pos.y + f.e.r + (f.e.chefe ? 1.6 : 0.7));
        ctx.scale(0.01, -0.01);
        ctx.font = `48px ${FONTE}`;
        if (!f.w) f.w = ctx.measureText(f.txt).width + 36;
        const w = f.w;
        const x = Math.min(0, (p.direita + 2 - pos.x) * 100 - w / 2);
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = TINTA;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.roundRect(x - w / 2, -84, w, 68, 30);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-14, -19);
        ctx.lineTo(0, 20);
        ctx.lineTo(18, -19);
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(-16, -24, 36, 8);
        ctx.fillStyle = TINTA;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(f.txt, x, -48);
        ctx.restore();
      }
    }

    textosNaTela(cam, dt, tx, ty) {
      const ctx = this.ctx;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (let i = this.textos.length - 1; i >= 0; i--) {
        const t = this.textos[i];
        t.t += dt;
        const k = t.t / t.dur;
        if (k >= 1) {
          this.textos.splice(i, 1);
          continue;
        }
        const pop = k < 0.15 ? 0.5 + (k / 0.15) * 0.65 : k < 0.25 ? 1.15 - ((k - 0.15) / 0.1) * 0.15 : 1;
        const tam = Math.max(13, t.tam * cam.escala * 0.95) * pop;
        ctx.save();
        ctx.font = `${tam}px ${FONTE}`;
        if (!t.wRatio) t.wRatio = ctx.measureText(t.txt).width / tam;
        const meia = (t.wRatio * tam) / 2 + 6;
        const x = Math.min(this.W - meia, Math.max(meia, cam.ox + t.x * cam.escala + tx));
        ctx.translate(x, cam.oy - (t.y + k * 0.8) * cam.escala + ty);
        ctx.rotate(t.ang);
        ctx.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1;
        ctx.lineWidth = tam * 0.22;
        ctx.strokeStyle = TINTA;
        ctx.strokeText(t.txt, 0, 0);
        ctx.fillStyle = t.cor;
        ctx.fillText(t.txt, 0, 0);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  }

  ET.Desenho = Desenho;
})();
