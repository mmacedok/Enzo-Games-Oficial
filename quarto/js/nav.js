// Andar em primeira pessoa (com colisão) e levar a câmera até os pontos fixos.
import * as THREE from 'three';

const EYE = 1.56;
const CROUCHED = 0.88;
const PACE = { walk: 1.45, run: 2.4, crouch: 0.75 };
const JUMP = 2.0, GRAVITY = 9.8;
const RADIUS = 0.17;
const CELL = 0.04;
const BOUNDS = { x0: -2.02, x1: 2.02, z0: -4.55, z1: -0.28 };
// Não barram o passo: casca do quarto, coisas rentes ao chão ou na parede e conjuntos espalhados pelo quarto todo.
const WALKABLE = /^(room_|hall_|door_|rug_|view_|skylight|col_|fx_|prop_posters|prop_poster_tape|prop_cartas|prop_string|som_discos_soltos|prop_sketches|prop_comic_stack|prop_floor)/;

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function topName(object, root) {
    let node = object;
    while (node.parent && node.parent !== root) node = node.parent;
    return node.name;
}

// Mapa do chão ocupado: a sombra dos triângulos entre 20 cm e 1,40 m, engordada pelo raio do corpo.
function floorMap(root) {
    const w = Math.ceil((BOUNDS.x1 - BOUNDS.x0) / CELL), h = Math.ceil((BOUNDS.z1 - BOUNDS.z0) / CELL);
    const filled = new Uint8Array(w * h), solid = new Uint8Array(w * h);
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    root.updateMatrixWorld(true);
    root.traverse((mesh) => {
        if (!mesh.isMesh || WALKABLE.test(topName(mesh, root))) return;
        const position = mesh.geometry.attributes.position, index = mesh.geometry.index;
        const count = index ? index.count : position.count;
        for (let i = 0; i < count; i += 3) {
            for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
            const [a, b, c] = v;
            if (Math.max(a.y, b.y, c.y) < 0.2 || Math.min(a.y, b.y, c.y) > 1.4) continue;
            const edge = Math.max(Math.hypot(b.x - a.x, b.z - a.z), Math.hypot(c.x - b.x, c.z - b.z), Math.hypot(a.x - c.x, a.z - c.z));
            const n = Math.max(1, Math.ceil(edge / (CELL * 0.7)));
            for (let p = 0; p <= n; p++) {
                for (let q = 0; q <= n - p; q++) {
                    const x = Math.floor((a.x + (b.x - a.x) * p / n + (c.x - a.x) * q / n - BOUNDS.x0) / CELL);
                    const z = Math.floor((a.z + (b.z - a.z) * p / n + (c.z - a.z) * q / n - BOUNDS.z0) / CELL);
                    if (x >= 0 && x < w && z >= 0 && z < h) filled[z * w + x] = 1;
                }
            }
        }
    });
    const reach = Math.round(RADIUS / CELL), disc = [];
    for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) if (Math.hypot(dx, dz) <= reach + 0.3) disc.push([dx, dz]);
    for (let z = 0; z < h; z++) {
        for (let x = 0; x < w; x++) {
            if (!filled[z * w + x]) continue;
            for (const [dx, dz] of disc) if (x + dx >= 0 && x + dx < w && z + dz >= 0 && z + dz < h) solid[(z + dz) * w + x + dx] = 1;
        }
    }
    return (x, z) => x < BOUNDS.x0 || x > BOUNDS.x1 || z < BOUNDS.z0 || z > BOUNDS.z1
        || solid[Math.floor((z - BOUNDS.z0) / CELL) * w + Math.floor((x - BOUNDS.x0) / CELL)] === 1;
}

// Altura do teto inclinado ao longo da profundidade do quarto.
function ceilingProfile(ceiling) {
    const ray = new THREE.Raycaster(), up = new THREE.Vector3(0, 1, 0), samples = [];
    for (let i = 0; i <= 48; i++) {
        ray.set(new THREE.Vector3(0.9, 0.05, -i * 0.1), up);
        samples.push(ray.intersectObject(ceiling, true)[0]?.point.y ?? 2.6);
    }
    return (z) => samples[Math.max(0, Math.min(48, Math.round(-z * 10)))];
}

