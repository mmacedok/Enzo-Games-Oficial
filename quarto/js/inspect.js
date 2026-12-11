// Pegar um objeto, trazer para perto, girar e devolver.
// O item é redesenhado numa cena própria, com luz própria: a luz assada deixaria pretos os lados que estavam escondidos.
import * as THREE from 'three';
import { topName } from './nav.js';
import { GAMES, VIDEOS, QUARTO } from './config.js';

const FIXED = /^(room_|hall_|door_|rug_|skylight|view_|light_|prop_string|prop_ceiling|prop_poster_tape|turntable_|tv_stand|nightstand$|bed_(assembly|blanket|mattress|pillow))/;
// malhas que juntam muitas coisas soltas: cada pedaço é um item
const GROUPED = /^(click_estante|prop_cartas|click_baralho|prop_comic_stack_|prop_sketches_floor|click_mural|click_vhs|som_discos_soltos|prop_posters)/;
const FURNITURE = /^MAT_Shelf/; // tábuas e aparadores da estante ficam no lugar
const FACE = /cover|carta|card|label|rotulo|capa|poster|sketch/i;
const MAX_SIZE = 0.75; // metros
const WELD = 0.0004;
const MIN_PIECE = 0.035; // alfinetes e miudezas presas não são itens
// objetos feitos de duas malhas: sai um, o outro vai junto
const TOGETHER = { prop_backpack: 'prop_backpack_straps', prop_backpack_straps: 'prop_backpack' };
const DISTANCE = 0.6;

// Separa as malhas de um grupo em peças: triângulos que dividem vértices (na mesma posição) são a mesma peça.
function pieces(meshes) {
    const points = [], grid = new Map(), parent = [];
    const root = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    const join = (a, b) => { parent[root(a)] = root(b); };
    const weld = (p) => {
        const cell = [p.x, p.y, p.z].map((v) => Math.floor(v / WELD));
        for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
            const found = grid.get(`${cell[0] + x},${cell[1] + y},${cell[2] + z}`)?.find((i) => points[i].distanceToSquared(p) < WELD * WELD);
            if (found !== undefined) return found;
        }
        const id = points.push(p.clone()) - 1, key = cell.join();
        parent.push(id);
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(id);
        return id;
    };
    const triangles = [], v = new THREE.Vector3();
    for (const mesh of meshes) {
        const position = mesh.geometry.attributes.position, index = mesh.geometry.index;
        const ids = [];
        for (let i = 0; i < position.count; i++) ids.push(weld(v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)));
        const count = (index ? index.count : position.count) / 3;
        for (let f = 0; f < count; f++) {
            const corners = [0, 1, 2].map((k) => (index ? index.getX(f * 3 + k) : f * 3 + k));
            join(ids[corners[0]], ids[corners[1]]);
            join(ids[corners[1]], ids[corners[2]]);
            triangles.push({ mesh, face: f, corners, id: ids[corners[0]] });
        }
    }
    const parts = new Map();
    for (const t of triangles) {
        const key = root(t.id);
        if (!parts.has(key)) parts.set(key, { triangles: [], box: new THREE.Box3() });
        const part = parts.get(key);
        part.triangles.push(t);
        for (const i of t.corners) part.box.expandByPoint(v.fromBufferAttribute(t.mesh.geometry.attributes.position, i).applyMatrix4(t.mesh.matrixWorld));
    }
    // frente e verso sem borda (cartas, folhas) caem em peças separadas no mesmo lugar: junta
    const list = [];
    for (const part of parts.values()) {
        const center = part.box.getCenter(new THREE.Vector3());
        const twin = list.find((o) => o.center.distanceTo(center) < 0.0012);
        if (twin) { twin.triangles.push(...part.triangles); twin.box.union(part.box); } else list.push({ ...part, center });
    }
    return list;
}

