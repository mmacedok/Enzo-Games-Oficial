// Logo "Macarronada" (usado por js/logo.js): o nome é um fio de macarrão que termina na boca do Enzo e GAMES são
// cinco almôndegas. Tudo em WebGL2, com luz por pixel: fio (fita com normal de cilindro), almôndegas (relevo por
// mapa de altura, letra de queijo vinda de LogoLetras.atlas) e cabeça (a arte original deformada: boca, bochechas, garganta).
// Clique: ele suga o nome, abocanha as almôndegas uma a uma, mastiga, engole, lambe a boca e tudo volta.
(function () {
    'use strict';
    const L = 760, A = 352;
    /** Área desenhada, maior que o logo para nada ser cortado (as almôndegas caem do topo da página). */
    const AREA = { x: -70, y: -50, w: 900, h: 442 };
    const N = 360, MEIO = 16.5;
    const ESC = 0.3167, BOCA = { x: 300, y: 392 }, PONTA = { x: 670, y: 140 };
    const BOLAS = [166, 252, 338, 424, 510], BOLA_Y = 290, RAIO = 42;
    const FIO = 'M196 92C186 40 98 32 92 84C88 118 132 126 152 119C163 117 161 128 149 126C112 122 60 138 66 184C72 232 156 226 188 186'
        + 'C206 162 206 120 224 116C244 113 236 146 228 172C222 192 210 210 217 214C226 218 228 198 236 178C246 150 258 120 282 122C308 125 288 176 290 198C292 218 314 214 326 196C338 176 336 138 352 128'
        + 'C368 119 386 128 402 121C424 112 430 126 416 142C394 166 368 184 350 200C338 212 350 216 364 209C386 198 402 218 424 208C446 198 450 178 456 160'
        + `C464 128 494 112 518 124C548 140 546 206 504 214C466 220 448 184 462 152C474 126 500 112 521 126C541 142 566 158 598 155C630 151 646 140 ${PONTA.x + 4} ${PONTA.y}`;
    const OLHOS = 'M128 259L275 261C270 295 250 317 203 317C160 317 136 287 128 259ZM323 261L471 259C463 287 440 317 396 317C350 317 328 295 323 261Z';

    const sorteio = (a, b) => a + Math.random() * (b - a);
    const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
    const suave = (k) => k * k * (3 - 2 * k);

    /* ------------------------------------------------------------ shaders */
    const RUIDO = `
        // Ruído pronto numa textura 3D: compila e roda muito mais rápido do que calculado no shader.
        uniform highp sampler3D nuvem;
        float ruido(vec3 p){ vec3 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return textureLod(nuvem,(i+f+.5)/32.,0.).r; }
        /** Três tons de desenho animado, com passagem curta entre eles. */
        vec3 tons(float l, vec3 escuro, vec3 meio, vec3 claro){ return mix(mix(escuro,meio,smoothstep(.34,.44,l)),claro,smoothstep(.74,.86,l)); }
        const vec3 LUZ=vec3(-.44,.66,.61);`;
    const CABECALHO = '#version 300 es\nprecision highp float;\n';
    const V_QUADRO = `${CABECALHO}in vec2 canto; uniform vec4 area; uniform mat3 lugar; uniform vec4 caixa; out vec2 q;
        void main(){ q=mix(caixa.xy,caixa.zw,canto); vec2 p=(lugar*vec3(q,1.)).xy; p=(p-area.xy)/area.zw; gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.); }`;

    const F_BOLA = `${CABECALHO}in vec2 q; out vec4 cor; uniform mat3 giro; uniform float letra, semente, gota; uniform sampler2D atlas;
        ${RUIDO}
        // Relevo na direção n (no espaço da almôndega). m = (molho, letra, distância até a beira do molho).
        float relevo(vec3 n, out vec3 m){
            float calombo=ruido((n+semente*7.3)*2.6)*.17+ruido((n+semente*3.1)*5.2)*.045-.03;
            // Capa de molho regular: mesma altura em todas, com escorridos redondos em volta
            float volta=atan(n.x,n.z), escorre=.5+.5*cos(volta*5.+2.2);
            float borda=n.y-.56+.36*escorre*escorre;
            float molho=smoothstep(-.012,.012,borda);
            float h=calombo*(1.-.5*molho)+.06*smoothstep(-.01,.09,borda);
            float d=0.;
            if(n.z>.05){ vec2 uv=n.xy/1.22+.5; uv.y=1.-uv.y; if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) d=textureLod(atlas,vec2((uv.x+letra)/5.,uv.y),0.).r; }
            float l=smoothstep(.46,.60,d);
            h=mix(h,calombo*.5+.10,l);
            m=vec3(molho,d,borda);
            return h;
        }
        void main(){
            vec2 p=vec2(q.x,-q.y);
            if(gota>.5){ // pingo de molho
                float r=length(p), a=smoothstep(1.,.86,r); if(a<=0.) discard;
                vec3 n=vec3(p,sqrt(max(0.,1.-r*r))); float d=max(dot(n,LUZ),0.);
                vec3 c=tons(d*.5+.4,vec3(.66,.07,.03),vec3(.88,.15,.07),vec3(1.,.36,.22))+smoothstep(.93,.96,dot(n,normalize(LUZ+vec3(0,0,1))));
                cor=vec4(mix(min(c,1.),vec3(.067),smoothstep(.66,.78,r)),1.)*a; return; }
            float r=length(p), R=.95; if(r>1.32) discard;
            vec3 x, m;
            for(int i=0;i<5;i++){ x=normalize(vec3(p,sqrt(max(R*R-r*r,0.)))); R=.90+relevo(x*giro,m); }
            if(r>R){ float a=1.-smoothstep(.10,.125,r-R); cor=vec4(vec3(.067)*a,a); return; }
            // Normal: inclinação do relevo em duas direções tangentes
            vec3 ta=normalize(cross(x,vec3(.31,.9,.2))), tb=cross(x,ta), lixo; const float e=.014;
            float ga=(relevo(normalize(x+ta*e)*giro,lixo)+.90-R)/e, gb=(relevo(normalize(x+tb*e)*giro,lixo)+.90-R)/e;
            vec3 n=normalize(x-(ta*ga+tb*gb)/R);
            vec3 o=x*giro;
            float luz=dot(n,LUZ)*.5+.5;
            // Carne: três marrons e pintas redondas espalhadas por igual, cada uma com uma beirinha clara embaixo
            vec3 carne=tons(luz,vec3(.43,.17,.07),vec3(.63,.29,.13),vec3(.76,.40,.19));
            for(int i=0;i<15;i++){
                float k=float(i)+.5, y=1.-k/7.5, g=k*2.39996+semente*2.; vec3 c=vec3(cos(g)*sqrt(1.-y*y),y,sin(g)*sqrt(1.-y*y));
                float tam=.07+.07*fract(k*.618+semente);
                carne=mix(carne,min(carne*1.14,1.),1.-smoothstep(tam-.012,tam+.012,length(o-c+vec3(0.,.026,0.))));
                carne=mix(carne,vec3(.49,.205,.09),1.-smoothstep(tam-.012,tam+.012,length(o-c)));
            }
            carne*=1.-.30*smoothstep(-.10,-.01,m.z)*(1.-m.x);          // sombra do molho na carne
            vec3 molho=tons(luz,vec3(.64,.06,.03),vec3(.87,.14,.06),vec3(.97,.27,.13));
            vec3 c=mix(carne,molho,m.x);
            float l=smoothstep(.47,.51,m.y);
            c=mix(c,vec3(.067),smoothstep(.27,.31,m.y));
            c=mix(c,tons(luz,vec3(.91,.74,.45),vec3(1.,.95,.80),vec3(1.,.985,.92)),l);
            // Brilho recortado, como pincelada de desenho: forte no molho, leve na carne
            float b=dot(n,normalize(LUZ+vec3(-.1,.12,.9)));
            c=mix(c,vec3(1.),smoothstep(.965,.975,b)*m.x*(1.-smoothstep(.24,.28,m.y))*.92);
            // Luz de rebote do fundo laranja na borda de baixo
            c+=vec3(.30,.11,.02)*smoothstep(.62,.20,n.z)*smoothstep(.1,-.7,n.y)*(1.-l);
            cor=vec4(min(c,1.),1.);
        }`;

    const V_FIO = `${CABECALHO}in vec2 pos, lado, dir; in float ao; uniform vec4 area; uniform vec2 desloca; uniform float ondaTempo, ondaAmp; out vec2 v, t; out float s; out vec2 mundo;
        void main(){
            vec2 base=pos;
            if(ondaAmp>0.){ float idx=ao*.2; float solto=clamp((${N}.-idx)/18.,0.,1.); base+=vec2(dir.y,-dir.x)*(sin(idx*.11-ondaTempo)*ondaAmp*solto); }
            v=lado; t=dir; s=ao; mundo=base; vec2 p=(base+desloca-area.xy)/area.zw; gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);
        }`;
    const F_FIO = `${CABECALHO}in vec2 v, t, mundo; in float s; out vec4 cor; uniform float sombra, fundo; uniform vec2 boca;
        ${RUIDO}
        void main(){
            float r=length(v), w=fwidth(r);
            if(sombra>.5){ float a=(1.-smoothstep(.45,1.,r))*.34; cor=vec4(0.,0.,0.,a); return; }
            float a=1.-smoothstep(1.-w*1.4,1.,r); if(a<=0.) discard;
            float k=r/.76;
            vec2 eixo=vec2(-t.y,t.x);                         // lado positivo da fita, na tela (y para baixo)
            vec2 n2=(eixo*v.x+t*v.y)/.76; n2.y=-n2.y;
            float z=sqrt(max(0.,1.-min(k*k,1.)));
            vec3 n=normalize(vec3(n2,z+.10));
            // Molho derramado por cima: cobre sempre o lado de cima do fio, com beira ondulada regular
            float beira=n.y-.50-.13*sin(s*.135), m=smoothstep(-.035,.035,beira);
            float dif=dot(n,LUZ)*.5+.5;
            vec3 massa=mix(vec3(.87,.47,.03),vec3(1.,.77,.17),smoothstep(.24,.50,dif)); massa=mix(massa,vec3(1.,.90,.47),smoothstep(.70,.92,dif));
            massa=mix(massa,massa*vec3(.86,.72,.60),smoothstep(-.17,-.03,beira)*(1.-m));
            vec3 molho=mix(vec3(.72,.08,.03),vec3(.90,.17,.07),smoothstep(.45,.75,dif));
            vec3 f=mix(massa,molho,m);
            vec3 meio=normalize(LUZ+vec3(0,0,1)); float b=max(dot(n,meio),0.);
            float quebra=smoothstep(-.35,-.15,sin(s*.0675+.8));          // traço de brilho com falhas regulares
            f=mix(f,vec3(1.,.985,.93),smoothstep(.955,.975,b)*quebra*.95);
            f=mix(min(f,1.),vec3(.067),smoothstep(.77-w,.77+w*.6,r));
            float dentro=fundo*smoothstep(-13.,-1.,mundo.x-boca.x); f*=1.-dentro*.93;
            cor=vec4(f*a,a);
        }`;

    const F_CABECA = `${CABECALHO}in vec2 q; out vec4 cor; uniform sampler2D arte; uniform float abre, queixo, sujo, lingua, tempo; uniform vec2 bochecha; uniform float goela;
        ${RUIDO}
        const vec2 B=vec2(${BOCA.x}.,${BOCA.y}.);
        vec4 ler(vec2 p){ if(p.x<0.||p.y<0.||p.x>600.||p.y>542.) return vec4(0.); return texture(arte,p/vec2(600.,542.)); }
        vec2 incha(vec2 p, vec2 c, float q, float lado){ vec2 d=p-c; return p-d*q*exp(-dot(d,d)/(2.*lado*lado)); }
        float capsula(vec2 p, vec2 a, vec2 b){ vec2 d=b-a; return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.)); }
        void main(){
            vec2 p=q;
            p.y-=queixo*smoothstep(B.y-10.,B.y+110.,p.y);
            vec2 d=(p-B)/vec2(1.,1.08); float r=length(d), R=abre;
            vec2 u=p;
            if(R>.5){ float rr=r-R*exp(-max(r-R,0.)/(R*1.25+12.)); u=B+d/max(r,.001)*max(rr,0.)*vec2(1.,1.08); }
            u=incha(u,vec2(150.,372.),bochecha.x,78.); u=incha(u,vec2(450.,372.),bochecha.y,78.);
            u=incha(u,vec2(300.,490.),goela,62.);
            vec4 c=ler(u);
            // Molho em volta da boca depois de sugar
            vec2 ds=(p-B-vec2(0.,6.))/vec2(1.55,1.); float gira=atan(ds.y,ds.x);
            float beira=length(ds)-(R*.75+48.*sujo+3.5*sin(gira*5.+.9)), suja=(1.-smoothstep(-1.5,1.5,beira))*step(.03,sujo)*c.a;
            vec3 molho=mix(vec3(.89,.16,.07),vec3(.70,.08,.03),smoothstep(-9.,-3.,beira));
            molho=mix(molho,vec3(1.,.55,.42),smoothstep(3.,0.,abs(beira+17.))*smoothstep(-1.7,-2.0,gira)*smoothstep(-2.9,-2.6,gira));
            c.rgb=mix(c.rgb,molho*c.a,suja);
            if(R>.5){
                float labio=5.+min(R*.34,13.), w=1.6;
                // Beiço: anel com volume em volta do buraco, com ruguinhas de quem faz biquinho
                float t=(r-R)/labio; float ang=atan(d.y,d.x);
                float prega=.94+.06*sin(ang*11.);
                vec3 beico=mix(vec3(.99,.88,.50),vec3(.90,.62,.26),smoothstep(-.3,1.1,d.y/R*.6+.25*t))*prega+.10*smoothstep(.5,.0,abs(t-.4))*smoothstep(.2,-.8,d.y/R);
                float fora=1.-smoothstep(labio-w,labio+w,r-R);
                float traco=1.-smoothstep(labio+5.-w,labio+5.+w,r-R);
                c=mix(c,vec4(vec3(.067),1.),traco); c=mix(c,vec4(beico,1.),fora);
                float borda=1.-smoothstep(-w,w,r-R); c=mix(c,vec4(vec3(.067),1.),borda);
                float buraco=1.-smoothstep(-w,w,r-R+4.5);
                vec3 dentro=mix(vec3(.17,.012,.02),vec3(.42,.04,.05),smoothstep(.2,1.,d.y/R));
                float lg=length((d-vec2(0.,R*.78))/vec2(R*.72,R*.50)); dentro=mix(vec3(.93,.36,.38)-.25*lg,dentro,smoothstep(.92,1.,lg));
                float dente=step(d.y,-R*.60)*step(26.,R); dentro=mix(dentro,vec3(.98,.96,.88),dente);
                c=mix(c,vec4(dentro,1.),buraco);
            }
            if(lingua>0.){ // lambida: a língua sai e varre o beiço de um lado ao outro
                float k=sin(lingua*3.14159), a=mix(2.75,.39,smoothstep(.15,.85,lingua));
                vec2 alvo=B+vec2(cos(a)*92.,-sin(a)*34.-2.)*k, raiz=B+vec2(0.,6.);
                float e=capsula(p,raiz,alvo)-33.*k; float w=1.8;
                c=mix(c,vec4(vec3(.067),1.),1.-smoothstep(6.-w,6.+w,e));
                vec3 rosa=mix(vec3(.98,.50,.50),vec3(.80,.25,.30),smoothstep(-20.,0.,e))-.14*(1.-smoothstep(0.,3.,capsula(p,raiz,mix(raiz,alvo,.8))));
                c=mix(c,vec4(rosa,1.),1.-smoothstep(-w,w,e));
            }
            cor=c;
        }`;
    const F_COPIA = `${CABECALHO}in vec2 q; out vec4 cor; uniform sampler2D arte; void main(){ cor=texture(arte,vec2(q.x,1.-q.y)); }`;
    const F_CHAO = `${CABECALHO}in vec2 q; out vec4 cor; uniform float forca; void main(){ float a=exp(-dot(q,q)*3.2)*forca; cor=vec4(0.,0.,0.,a); }`;

    /* ------------------------------------------------------------ apoio de WebGL */
    function programa(gl, vs, fs) {
        const p = gl.createProgram();
        for (const [tipo, fonte] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
            const s = gl.createShader(tipo);
            gl.shaderSource(s, fonte); gl.compileShader(s); gl.attachShader(p, s);
        }
        gl.linkProgram(p);
        return p;
    }
    /** Espera os programas ficarem prontos sem travar a página e devolve { p, u: uniforms }. */
    async function prontos(gl, lista) {
        const ext = gl.getExtension('KHR_parallel_shader_compile');
        while (ext && Object.values(lista).some((p) => !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) && !gl.isContextLost()) await new Promise((r) => setTimeout(r, 30));
        return Object.fromEntries(Object.entries(lista).map(([nome, p]) => {
            const lugares = {};
            if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${nome}: ${gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join(' ')}${gl.getProgramInfoLog(p)}`);
            const total = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
            for (let i = 0; i < total; i++) { const u = gl.getActiveUniform(p, i); lugares[u.name] = gl.getUniformLocation(p, u.name); }
            return [nome, { p, u: lugares }];
        }));
    }
    function textura(gl, fonte) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        if (fonte) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fonte);
        return t;
    }
    /** Valor que persegue `alvo` como mola. `rigidez` em 1/s², `freio` em 1/s. */
    class Mola {
        constructor(v, rigidez = 220, freio = 14) { this.v = this.alvo = v; this.vel = 0; this.rigidez = rigidez; this.freio = freio; }
        andar(dt) { this.vel += ((this.alvo - this.v) * this.rigidez - this.vel * this.freio) * dt; this.v += this.vel * dt; }
        ir(v) { this.v = this.alvo = v; this.vel = 0; }
        get quieta() { return Math.abs(this.alvo - this.v) + Math.abs(this.vel) * 0.02 < 0.0015; }
    }
    const carregar = (src) => { const i = new Image(); i.src = src; return i.decode().then(() => i); };

    /* ------------------------------------------------------------ montagem */
    async function montar(el, src, cena, parado) {
        const tela = document.createElement('canvas');
        tela.setAttribute('aria-hidden', 'true');
        tela.style.cssText = `left:${AREA.x / L * 100}%;top:${AREA.y / A * 100}%;width:${AREA.w / L * 100}%;height:${AREA.h / A * 100}%`;
        el.append(tela);
        const gl = tela.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true });
        if (!gl) throw new Error('sem WebGL2');
        let vivo = true;
        cena.aoEncerrar(() => { vivo = false; gl.getExtension('WEBGL_lose_context')?.loseContext(); });
        const programas = { bola: programa(gl, V_QUADRO, F_BOLA), fio: programa(gl, V_FIO, F_FIO), cabeca: programa(gl, V_QUADRO, F_CABECA), copia: programa(gl, V_QUADRO, F_COPIA), chao: programa(gl, V_QUADRO, F_CHAO) };
        const [arte, atlas, P] = await Promise.all([carregar(src), carregar(window.LogoLetras.atlas), prontos(gl, programas)]);
        if (!vivo) return;

        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const quadrado = gl.createVertexArray();
        gl.bindVertexArray(quadrado);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        for (const k of ['bola', 'cabeca', 'copia', 'chao']) { const l = gl.getAttribLocation(P[k].p, 'canto'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); }
        const fita = gl.createVertexArray(), memoria = gl.createBuffer(), dados = new Float32Array((N * 3 + 40) * 2 * 7);
        gl.bindVertexArray(fita); gl.bindBuffer(gl.ARRAY_BUFFER, memoria); gl.bufferData(gl.ARRAY_BUFFER, dados.byteLength, gl.DYNAMIC_DRAW);
        [['pos', 2, 0], ['lado', 2, 8], ['ao', 1, 16], ['dir', 2, 20]].forEach(([nome, n, de]) => { const l = gl.getAttribLocation(P.fio.p, nome); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, de); });
        const texAtlas = textura(gl, atlas);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        const ruidoBytes = new Uint8Array(32768);
        for (let i = 0; i < 32768; i++) ruidoBytes[i] = (Math.random() * 256) | 0;
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 32, 32, 32, 0, gl.RED, gl.UNSIGNED_BYTE, ruidoBytes);
        for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
        gl.activeTexture(gl.TEXTURE0);
        gl.clearColor(0, 0, 0, 0);
        for (const p of Object.values(P)) {
            gl.useProgram(p.p);
            if (p.u.nuvem) gl.uniform1i(p.u.nuvem, 1);
            if (p.u.area) gl.uniform4f(p.u.area, AREA.x, AREA.y, AREA.w, AREA.h);
        }

        // Cabeça: os olhos são desenhados por cima da arte numa tela 2D, que vira a textura.
        const rosto = document.createElement('canvas'); rosto.width = 600; rosto.height = 542;
        const r2 = rosto.getContext('2d'), formaOlhos = new Path2D(OLHOS);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        const texRosto = textura(gl, arte);
        const olho = { x: 0, y: 0, alvoX: 0, alvoY: 0, fecha: new Mola(0, 900, 46), aperta: new Mola(0, 300, 26), feito: '' };
        function pintarRosto() {
            const f = limitar(olho.fecha.v, 0, 1), a = limitar(olho.aperta.v, 0, 1), chave = [olho.x, olho.y, f * 60, a * 40].map((n) => n.toFixed(1)).join();
            if (chave === olho.feito) return false;
            olho.feito = chave;
            r2.clearRect(0, 0, 600, 542); r2.drawImage(arte, 0, 0, 600, 542);
            r2.save(); r2.clip(formaOlhos);
            r2.fillStyle = '#fff'; r2.fillRect(100, 240, 400, 90);
            r2.fillStyle = '#0b0b0b';
            for (const cx of [232, 364]) { r2.beginPath(); r2.arc(cx + olho.x, 262 + olho.y, 21, 0, 7); r2.fill(); }
            r2.fillStyle = '#fff';
            for (const cx of [239, 371]) { r2.beginPath(); r2.arc(cx + olho.x * 1.05, 268 + olho.y, 4.5, 0, 7); r2.fill(); }
            r2.fillStyle = 'rgba(60,40,80,.16)'; r2.fillRect(110, 255 + f * 58, 390, 13);
            r2.fillStyle = '#fb8d03'; r2.fillRect(110, 170, 390, 88 + f * 62);
            if (f > 0.02) { r2.fillStyle = '#0b0b0b'; r2.fillRect(110, 256 + f * 56, 390, 7); }
            if (a > 0.02) for (const cx of [201, 398]) {  // pálpebra de baixo sobe quando ele faz força
                r2.beginPath(); r2.ellipse(cx, 352 - a * 22, 110, 44, 0, 0, 7); r2.fillStyle = '#fb8d03'; r2.fill(); r2.lineWidth = 7; r2.strokeStyle = '#0b0b0b'; r2.stroke();
            }
            r2.restore();
            gl.bindTexture(gl.TEXTURE_2D, texRosto); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, rosto);
            return true;
        }

        /* ---------------------------------------- estado */
        const cab = { x: new Mola(0), y: new Mola(0, 200, 13), giro: new Mola(0, 190, 11), sx: new Mola(1, 330, 13), sy: new Mola(1, 330, 13),
            abre: new Mola(0, 420, 24), queixo: new Mola(0, 420, 22), be: new Mola(0, 300, 17), bd: new Mola(0, 300, 17), goela: new Mola(0, 260, 24), sujo: new Mola(0, 60, 15), lingua: 0 };
        const molasCab = Object.values(cab).filter((m) => m instanceof Mola);
        const bolas = BOLAS.map((x, i) => ({ x, dy: 0, vy: 0, cai: false, voo: null, comida: false, dx: new Mola(0, 120, 12), rx: new Mola(0, 60, 11), ry: new Mola(0, 70, 11), sq: new Mola(0, 420, 15), semente: i * 1.37 + 0.6 }));
        const pingos = [];
        let ini = 0, fim = 0, agito = 0, chicote = 0, mouse = null, ocupado = true, bolasSujas = true, cabNoFbo = false, fioMexido = false, texBolas = null, fbo = null;

        // O fio vira uma fila de pontos equidistantes (amostragem direta das curvas cúbicas, sem SVG getPointAtLength).
        const pts = (() => {
            const nums = FIO.match(/-?\d+(?:\.\d+)?/g).map(Number);
            const segs = (nums.length - 2) / 6, PASSOS = 64, totalAmostras = segs * PASSOS + 1;
            const ax = new Float32Array(totalAmostras), ay = new Float32Array(totalAmostras), ac = new Float32Array(totalAmostras);
            let x0 = nums[0], y0 = nums[1], idx = 0, comp = 0;
            ax[0] = x0; ay[0] = y0; ac[0] = 0;
            for (let k = 2; k < nums.length; k += 6) {
                const x1 = nums[k], y1 = nums[k + 1], x2 = nums[k + 2], y2 = nums[k + 3], x3 = nums[k + 4], y3 = nums[k + 5];
                for (let s = 1; s <= PASSOS; s++) {
                    const u = s / PASSOS, m = 1 - u, m2 = m * m, u2 = u * u;
                    const px = m2 * m * x0 + 3 * m2 * u * x1 + 3 * m * u2 * x2 + u2 * u * x3;
                    const py = m2 * m * y0 + 3 * m2 * u * y1 + 3 * m * u2 * y2 + u2 * u * y3;
                    comp += Math.hypot(px - ax[idx], py - ay[idx]);
                    idx++;
                    ax[idx] = px; ay[idx] = py; ac[idx] = comp;
                }
                x0 = x3; y0 = y3;
            }
            const lista = new Array(N + 1);
            let j = 0;
            for (let i = 0; i <= N; i++) {
                const alvo = comp * i / N;
                while (j < idx - 1 && ac[j + 1] < alvo) j++;
                const span = ac[j + 1] - ac[j] || 1, f = (alvo - ac[j]) / span;
                const x = ax[j] + (ax[j + 1] - ax[j]) * f, y = ay[j] + (ay[j + 1] - ay[j]) * f;
                lista[i] = { x, y, ox: 0, oy: 0, vx: 0, vy: 0, X: x, Y: y, nx: 0, ny: 0 };
            }
            return lista;
        })();
        const norma = (i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)], d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [(b.y - a.y) / d, (a.x - b.x) / d]; };
        pts.forEach((p, i) => { [p.nx, p.ny] = norma(i); });

        // Buffers reaproveitados em montarFita para evitar milhares de alocações por segundo.
        const eixoI = new Float32Array(N + 4), eixoX = new Float32Array(N + 4), eixoY = new Float32Array(N + 4), rumos = new Float32Array(N + 4);
        let fitaBaseN = 0, fitaEmCache = false;

        /* ---------------------------------------- desenho */
        function montarFita(t, comOnda = true) {
            const fase1 = t / 300, amp1 = comOnda ? 1.1 + agito : 0, fase2 = t / 46;
            for (let i = 0; i <= N; i++) {
                const p = pts[i], solto = i > N - 18 ? (N - i) / 18 : 1;
                const rabo = comOnda && chicote ? chicote * Math.exp(-Math.max(0, i - ini) / 22) : 0;
                const o = comOnda ? (Math.sin(i * 0.11 - fase1) * amp1 + (rabo ? Math.sin(i * 0.24 - fase2) * rabo : 0)) * solto : 0;
                p.X = p.x + p.ox * solto + p.nx * o; p.Y = p.y + p.oy * solto + p.ny * o;
            }
            let len = 0;
            const em = (f) => {
                const i = Math.min(N - 1, Math.floor(f)), k = f - i, a = pts[i], b = pts[i + 1];
                eixoI[len] = f; eixoX[len] = a.X + (b.X - a.X) * k; eixoY[len] = a.Y + (b.Y - a.Y) * k; len++;
            };
            em(ini);
            for (let i = Math.floor(ini) + 1; i < fim; i++) if (i - ini > 0.3 && fim - i > 0.3) { eixoI[len] = i; eixoX[len] = pts[i].X; eixoY[len] = pts[i].Y; len++; }
            em(fim);
            const segs = len - 1;
            for (let k = 0; k < segs; k++) rumos[k] = Math.atan2(eixoY[k + 1] - eixoY[k], eixoX[k + 1] - eixoX[k]);
            let n = 0;
            const linha = (x, y, tx, ty, meio, e, s) => {
                const dx = ty * meio, dy = tx * meio;
                dados[n] = x + dx; dados[n + 1] = y - dy; dados[n + 2] = -1; dados[n + 3] = e; dados[n + 4] = s; dados[n + 5] = tx; dados[n + 6] = ty;
                dados[n + 7] = x - dx; dados[n + 8] = y + dy; dados[n + 9] = 1; dados[n + 10] = e; dados[n + 11] = s; dados[n + 12] = tx; dados[n + 13] = ty;
                n += 14;
            };
            const largura = (i) => MEIO * (1 - 0.24 * suave(limitar((i - N + 42) / 42, 0, 1)));
            const naBoca = fim >= N - 0.01, ga = rumos[0], gb = rumos[Math.max(0, segs - 1)];
            const ax = Math.cos(ga), ay = Math.sin(ga), bx = Math.cos(gb), by = Math.sin(gb);
            const largIni = largura(ini);
            for (let k = 6; k > 0; k--) linha(eixoX[0] - ax * largIni * k / 6, eixoY[0] - ay * largIni * k / 6, ax, ay, largIni, -k / 6, ini * 5 - k);
            for (let k = 0; k < len; k++) {
                // Curva fechada: a fita gira em torno do ponto, em leque, em vez de dobrar.
                const de = rumos[k > 0 ? (k - 1 < segs ? k - 1 : segs - 1) : 0];
                const para = rumos[k < segs ? k : segs - 1];
                const vira = Math.atan2(Math.sin(para - de), Math.cos(para - de));
                const partes = Math.min(12, Math.ceil(Math.abs(vira) / 0.28)) || 1;
                const ei = eixoI[k], ex = eixoX[k], ey = eixoY[k], larg = largura(ei), baseS = ei * 5;
                for (let j = 1; j <= partes; j++) {
                    const g = de + vira * (partes === 1 ? 0.5 : (j - 1) / (partes - 1));
                    linha(ex, ey, Math.cos(g), Math.sin(g), larg, 0, baseS + j / partes);
                }
            }
            if (!naBoca) {
                const ux = eixoX[len - 1], uy = eixoY[len - 1], largFim = largura(fim);
                for (let k = 1; k <= 6; k++) linha(ux + bx * largFim * k / 6, uy + by * largFim * k / 6, bx, by, largFim, k / 6, fim * 5 + k);
            }
            gl.bindBuffer(gl.ARRAY_BUFFER, memoria); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dados, 0, n);
            return n / 7;
        }
        const usar = (p) => { gl.useProgram(p.p); };
        const quadro = (p, caixa, lugar) => { gl.uniform4f(p.u.caixa, ...caixa); gl.uniformMatrix3fv(p.u.lugar, false, lugar); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
        const lugarDe = (x, y, sx, sy, g = 0) => { const c = Math.cos(g), s = Math.sin(g); return [c * sx, s * sx, 0, -s * sy, c * sy, 0, x, y, 1]; };

        function pintarBola(b, i, x, y, tam) {
            usar(P.bola);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texAtlas); gl.uniform1i(P.bola.u.atlas, 0); gl.uniform1f(P.bola.u.gota, 0);
            // Giro: rola para a frente (x), vira para o lado (y) e acompanha o deslocamento (z).
            const [a, c, d] = [b.rx.v, b.ry.v, -b.dx.v / RAIO], ca = Math.cos(a), sa = Math.sin(a), cc = Math.cos(c), sc = Math.sin(c), cd = Math.cos(d), sd = Math.sin(d);
            gl.uniformMatrix3fv(P.bola.u.giro, false, [cd * cc, sd * cc, -sc, cd * sc * sa - sd * ca, sd * sc * sa + cd * ca, cc * sa, cd * sc * ca + sd * sa, sd * sc * ca - cd * sa, cc * ca]);
            gl.uniform1f(P.bola.u.letra, i); gl.uniform1f(P.bola.u.semente, b.semente);
            quadro(P.bola, [-1.3, -1.3, 1.3, 1.3], lugarDe(x, y, RAIO * (1 + b.sq.v) * tam, RAIO * (1 - b.sq.v) * tam));
        }
        function pintarCabeca() {
            // A cabeça gira e estica em torno do pescoço; a boca fica sempre na ponta do fio.
            usar(P.cabeca); gl.bindTexture(gl.TEXTURE_2D, texRosto);
            const u = P.cabeca.u;
            gl.uniform1f(u.abre, Math.max(0, cab.abre.v)); gl.uniform1f(u.queixo, cab.queixo.v); gl.uniform1f(u.sujo, Math.max(0, cab.sujo.v)); gl.uniform1f(u.lingua, cab.lingua);
            gl.uniform2f(u.bochecha, cab.be.v, cab.bd.v); gl.uniform1f(u.goela, cab.goela.v);
            const m = lugarDe(0, 0, ESC * cab.sx.v, ESC * cab.sy.v, cab.giro.v);
            const pe = { x: BOCA.x, y: 500 }, base = { x: PONTA.x, y: PONTA.y + (pe.y - BOCA.y) * ESC };
            m[6] = base.x + cab.x.v - (m[0] * pe.x + m[3] * pe.y); m[7] = base.y + cab.y.v - (m[1] * pe.x + m[4] * pe.y);
            quadro(P.cabeca, [-60, -50, 660, 640], m);
        }
        function pintarFundo(comCabeca) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.bindVertexArray(quadrado);
            usar(P.chao);
            for (const b of bolas) { if (b.voo || b.comida) continue; const alto = limitar(-b.dy / 120, 0, 1); gl.uniform1f(P.chao.u.forca, 0.55 * (1 - alto)); quadro(P.chao, [-1.6, -1.6, 1.6, 1.6], lugarDe(b.x + b.dx.v + 4, BOLA_Y + RAIO * 0.98, RAIO * (1 + alto * 0.4), RAIO * 0.30)); }
            bolas.forEach((b, i) => { if (!b.voo && !b.comida && b.dy > -330) pintarBola(b, i, b.x + b.dx.v, BOLA_Y + b.dy + RAIO * b.sq.v, 1); });
            if (comCabeca) pintarCabeca();
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            bolasSujas = false;
            cabNoFbo = comCabeca;
        }
        function pintar(t) {
            if (!tela.width) return;
            const rostoMudou = pintarRosto();
            const cabQuieta = cab.lingua === 0 && !rostoMudou && olho.x === olho.alvoX && olho.y === olho.alvoY
                && olho.fecha.quieta && olho.aperta.quieta && molasCab.every((m) => m.quieta);
            if (bolasSujas || cabQuieta !== cabNoFbo || (cabNoFbo && rostoMudou)) pintarFundo(cabQuieta);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.bindVertexArray(quadrado);
            usar(P.copia); gl.bindTexture(gl.TEXTURE_2D, texBolas); quadro(P.copia, [0, 0, 1, 1], [AREA.w, 0, 0, 0, AREA.h, 0, AREA.x, AREA.y, 1]);
            if (!cabNoFbo) pintarCabeca();

            if (fim - ini > 1.5) {
                const quieta = !fioMexido && chicote === 0 && ini === 0 && fim >= N - 0.01;
                let n;
                if (quieta) {
                    if (!fitaEmCache) { fitaBaseN = montarFita(t, false); fitaEmCache = true; }
                    n = fitaBaseN;
                } else {
                    fitaEmCache = false;
                    n = montarFita(t, true);
                }
                gl.bindVertexArray(fita);
                usar(P.fio);
                gl.uniform1f(P.fio.u.ondaTempo, quieta ? t / 300 : 0);
                gl.uniform1f(P.fio.u.ondaAmp, quieta ? 1.1 + agito : 0);
                gl.uniform1f(P.fio.u.fundo, 1); gl.uniform2f(P.fio.u.boca, PONTA.x + cab.x.v, PONTA.y);
                for (const s of [1, 0]) { gl.uniform1f(P.fio.u.sombra, s); gl.uniform2f(P.fio.u.desloca, s * 3, s * 6); gl.drawArrays(gl.TRIANGLE_STRIP, 0, n); }
            }
            bolas.forEach((b, i) => { if (b.voo) { gl.bindVertexArray(quadrado); pintarBola(b, i, b.voo.x, b.voo.y, b.voo.tam); } });
            if (pingos.length) {
                gl.bindVertexArray(quadrado);
                usar(P.bola); gl.uniform1f(P.bola.u.gota, 1);
                for (const g of pingos) { const v = Math.hypot(g.vx, g.vy); quadro(P.bola, [-1, -1, 1, 1], lugarDe(g.x, g.y, g.r * (1 + v / 900), g.r, Math.atan2(g.vy, g.vx))); }
            }
        }
        const medir = () => {
            const r = Math.min(2, devicePixelRatio || 1);
            tela.width = Math.max(1, Math.round(tela.clientWidth * r)); tela.height = Math.max(1, Math.round(tela.clientHeight * r));
            if (texBolas) { gl.deleteTexture(texBolas); gl.deleteFramebuffer(fbo); }
            texBolas = textura(gl); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tela.width, tela.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texBolas, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, tela.width, tela.height);
            bolasSujas = true;
            cabNoFbo = false;
            pintar(performance.now());
        };
        const regua = new ResizeObserver(medir);
        cena.aoEncerrar(() => regua.disconnect());
        if (parado) { fim = N; cab.abre.ir(38); regua.observe(tela); return; }

        /* ---------------------------------------- movimento */
        const pingar = (n, x, y, forca) => { for (let i = 0; i < n; i++) { const a = sorteio(-2.9, -0.3); pingos.push({ x, y, r: sorteio(1.8, 5), vx: Math.cos(a) * forca * sorteio(0.4, 1), vy: Math.sin(a) * forca * sorteio(0.5, 1.1) }); } };
        let corridas = [], antes = 0;
        /** Anda k de 0 a 1 em `ms` chamando f(k); a promessa resolve no fim. */
        const correr = (ms, f = () => {}) => new Promise((pronto) => {
            let t0 = 0;
            corridas.push((t) => { t0 ||= t; const k = limitar((t - t0) / ms, 0, 1); f(k, t); if (k === 1) pronto(); return k < 1; });
        });
        cena.quadro((t) => {
            const dt = Math.min(0.034, (t - antes) / 1000 || 0.016);
            antes = t;
            const agora = corridas; corridas = []; corridas.push(...agora.filter((f) => f(t)));
            for (let k = 0; k < 2; k++) {
                for (const m of molasCab) m.andar(dt / 2);
                olho.fecha.andar(dt / 2); olho.aperta.andar(dt / 2);
                for (const b of bolas) {
                    if (b.cai) {
                        b.vy += 2300 * dt / 2; b.dy += b.vy * dt / 2;
                        if (b.dy > 0) { b.dy = 0; b.sq.vel += Math.min(4.6, b.vy * 0.0062); if (b.vy > 150) b.vy *= -0.40; else { b.vy = 0; b.cai = false; } }
                        bolasSujas = true;
                    }
                    for (const m of [b.dx, b.rx, b.ry, b.sq]) if (!m.quieta) { m.andar(dt / 2); bolasSujas = true; }
                }
            }
            const passo = dt * 60;
            agito *= 0.965 ** passo;
            if (Math.abs(olho.alvoX - olho.x) < 0.02 && Math.abs(olho.alvoY - olho.y) < 0.02) { olho.x = olho.alvoX; olho.y = olho.alvoY; }
            else { olho.x += (olho.alvoX - olho.x) * 0.17 * passo; olho.y += (olho.alvoY - olho.y) * 0.17 * passo; }
            if ((mouse && !ocupado) || fioMexido) {
                let mexeu = false;
                for (let i = 0; i <= N; i++) {
                    const p = pts[i];
                    let ax = 0, ay = 0;
                    if (mouse && !ocupado) { const x = p.x - mouse.x, y = p.y - mouse.y, d = Math.hypot(x, y) || 1; if (d < 60) { const f = (1 - d / 60) * 30; ax = x / d * f; ay = y / d * f; } }
                    p.vx = (p.vx + (ax - p.ox) * 0.12) * 0.84; p.vy = (p.vy + (ay - p.oy) * 0.12) * 0.84;
                    p.ox += p.vx; p.oy += p.vy;
                    if (Math.abs(p.ox) + Math.abs(p.oy) + Math.abs(p.vx) + Math.abs(p.vy) > 0.002) mexeu = true;
                    else p.ox = p.oy = p.vx = p.vy = 0;
                }
                fioMexido = mexeu;
            }
            for (let i = pingos.length - 1; i >= 0; i--) { const g = pingos[i]; g.vy += 900 * dt; g.x += g.vx * dt; g.y += g.vy * dt; if (g.y > AREA.y + AREA.h + 10) pingos.splice(i, 1); }
            pintar(t);
        });
        cena.mouse((m) => {
            mouse = m;
            if (ocupado) return;
            const dx = m.x - PONTA.x, dy = m.y - 95, d = Math.hypot(dx, dy) || 1, f = Math.min(1, d / 200);
            olhar(dx / d * 34 * f, Math.max(-4, dy / d * 26 * f));
            // As almôndegas viram o "rosto" para o cursor.
            for (const b of bolas) { const x = m.x - b.x, y = m.y - BOLA_Y, p = Math.max(0, 1 - Math.hypot(x, y) / 260); b.ry.alvo = limitar(x / 150, -0.5, 0.5) * p; b.rx.alvo = Math.round(b.rx.alvo / 6.2832) * 6.2832 + limitar(y / 150, -0.4, 0.4) * p; }
        });
        const olhar = (x, y) => { olho.alvoX = x; olho.alvoY = y; };
        const piscar = () => { olho.fecha.alvo = 1; cena.depois(110, () => { olho.fecha.alvo = 0; }); };
        const pular = (i, forca, atraso, voltas = 1) => cena.depois(atraso, () => { const b = bolas[i]; b.cai = true; b.vy = -forca; b.rx.alvo += 6.2832 * voltas; });
        const proximaPiscada = () => cena.depois(sorteio(2200, 5200), () => { if (!ocupado) piscar(); proximaPiscada(); });

        async function escrever(ms) {
            ini = fim = 0; chicote = 0;
            cab.abre.alvo = 20; cab.queixo.alvo = 6;
            await correr(ms, (k) => {
                fim = suave(k) * N;
                const p = pts[Math.min(N, Math.floor(fim))];
                olhar(limitar((p.x - PONTA.x) / 14, -38, 4), limitar((p.y - 110) / 7, -4, 22));
                if (k > 0.72) { cab.abre.alvo = 54; cab.queixo.alvo = 30; cab.x.alvo = -5; cab.giro.alvo = -0.05; }
            });
            // Abocanha a ponta
            cab.abre.alvo = 38; cab.queixo.alvo = 12; cab.x.alvo = 0; cab.giro.alvo = 0; cab.sx.vel += 2.2; cab.sy.vel -= 2.2;
            agito = 5; piscar(); olhar(0, 0); pingar(4, PONTA.x - 14, PONTA.y, 170);
        }
        /** Traz almôndegas novas, caindo do alto. */
        const servir = (atraso) => bolas.forEach((b, i) => cena.depois(atraso + i * 130, () => {
            b.comida = false; b.dy = -320; b.vy = 0; b.cai = true; b.dx.ir(0); b.sq.ir(0);
            b.rx.ir(-6.2832); b.ry.ir(sorteio(-1.5, 1.5)); b.rx.alvo = b.ry.alvo = 0;
        }));
        /** A almôndega i salta da mesa em arco e ele a pega no ar, de bocão aberto. `n` = quantas já comeu. */
        async function abocanhar(i, n) {
            const b = bolas[i], de = { x: b.x + b.dx.v, y: BOLA_Y }, ate = { x: PONTA.x - 2, y: PONTA.y + 4 }, alto = 20 - i * 8;
            cab.abre.alvo = 84; cab.queixo.alvo = 46; cab.giro.alvo = -0.08; cab.x.alvo = -6; olho.fecha.alvo = 0;
            b.sq.vel += 4.2;                                   // agacha para saltar
            await correr(90);
            b.voo = { x: de.x, y: de.y, tam: 1 }; b.sq.vel -= 6.5; bolasSujas = true;
            const giro = b.rx.v;
            await correr(300 + (4 - i) * 22, (k) => {
                const u = 1 - k, meioX = de.x + (ate.x - de.x) * 0.55;
                b.voo.x = u * u * de.x + 2 * u * k * meioX + k * k * ate.x; b.voo.y = u * u * de.y + 2 * u * k * alto + k * k * ate.y;
                b.voo.tam = 1 - 0.5 * k ** 3; b.rx.ir(giro - k * 6.2832);
                olhar(limitar((b.voo.x - PONTA.x) / 8, -34, 0), limitar((b.voo.y - 100) / 5, -4, 24));
            });
            // Nhac
            b.voo = null; b.comida = true;
            cab.abre.alvo = 0; cab.abre.v = Math.min(cab.abre.v, 40); cab.queixo.alvo = -4; cab.x.alvo = 0; cab.x.vel += 130; cab.giro.alvo = 0; cab.giro.vel += 1.6; cab.sx.vel += 2.6; cab.sy.vel -= 2.6;
            cab.be.alvo = 0.30 + n * 0.09; cab.bd.alvo = 0.26 + n * 0.09; pingar(5, PONTA.x - 6, PONTA.y, 240);
            await correr(120);
        }
        /** `trocou` (no clique): chamado de prato vazio; devolve true se outro logo tomou o lugar. */
        async function sugar(trocou) {
            if (ocupado) return;
            ocupado = true;
            // Prepara: olha o prato e puxa o ar
            olhar(-34, 14); olho.fecha.alvo = 0; cab.x.alvo = -7; cab.giro.alvo = -0.09; cab.abre.alvo = 44; cab.be.alvo = cab.bd.alvo = 0.14;
            await correr(260);
            // Dois puxões curtos
            for (const [de, ate] of [[0, 0.045], [0.045, 0.115]]) {
                cab.x.alvo = 6; cab.giro.alvo = 0.07; cab.abre.alvo = 35; cab.be.alvo = cab.bd.alvo = -0.34; olho.aperta.alvo = 0.7; agito = 5;
                bolas.forEach((b) => { b.dx.vel += 70; });
                pingar(3, PONTA.x - 16, PONTA.y, 190);
                await correr(170, (k) => { ini = (de + (ate - de) * (1 - (1 - k) ** 3)) * N; chicote = 7 * (1 - k); });
                cab.x.alvo = -3; cab.giro.alvo = -0.03; cab.be.alvo = cab.bd.alvo = -0.1;
                await correr(110);
            }
            // Sugada longa: acelera, a ponta solta chicoteia, voa molho e as almôndegas são puxadas
            cab.x.alvo = 8; cab.giro.alvo = 0.06; olho.aperta.alvo = 1; cab.sujo.alvo = 1;
            let gota = 0;
            await correr(1350, (k, t) => {
                ini = (0.115 + 0.885 * k ** 2.1) * N;
                chicote = 5 + 13 * k; agito = 2.5;
                cab.be.alvo = -0.46 + 0.12 * Math.sin(t / 21); cab.bd.alvo = -0.46 - 0.12 * Math.sin(t / 21);
                cab.abre.alvo = 36 + 4 * Math.sin(t / 17); cab.queixo.alvo = 8 + 5 * Math.sin(t / 24); cab.sx.alvo = 0.97 + 0.02 * Math.sin(t / 19); cab.sy.alvo = 1.04;
                const p = pts[Math.min(N, Math.floor(ini))]; olhar(limitar((p.x - PONTA.x) / 14, -34, 0), 14);
                bolas.forEach((b, i) => { b.dx.alvo = 9 * k * (0.6 + i * 0.12) + Math.sin(t / 30 + i) * 1.2; });
                if (t - gota > 70) { gota = t; pingar(k > 0.6 ? 2 : 1, PONTA.x - 16, PONTA.y, 150 + 130 * k); }
            });
            // Engole a ponta do fio e já mira nas almôndegas
            chicote = 0; pingar(12, PONTA.x - 10, PONTA.y, 300);
            cab.abre.alvo = 0; cab.abre.v = Math.min(cab.abre.v, 22); cab.queixo.alvo = 0; cab.x.alvo = 0; cab.giro.alvo = 0; cab.giro.vel += 2; cab.sx.alvo = cab.sy.alvo = 1; cab.sx.vel += 2.4; cab.sy.vel -= 2.4;
            cab.be.alvo = cab.bd.alvo = 0.24; olho.aperta.alvo = 0;
            bolas.forEach((b) => { b.dx.alvo = 0; });
            piscar();
            await correr(300);
            olhar(-30, 24);
            bolas.forEach((b, i) => { b.ry.alvo = 0.35; cena.depois(i * 30, () => { b.sq.vel += 1.6; }); });   // elas percebem e se encolhem
            await correr(260);
            for (let i = bolas.length - 1; i >= 0; i--) await abocanhar(i, bolas.length - 1 - i);
            olhar(0, 0); olho.fecha.alvo = 1;
            await correr(160);
            // Mastiga de bochecha cheia, de um lado para o outro
            for (let i = 0; i < 6; i++) {
                const l = i % 2 ? 1 : -1, cheia = 0.62 - i * 0.07;
                cab.be.alvo = cheia - l * 0.22; cab.bd.alvo = cheia + l * 0.22; cab.queixo.alvo = 19; cab.giro.alvo = l * 0.045; cab.sy.vel -= 0.9;
                await correr(100);
                cab.queixo.alvo = -5;
                await correr(100);
            }
            // Engole
            cab.queixo.alvo = 0; cab.giro.alvo = 0; cab.be.alvo = cab.bd.alvo = 0; cab.y.alvo = 5;
            await correr(460, (k) => { cab.goela.alvo = 0.75 * Math.sin(k * Math.PI); });
            cab.goela.alvo = 0; cab.y.alvo = 0; cab.y.vel -= 60; olho.fecha.alvo = 0.35;
            // Lambe o molho, satisfeito
            await correr(780, (k) => { cab.lingua = k; if (k > 0.4) cab.sujo.alvo = 0; });
            cab.lingua = 0; olho.fecha.alvo = 0;
            await correr(350);
            if (trocou?.()) return;
            servir(250);
            await escrever(1500);
            ocupado = false;
        }
        const tremer = () => {
            if (ocupado) return;
            agito = 7; cab.giro.vel += 2.2; piscar();
            bolas.forEach((_, i) => pular(i, 400, i * 90));
        };

        // Entrada: a cabeça salta, o fio escreve o nome até a boca e as almôndegas caem rolando.
        cab.y.ir(260); cab.y.alvo = 0; cab.sy.ir(1.25); cab.sy.alvo = 1; cab.sx.ir(0.8); cab.sx.alvo = 1;
        for (const b of bolas) b.comida = true;
        servir(950);
        regua.observe(tela);
        proximaPiscada();
        el.parentElement.logoClique = sugar;
        cena.brincadeiras = { sugar: () => sugar(), tremer };
        await correr(380);
        await escrever(1700);
        ocupado = false;
        cena.depois(2500, () => cena.brincar(7000, 12000, [tremer, () => sugar()]));
    }

    window.LogoMacarrao = montar;
})();
