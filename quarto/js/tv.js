// A TV: imagem no tubo, cartuchos voando até o Super Nintendo, vídeos e jogos por cima da tela.
import * as THREE from 'three';
import { GAMES, VIDEOS, SITE } from './config.js';

const W = 800, H = 600;
const ease = (t) => t * t * (3 - 2 * t);

export class Television {
    constructor(root) {
        this.mesh = root.getObjectByName('tv_tela');
        this.layer = document.getElementById('tela');
        this.slot = root.getObjectByName('spot_slot');
        this.canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
        this.ctx = this.canvas.getContext('2d');
        this.texture = new THREE.CanvasTexture(this.canvas);
        this.texture.colorSpace = THREE.SRGBColorSpace;
        this.texture.flipY = false;
        let source = null;
        this.mesh.traverse((o) => { if (o.isMesh) { source ??= o.material.map?.image; o.material = new THREE.MeshBasicMaterial({ map: this.texture }); o.material.color.setScalar(1.15); } });
        this.idle = source;
        this.channel = { kind: 'idle' };
        this.video = null;
        this.full = false;
        this.measure();

        this.carts = {};
        for (const id of Object.keys(GAMES)) {
            const object = root.getObjectByName(`click_cartucho_${id}`);
            if (object) this.carts[id] = object;
        }
        // quem começa dentro do console é o cartucho que está no spot_slot
        this.inserted = Object.keys(this.carts).find((id) => this.carts[id].position.distanceTo(this.slot.position) < 0.02) ?? null;
        this.flight = null;
        this.draw(0);
    }