// Cópia solta (em coordenadas do quarto) dos triângulos de uma peça.
function cut(part) {
    const group = new THREE.Group();
    const byMesh = Map.groupBy(part.triangles, (t) => t.mesh);
    for (const [mesh, triangles] of byMesh) {
        const source = mesh.geometry, corners = triangles.flatMap((t) => t.corners);
        const geometry = new THREE.BufferGeometry();
        for (const name of ['position', 'normal', 'uv', 'color']) {
            const attribute = source.attributes[name];
            if (!attribute) continue;
            const data = new Float32Array(corners.length * attribute.itemSize);
            corners.forEach((c, i) => { for (let k = 0; k < attribute.itemSize; k++) data[i * attribute.itemSize + k] = attribute.getComponent(c, k); });
            geometry.setAttribute(name, new THREE.BufferAttribute(data, attribute.itemSize));
        }
        geometry.applyMatrix4(mesh.matrixWorld);
        group.add(new THREE.Mesh(geometry, mesh.material));
    }
    return group;
}

// Some com a peça no lugar de origem e devolve a função que a recoloca.
function remove(part) {
    const undo = [];
    for (const [mesh, triangles] of Map.groupBy(part.triangles, (t) => t.mesh)) {
        const geometry = mesh.geometry, index = geometry.index;
        const gone = new Set(triangles.map((t) => t.face));
        const kept = [];
        const total = (index ? index.count : geometry.attributes.position.count) / 3;
        for (let f = 0; f < total; f++) {
            if (!gone.has(f)) for (let k = 0; k < 3; k++) kept.push(index ? index.getX(f * 3 + k) : f * 3 + k);
        }
        geometry.setIndex(kept);
        undo.push(() => geometry.setIndex(index));
    }
    return () => undo.forEach((fn) => fn());
}

// Para onde "olham" a face principal e o alto da imagem dela: itens chatos chegam de frente e em pé.
function facing(object) {
    const front = object.children.map((node) => node.userData.frente).find(Boolean);
    if (front) return { normal: new THREE.Vector3(...front).normalize(), up: new THREE.Vector3(0, 1, 0) };
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object, true);
    const size = box.getSize(new THREE.Vector3()).toArray().sort((a, b) => a - b);
    let best = null;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), triangle = new THREE.Triangle();
    object.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const { position, uv } = mesh.geometry.attributes, index = mesh.geometry.index;
        const named = FACE.test(`${mesh.material.name} ${mesh.material.map?.name}`) ? 4 : 1;
        const sleeves = /VhsCapas/.test(mesh.material.name); // atlas das fitas: frentes nas duas primeiras de cinco fileiras
        for (let i = 0; i < (index ? index.count : position.count); i += 3) {
            const ids = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
            [a, b, c].forEach((p, k) => p.fromBufferAttribute(position, ids[k]).applyMatrix4(mesh.matrixWorld));
            const weight = sleeves ? (uv.getY(ids[0]) < 0.4 ? 6 : 1) : named;
            const normal = triangle.set(a, b, c).getNormal(new THREE.Vector3());
            const score = triangle.getArea() * weight * (normal.y > 0.7 ? 1.5 : 1); // deitado: a frente é a de cima
            if (best && score <= best.score) continue;
            let up = null;
            if (uv) {
                const [u0, u1, u2] = ids.map((id) => new THREE.Vector2().fromBufferAttribute(uv, id));
                const e1 = b.clone().sub(a), e2 = c.clone().sub(a), d1 = u1.sub(u0), d2 = u2.sub(u0);
                const det = d1.x * d2.y - d2.x * d1.y;
                if (Math.abs(det) > 1e-9) up = e2.multiplyScalar(d1.x).addScaledVector(e1, -d2.x).divideScalar(-det).normalize();
            }
            best = { score, normal, up };
        }
    });
    const flat = size[0] < size[1] * 0.4;
    return flat && best?.up ? best : null;
}

