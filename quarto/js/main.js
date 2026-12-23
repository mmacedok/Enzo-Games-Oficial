import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { SPOTS, CLARABOIA, GAMES, VIDEOS, MUSIC, SITE } from './config.js';
import { Walker, Flight, topName } from './nav.js';
import { Television } from './tv.js';
import { createSunlight, createComposer } from './fx.js';
import { Inspector } from './inspect.js';

const $ = (id) => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;
const canvas = $('cena');
let canLock = !touch && Boolean(canvas.requestPointerLock); // no computador: primeira pessoa com o mouse preso
const REACH = 2.5; // até onde o braço alcança, em metros
const meta = await fetch('assets/quarto.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));

let renderer = null;
if (!new URLSearchParams(location.search).has('semwebgl')) {
    try { renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' }); } catch { renderer = null; }
}
if (renderer) start(); else fallback();

// ---------------------------------------------------------------- sem WebGL
function fallback() {
    $('carregando').hidden = true;
    canvas.hidden = true;
    const box = $('semwebgl');
    box.hidden = false;
    box.querySelector('img').src = `assets/${meta.fallback?.image ?? 'fallback.webp'}`;
    const target = {
        tv: `${SITE}index.html#jogos`, videos: `${SITE}index.html`, musica: `${SITE}index.html`, baralho: `${SITE}index.html`,
        estante: `${SITE}reader.html`, mesa: `${SITE}personagens.html`,
    };
    for (const area of meta.fallback?.areas ?? []) {
        const id = area.object.startsWith('click_cartucho_') ? 'tv' : area.object.startsWith('click_fita_') ? 'videos'
            : Object.keys(SPOTS).find((key) => SPOTS[key].objects.includes(area.object));
        if (!id) continue;
        const link = Object.assign(document.createElement('a'), { href: target[id], title: SPOTS[id].label });
        link.setAttribute('aria-label', SPOTS[id].label);
        Object.assign(link.style, { left: `${area.x}%`, top: `${area.y}%`, width: `${area.w}%`, height: `${area.h}%` });
        box.querySelector('.mapa').append(link);
    }
    for (const [id, spot] of Object.entries(SPOTS)) {
        const item = document.createElement('li');
        item.append(Object.assign(document.createElement('a'), { href: target[id], textContent: spot.label, className: 'botao' }));
        box.querySelector('ul').append(item);
    }
}

// ---------------------------------------------------------------- quarto 3D
async function start() {
    renderer.toneMapping = THREE.AgXToneMapping; // o mesmo "view transform" do render do Blender
    renderer.toneMappingExposure = meta.exposure ?? 1.05;
    let pixelRatio = Math.min(devicePixelRatio, touch ? 1.5 : 1.75);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d0806);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 30);

    const bar = document.querySelector('.barra i'), percent = document.querySelector('.progresso');
    const progress = { glb: 0, maps: 0 };
    const report = () => {
        const value = Math.round(progress.glb * 80 + progress.maps * 20);
        bar.style.width = `${value}%`;
        percent.textContent = `Arrumando o quarto… ${value}%`;
    };

    const maps = meta.lightmaps ?? [];
    const textureLoader = new THREE.TextureLoader();
    let loadedMaps = 0;
    const lightmaps = maps.map((m) => textureLoader.loadAsync(`assets/${m.file}?v=${meta.version}`).then((t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.flipY = false;
        t.channel = 1;
        progress.maps = ++loadedMaps / maps.length;
        report();
        return t;
    }));

    const draco = new DRACOLoader().setDecoderPath('vendor/three/draco/');
    const loader = new GLTFLoader().setDRACOLoader(draco);
    let gltf, textures;
    try {
        [gltf, textures] = await Promise.all([
            loader.loadAsync(`assets/quarto.glb?v=${meta.version ?? 0}`, (e) => {
                progress.glb = e.total ? e.loaded / e.total : Math.min(0.95, e.loaded / (meta.bytes ?? 7e6));
                report();
            }),
            Promise.all(lightmaps),
        ]);
    } catch (error) {
        console.error(error);
        percent.textContent = 'Não deu para carregar o quarto. Recarregue a página.';
        return;
    }
    draco.dispose();
    const room = gltf.scene;
    scene.add(room);
    room.updateMatrixWorld(true);
    const find = (name) => room.getObjectByName(name);

    // luzes do arquivo: só a direção do sol interessa, a luz já vem assada
    const sun = new THREE.Vector3(0.2, -0.62, 0.76);
    find('light_sun_skylight')?.getWorldDirection(sun).negate();
    const lights = [];
    room.traverse((o) => { if (o.isLight) lights.push(o); });
    lights.forEach((o) => o.removeFromParent());

    // ---- materiais
    const cache = new Map();
    const bulbs = [];
    const clickableMaterials = new Map();
    room.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const name = topName(mesh, room);
        const node = find(name);
        const atlas = mesh.userData.lm ?? mesh.parent.userData.lm ?? node.userData.lm;
        const clickable = name.startsWith('click_') ? name : '';
        const source = mesh.material;
        const key = `${source.uuid}|${atlas}|${clickable}`;
        let material = cache.get(key);
        if (!material) {
            // luz assada: material sem iluminação em tempo real; só o que brilha precisa de "emissive"
            const glows = source.emissive.getHex() !== 0;
            const Type = glows || !maps.length ? THREE.MeshLambertMaterial : THREE.MeshBasicMaterial;
            material = new Type({
                name: source.name, map: source.map, color: source.color, transparent: source.transparent, opacity: source.opacity,
                side: source.side, alphaTest: source.alphaTest, vertexColors: source.vertexColors, depthWrite: !source.transparent,
            });
            if (glows) Object.assign(material, { emissive: source.emissive, emissiveMap: source.emissiveMap, emissiveIntensity: source.emissiveIntensity });
            if (atlas !== undefined && textures[atlas]) {
                material.lightMap = textures[atlas];
                material.lightMapIntensity = maps[atlas].intensity * Math.PI;
            }
            if (material.map) material.map.anisotropy = 8;
            if (source.name === 'MAT_DecoLampadas') { material.emissiveIntensity = 3.2; bulbs.push(material); }
            if (source.name === 'MAT_cama_cupula') material.emissiveIntensity = 1.5;
            if (source.name === 'MAT_SkylightGlass') material.opacity = 0.035;
            cache.set(key, material);
            if (clickable) {
                if (!clickableMaterials.has(clickable)) clickableMaterials.set(clickable, []);
                clickableMaterials.get(clickable).push({ material, color: material.color.clone() });
            }
        }
        mesh.material = material;
        if (material.isMeshLambertMaterial && !mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
    });
    if (!maps.length) { // GLB gerado com --sem-luz
        scene.add(new THREE.HemisphereLight(0xffe0bd, 0x3a2415, 1.8));
        for (const [x, y, z, power] of [[1.7, 0.95, -3.45, 3], [0, 2.1, -1.4, 4]]) {
            const light = new THREE.PointLight(0xffb468, power);
            light.position.set(x, y, z);
            scene.add(light);
        }
    }

    // ---- porta: vem aberta do Blender, começa fechada
    const door = find('door_leaf');
    const doorOpen = door.quaternion.clone();
    const doorClosed = new THREE.Quaternion();
    door.quaternion.copy(doorClosed);
    door.add(doorSign(door));

    const glass = find('skylight_glass');
    const sunlight = glass ? createSunlight(glass, sun, touch) : null;
    if (sunlight) scene.add(sunlight.group);

    const tv = new Television(room);
    const walker = new Walker(camera, room, find('spot_porta')?.position ?? new THREE.Vector3(0, 0, -0.5));
    walker.position.y = Math.min(walker.position.y, -0.55);
    const flight = new Flight(camera);
    const inspector = new Inspector(room, camera, meta.hd);
    const { composer, bloom, focus, hand } = createComposer(renderer, scene, camera, inspector.scene);
    const via = (find('spot_centro')?.position ?? new THREE.Vector3(0, 0, -2)).clone().setY(1.55);
    const record = find('tocadiscos_disco');

    // ---- estado
    let state = 'door';
    let spot = null;
    let playing = null; // { kind: 'game' | 'video', id }
    let doorTime = -1;
    let sunStrength = 0;
    let tour = 0; // muda sempre que o passeio é interrompido
    let aiming = false, zoom = 0, focusAge = 0, focusAt = 2, aimAge = 0;
    let held = null; // objeto na mão: { from: estado anterior, locked }
    let mouse = null;
    let lockedAt = 0; // quando o mouse foi preso ou solto pela última vez

    // ---- enquadramentos
    const walkFov = () => (camera.aspect > 1 ? 62 : 78);
    const fovFor = (authored) => { // mantém a largura de um render 3:2 em qualquer tela
        const half = Math.tan(THREE.MathUtils.degToRad(authored) / 2) * 1.5;
        return Math.min(88, Math.max(authored, THREE.MathUtils.radToDeg(2 * Math.atan(half / camera.aspect))));
    };
    function viewPose(view) {
        if (view.cam) {
            const source = find(view.cam);
            const lens = source.isCamera ? source : source.getObjectByProperty('isCamera', true);
            const position = source.getWorldPosition(new THREE.Vector3()), quaternion = source.getWorldQuaternion(new THREE.Quaternion());
            if (camera.aspect < 0.9) position.add(new THREE.Vector3(0, 0, 0.45).applyQuaternion(quaternion)); // tela em pé: um passo atrás
            return { position, quaternion, fov: fovFor(lens?.fov ?? 55) };
        }
        const target = new THREE.Box3().setFromObject(find(view.of)).getCenter(new THREE.Vector3());
        target.y -= view.drop ?? 0;
        const distance = view.distance * Math.max(1, Math.min(1.5, 1.1 / camera.aspect));
        const position = target.clone().addScaledVector(new THREE.Vector3(...view.dir).normalize(), distance);
        position.y = Math.min(position.y, walker.ceiling(position.z) - 0.12);
        const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, target, camera.up));
        return { position, quaternion, fov: 55 };
    }
    function hallPose() {
        // o mais longe da porta que o corredor deixar
        const wall = new THREE.Raycaster(new THREE.Vector3(-0.34, 1.4, 0.25), new THREE.Vector3(0, 0, 1)).intersectObject(room, true)[0];
        const position = new THREE.Vector3(-0.34, 1.45, Math.min(1.85, (wall?.point.z ?? 2) - 0.1));
        const target = new THREE.Vector3(0, 1.13, 0.09);
        const distance = position.distanceTo(target);
        const fov = Math.min(92, THREE.MathUtils.radToDeg(2 * Math.max(Math.atan(1.2 / distance), Math.atan(0.62 / distance / camera.aspect))));
        const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, target, camera.up));
        return { position, quaternion, fov };
    }
    function applyPose(pose) {
        camera.position.copy(pose.position);
        camera.quaternion.copy(pose.quaternion);
        camera.fov = pose.fov;
        camera.updateProjectionMatrix();
    }

    // ---- interface
    const panel = $('painel');
    let hintTimer = 0;
    function hint(text, seconds = 0) {
        clearTimeout(hintTimer);
        $('dica').textContent = text;
        if (seconds) hintTimer = setTimeout(() => { $('dica').textContent = ''; }, seconds * 1000);
    }
    function showPanel(title, text, actions = []) {
        panel.querySelector('h2').textContent = title;
        panel.querySelector('p').textContent = text;
        panel.querySelector('.acoes').replaceChildren(...actions);
        panel.hidden = false;
        layoutView();
    }
    function hidePanel() { panel.hidden = true; layoutView(); }
    function button(label, onClick, pressed) {
        const el = Object.assign(document.createElement('button'), { type: 'button', textContent: label, className: 'botao' });
        if (pressed !== undefined) el.setAttribute('aria-pressed', pressed);
        el.addEventListener('click', onClick);
        return el;
    }
    // em tela em pé o painel cobre a parte de baixo: sobe o enquadramento
    function layoutView() {
        const w = innerWidth, h = innerHeight;
        if (!panel.hidden && camera.aspect < 0.9) camera.setViewOffset(w, h, 0, Math.min(panel.offsetHeight, h * 0.4) / 2, w, h);
        else camera.clearViewOffset();
    }
    const locked = () => document.pointerLockElement === canvas;
    // movimento cru: sem a aceleração do Windows e sem os saltos que o Chrome dá no modo comum
    function lock() {
        if (!canLock || locked()) return;
        document.activeElement?.blur(); // senão o espaço (pular) apertaria o último botão
        const plain = () => canvas.requestPointerLock()?.catch(refused);
        canvas.requestPointerLock({ unadjustedMovement: true })?.catch((error) => (error.name === 'NotSupportedError' ? plain() : refused()));
    }
    // há janelas embutidas que nunca deixam prender o mouse: aí vale arrastar para olhar, sem pausa
    function refused() {
        if (lockedAt || !canLock) return; // já prendeu antes: foi só um clique cedo demais depois do Esc
        canLock = false;
        showControls();
        hint('Este navegador não deixou prender o mouse: arraste para olhar. No Chrome ou Edge ele some da tela.', 10);
    }
    const paused = () => canLock && state === 'walk' && !locked();
    function showControls() {
        $('pausa').hidden = !paused();
        $('mira').hidden = !(state === 'walk' && locked());
        $('modo').hidden = !(state === 'tour' || (state === 'walk' && !locked()));
        $('voltar').hidden = locked() || !['focus', 'play', 'inspect'].includes(state);
    }
    function setState(next) {
        state = next;
        if (next !== 'tour') tour++;
        if (locked() && !['walk', 'entering', 'inspect'].includes(next)) document.exitPointerLock();
        if (next === 'play') { zoom = 0; camera.zoom = 1; camera.updateProjectionMatrix(); }
        $('modo').textContent = next === 'tour' ? '🎮 Explorar' : '▶ Ver animação';
        showControls();
        $('telacheia').hidden = !(next === 'play' && playing?.kind === 'game');
        $('direcional').hidden = !(next === 'walk' && touch);
        $('marcadores').hidden = canLock || next !== 'walk';
        $('rotulo').hidden = true;
        hover(null);
    }

    function spotPanel(id) {
        const data = SPOTS[id];
        if (!data) { showPanel(CLARABOIA.label, CLARABOIA.text); return; }
        const links = (data.links ?? []).map(([label, href]) => Object.assign(document.createElement('a'), { textContent: label, href, className: 'botao' }));
        if (data.frame) links.push(button(data.frame[0], () => openWindow(data.frame[1])));
        if (id === 'tv') {
            for (const [game, { title }] of Object.entries(GAMES)) links.push(button(title, () => runGame(game), tv.inserted === game));
            if (tv.video) links.push(button('Voltar ao vídeo', () => runVideo(tv.videoId, true)));
        }
        if (id === 'videos') for (const [video, { title }] of Object.entries(VIDEOS)) links.push(button(`▶ ${title}`, () => runVideo(video)));
        if (id === 'musica') return musicPanel();
        showPanel(data.label, data.text, links);
    }

    async function goTo(id) {
        if (state === 'entering' || state === 'door') return;
        leaveScreen();
        spot = id;
        setState('focus');
        hidePanel();
        hint('');
        const pose = viewPose(SPOTS[id]?.view ?? CLARABOIA.view);
        await flight.to(pose, pose.fov, { via });
        if (spot !== id || state !== 'focus') return;
        spotPanel(id);
    }

    async function back() {
        if (state === 'inspect') { putBack(); return; }
        if (state === 'play') { goTo(playing?.kind === 'video' ? 'videos' : 'tv'); return; }
        if (state !== 'focus') return;
        spot = null;
        hidePanel();
        setState('entering');
        await flight.to(walker.pose(), walkFov(), { via });
        setState('walk');
    }

    function leaveScreen() {
        $('tela').hidden = true;
        setFull(false);
        if (playing?.kind === 'game') tv.stopMedia();
        playing = null;
    }

    async function approachScreen(kind, id) {
        playing = { kind, id };
        spot = 'tela';
        setState('play');
        hidePanel();
        const fov = 46;
        await flight.to(tv.view(Object.assign(camera.clone(), { aspect: camera.aspect }), fov), fov, { seconds: 1, via: null });
        return state === 'play' && playing?.id === id;
    }

    async function runGame(id) {
        if (state === 'entering') return;
        leaveScreen();
        if (spot !== 'tv') {
            spot = 'tv';
            setState('focus');
            const pose = viewPose(SPOTS.tv.view);
            await flight.to(pose, pose.fov, { via });
        }
        hidePanel();
        setState('entering');
        hint(`Colocando o cartucho: ${GAMES[id].title}`);
        await tv.insert(id);
        hint('');
        if (!await approachScreen('game', id)) return;
        tv.playGame(id, () => goTo('tv'));
        $('tela').hidden = false;
        setFull(camera.aspect < 0.9); // celular em pé: o tubo fica pequeno demais para jogar
    }

    async function runVideo(id, resume = false) {
        if (state === 'entering') return;
        playing = null;
        pauseMusic();
        // o play() precisa acontecer no próprio clique (regra dos navegadores)
        if (!resume) tv.playVideo(id, () => { if (state === 'play') goTo('videos'); });
        else tv.video?.play().catch(() => {});
        $('tela').hidden = true;
        setFull(false);
        if (!await approachScreen('video', id)) return;
        $('tela').hidden = false;
    }

    function setFull(full) {
        tv.full = full;
        $('tela').classList.toggle('cheia', full);
        $('telacheia').textContent = full ? 'Ver na TV' : 'Tela cheia';
    }

    function openWindow(url) {
        const box = $('janela');
        box.querySelector('iframe').src = url;
        box.hidden = false;
        box.querySelector('.fechar').focus();
    }
    function closeWindow() {
        $('janela').hidden = true;
        $('janela').querySelector('iframe').src = 'about:blank';
    }
    $('janela').querySelector('.fechar').addEventListener('click', closeWindow);
    const leave = () => { if (state === 'focus') lock(); back(); };
    $('voltar').addEventListener('click', leave);
    addEventListener('keydown', (e) => {
        if (e.repeat || e.ctrlKey || e.metaKey) return;
        if (e.code === 'Space' && state === 'walk') e.preventDefault();
        if (e.code === 'KeyE') { if (state === 'inspect') putBack(); else if (!paused()) inspect(); }
        if (e.code === 'KeyQ' && ['focus', 'inspect'].includes(state)) leave();
        if (e.code === 'KeyF' && ['walk', 'inspect'].includes(state)) {
            if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {});
        }
    });
    // pausa: qualquer clique fora dos controles volta ao jogo
    $('pausa').addEventListener('click', (e) => { if (!e.target.closest('label, a, button')) lock(); });
    const sensitivity = $('sensibilidade');
    sensitivity.value = localStorage.getItem('quarto.sensibilidade') ?? '1';
    sensitivity.addEventListener('input', () => localStorage.setItem('quarto.sensibilidade', sensitivity.value));
    $('modo').addEventListener('click', () => (state === 'tour' ? explore() : startTour()));
    $('telacheia').addEventListener('click', () => setFull(!tv.full));
    addEventListener('keydown', (e) => {
        if (state === 'tour' && (e.key === 'Escape' || /^(Key[WASD]|Arrow)/.test(e.code))) { explore(); return; }
        if (e.key !== 'Escape') return;
        if (!$('janela').hidden) closeWindow(); else back();
    });

    // ---- toca-discos (só toca por ação do visitante)
    const audio = new Audio();
    let tracks = null, track = 0;
    const loadTracks = fetch(MUSIC).then((r) => r.json()).then((data) => Object.values(data).flatMap((a) => a.faixas ?? [])).catch(() => []);
    loadTracks.then((list) => { tracks = list; });
    function playTrack(i) {
        if (!tracks?.length) return;
        track = (i + tracks.length) % tracks.length;
        tv.video?.pause();
        audio.src = SITE + tracks[track].completa;
        audio.play().catch(() => {});
        if (spot === 'musica') musicPanel();
    }
    function pauseMusic() { audio.pause(); }
    function musicPanel() {
        if (!tracks?.length) { showPanel(SPOTS.musica.label, 'Nenhum disco encontrado.'); return; }
        const actions = tracks.map((t, i) => button(t.titulo, () => playTrack(i), !audio.paused && i === track));
        actions.push(button(audio.paused ? '▶ Tocar' : '❚❚ Pausar', () => { if (!audio.paused) audio.pause(); else if (audio.src) audio.play(); else playTrack(0); }));
        showPanel(SPOTS.musica.label, audio.paused ? 'Escolha um disco.' : `Tocando: ${tracks[track].titulo}`, actions);
    }
    for (const type of ['play', 'pause']) audio.addEventListener(type, () => { if (spot === 'musica' && state === 'focus' && !panel.hidden) musicPanel(); });
    audio.addEventListener('ended', () => playTrack(track + 1));

    // ---- escolher objetos
    const spotOf = (name) => Object.keys(SPOTS).find((id) => SPOTS[id].objects.includes(name));
    function describe(name) {
        if (!name) return '';
        if (name === 'door_leaf') return 'Abrir a porta';
        const cart = name.match(/^click_cartucho_(.+)$/)?.[1];
        if (cart) return GAMES[cart]?.title ?? '';
        const tape = name.match(/^click_fita_(?:solta_)?(.+)$/)?.[1];
        if (tape) return VIDEOS[tape]?.title ?? '';
        return SPOTS[spotOf(name)]?.label ?? (name.startsWith('skylight') ? CLARABOIA.label : '');
    }
    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    // primeira coisa sólida naquele ponto da tela (vidros não contam, a claraboia sim)
    function hitAt(x, y) {
        pointer.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2);
        ray.setFromCamera(pointer, camera);
        return ray.intersectObject(room, true).find((hit) => hit.object.visible && !topName(hit.object, room).endsWith('_window'));
    }
    function pick(x, y, hit = hitAt(x, y)) {
        const name = hit ? topName(hit.object, room) : '';
        if (name === 'skylight_glass') return 'skylight';
        return describe(name) ? name : null;
    }
    function pickNear(x, y, reach) {
        for (const [dx, dy] of [[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach]]) {
            const name = pick(x + dx, y + dy);
            if (name) return name;
            if (!reach) break;
        }
        return null;
    }
    // o que está na mira, ao alcance da mão (a claraboia é só olhar)
    function aimed() {
        const hit = hitAt(innerWidth / 2, innerHeight / 2);
        return hit && (hit.distance <= REACH || topName(hit.object, room) === 'skylight_glass') ? hit : null;
    }
    function activate(name) {
        if (!name) return;
        if (state === 'door') { if (name === 'door_leaf') openDoor(); return; }
        const cart = name.match(/^click_cartucho_(.+)$/)?.[1];
        if (cart) { runGame(cart); return; }
        const tape = name.match(/^click_fita_(?:solta_)?(.+)$/)?.[1];
        if (tape) { runVideo(tape); return; }
        if (name === 'skylight') { goTo('claraboia'); return; }
        const id = spotOf(name);
        if (!id) return;
        if (id === 'musica' && spot === 'musica') { if (audio.paused) playTrack(audio.src ? track : 0); else audio.pause(); return; }
        if (id === 'musica' && audio.paused) playTrack(track);
        goTo(id);
    }

    let hovered = null;
    function hover(name) {
        if (name === hovered) return;
        clickableMaterials.get(hovered)?.forEach(({ material, color }) => material.color.copy(color));
        hovered = name;
        clickableMaterials.get(name)?.forEach(({ material, color }) => material.color.copy(color).multiplyScalar(1.5));
        canvas.classList.toggle('apontando', Boolean(name));
    }

    // arrastar olha em volta; toque curto escolhe
    let drag = null, lastHover = 0;
    function showLabel(x, y) {
        const hit = x === undefined || state === 'entering' || state === 'inspect' ? null : locked() ? aimed() : hitAt(x, y);
        const name = hit ? pick(x, y, hit) : null;
        hover(name);
        const text = [name && describe(name === 'skylight' ? 'skylight_glass' : name),
            hit && !touch && ['walk', 'focus'].includes(state) && inspector.allows(topName(hit.object, room)) && '[E] inspecionar'].filter(Boolean).join(' · ');
        const label = $('rotulo');
        label.hidden = !text;
        if (!text) return;
        label.textContent = text;
        label.style.left = `${Math.min(x, innerWidth - label.offsetWidth - 20)}px`;
        label.style.top = `${y}px`;
    }
    // botão direito segurado: zoom com o fundo desfocado
    canvas.addEventListener('mousedown', (e) => { if (e.button === 2) { aiming = true; focusAge = 1; } });
    addEventListener('mouseup', (e) => { if (e.button === 2) aiming = false; });
    addEventListener('blur', () => { aiming = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // mouse travado (primeira pessoa): mover olha, clique usa o que está na mira
    document.addEventListener('mousemove', (e) => {
        if (!locked()) return;
        // logo ao prender, e de vez em quando no Windows, chega um salto enorme que joga a câmera longe
        if (performance.now() - lockedAt < 60 || Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
        const turn = Number(sensitivity.value) / camera.zoom;
        if (state === 'walk') walker.look(e.movementX * 0.002 * turn, e.movementY * 0.002 * turn);
        if (state === 'inspect') inspector.rotate(e.movementX * 0.007 * turn, e.movementY * 0.007 * turn);
    });
    const controls = 'WASD anda · Shift corre · C agacha · Espaço pula · clique usa · E inspeciona · botão direito dá zoom';
    document.addEventListener('pointerlockchange', () => {
        lockedAt = performance.now();
        walker.keys.clear();
        showControls();
        showLabel();
        if (!locked()) {
            aiming = false;
            if (state === 'inspect' && held?.locked) putBack(); // Esc com o mouse travado
        } else if (state === 'walk') hint(controls, 6);
    });
    canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (locked()) {
            if (state === 'inspect') putBack();
            const hit = state === 'walk' ? aimed() : null;
            if (hit) activate(pick(innerWidth / 2, innerHeight / 2, hit));
            return;
        }
        if (drag) return;
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
        canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); inspector.scroll(e.deltaY); }, { passive: false });
    canvas.addEventListener('pointermove', (e) => {
        if (locked()) return;
        if (e.pointerType === 'mouse') mouse = { x: e.clientX, y: e.clientY };
        if (drag?.id === e.pointerId) {
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
            drag.moved += Math.abs(dx) + Math.abs(dy);
            drag.x = e.clientX;
            drag.y = e.clientY;
            const speed = (e.pointerType === 'touch' ? 2.6 : 1.8) / Math.max(innerWidth, innerHeight);
            if (state === 'walk') walker.look(-dx * speed, -dy * speed); // puxa a cena, como em tour virtual
            if (state === 'inspect') inspector.rotate(dx * 0.01 / camera.zoom, dy * 0.01 / camera.zoom);
            return;
        }
        if (e.pointerType === 'touch' || performance.now() - lastHover < 90) return;
        lastHover = performance.now();
        showLabel(e.clientX, e.clientY);
    });
    const release = (e) => {
        if (drag?.id !== e.pointerId) return;
        const tapped = drag.moved < 9 && e.type === 'pointerup';
        drag = null;
        if (!tapped || state === 'entering' || state === 'inspect') return;
        const name = pickNear(e.clientX, e.clientY, e.pointerType === 'touch' ? 16 : 0);
        if (name) activate(name);
        else if (state === 'walk' && e.pointerType === 'mouse') lock();
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);

    function inspect() {
        if (!['walk', 'focus'].includes(state) || !$('janela').hidden) return;
        const at = locked() || !mouse ? { x: innerWidth / 2, y: innerHeight / 2 } : mouse;
        hover(null); // sem o realce na cópia que vai para a mão
        const hit = locked() ? aimed() : hitAt(at.x, at.y);
        const title = hit && inspector.take(hit);
        if (!title) return;
        held = { from: state, locked: locked() };
        hidePanel();
        setState('inspect');
        hint(`${title} · ${locked() ? 'mova o mouse' : 'arraste'} para girar · rolagem aproxima · ${locked() ? 'E ou clique devolve' : 'E devolve'}`);
    }
    async function putBack() {
        if (!held) return;
        const { from } = held;
        held = null;
        hint('');
        await inspector.put();
        setState(from);
        if (from === 'focus') spotPanel(spot);
    }

    // controle de andar no toque
    const stick = $('direcional'), knob = stick.querySelector('i');
    const moveStick = (e) => {
        const box = stick.getBoundingClientRect();
        const v = new THREE.Vector2(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2).divideScalar(box.width / 2).clampLength(0, 1);
        walker.stick.copy(v);
        knob.style.transform = `translate(${v.x * 34}px, ${v.y * 34}px)`;
    };
    const dropStick = () => { walker.stick.set(0, 0); knob.style.transform = ''; };
    stick.addEventListener('pointerdown', (e) => { stick.setPointerCapture(e.pointerId); moveStick(e); });
    stick.addEventListener('pointermove', (e) => { if (stick.hasPointerCapture(e.pointerId)) moveStick(e); });
    stick.addEventListener('pointerup', dropStick);
    stick.addEventListener('pointercancel', dropStick);

    // bolinhas sobre o que dá para visitar
    const markers = Object.entries(SPOTS).map(([id, data]) => {
        const box = new THREE.Box3().setFromObject(find(data.view.of ?? data.objects[0]));
        const at = box.getCenter(new THREE.Vector3());
        at.y = box.max.y + 0.08;
        const el = button('', () => goTo(id));
        el.className = '';
        el.setAttribute('aria-label', data.label);
        el.title = data.label;
        $('marcadores').append(el);
        return { el, at };
    });
    const projected = new THREE.Vector3();
    function placeMarkers() {
        for (const { el, at } of markers) {
            projected.copy(at).project(camera);
            const visible = projected.z < 1 && Math.abs(projected.x) < 0.94 && Math.abs(projected.y) < 0.9;
            el.hidden = !visible;
            if (visible) {
                el.style.left = `${(projected.x + 1) / 2 * innerWidth}px`;
                el.style.top = `${(1 - projected.y) / 2 * innerHeight}px`;
            }
        }
    }

    // ---- entrada
    async function openDoor(animate = false) {
        if (state !== 'door') return;
        if (!animate) lock(); // precisa ser no próprio clique
        setState('entering');
        $('escolha').hidden = true;
        hint('');
        doorTime = 0;
        await new Promise((resolve) => setTimeout(resolve, 850));
        const inside = walker.pose();
        await flight.to(inside, walkFov(), { seconds: 2.1, via: new THREE.Vector3(0, 1.5, 0.45) });
        if (animate) { startTour(); return; }
        setState('walk');
        if (touch) hint('Controle para andar · arraste para olhar · toque nos objetos', 7);
    }
    $('entrar').addEventListener('click', () => openDoor());
    $('animar').addEventListener('click', () => openDoor(true));

    async function explore() {
        if (state !== 'tour') return;
        lock();
        hint('');
        setState('entering');
        await flight.to(walker.pose(), walkFov(), { via });
        setState('walk');
    }

    // passeio automático: visão geral e depois cada canto, em círculo, com a câmera sempre avançando devagar
    async function startTour() {
        leaveScreen();
        hidePanel();
        spot = null;
        setState('tour');
        const run = tour;
        const wide = () => {
            const position = new THREE.Vector3(0.1, 1.55, -0.55);
            const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, new THREE.Vector3(0, 1.05, -3.2), camera.up));
            return { position, quaternion, fov: walkFov() };
        };
        const stops = [['O quarto', wide], ...['estante', 'mesa', 'baralho', 'musica', 'videos', 'tv']
            .map((id) => [SPOTS[id].label, () => viewPose(SPOTS[id].view)]), [CLARABOIA.label, () => viewPose(CLARABOIA.view)]];
        for (let i = 0; run === tour; i = (i + 1) % stops.length) {
            const [label, make] = stops[i];
            const pose = make();
            hint(label);
            await flight.to(pose, pose.fov, { seconds: 2.8, via, asked: true });
            if (run !== tour) return;
            const closer = pose.position.clone().add(new THREE.Vector3(0, 0, -0.14).applyQuaternion(pose.quaternion));
            await flight.to({ position: closer, quaternion: pose.quaternion }, pose.fov, { seconds: 3, asked: true });
        }
    }

    // ---- laço
    function resize() {
        camera.aspect = innerWidth / innerHeight;
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(innerWidth, innerHeight, false);
        composer.setPixelRatio(pixelRatio);
        composer.setSize(innerWidth, innerHeight);
        if (state === 'door') applyPose(hallPose());
        if (state === 'walk') camera.fov = walkFov();
        layoutView();
        camera.updateProjectionMatrix();
    }
    addEventListener('resize', resize);

    resize();
    await renderer.compileAsync(scene, camera);
    $('carregando').hidden = true;
    $('escolha').hidden = false;
    $('topo').hidden = false;
    setState('door');
    hint('Clique na porta para entrar');

    const clock = new THREE.Clock();
    let slow = { frames: 0, time: 0 };
    let frames = 0;
    renderer.setAnimationLoop(() => {
        const raw = clock.getDelta(), dt = Math.min(raw, 0.05), time = clock.elapsedTime;
        frames++;
        if (doorTime >= 0 && doorTime < 1) {
            doorTime = Math.min(1, doorTime + dt / 1.6);
            door.quaternion.slerpQuaternions(doorClosed, doorOpen, doorTime * doorTime * (3 - 2 * doorTime));
        }
        if (!flight.update(dt) && state === 'walk') {
            walker.update(dt, !paused());
            if (camera.fov !== walkFov()) { camera.fov = walkFov(); camera.updateProjectionMatrix(); }
        }
        camera.updateMatrixWorld();
        const aim = aiming && state !== 'play' ? 1 : 0;
        if (zoom !== aim) {
            zoom += (aim - zoom) * Math.min(1, dt * 10);
            if (Math.abs(aim - zoom) < 0.004) zoom = aim;
            camera.zoom = 1 + 0.9 * zoom;
            camera.updateProjectionMatrix();
        }
        const inHand = inspector.update(dt);
        hand.enabled = Boolean(inspector.item);
        focus.enabled = zoom > 0 || inHand > 0;
        focus.uniforms.shade.value = 0.55 * inHand;
        if (inHand > 0) { // com um item na mão o quarto inteiro sai de foco
            focus.uniforms.focus.value = 0;
            focus.uniforms.amount.value = 1.3 * inHand;
        } else if (focus.enabled) {
            if ((focusAge += dt) > 0.12) { // distância do que está na mira
                focusAge = 0;
                ray.setFromCamera(pointer.set(0, 0), camera);
                focusAt = ray.intersectObject(room, true).find((hit) => !/_window$|^skylight_glass$/.test(topName(hit.object, room)))?.distance ?? focusAt;
            }
            focus.uniforms.focus.value += (focusAt - focus.uniforms.focus.value) * Math.min(1, dt * 8);
            focus.uniforms.amount.value = zoom;
        }
        if (locked() && state === 'walk' && (aimAge += dt) > 0.09) {
            aimAge = 0;
            showLabel(innerWidth / 2, innerHeight / 2);
        }
        if (state === 'walk') placeMarkers();
        tv.update(dt, time);
        if (!$('tela').hidden) tv.place(camera);
        if (record && !audio.paused) record.rotation.y -= dt * 3.49; // 33⅓ rpm
        bulbs.forEach((m) => { m.emissiveIntensity = 3.1 + 0.35 * Math.sin(time * 1.7) * Math.sin(time * 0.6); });
        sunStrength = Math.max(0, Math.min(1, sunStrength + (doorTime > 0.5 && state !== 'play' ? dt : -dt * 3)));
        sunlight?.update(time, sunStrength, pixelRatio);
        composer.render();

        // aparelho fraco: baixa a resolução e depois desliga o bloom
        if (state === 'walk' && !zoom && !document.hidden && raw < 0.5) {
            slow.frames++;
            slow.time += raw;
            if (slow.time > 3) {
                if (slow.frames / slow.time < 40) {
                    if (pixelRatio > 1) { pixelRatio = 1; resize(); } else bloom.enabled = false;
                }
                slow = { frames: 0, time: 0 };
            }
        }
    });

    window.EnzoEstado = { quarto: () => ({ onde: `Quarto: ${state}${spot ? `, em ${spot}` : ''}`, posicao: camera.position.toArray().map((n) => Math.round(n * 100) / 100), jogando: playing?.title ?? playing?.kind, quadros: frames }) };   // js/feedback.js
    // usado pelos testes automáticos
    window.quarto = {
        get state() { return state; },
        get spot() { return spot; },
        get frames() { return frames; },
        get position() { return camera.position.toArray(); },
        get playing() { return playing; },
        walker, tv, audio, record, renderer, camera, pick, focus, inspector, hitAt,
        topName: (object) => topName(object, room),
        screenOf(name) {
            const p = new THREE.Box3().setFromObject(find(name)).getCenter(new THREE.Vector3()).project(camera);
            return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight, visible: p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1 };
        },
        activate,
    };
}

// plaquinha do lado de fora da porta
function doorSign(door) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 256 });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f2dfb4';
    ctx.fillRect(0, 0, 512, 256);
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#2a170c';
    ctx.strokeRect(14, 14, 484, 228);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b3271c';
    ctx.font = '900 84px Impact, sans-serif';
    ctx.fillText('ENZO GAMES', 256, 122, 440);
    ctx.fillStyle = '#2a170c';
    ctx.font = '700 40px system-ui, sans-serif';
    ctx.fillText('pode entrar', 256, 196);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const box = new THREE.Box3();
    door.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); } });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), new THREE.MeshBasicMaterial({ map, color: 0xb8a690 }));
    sign.name = 'door_sign';
    sign.position.set((box.min.x + box.max.x) / 2, 1.55, box.max.z - 0.05);
    sign.rotation.z = -0.03;
    return sign;
}