    // Retângulo da tela no mundo, a partir da malha curva.
    measure() {
        const normal = new THREE.Vector3(), v = new THREE.Vector3(), vertices = [];
        this.mesh.updateWorldMatrix(true, true);
        this.mesh.traverse((o) => {
            if (!o.isMesh) return;
            if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
            const { position, normal: normals } = o.geometry.attributes;
            const matrix = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
            for (let i = 0; i < position.count; i++) {
                vertices.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld));
                normal.add(v.fromBufferAttribute(normals, i).applyMatrix3(matrix).normalize());
            }
        });
        normal.normalize();
        const right = new THREE.Vector3(0, 1, 0).cross(normal).normalize();
        const up = normal.clone().cross(right).normalize();
        const range = (axis) => vertices.reduce((r, p) => [Math.min(r[0], p.dot(axis)), Math.max(r[1], p.dot(axis))], [Infinity, -Infinity]);
        const [x0, x1] = range(right), [y0, y1] = range(up), [, front] = range(normal);
        const at = (x, y) => right.clone().multiplyScalar(x).addScaledVector(up, y).addScaledVector(normal, front);
        const inset = 0.012;
        this.corners = [at(x0 + inset, y1 - inset), at(x1 - inset, y1 - inset), at(x1 - inset, y0 + inset), at(x0 + inset, y0 + inset)];
        this.screen = { center: at((x0 + x1) / 2, (y0 + y1) / 2), normal, up, width: x1 - x0, height: y1 - y0 };
    }

    // Pose da câmera de frente para o tubo.
    view(camera, fov) {
        const { center, normal, width, height } = this.screen;
        const half = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
        const distance = Math.max(height / 0.74 / 2 / half, width / 0.9 / 2 / (half * camera.aspect));
        const position = center.clone().addScaledVector(normal, distance);
        const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, center, new THREE.Vector3(0, 1, 0)));
        return { position, quaternion };
    }

    // Troca o cartucho: o novo voa até o encaixe e o antigo vai para o lugar que ficou vago.
    insert(id) {
        const next = this.carts[id];
        if (!next || this.inserted === id) return Promise.resolve();
        this.stopMedia();
        const previous = this.carts[this.inserted];
        const home = { position: next.position.clone(), quaternion: next.quaternion.clone() };
        const seat = { position: this.slot.position.clone(), quaternion: this.slot.quaternion.clone() };
        const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(seat.quaternion);
        const above = seat.position.clone().addScaledVector(axis, 0.13);
        this.inserted = id;
        this.channel = { kind: 'static' };
        return new Promise((resolve) => {
            this.flight = {
                t: 0, resolve,
                step: (t) => {
                    const fly = ease(Math.min(1, t / 0.72)), push = ease(Math.max(0, (t - 0.72) / 0.28));
                    if (t < 0.72) {
                        const lift = home.position.clone().lerp(above, 0.5);
                        lift.y = above.y + 0.28;
                        new THREE.QuadraticBezierCurve3(home.position, lift, above).getPoint(fly, next.position);
                    } else next.position.lerpVectors(above, seat.position, push);
                    next.quaternion.slerpQuaternions(home.quaternion, seat.quaternion, fly);
                    if (!previous) return;
                    const out = ease(Math.min(1, t / 0.7));
                    const top = seat.position.clone().lerp(home.position, 0.5);
                    top.y = above.y + 0.18;
                    new THREE.QuadraticBezierCurve3(above, top, home.position).getPoint(out, previous.position);
                    if (t < 0.15) previous.position.lerpVectors(seat.position, above, t / 0.15);
                    previous.quaternion.slerpQuaternions(seat.quaternion, home.quaternion, out);
                },
            };
        });
    }

    playGame(id, onExit) {
        this.stopMedia();
        const game = GAMES[id];
        this.channel = { kind: 'title', title: game.title };
        const frame = Object.assign(document.createElement('iframe'), { src: game.url, title: game.title, allow: 'autoplay; fullscreen; gamepad' });
        frame.addEventListener('load', () => {
            const inner = frame.contentWindow;
            // tubo de TV não tem barra de rolagem (a página continua rolando por roda e toque)
            const style = inner.document.createElement('style');
            style.textContent = '* { scrollbar-width: none !important }';
            inner.document.head.append(style);
            // "Voltar ao site" de dentro do jogo desliga o jogo em vez de abrir o site na TV
            inner.document.addEventListener('click', (e) => {
                if (e.target.closest?.(`a[href^="classico.html"], a[href^="${SITE}classico.html"]`)) { e.preventDefault(); onExit(); }
            }, true);
            inner.addEventListener('quarto:sair', onExit);
            inner.focus();
        });
        this.layer.querySelector('.conteudo').replaceChildren(frame);
        return frame;
    }

    playVideo(id, onEnd) {
        this.stopMedia();
        const video = Object.assign(document.createElement('video'), { src: VIDEOS[id].url, playsInline: true, controls: true });
        video.addEventListener('ended', onEnd);
        video.addEventListener('error', () => { this.channel = { kind: 'title', title: 'Fita com defeito' }; });
        this.layer.querySelector('.conteudo').replaceChildren(video);
        video.play().catch(() => {});
        this.video = video;
        this.videoId = id;
        this.channel = { kind: 'video' };
        return video;
    }

    stopMedia() {
        this.video?.pause();
        this.video = null;
        this.videoId = null;
        this.layer.querySelector('.conteudo').replaceChildren();
        if (this.channel.kind !== 'idle') this.channel = this.inserted ? { kind: 'title', title: GAMES[this.inserted].title } : { kind: 'idle' };
        this.dirty = true;
    }

    draw(time) {
        const { ctx, channel } = this;
        const key = channel.kind === 'static' || channel.kind === 'video' ? time : `${channel.kind}${channel.title}`;
        if (key === this.drawn && !this.dirty) return;
        this.drawn = key;
        this.dirty = false;
        ctx.fillStyle = '#05060a';
        ctx.fillRect(0, 0, 640, 480);
        if (channel.kind === 'idle' && this.idle) ctx.drawImage(this.idle, 0, 0, 640, 480);
        if (channel.kind === 'static') {
            for (let y = 0; y < 480; y += 6) for (let x = 0; x < 640; x += 6) {
                const v = Math.random() * 150 | 0;
                ctx.fillStyle = `rgb(${v},${v},${v + 12})`;
                ctx.fillRect(x, y, 6, 6);
            }
        }
        if (channel.kind === 'title') {
            ctx.fillStyle = '#101a44';
            ctx.fillRect(0, 0, 640, 480);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#ffb637';
            ctx.font = '900 50px Impact, sans-serif';
            ctx.fillText(channel.title.toUpperCase(), 320, 236, 580);
            ctx.fillStyle = '#f6e7c8';
            ctx.font = '700 24px monospace';
            ctx.fillText('APERTE START', 320, 330);
        }
        if (channel.kind === 'video' && this.video?.videoWidth) {
            const scale = Math.min(640 / this.video.videoWidth, 480 / this.video.videoHeight);
            const w = this.video.videoWidth * scale, h = this.video.videoHeight * scale;
            ctx.drawImage(this.video, (640 - w) / 2, (480 - h) / 2, w, h);
        }
        this.texture.needsUpdate = true;
    }

    // Cola a camada HTML nos quatro cantos do tubo (homografia -> matrix3d).
    place(camera) {
        if (this.full) { this.layer.style.transform = 'none'; return; }
        const p = this.corners.map((c) => {
            const v = c.clone().project(camera);
            return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
        });
        const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p;
        const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
        const det = dx1 * dy2 - dx2 * dy1;
        const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
        const m = [(x1 - x0 + g * x1) / W, (y1 - y0 + g * y1) / W, 0, g / W,
            (x3 - x0 + h * x3) / H, (y3 - y0 + h * y3) / H, 0, h / H, 0, 0, 1, 0, x0, y0, 0, 1];
        this.layer.style.transform = `matrix3d(${m.join(',')})`;
    }

    update(dt, time) {
        const f = this.flight;
        if (f) {
            f.t = Math.min(1, f.t + dt / 1.7);
            f.step(f.t);
            if (f.t >= 1) { this.flight = null; f.resolve(); }
        }
        this.draw(Math.floor(time * 24));
    }
}