export class Inspector {
    // hd: nomes das texturas que têm versão grande em assets/hd, baixada só quando o objeto é pego
    constructor(room, camera, hd = []) {
        this.room = room;
        this.camera = camera;
        this.hd = new Set(hd);
        this.loaded = new Map();
        this.item = null;
        this.parts = new Map();
        this.allowed = new Map();
        this.scene = new THREE.Scene();
        const key = new THREE.DirectionalLight(0xfff1dc, 1.7);
        key.position.set(-0.5, 0.8, 1);
        key.target.position.set(0, 0, 0);
        this.lights = new THREE.Group();
        this.lights.add(key, key.target);
        this.scene.add(new THREE.HemisphereLight(0xfff4e6, 0x8a6a52, 2.4), this.lights);
    }

    allows(name) {
        if (!this.allowed.has(name)) {
            const node = this.room.getObjectByName(name);
            const fits = () => Math.max(...new THREE.Box3().setFromObject(node).getSize(new THREE.Vector3()).toArray()) <= MAX_SIZE;
            this.allowed.set(name, Boolean(node) && !FIXED.test(name) && (GROUPED.test(name) || fits()));
        }
        return this.allowed.get(name);
    }

    pieceAt(name, hit) {
        if (!this.parts.has(name)) {
            const meshes = [];
            this.room.getObjectByName(name).traverse((o) => { if (o.isMesh) meshes.push(o); });
            this.parts.set(name, pieces(meshes));
        }
        const part = this.parts.get(name).find((p) => p.triangles.some((t) => t.mesh === hit.object && t.face === hit.faceIndex));
        const size = part ? Math.max(...part.box.getSize(new THREE.Vector3()).toArray()) : 0;
        if (size < MIN_PIECE || size > MAX_SIZE) return null;
        return part.triangles.every((t) => FURNITURE.test(t.mesh.material.name)) ? null : part;
    }

    // hit: resultado do raycast no quarto. Devolve o nome do item, ou null se aquilo não sai do lugar.
    take(hit) {
        if (this.item) return null;
        const name = topName(hit.object, this.room);
        if (!this.allows(name)) return null;
        let object, restore;
        if (GROUPED.test(name)) {
            const part = this.pieceAt(name, hit);
            if (!part) return null;
            object = cut(part);
            restore = remove(part);
        } else {
            const nodes = [name, TOGETHER[name]].filter(Boolean).map((n) => this.room.getObjectByName(n)).filter(Boolean);
            object = new THREE.Group();
            object.add(...nodes.map((node) => node.clone(true)));
            nodes.forEach((node) => { node.visible = false; });
            restore = () => nodes.forEach((node) => { node.visible = true; });
        }
        const meshes = [];
        object.traverse((mesh) => { if (mesh.isMesh) meshes.push(mesh); });
        for (const mesh of meshes) {
            const { name: materialName, map, color, transparent, opacity, alphaTest, vertexColors, emissive, emissiveMap, side } = mesh.material;
            if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
            mesh.material = new THREE.MeshLambertMaterial({ name: materialName, map, color, transparent, opacity, alphaTest, vertexColors, side });
            if (emissive) Object.assign(mesh.material, { emissive, emissiveMap });
            this.sharpen(mesh.material);
            // por trás de uma folha (ou por dentro de um furo) aparece papel, não a arte espelhada
            if (side === THREE.FrontSide && !transparent) {
                const back = new THREE.Mesh(mesh.geometry, new THREE.MeshLambertMaterial({ color: 0xb7ab92, side: THREE.BackSide }));
                back.userData.backing = true;
                mesh.add(back);
            }
        }

        object.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(object, true);
        const center = box.getCenter(new THREE.Vector3());
        const radius = box.getSize(new THREE.Vector3()).length() / 2;
        const face = facing(object);

        const pivot = new THREE.Group(), body = new THREE.Group();
        body.position.copy(center).negate();
        body.add(object);
        pivot.add(body);
        pivot.position.copy(center);
        this.scene.add(pivot);

        const camera = this.camera;
        const forward = camera.getWorldDirection(new THREE.Vector3());
        const half = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * Math.min(1, camera.aspect);
        const turn = new THREE.Quaternion();
        if (face) {
            const { normal, up } = face;
            const from = new THREE.Matrix4().makeBasis(up.clone().cross(normal).normalize(), up, normal);
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
            const top = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
            const to = new THREE.Matrix4().makeBasis(right, top, forward.clone().negate());
            turn.setFromRotationMatrix(to.multiply(from.invert()));
        }
        this.lights.quaternion.copy(camera.quaternion);
        this.item = {
            pivot, restore, turn, spin: new THREE.Quaternion(), t: 0, closing: null, size: 1,
            home: center, hold: camera.position.clone().addScaledVector(forward, DISTANCE),
            scale: DISTANCE * half * 0.72 / radius,
        };
        return this.title(name);
    }