export class Walker {
    constructor(camera, root, start) {
        this.camera = camera;
        this.blocked = floorMap(root);
        const ceiling = root.getObjectByName('room_ceiling');
        this.ceiling = ceiling ? ceilingProfile(ceiling) : () => 2.6;
        this.position = new THREE.Vector2(start.x, start.z);
        this.velocity = new THREE.Vector2();
        this.yaw = 0;
        this.pitch = -0.16;
        this.phase = 0;
        this.keys = new Set();
        this.stick = new THREE.Vector2();
        this.height = EYE;
        this.air = 0; // altura do pulo
        this.rise = 0;
        addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey) this.keys.add(e.code); });
        addEventListener('keyup', (e) => this.keys.delete(e.code));
        addEventListener('blur', () => this.keys.clear());
    }

    look(dx, dy) {
        this.yaw -= dx;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy, -1.45, 1.45);
    }

    eyeAt(z, eye = EYE) { return Math.min(eye, this.ceiling(z) - 0.22); }

    // controlled: falso com o jogo pausado (o corpo assenta, mas não obedece)
    update(dt, controlled = true) {
        const has = (...codes) => controlled && codes.some((c) => this.keys.has(c));
        const forward = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0) - this.stick.y;
        const side = (has('KeyD') ? 1 : 0) - (has('KeyA') ? 1 : 0) + this.stick.x;
        if (has('ArrowLeft')) this.yaw += 1.9 * dt;
        if (has('ArrowRight')) this.yaw -= 1.9 * dt;
        const crouched = has('KeyC');
        const pace = crouched ? PACE.crouch : has('ShiftLeft', 'ShiftRight') && forward > 0 ? PACE.run : PACE.walk;
        const speed = pace / Math.max(1, Math.hypot(forward, side));
        const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
        const wanted = new THREE.Vector2(-sin * forward + cos * side, -cos * forward - sin * side).multiplyScalar(speed);
        this.velocity.lerp(wanted, 1 - Math.exp(-14 * dt)); // arranca e freia em vez de ligar e desligar
        if (this.velocity.lengthSq() < 1e-4) this.velocity.set(0, 0);

        const p = this.position;
        const dx = this.velocity.x * dt, dz = this.velocity.y * dt;
        // passos curtos: não atravessa móvel fino nem num quadro lento
        const steps = Math.ceil(Math.hypot(dx, dz) / CELL) || 1;
        const stuck = this.blocked(p.x, p.y); // se já começou dentro, deixa sair
        let walked = 0;
        for (let i = 0; i < steps; i++) {
            const nx = p.x + dx / steps, nz = p.y + dz / steps;
            if (stuck || !this.blocked(nx, p.y)) { walked += Math.abs(nx - p.x); p.x = nx; } else this.velocity.x = 0;
            if (stuck || !this.blocked(p.x, nz)) { walked += Math.abs(nz - p.y); p.y = nz; } else this.velocity.y = 0;
        }
        p.x = THREE.MathUtils.clamp(p.x, BOUNDS.x0, BOUNDS.x1);
        p.y = THREE.MathUtils.clamp(p.y, BOUNDS.z0, BOUNDS.z1);

        if (has('Space') && !crouched && this.air === 0) this.rise = JUMP;
        if (this.rise || this.air) {
            this.air += this.rise * dt;
            this.rise -= GRAVITY * dt;
            if (this.air <= 0) { this.air = 0; this.rise = 0; }
        }
        this.height += (this.eyeAt(p.y, crouched ? CROUCHED : EYE) - this.height) * (1 - Math.exp(-11 * dt));
        this.phase += walked * 6.5;
        const bob = reduced || this.air || walked === 0 ? 0 : Math.sin(this.phase) * 0.011 * this.velocity.length() / PACE.walk;
        const eye = Math.min(this.height + this.air + bob, this.ceiling(p.y) - 0.12);
        this.camera.position.set(p.x, eye, p.y);
        this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    }

    pose() {
        const position = new THREE.Vector3(this.position.x, this.height, this.position.y);
        const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
        return { position, quaternion };
    }
}

// Viagem suave entre duas poses, passando por um ponto intermediário (spot_centro) quando é longe.
export class Flight {
    constructor(camera) { this.camera = camera; this.active = null; }

    to(pose, fov, { seconds = 1.2, via = null, asked = false } = {}) {
        this.active?.resolve();
        const from = this.camera.position.clone();
        const control = from.clone().lerp(pose.position, 0.5);
        if (via && from.distanceTo(pose.position) > 1.4) control.lerp(via, 0.6);
        return new Promise((resolve) => {
            this.active = {
                t: 0, seconds: reduced && !asked ? 0.01 : seconds, resolve,
                curve: new THREE.QuadraticBezierCurve3(from, control, pose.position.clone()),
                q0: this.camera.quaternion.clone(), q1: pose.quaternion.clone(), f0: this.camera.fov, f1: fov,
            };
        });
    }

    update(dt) {
        const a = this.active;
        if (!a) return false;
        a.t = Math.min(1, a.t + dt / a.seconds);
        const e = a.t * a.t * (3 - 2 * a.t);
        a.curve.getPoint(e, this.camera.position);
        this.camera.quaternion.slerpQuaternions(a.q0, a.q1, e);
        this.camera.fov = a.f0 + (a.f1 - a.f0) * e;
        this.camera.updateProjectionMatrix();
        if (a.t >= 1) { this.active = null; a.resolve(); }
        return true;
    }
}
