// Facho de sol da claraboia, poeira e bloom. Nada disso aparece rente à câmera: sem véu nem "confete".
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const NEAR_CLEAR = 1.1; // metros à frente do olho sem nenhum efeito

// O facho é um prisma (vidro da claraboia estendido na direção do sol): um cubo unitário deformado por uma matriz.
function beamMatrix(glass, sun) {
    const box = new THREE.Box3().setFromObject(glass);
    const origin = new THREE.Vector3(box.min.x, box.min.y, box.min.z);
    const across = new THREE.Vector3(box.max.x - box.min.x, 0, 0);
    const up = new THREE.Vector3(0, box.max.y - box.min.y, box.max.z - box.min.z);
    const along = sun.clone().normalize().multiplyScalar(box.max.y / -sun.y);
    return new THREE.Matrix4().makeBasis(across, up, along).setPosition(origin);
}

function shaft(matrix) {
    const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
        uniforms: { toBox: { value: matrix.clone().invert() }, strength: { value: 0 } },
        vertexShader: `varying vec3 vWorld;
            void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `uniform mat4 toBox; uniform float strength; varying vec3 vWorld;
            void main() {
                vec3 dir = normalize(vWorld - cameraPosition);
                vec3 o = (toBox * vec4(cameraPosition, 1.0)).xyz, d = mat3(toBox) * dir;
                vec3 a = -o / d, b = (1.0 - o) / d, lo = min(a, b), hi = max(a, b);
                float enter = max(max(max(lo.x, lo.y), lo.z), ${NEAR_CLEAR.toFixed(2)});
                float leave = min(min(hi.x, hi.y), hi.z);
                if (dir.y < 0.0) leave = min(leave, -cameraPosition.y / dir.y);
                if (leave <= enter) discard;
                float reach = (enter + leave) * 0.5;
                vec3 mid = o + d * reach;
                // o facho se desfaz chegando no chão e perto de quem olha
                float fade = smoothstep(0.05, 1.2, cameraPosition.y + dir.y * reach) * smoothstep(${NEAR_CLEAR.toFixed(2)}, 2.6, reach);
                float soft = smoothstep(0.0, 0.3, mid.x) * smoothstep(1.0, 0.7, mid.x) * smoothstep(0.0, 0.3, mid.y) * smoothstep(1.0, 0.7, mid.y);
                float stripes = 0.75 + 0.25 * sin(mid.x * 23.0) * sin(mid.x * 9.0 + 1.7);
                float glow = min((leave - enter) * 0.14, 0.12) * soft * stripes * fade * (1.0 - 0.65 * clamp(mid.z, 0.0, 1.0));
                gl_FragColor = vec4(vec3(1.0, 0.68, 0.36) * glow * strength, 1.0);
            }`,
    });
    const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5).applyMatrix4(matrix);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 10;
    mesh.frustumCulled = false;
    return mesh;
}

function dust(matrix, count) {
    const positions = [], seeds = [], p = new THREE.Vector3();
    while (seeds.length < count) {
        p.set(Math.random(), Math.random(), Math.random() * 0.9).applyMatrix4(matrix);
        if (p.y < 0.15) continue;
        positions.push(p.x, p.y, p.z);
        seeds.push(Math.random() * 100);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
    const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { time: { value: 0 }, strength: { value: 0 }, pixel: { value: 1 } },
        vertexShader: `uniform float time, pixel; attribute float seed; varying float vAlpha;
            void main() {
                vec3 p = position + 0.05 * vec3(sin(time * 0.21 + seed), sin(time * 0.13 + seed * 2.0), cos(time * 0.17 + seed * 3.0));
                vec4 view = modelViewMatrix * vec4(p, 1.0);
                gl_Position = projectionMatrix * view;
                gl_PointSize = clamp(3.6 / -view.z, 1.0, 1.8) * pixel;
                vAlpha = smoothstep(${NEAR_CLEAR.toFixed(2)}, 2.0, -view.z) * smoothstep(0.15, 0.8, p.y) * (0.55 + 0.45 * sin(time * 0.8 + seed * 7.0));
            }`,
        fragmentShader: `uniform float strength; varying float vAlpha;
            void main() {
                float r = length(gl_PointCoord - 0.5) * 2.0;
                gl_FragColor = vec4(vec3(1.0, 0.76, 0.45) * 0.13 * vAlpha * strength * smoothstep(1.0, 0.2, r), 1.0);
            }`,
    });
    const points = new THREE.Points(geometry, material);
    points.renderOrder = 11;
    points.frustumCulled = false;
    return points;
}

export function createSunlight(glass, sun, mobile) {
    const matrix = beamMatrix(glass, sun);
    const group = new THREE.Group();
    const beam = shaft(matrix), motes = dust(matrix, mobile ? 70 : 130);
    group.add(beam, motes);
    group.visible = false;
    return {
        group,
        update(time, strength, pixelRatio) {
            group.visible = strength > 0;
            beam.material.uniforms.strength.value = strength;
            motes.material.uniforms.strength.value = strength;
            motes.material.uniforms.time.value = time;
            motes.material.uniforms.pixel.value = pixelRatio;
        },
    };
}

// Desfoque do zoom (só o que está atrás do ponto mirado) e fundo apagado ao inspecionar um objeto.
class FocusPass extends Pass {
    constructor(camera) {
        super();
        this.camera = camera;
        this.enabled = false;
        this.uniforms = {
            tDiffuse: { value: null }, tDepth: { value: null }, size: { value: new THREE.Vector2(1, 1) },
            near: { value: 0.05 }, far: { value: 30 }, focus: { value: 2 }, amount: { value: 0 }, shade: { value: 0 },
        };
        this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
            uniforms: this.uniforms,
            vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
            fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform vec2 size; uniform float near, far, focus, amount, shade; varying vec2 vUv;
                float blurAt(vec2 uv) {
                    float distance = (near * far) / (far - (far - near) * texture2D(tDepth, uv).x);
                    return smoothstep(focus * 1.12 + 0.12, focus * 2.0 + 0.7, distance);
                }
                void main() {
                    float radius = blurAt(vUv) * amount * size.y * 0.014;
                    vec4 sum = texture2D(tDiffuse, vUv);
                    float total = 1.0;
                    if (radius > 0.5) for (int i = 1; i <= 40; i++) {
                        float angle = float(i) * 2.399963;
                        vec2 uv = vUv + vec2(cos(angle), sin(angle)) * sqrt(float(i) / 40.0) * radius / size;
                        float weight = max(blurAt(uv), 0.02); // o que está nítido não vaza para o fundo
                        sum += texture2D(tDiffuse, uv) * weight;
                        total += weight;
                    }
                    gl_FragColor = vec4(sum.rgb / total * (1.0 - shade), 1.0);
                }`,
        }));
    }

    setSize(width, height) { this.uniforms.size.value.set(width, height); }

    render(renderer, writeBuffer, readBuffer) {
        this.uniforms.tDiffuse.value = readBuffer.texture;
        this.uniforms.tDepth.value = readBuffer.depthTexture;
        this.uniforms.near.value = this.camera.near;
        this.uniforms.far.value = this.camera.far;
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        this.quad.render(renderer);
    }
}

export function createComposer(renderer, scene, camera, handScene) {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
    const composer = new EffectComposer(renderer, target);
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.45, 1.05);
    const focus = new FocusPass(camera);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(focus); // logo depois da cena, enquanto a profundidade ainda é a dela
    const hand = Object.assign(new RenderPass(handScene, camera), { clear: false, clearDepth: true, enabled: false });
    composer.addPass(hand); // o item inspecionado, nítido, por cima
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    return { composer, bloom, focus, hand };
}