    sharpen(material) {
        const low = material.map, name = low?.name;
        if (!this.hd.has(name)) return;
        if (!this.loaded.has(name)) {
            this.loaded.set(name, new THREE.TextureLoader().loadAsync(`${QUARTO}assets/hd/${name}.webp`).then((texture) => {
                const { flipY, colorSpace, wrapS, wrapT, channel } = low;
                return Object.assign(texture, { name, flipY, colorSpace, wrapS, wrapT, channel, anisotropy: 8 });
            }));
        }
        this.loaded.get(name).then((texture) => { material.map = texture; }).catch((error) => console.warn('textura em alta', name, error));
    }

    title(name) {
        const cart = name.match(/^click_cartucho_(.+)$/)?.[1];
        if (cart) return `Cartucho: ${GAMES[cart]?.title ?? cart}`;
        const tape = name.match(/^click_fita_(?:solta_)?(.+)$/)?.[1];
        if (tape) return `Fita: ${VIDEOS[tape]?.title ?? tape}`;
        const kinds = [[/estante|comic/, 'Gibi'], [/cartas|baralho/, 'Carta'], [/fita|vhs/, 'Fita'], [/^fig_|toybox/, 'Boneco'], [/^toy_/, 'Brinquedo'], [/sketch|mural/, 'Desenho'], [/poster/, 'Pôster'], [/discos/, 'Disco']];
        return kinds.find(([pattern]) => pattern.test(name))?.[1] ?? 'Objeto';
    }

    // dx, dy em radianos, nos eixos da tela
    rotate(dx, dy) {
        if (!this.item || this.item.closing) return;
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
        this.item.spin.premultiply(new THREE.Quaternion().setFromAxisAngle(up, dx)).premultiply(new THREE.Quaternion().setFromAxisAngle(right, dy));
    }

    scroll(delta) {
        if (this.item) this.item.size = THREE.MathUtils.clamp(this.item.size * Math.exp(-delta * 0.0012), 0.6, 2.4);
    }

    // devolve ao lugar; a promessa resolve quando a animação termina
    put() {
        if (!this.item) return Promise.resolve();
        this.item.closing ??= Promise.withResolvers();
        return this.item.closing.promise;
    }

    // quanto o item está "na mão" (0 a 1)
    update(dt) {
        const item = this.item;
        if (!item) return 0;
        item.t = THREE.MathUtils.clamp(item.t + (item.closing ? -dt : dt) / 0.4, 0, 1);
        const e = item.t * item.t * (3 - 2 * item.t);
        item.pivot.position.lerpVectors(item.home, item.hold, e);
        item.pivot.quaternion.identity().slerp(item.spin.clone().multiply(item.turn), e);
        item.pivot.scale.setScalar(1 + (item.scale * item.size - 1) * e);
        if (item.closing && item.t === 0) {
            item.pivot.traverse((o) => { if (o.isMesh) o.material.dispose(); }); // as texturas em alta ficam para a próxima vez
            this.scene.remove(item.pivot);
            item.restore();
            this.item = null;
            item.closing.resolve();
        }
        return e;
    }
}
