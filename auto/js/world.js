// 景色：河川敷の飛行場。画像ファイルは使わず、模様はすべてその場で描く。
(function () {
  const DS = window.DS,
    T = THREE,
    { clamp, rng } = DS,
    PI = Math.PI;
  const R = rng(20),
    rr = (a, b) => a + (b - a) * R();
  const col = (h) => new T.Color(h);
  const canvas = (w, h, f) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    f(c.getContext('2d'), w, h);
    return c;
  };
  const tex = (c, rep, srgb = true) => {
    const t = new T.CanvasTexture(c);
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    if (rep) {
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.repeat.set(rep[0], rep[1]);
    }
    return t;
  };
  const smooth = (a, b, x) => {
    x = clamp((x - a) / (b - a), 0, 1);
    return x * x * (3 - 2 * x);
  };
  const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const noise = (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j,
      a = u * u * (3 - 2 * u),
      b = v * v * (3 - 2 * v);
    return (
      (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) +
      (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
    );
  };
  const fbm = (x, y, n = 4) => {
    let s = 0,
      a = 0.5;
    for (let i = 0; i < n; i++) {
      s += a * noise(x, y);
      x = x * 2.03 + 11;
      y = y * 2.03 + 7;
      a *= 0.5;
    }
    return s;
  };

  // 地形の高さ（当たり判定と同じ式）：北に土手と川
  const RIV = { a: -116, b: -82, y: -0.7 };
  const DECK = 6.62,
    ramp = (x, z) => {
      const k =
        z > -99 ? (z > -67.5 ? smooth(-34, -62, z) : 0) : z < -130.5 ? smooth(-164, -136, z) : 0;
      return k <= 0 ? -9 : Math.max(-9, DECK * k - Math.max(0, Math.abs(x - 40) - 4.4) * 0.62);
    };
  const bank = (x, z) =>
    z > -58
      ? 0
      : 2.4 * smooth(-60, -67, z) * (1 - smooth(-71, -80, z)) +
        2.4 * smooth(-118, -126, z) * (1 - smooth(-131, -139, z)) -
        2.2 * smooth(-79, -88, z) * (1 - smooth(-111, -119, z));
  const height = (x, z) =>
    z > -34 || Math.abs(x - 40) > 16 ? bank(x, z) : Math.max(bank(x, z), ramp(x, z));
  DS.terrain = {
    h: (x, z) => Math.max(height(x, z), z < RIV.b + 4 && z > RIV.a - 4 ? RIV.y : -9),
    raw: height,
    water: (x, z) => height(x, z) < RIV.y,
    river: RIV,
  };

  const SKY = {
    day: {
      name: '昼',
      top: '#3f7fc4',
      mid: '#8fbbe2',
      hor: '#d3e2ea',
      sun: '#fff3dc',
      dir: [0.38, 0.78, 0.5],
      i: 3.3,
      amb: 0.95,
      hemi: ['#bcd6f2', '#6d7a4c'],
      cloud: ['#ffffff', '#b9c8d8'],
      cov: 0.5,
      exp: 0.92,
    },
    eve: {
      name: '夕方',
      top: '#46619c',
      mid: '#c79aa0',
      hor: '#f3c294',
      sun: '#ffb26b',
      dir: [-0.82, 0.24, 0.18],
      i: 3.4,
      amb: 0.62,
      hemi: ['#a9a6c4', '#6a5a40'],
      cloud: ['#ffd9b0', '#8d7f9c'],
      cov: 0.48,
      exp: 0.95,
    },
    gray: {
      name: 'くもり',
      top: '#8996a3',
      mid: '#aab4bd',
      hor: '#c6ccd0',
      sun: '#ffffff',
      dir: [0.25, 0.9, 0.3],
      i: 1.1,
      amb: 1.25,
      hemi: ['#cdd6de', '#7a8066'],
      cloud: ['#d5dade', '#8f99a3'],
      cov: 0.3,
      exp: 0.95,
    },
  };
  DS.SKIES = SKY;

  class World {
    constructor(renderer, q) {
      this.r = renderer;
      this.q = q;
      this.scene = new T.Scene();
      this.time = { value: 0 };
      this.gustU = { value: new T.Vector2(0.3, 0) };
      this.boxes = [];
      this.cyls = [];
      this.cones = new T.Group();
      this.scene.add(this.cones);
      this.lights();
      this.sky();
      this.ground();
      this.pad();
      this.hills();
      this.trees();
      this.grass();
      this.river();
      this.buildings();
      this.gates();
      this.windsock();
      this.guides();
      this.setSky('day');
    }
    lights() {
      const s = (this.sun = new T.DirectionalLight('#fff', 3));
      s.castShadow = true;
      const m = this.q.shadow;
      s.shadow.mapSize.set(m, m);
      const c = s.shadow.camera;
      c.near = 1;
      c.far = 160;
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 0.03;
      s.shadow.radius = 2.5;
      this.scene.add(s, s.target);
      this.hemi = new T.HemisphereLight('#fff', '#888', 0.5);
      this.scene.add(this.hemi);
      this.shadowSize(18);
    }
    shadowSize(v) {
      if (this.ss && Math.abs(this.ss - v) < this.ss * 0.15) return;
      this.ss = v;
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -v;
      c.right = c.top = v;
      c.updateProjectionMatrix();
    }
    focus(x, y, z) {
      // 影は機体の周りだけを細かく描く。ちらつかないよう影の格子に合わせる
      const g = ((2 * this.ss) / this.q.shadow) * 8,
        fx = Math.round(x / g) * g,
        fz = Math.round(z / g) * g;
      this.sun.target.position.set(fx, 0, fz);
      this.sun.position.copy(this.sunDir).multiplyScalar(80).add(this.sun.target.position);
      this.shadowSize(clamp(14 + y * 1.6, 14, 60));
    }
    sky() {
      this.skyU = {
        top: { value: col(0) },
        mid: { value: col(0) },
        hor: { value: col(0) },
        sunC: { value: col(0) },
        sunD: { value: new T.Vector3() },
        c1: { value: col(0) },
        c2: { value: col(0) },
        cov: { value: 0.5 },
        lin: { value: 0 },
        t: this.time,
      };
      const mat = new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        uniforms: this.skyU,
        vertexShader:
          'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
        fragmentShader: `varying vec3 d;uniform vec3 top,mid,hor,sunC,sunD,c1,c2;uniform float cov,lin,t;
        float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float f(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
        void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,mid,smoothstep(0.,.22,y));c=mix(c,top,smoothstep(.12,.75,y));
        float s=max(dot(v,sunD),0.);c+=sunC*(.10*pow(s,6.)+.28*pow(s,60.));
        if(v.y>.015){vec2 p=v.xz/(v.y+.16)*.85+vec2(t*.004,0.);float a=f(p),b=f(p+sunD.xz*.16);float m=smoothstep(cov,cov+.24,a)*smoothstep(.015,.2,v.y);vec3 k=mix(c1,c2,clamp((b-a)*3.2+.36+(a-cov)*.9,0.,1.));k=mix(hor,k,smoothstep(.0,.35,v.y));c=mix(c,k,m*.92);}
        c+=sunC*smoothstep(.9994,.9998,s)*.9;gl_FragColor=vec4(lin>.5?pow(c,vec3(2.2)):c,1.);}`,
      });
      this.dome = new T.Mesh(new T.SphereGeometry(10, 32, 20), mat);
      this.dome.frustumCulled = false;
      this.dome.renderOrder = -10;
      this.scene.add(this.dome);
      this.pm = new T.PMREMGenerator(this.r);
      this.envScene = new T.Scene();
      this.envScene.add(new T.Mesh(this.dome.geometry, mat));
      const g = new T.Mesh(
        new T.CircleGeometry(9, 24),
        new T.MeshBasicMaterial({ color: '#5d6b45' }),
      );
      g.rotation.x = -PI / 2;
      g.position.y = -1.2;
      this.envScene.add(g);
      this.scene.fog = new T.Fog('#fff', 120, 1500);
    }
    setSky(k) {
      const s = SKY[k],
        U = this.skyU;
      if (!s) return;
      this.skyKey = k;
      const raw = (c, h) => c.setStyle(h, T.LinearSRGBColorSpace);
      raw(U.top.value, s.top);
      raw(U.mid.value, s.mid);
      raw(U.hor.value, s.hor);
      raw(U.sunC.value, s.sun);
      raw(U.c1.value, s.cloud[0]);
      raw(U.c2.value, s.cloud[1]);
      U.cov.value = s.cov;
      this.sunDir = new T.Vector3(...s.dir).normalize();
      U.sunD.value.copy(this.sunDir);
      this.sun.color.set(s.sun);
      this.sun.intensity = s.i;
      this.hemi.color.set(s.hemi[0]);
      this.hemi.groundColor.set(s.hemi[1]);
      this.hemi.intensity = s.amb * 0.75;
      this.scene.fog.color.set(s.hor);
      this.r.toneMappingExposure = s.exp;
      U.lin.value = 1;
      if (this.env) this.env.dispose();
      this.env = this.pm.fromScene(this.envScene, 0.03);
      U.lin.value = 0;
      this.scene.environment = this.env.texture;
      this.focus(0, 2, 0);
    }
    ground() {
      const c = canvas(1024, 1024, (x, w) => {
        x.fillStyle = '#5c7a37';
        x.fillRect(0, 0, w, w);
        for (let i = 0; i < 46000; i++) {
          const a = R() * w,
            b = R() * w,
            l = rr(5, 17),
            g = R();
          x.strokeStyle = `hsla(${rr(68, 98)},${rr(28, 52)}%,${rr(18, 47)}%,${0.25 + 0.5 * g})`;
          x.lineWidth = rr(0.8, 2.1);
          x.beginPath();
          x.moveTo(a, b);
          x.lineTo(a + rr(-5, 5), b - l);
          x.stroke();
        }
        for (let i = 0; i < 260; i++) {
          x.fillStyle = `hsla(${rr(38, 60)},40%,${rr(45, 62)}%,.35)`;
          x.beginPath();
          x.ellipse(R() * w, R() * w, rr(2, 7), rr(1, 3), R() * 3, 0, 7);
          x.fill();
        }
      });
      const t = tex(c, [1, 1]),
        zs = [260, 120, 60, 30, 0, -30];
      for (let z = -34; z >= -58; z -= 3) zs.push(z);
      for (let z = -60; z >= -142; z -= 1.5) zs.push(z);
      zs.push(
        -67.4,
        -67.6,
        -130.4,
        -130.6,
        -146,
        -150,
        -154,
        -158,
        -162,
        -166,
        -170,
        -220,
        -300,
        -420,
        -700,
      );
      zs.sort((a, b) => b - a);
      const xs = [
          -900, -600, -400, -260, -160, -90, -40, 0, 20, 24.9, 28, 31, 33.4, 35.6, 40, 44.4, 46.6,
          49, 52, 55.1, 60, 90, 160, 260, 400, 600, 900,
        ],
        pos = [],
        uv = [],
        ix = [];
      for (const z of zs)
        for (const x of xs) {
          pos.push(x, height(x, z), z);
          uv.push(x / 3.2, z / 3.2);
        }
      for (let j = 0; j < zs.length - 1; j++)
        for (let i = 0; i < xs.length - 1; i++) {
          const a = j * xs.length + i,
            b = a + xs.length;
          ix.push(a, a + 1, b, b, a + 1, b + 1);
        }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      g.setIndex(ix);
      g.computeVertexNormals();
      const m = new T.MeshStandardMaterial({ map: t, roughness: 1, envMapIntensity: 0.55 });
      m.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
        s.fragmentShader = s.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>\nvarying vec3 vW;float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}`,
          )
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
          float dc=length(vW-cameraPosition);vec3 far=texture2D(map,vMapUv*.11).rgb;diffuseColor.rgb=mix(diffuseColor.rgb,far,smoothstep(8.,70.,dc)*.75);
          float a=n2(vW.xz*.045)*.6+n2(vW.xz*.17)*.4;diffuseColor.rgb*=.72+.62*a;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.28,1.12,.72),smoothstep(.45,.8,n2(vW.xz*.09+7.)));
          float fld=smoothstep(47.,45.5,abs(vW.x))*smoothstep(-47.,-45.5,vW.z)*smoothstep(27.,25.5,vW.z);float st=smoothstep(-.12,.12,sin(vW.x*1.0472));diffuseColor.rgb*=mix(1.,mix(.88,1.13,st),fld);
          if(vW.y<-.1)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.25,.23,.18),smoothstep(-.1,-.6,vW.y));`,
          );
      };
      const mesh = new T.Mesh(g, m);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    pad() {
      // 舗装のコート。線と区画はコースごとに描き直す
      this.pc = canvas(2184, 1680, () => {});
      this.pt = tex(this.pc);
      const a = canvas(546, 420, (x, w, h) => {
        x.fillStyle = '#6f7274';
        x.fillRect(0, 0, w, h);
        for (let i = 0; i < 26000; i++) {
          const l = rr(28, 62);
          x.fillStyle = `hsla(210,4%,${l}%,.5)`;
          x.fillRect(R() * w, R() * h, rr(0.6, 1.8), rr(0.6, 1.8));
        }
        for (let i = 0; i < 40; i++) {
          const g = x.createRadialGradient(0, 0, 0, 0, 0, 1);
          g.addColorStop(0, `rgba(${R() < 0.5 ? '40,42,44' : '150,150,146'},.13)`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          x.save();
          x.translate(R() * w, R() * h);
          x.scale(rr(25, 90), rr(20, 60));
          x.fillStyle = g;
          x.fillRect(-1, -1, 2, 2);
          x.restore();
        }
      });
      this.asph = a;
      const m = new T.Mesh(
        new T.PlaneGeometry(26, 20),
        new T.MeshStandardMaterial({ map: this.pt, roughness: 0.93, envMapIntensity: 0.6 }),
      );
      m.rotation.x = -PI / 2;
      m.position.set(0, 0.016, 1);
      m.receiveShadow = true;
      this.scene.add(m);
      const curb = new T.Mesh(
        new T.PlaneGeometry(26.5, 20.5),
        new T.MeshStandardMaterial({ color: '#8d8c86', roughness: 1 }),
      );
      curb.rotation.x = -PI / 2;
      curb.position.set(0, 0.008, 1);
      curb.receiveShadow = true;
      this.scene.add(curb);
      const mat = canvas(256, 256, (x, w) => {
        x.fillStyle = '#e4491f';
        x.beginPath();
        x.arc(128, 128, 126, 0, 7);
        x.fill();
        x.lineWidth = 9;
        x.strokeStyle = '#fff';
        x.beginPath();
        x.arc(128, 128, 108, 0, 7);
        x.stroke();
        x.fillStyle = '#fff';
        x.font = 'bold 128px sans-serif';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText('H', 128, 136);
      });
      for (const [x, z, r] of [
        [-24, -16, 1.5],
        [25.5, 3, 1.4],
      ]) {
        const p = new T.Mesh(
          new T.CircleGeometry(r, 40),
          new T.MeshStandardMaterial({ map: tex(mat), roughness: 0.8 }),
        );
        p.rotation.x = -PI / 2;
        p.position.set(x, 0.02, z);
        p.receiveShadow = true;
        this.scene.add(p);
      }
    }
    course(L, show) {
      // 線・区画・パイロンを描く
      const k = 84,
        x = this.pc.getContext('2d'),
        X = (v) => (v + 13) * k,
        Z = (v) => (v + 9) * k,
        C = L.course || {};
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.drawImage(this.asph, 0, 0, 2184, 1680);
      const hatch = (c, bg) => {
        const p = canvas(48, 48, (g) => {
          g.fillStyle = bg;
          g.fillRect(0, 0, 48, 48);
          g.strokeStyle = c;
          g.lineWidth = 9;
          for (const o of [-48, 0, 48]) {
            g.beginPath();
            g.moveTo(o - 6, 54);
            g.lineTo(o + 54, -6);
            g.stroke();
          }
        });
        return x.createPattern(p, 'repeat');
      };
      const red = hatch('rgba(222,64,44,.62)', 'rgba(222,64,44,.20)'),
        yel = hatch('rgba(247,196,54,.60)', 'rgba(247,196,54,.13)');
      const ring = (f, a, b, c, d) => {
        x.fillStyle = f;
        x.beginPath();
        x.rect(X(-a), Z(-b), 2 * a * k, 2 * b * k);
        if (c) x.rect(X(-c), Z(-d), 2 * c * k, 2 * d * k);
        x.fill('evenodd');
      };
      if (show)
        for (const d of C.draw || []) {
          if (d[0] === 'fail') ring(red, d[1], d[2], d[3], d[4]);
          else if (d[0] === 'ded') ring(yel, d[1], d[2], d[3], d[4]);
          else if (d[0] === 'dedc') {
            x.fillStyle = yel;
            x.beginPath();
            x.arc(X(d[1]), Z(d[2]), d[3] * k, 0, 7);
            x.fill();
          } else if (d[0] === 'failo' || d[0] === 'dedo' || d[0] === 'clear') {
            const w = [X(d[1]), Z(d[2]), (d[3] - d[1]) * k, (d[4] - d[2]) * k];
            if (d[0] !== 'failo') {
              x.save();
              x.beginPath();
              x.rect(...w);
              x.clip();
              x.drawImage(this.asph, 0, 0, 2184, 1680);
              x.restore();
            }
            if (d[0] !== 'clear') {
              x.fillStyle = d[0] === 'failo' ? red : yel;
              x.fillRect(...w);
            }
          } else if (d[0] === 'ring') {
            x.fillStyle = red;
            x.beginPath();
            x.rect(X(-5), Z(-4), 10 * k, 8 * k);
            x.arc(X(0), Z(0), d[3] * k, 0, 7, true);
            x.fill('evenodd');
            x.fillStyle = yel;
            x.beginPath();
            x.arc(X(0), Z(0), d[3] * k, 0, 7);
            x.arc(X(0), Z(0), d[4] * k, 0, 7, true);
            x.fill();
          }
        }
      x.strokeStyle = 'rgba(255,255,255,.93)';
      x.lineWidth = 7;
      x.lineJoin = 'round';
      if (C.line) {
        x.beginPath();
        C.line.forEach((p, i) => (i ? x.lineTo(X(p[0]), Z(p[1])) : x.moveTo(X(p[0]), Z(p[1]))));
        x.stroke();
      }
      for (const c of C.circles || []) {
        x.beginPath();
        x.arc(X(c[0]), Z(c[1]), c[2] * k, 0, 7);
        x.stroke();
      }
      if (C.cones && !C.line && !C.circles) {
        x.setLineDash([26, 20]);
        x.lineWidth = 5;
        x.beginPath();
        for (const c of Object.values(C.cones)) {
          x.moveTo(X(0), Z(0));
          x.lineTo(X(c[0]), Z(c[1]));
        }
        x.stroke();
        x.setLineDash([]);
      }
      x.lineWidth = 10;
      x.beginPath();
      x.arc(X(0), Z(0), k, 0, 7);
      x.save();
      x.fillStyle = 'rgba(28,52,92,.88)';
      x.fill();
      x.restore();
      x.stroke();
      x.fillStyle = '#fff';
      x.font = `bold ${1.15 * k}px "BIZ UDPGothic",sans-serif`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText('H', X(0), Z(0.05));
      const pz = L.pilot && Math.abs(L.pilot.x) < 1 ? L.pilot.z : 8.5;
      x.lineWidth = 6;
      x.strokeRect(X(-0.6), Z(pz) - 0.4 * k, 1.2 * k, 0.8 * k);
      x.font = `bold ${0.3 * k}px "BIZ UDPGothic",sans-serif`;
      x.fillText('操縦者', X(0), Z(pz));
      this.pt.needsUpdate = true;
      this.cones.clear();
      for (const [n, c] of Object.entries(C.cones || {})) this.cones.add(this.cone(n, c[0], c[1]));
    }
    cone(n, x, z) {
      if (!this.coneG) {
        const p = [];
        for (const [r, y] of [
          [0.13, 0.02],
          [0.115, 0.06],
          [0.095, 0.11],
          [0.045, 0.32],
          [0.026, 0.36],
          [0, 0.365],
        ])
          p.push(new T.Vector2(r, y));
        this.coneG = new T.LatheGeometry(p, 28);
        this.coneB = new T.CylinderGeometry(0.094, 0.076, 0.07, 28, 1, true);
        this.coneM = new T.MeshStandardMaterial({ color: '#e8431b', roughness: 0.55 });
        this.coneW = new T.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.5 });
        this.coneF = new T.BoxGeometry(0.3, 0.022, 0.3);
      }
      const g = new T.Group(),
        a = new T.Mesh(this.coneG, this.coneM),
        b = new T.Mesh(this.coneB, this.coneW),
        f = new T.Mesh(this.coneF, this.coneM);
      b.position.y = 0.165;
      b.scale.set(1.03, 1, 1.03);
      f.position.y = 0.012;
      b.rotation.x = PI;
      b.scale.y = 1;
      a.castShadow = f.castShadow = true;
      g.add(a, b, f);
      const t = canvas(128, 128, (c) => {
        c.fillStyle = '#fff';
        c.beginPath();
        c.arc(64, 64, 58, 0, 7);
        c.fill();
        c.lineWidth = 7;
        c.strokeStyle = '#16243f';
        c.stroke();
        c.fillStyle = '#16243f';
        c.font = 'bold 70px "BIZ UDPGothic",sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(n, 64, 69);
      });
      const s = new T.Sprite(new T.SpriteMaterial({ map: tex(t), depthWrite: false }));
      s.scale.setScalar(0.42);
      s.position.y = 0.68;
      g.add(s);
      g.position.set(x, 0.016, z);
      return g;
    }
    hills() {
      // 遠くの山並み。森の色むらを付け、霞は霧で出す
      const ring = (r0, r1, H, seed, c1, c2, south) => {
        const A = 200,
          B = 12,
          pos = [],
          cl = [],
          ix = [],
          a = col(c1),
          b = col(c2),
          t = new T.Color();
        for (let j = 0; j <= B; j++)
          for (let i = 0; i <= A; i++) {
            const th = (i / A) * 2 * PI,
              k = j / B,
              r = r0 + (r1 - r0) * k,
              x = Math.sin(th) * r,
              z = -Math.cos(th) * r,
              n = fbm(Math.cos(th) * 3.2 + seed, Math.sin(th) * 3.2 + k * 1.3 + seed, 5),
              rid =
                1 -
                Math.abs(2 * fbm(Math.cos(th) * 7 + seed * 2, Math.sin(th) * 7 + k * 2, 3) - 0.9);
            const sm = 1 - south * smooth(-0.1, 0.9, -Math.cos(th) * -1);
            let y =
              H *
                Math.pow(Math.sin((Math.min(1, k * 1.15) * PI) / 2), 1.3) *
                (0.35 + 0.95 * n) *
                (0.72 + 0.4 * rid) *
                sm -
              (j ? 0 : 6);
            if (j === B) y *= 0.8;
            pos.push(x, y, z);
            t.copy(a).lerp(
              b,
              clamp(noise(x * 0.05, z * 0.05) * 0.7 + noise(x * 0.011, z * 0.011) * 0.5, 0, 1),
            );
            cl.push(t.r, t.g, t.b);
          }
        for (let j = 0; j < B; j++)
          for (let i = 0; i < A; i++) {
            const p = j * (A + 1) + i,
              q = p + A + 1;
            ix.push(p, q, p + 1, q, q + 1, p + 1);
          }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new T.Float32BufferAttribute(cl, 3));
        g.setIndex(ix);
        g.computeVertexNormals();
        const m = new T.Mesh(
          g,
          new T.MeshStandardMaterial({
            vertexColors: true,
            roughness: 1,
            side: T.DoubleSide,
            envMapIntensity: 0.4,
          }),
        );
        this.scene.add(m);
      };
      ring(330, 620, 62, 3.1, '#2f4a24', '#54703a', 0.62);
      ring(700, 1150, 190, 8.7, '#33502f', '#4c6a45', 0.5);
    }
    sway(m, amt) {
      const time = this.time,
        w = this.gustU;
      m.onBeforeCompile = (s) => {
        s.uniforms.uT = time;
        s.uniforms.uW = w;
        s.fragmentShader = s.fragmentShader.replace(
          '#include <normal_fragment_begin>',
          T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'),
        );
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uT;uniform vec2 uW;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>\n#ifdef USE_INSTANCING\nvec3 ip=instanceMatrix[3].xyz;float ph=ip.x*.35+ip.z*.27;float k=${amt};float sw=(.35+.65*sin(uT*2.1+ph+position.y*.4))*length(uW);transformed.xz+=(uW*.5+uW*.5*sin(uT*1.7+ph)+vec2(sin(uT*5.+position.x*3.+ph),cos(uT*4.3+position.z*3.+ph))*length(uW)*.18)*k;\n#endif`,
          );
      };
    }
    trees() {
      const leaf = canvas(256, 256, (x, w) => {
        for (let i = 0; i < 210; i++) {
          const a = R() * 2 * PI,
            d = Math.sqrt(R()) * 102,
            l = rr(24, 52) - (d < 45 ? 6 : 0);
          x.save();
          x.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d);
          x.rotate(R() * 6.3);
          x.fillStyle = `hsl(${rr(74, 104)},${rr(30, 50)}%,${l}%)`;
          x.beginPath();
          x.ellipse(0, 0, rr(10, 18), rr(4.5, 8), 0, 0, 7);
          x.fill();
          x.strokeStyle = `hsla(80,40%,${l + 12}%,.6)`;
          x.lineWidth = 1;
          x.beginPath();
          x.moveTo(-12, 0);
          x.lineTo(12, 0);
          x.stroke();
          x.restore();
        }
      });
      const need = canvas(256, 256, (x, w) => {
        x.lineCap = 'round';
        for (let i = 0; i < 26; i++) {
          const bx = rr(30, 226),
            len = rr(120, 220);
          let px = 128 + (bx - 128) * 0.25,
            py = 14;
          for (let s = 0; s < 22; s++) {
            const nx = px + (bx - 128) / 26 + rr(-1.5, 1.5),
              ny = py + len / 22;
            for (let k = 0; k < 7; k++) {
              x.strokeStyle = `hsl(${rr(84, 118)},${rr(26, 42)}%,${rr(22, 44)}%)`;
              x.lineWidth = rr(1.6, 3.2);
              x.beginPath();
              x.moveTo(px, py);
              x.lineTo(px + rr(-15, 15), py + rr(4, 17));
              x.stroke();
            }
            px = nx;
            py = ny;
          }
        }
      });
      const cards = (n, f) => {
        const pos = [],
          nor = [],
          uv = [],
          cl = [],
          ix = [];
        for (let i = 0; i < n; i++) {
          const c = f(i),
            u = new T.Vector3(...c.u).multiplyScalar(c.s / 2),
            v = new T.Vector3(...c.v).multiplyScalar(c.s / 2),
            b = pos.length / 3;
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].forEach(([p, q]) => {
            const P = new T.Vector3(...c.p).addScaledVector(u, p).addScaledVector(v, q);
            pos.push(P.x, P.y, P.z);
            const nn = P.clone()
              .sub(new T.Vector3(...c.c))
              .normalize();
            nor.push(nn.x, nn.y * 0.8 + 0.25, nn.z);
            uv.push((p + 1) / 2, (q + 1) / 2);
            cl.push(c.k, c.k, c.k * 0.92);
          });
          ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new T.Float32BufferAttribute(cl, 3));
        g.setIndex(ix);
        return g;
      };
      const rv = () => {
        const a = R() * 6.283,
          y = rr(-1, 1),
          r = Math.sqrt(1 - y * y);
        return new T.Vector3(r * Math.cos(a), y, r * Math.sin(a));
      };
      const N = this.q.tree,
        blobs = [
          [0, 5.6, 0, 2.3],
          [1.5, 4.7, 0.5, 1.7],
          [-1.4, 4.9, 0.7, 1.7],
          [0.3, 4.4, -1.5, 1.7],
          [-0.4, 7, 0.2, 1.6],
          [0.6, 3.7, 1.4, 1.3],
        ];
      const broad = cards(N, (i) => {
        const b = blobs[i % blobs.length],
          d = rv(),
          rad = b[3] * rr(0.62, 1),
          p = [b[0] + d.x * rad, b[1] + d.y * rad * 0.85, b[2] + d.z * rad],
          n = d.clone().add(rv().multiplyScalar(0.7)).normalize(),
          u = new T.Vector3().crossVectors(n, new T.Vector3(0.2, 1, 0.1)).normalize(),
          v = new T.Vector3().crossVectors(u, n);
        return {
          p,
          u: u.toArray(),
          v: v.toArray(),
          s: rr(1.1, 1.9),
          c: [0, 4.6, 0],
          k: clamp(0.42 + (0.5 * (p[1] - 2.8)) / 5 + 0.25 * d.y, 0.38, 1.12),
        };
      });
      const cedar = cards(N, (i) => {
        const t = Math.pow(R(), 0.85),
          y = 1.6 + t * 9.4,
          rad = (1 - t) * 2.1 + 0.22,
          a = R() * 6.283,
          p = [Math.cos(a) * rad * 0.62, y, Math.sin(a) * rad * 0.62],
          s = 0.95 + (1 - t) * 1.35;
        return {
          p,
          u: [-Math.sin(a), 0, Math.cos(a)],
          v: [Math.cos(a) * -0.62, 0.78, Math.sin(a) * -0.62],
          s,
          c: [0, y - 1.6, 0],
          k: clamp(0.5 + 0.45 * t + rr(-0.1, 0.15), 0.4, 1.05),
        };
      });
      const branch = (list) => {
        const gs = list.map(([a, b, r0, r1]) => {
          const A = new T.Vector3(...a),
            B = new T.Vector3(...b),
            l = A.distanceTo(B),
            g = new T.CylinderGeometry(r1, r0, l, 7, 1);
          g.translate(0, l / 2, 0);
          g.applyQuaternion(
            new T.Quaternion().setFromUnitVectors(
              new T.Vector3(0, 1, 0),
              B.clone().sub(A).normalize(),
            ),
          );
          g.translate(...a);
          return g;
        });
        return merge(gs);
      };
      const trunkB = branch([
          [[0, -0.2, 0], [0.08, 2.6, 0.05], 0.24, 0.17],
          [[0.08, 2.6, 0.05], [0, 5.4, 0], 0.17, 0.07],
          [[0.08, 2.4, 0], [1.4, 4.4, 0.5], 0.1, 0.04],
          [[0.05, 2.6, 0], [-1.3, 4.6, 0.6], 0.1, 0.04],
          [[0, 2.9, 0], [0.3, 4.3, -1.4], 0.08, 0.03],
        ]),
        trunkC = branch([[[0, -0.2, 0], [0, 10.6, 0], 0.22, 0.03]]);
      const bark = new T.MeshStandardMaterial({ color: '#5b4a3a', roughness: 1 }),
        mk = (t, a) => {
          const m = new T.MeshStandardMaterial({
            map: tex(t),
            alphaTest: 0.42,
            side: T.DoubleSide,
            vertexColors: true,
            roughness: 0.95,
            envMapIntensity: 0.5,
          });
          this.sway(m, a);
          return m;
        };
      const place = (g, tr, m, list) => {
        const A = new T.InstancedMesh(g, m, list.length),
          B = new T.InstancedMesh(tr, bark, list.length),
          o = new T.Object3D(),
          c = new T.Color();
        list.forEach(([x, z, s], i) => {
          o.position.set(x, height(x, z) - 0.05, z);
          o.rotation.y = R() * 6.28;
          o.scale.set(s * rr(0.9, 1.12), s * rr(0.9, 1.15), s * rr(0.9, 1.12));
          o.updateMatrix();
          A.setMatrixAt(i, o.matrix);
          B.setMatrixAt(i, o.matrix);
          A.setColorAt(i, c.setHSL(rr(0.18, 0.3), rr(0.05, 0.35), rr(0.72, 0.9)));
          if (Math.abs(x) < 130 && z > -70 && z < 80)
            this.cyls.push(
              { x, z, r: 0.3 * s, y0: 0, y1: 3 * s, name: '木' },
              {
                x,
                z,
                r: (g === broad ? 1.9 : 1) * s,
                y0: (g === broad ? 3.1 : 2) * s,
                y1: (g === broad ? 7.6 : 9) * s,
                name: '木',
              },
            );
        });
        A.castShadow = B.castShadow = true;
        A.receiveShadow = true;
        this.scene.add(A, B);
      };
      const la = [],
        lb = [],
        ok = (x, z) => !(Math.abs(x - 40) < 9);
      for (let i = 0; i < 15; i++)
        la.push([-56 - rr(0, 16), 34 - i * 5.4 + rr(-2, 2), rr(0.85, 1.35)]); // 西の並木
      for (let i = 0; i < 9; i++) la.push([82 + rr(0, 16), 24 - i * 8 + rr(-3, 3), rr(0.9, 1.4)]);
      for (let i = 0; i < 9; i++) la.push([-46 + i * 13 + rr(-3, 3), 50 + rr(0, 9), rr(0.8, 1.3)]);
      for (let i = 0; i < 34; i++) {
        const x = rr(-240, 240);
        if (ok(x)) la.push([x, -146 - rr(0, 26), rr(0.9, 1.7)]);
      }
      for (let i = 0; i < 150; i++) {
        const x = rr(-330, 330);
        if (ok(x)) lb.push([x, -178 - rr(0, 105), rr(1, 1.8)]);
      }
      for (let i = 0; i < 26; i++)
        lb.push(
          [-104 - rr(0, 60), 60 - i * 6, rr(1, 1.7)],
          [122 + rr(0, 60), 60 - i * 6, rr(1, 1.7)],
        );
      for (let i = 0; i < 50; i++) lb.push([rr(-160, 160), 96 + rr(0, 60), rr(1, 1.7)]);
      const ruin = ([x, z]) => !(x > -74 && x < -44 && z > -58 && z < -34);
      place(broad, trunkB, mk(leaf, '.05*max(position.y-1.,0.)'), la.filter(ruin));
      place(cedar, trunkC, mk(need, '.03*max(position.y-1.,0.)'), lb);
      this.leafTex = leaf;
    }
    grass() {
      const n = this.q.grass;
      if (!n) return;
      const pos = [],
        nor = [],
        cl = [],
        ix = [];
      for (let b = 0; b < 7; b++) {
        const a = R() * 6.28,
          r = rr(0, 0.09),
          x = Math.cos(a) * r,
          z = Math.sin(a) * r,
          h = rr(0.09, 0.22),
          w = rr(0.006, 0.011),
          bx = rr(-0.06, 0.06),
          bz = rr(-0.06, 0.06),
          c = Math.cos(a),
          s = Math.sin(a),
          k = pos.length / 3;
        pos.push(
          x - s * w,
          0,
          z + c * w,
          x + s * w,
          0,
          z - c * w,
          x + bx * 0.4 + s * w * 0.7,
          h * 0.6,
          z + bz * 0.4 - c * w * 0.7,
          x + bx * 0.4 - s * w * 0.7,
          h * 0.6,
          z + bz * 0.4 + c * w * 0.7,
          x + bx,
          h,
          z + bz,
        );
        for (let i = 0; i < 5; i++) {
          nor.push(0, 1, 0);
          const v = i < 2 ? 0.45 : i < 4 ? 0.85 : 1.15;
          cl.push(v, v, v);
        }
        ix.push(k, k + 1, k + 2, k, k + 2, k + 3, k + 3, k + 2, k + 4);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(cl, 3));
      g.setIndex(ix);
      const m = new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.9,
        envMapIntensity: 0.5,
      });
      this.sway(m, '.35*position.y');
      const I = new T.InstancedMesh(g, m, n),
        o = new T.Object3D(),
        c = new T.Color();
      for (let i = 0; i < n; i++) {
        let x, z;
        do {
          const near = i < n * 0.55;
          x = near ? rr(-20, 20) : rr(-46, 46);
          z = near ? rr(-14, 18) : rr(-46, 24);
        } while (Math.abs(x) < 13.2 && z > -9.2 && z < 11.2);
        o.position.set(x, 0, z);
        o.rotation.y = R() * 6.28;
        o.scale.setScalar(rr(0.6, 1.35));
        o.updateMatrix();
        I.setMatrixAt(i, o.matrix);
        I.setColorAt(i, c.setHSL(rr(0.19, 0.28), rr(0.38, 0.6), rr(0.24, 0.4)));
      }
      I.receiveShadow = true;
      this.scene.add(I);
    }
    river() {
      const mt = new T.MeshStandardMaterial({
          color: '#2c4d48',
          roughness: 0.16,
          metalness: 0.05,
          envMapIntensity: 1.1,
        }),
        time = this.time;
      mt.onBeforeCompile = (s) => {
        s.uniforms.uT = time;
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;',
          );
        s.fragmentShader = s.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
          varying vec3 vW;uniform float uT;float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
          float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
          float wv(vec2 p,vec4 k){return n2(p*vec2(.35,.8)+uT*vec2(.35,.1))*.55*k.x+n2(p*vec2(1.1,2.1)-uT*vec2(.7,.3))*.2*k.y+n2(p*vec2(3.,5.)+uT*vec2(1.1,-.6))*.07*k.z;}`,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `float px=max(length(dFdx(vW.xz)),length(dFdy(vW.xz)));vec4 k=vec4(1.-smoothstep(.5,2.2,px),1.-smoothstep(.16,.8,px),1.-smoothstep(.06,.3,px),0.);
          float e=.06+px*.5,w0=wv(vW.xz,k);vec3 nw=normalize(vec3(-(wv(vW.xz+vec2(e,0.),k)-w0)/e*.27,1.,-(wv(vW.xz+vec2(0.,e),k)-w0)/e*.27));normal=normalize((viewMatrix*vec4(nw,0.)).xyz);`,
          )
          .replace(
            '#include <map_fragment>',
            'float bk=smoothstep(12.,21.,abs(vW.z+99.));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.15,.09),bk);diffuseColor.rgb*=.75+.5*n2(vW.xz*.05);',
          );
      };
      const m = new T.Mesh(new T.PlaneGeometry(1800, 44), mt);
      m.rotation.x = -PI / 2;
      m.position.set(0, RIV.y, -99);
      this.scene.add(m);
    }
    box(m, x, y, z, w, h, d, yaw = 0, name, solid = true) {
      const b = new T.Mesh(new T.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.rotation.y = yaw;
      b.castShadow = b.receiveShadow = true;
      this.scene.add(b);
      if (solid) this.boxes.push(DS.box(x, y, z, w, h, d, yaw, name));
      return b;
    }
    rod(m, a, b, r, seg = 8) {
      const A = new T.Vector3(...a),
        B = new T.Vector3(...b),
        l = A.distanceTo(B),
        g = new T.CylinderGeometry(r, r, l, seg);
      g.applyQuaternion(
        new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), B.clone().sub(A).normalize()),
      );
      g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
      (this.rods[m.uuid] = this.rods[m.uuid] || { m, g: [] }).g.push(g);
    }
    buildings() {
      this.rods = {};
      const S = this.scene,
        std = (c, r = 0.8, o) =>
          new T.MeshStandardMaterial(Object.assign({ color: c, roughness: r }, o));
      const conc = canvas(512, 512, (x, w) => {
        x.fillStyle = '#a09d95';
        x.fillRect(0, 0, w, w);
        for (let i = 0; i < 9000; i++) {
          x.fillStyle = `hsla(45,5%,${rr(42, 74)}%,.28)`;
          x.fillRect(R() * w, R() * w, rr(1, 4), rr(1, 4));
        }
        for (let i = 0; i < 34; i++) {
          const a = R() * w,
            l = rr(60, 380),
            g = x.createLinearGradient(0, 0, 0, l);
          g.addColorStop(0, 'rgba(48,46,42,.30)');
          g.addColorStop(1, 'rgba(48,46,42,0)');
          x.fillStyle = g;
          x.fillRect(a, 0, rr(4, 26), l);
        }
        x.strokeStyle = 'rgba(60,58,54,.5)';
        for (let i = 0; i < 5; i++) {
          x.beginPath();
          let a = R() * w,
            b = R() * w;
          x.moveTo(a, b);
          for (let k = 0; k < 9; k++) x.lineTo((a += rr(-26, 26)), (b += rr(4, 34)));
          x.stroke();
        }
      });
      const C = std('#fff', 0.95, { map: tex(conc, [1, 1]) }),
        steel = std('#8f979c', 0.5, { metalness: 0.55 }),
        red = std('#b8452c', 0.6, { metalness: 0.2 }),
        dark = std('#33383d', 0.6);
      // 廃ビル（鉄筋コンクリートの骨組み3階）
      const bx = -58,
        bz = -46,
        W = 16,
        D = 11,
        H = 3.6;
      for (let f = 1; f <= 3; f++) {
        const y = f * H;
        if (f === 2) {
          this.box(C, bx - 3.5, y, bz, W - 7, 0.32, D, 0, '廃ビル');
          this.box(C, bx + 6.4, y, bz, 3.2, 0.32, D, 0, '廃ビル');
        } else this.box(C, bx, y, bz, W, 0.32, D, 0, '廃ビル');
      }
      for (let f = 0; f < 3; f++)
        for (const i of [-1, -0.33, 0.33, 1])
          for (const j of [-1, 1])
            this.box(
              C,
              bx + i * (W / 2 - 0.3),
              f * H + H / 2,
              bz + j * (D / 2 - 0.3),
              0.5,
              H - 0.3,
              0.5,
              0,
              '廃ビルの柱',
            );
      for (const [x, y, z, w, h, d] of [
        [bx - 5, H / 2, bz - D / 2 + 0.3, 4.6, H, 0.22],
        [bx + 2.6, H * 1.5, bz - D / 2 + 0.3, 4.6, H, 0.22],
        [bx - W / 2 + 0.3, H * 1.28, bz, 0.22, 1.6, D - 1],
        [bx + 5, H * 2.25, bz + D / 2 - 0.3, 4.4, 1.5, 0.22],
        [bx - 2, H * 2.5, bz - D / 2 + 0.3, 4.6, H, 0.22],
        [bx + W / 2 - 0.3, H * 0.5, bz - 2.5, 0.22, H, 5],
      ])
        this.box(C, x, y, z, w, h, d, 0, '廃ビルの壁');
      for (let i = 0; i < 12; i++) {
        const x = bx + rr(-7.6, 7.6),
          z = bz + rr(-5, 5);
        this.rod(
          dark,
          [x, 3 * H, z],
          [x + rr(-0.2, 0.2), 3 * H + rr(0.5, 1.1), z + rr(-0.2, 0.2)],
          0.014,
          5,
        );
      }
      // 火の見やぐら
      const t = DS.TOWER,
        L = 1.35,
        U = 0.7,
        TH = 10;
      const leg = (sx, sz, y) => [
        t.x + sx * (L + ((U - L) * y) / TH),
        y,
        t.z + sz * (L + ((U - L) * y) / TH),
      ];
      for (const [a, b] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ])
        this.rod(red, leg(a, b, 0), leg(a, b, TH), 0.055);
      const cs = [
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 1],
      ];
      for (let k = 0; k < 6; k++) {
        const y0 = (k * TH) / 6,
          y1 = ((k + 1) * TH) / 6;
        for (let i = 0; i < 4; i++) {
          const p = cs[i],
            q = cs[(i + 1) % 4];
          this.rod(red, leg(...p, y1), leg(...q, y1), 0.028, 6);
          this.rod(red, leg(...p, y0), leg(...q, y1), 0.016, 5);
          this.rod(red, leg(...q, y0), leg(...p, y1), 0.016, 5);
        }
      }
      this.box(red, t.x, TH, t.z, 2.3, 0.1, 2.3, 0, '火の見やぐら', false);
      for (const y of [0.5, 1])
        for (let i = 0; i < 4; i++) {
          const p = cs[i],
            q = cs[(i + 1) % 4];
          this.rod(
            red,
            [t.x + p[0] * 1.1, TH + y, t.z + p[1] * 1.1],
            [t.x + q[0] * 1.1, TH + y, t.z + q[1] * 1.1],
            0.022,
            6,
          );
        }
      for (const p of cs)
        this.rod(
          red,
          [t.x + p[0] * 1.1, TH, t.z + p[1] * 1.1],
          [t.x + p[0] * 1.05, TH + 2.1, t.z + p[1] * 1.05],
          0.035,
          6,
        );
      const roof = new T.Mesh(
        new T.ConeGeometry(2, 1.05, 4),
        std('#5c3a30', 0.6, { metalness: 0.25 }),
      );
      roof.position.set(t.x, TH + 2.6, t.z);
      roof.rotation.y = PI / 4;
      roof.castShadow = true;
      S.add(roof);
      const bell = new T.Mesh(
        new T.CylinderGeometry(0.16, 0.22, 0.5, 18),
        std('#6d5a2e', 0.35, { metalness: 0.8 }),
      );
      bell.position.set(t.x, TH + 1.55, t.z);
      S.add(bell);
      for (let y = 0.4; y < TH; y += 0.4)
        this.rod(
          steel,
          [t.x - 0.2, y, t.z + 1.3 - 0.062 * y],
          [t.x + 0.2, y, t.z + 1.3 - 0.062 * y],
          0.012,
          5,
        );
      this.cyls.push(
        { x: t.x, z: t.z, r: 1.5, y0: 0, y1: 5, name: '火の見やぐら' },
        { x: t.x, z: t.z, r: 1.15, y0: 5, y1: 9.8, name: '火の見やぐら' },
        { x: t.x, z: t.z, r: 1.6, y0: 9.8, y1: 13, name: '火の見やぐら' },
      );
      // 建物とコンテナ
      const wall = canvas(256, 256, (x, w) => {
          x.fillStyle = '#dfe1dd';
          x.fillRect(0, 0, w, w);
          for (let i = 0; i < 32; i++) {
            x.fillStyle = `rgba(70,80,90,${i % 2 ? 0.2 : 0.04})`;
            x.fillRect(i * 8, 0, 4, w);
          }
        }),
        W2 = std('#fff', 0.6, { map: tex(wall, [5, 1]), metalness: 0.1 }),
        hx = -27,
        hz = 21;
      this.box(W2, hx, 1.6, hz, 14, 3.2, 7, 0, DS.SITE.house);
      const rs = new T.Shape([new T.Vector2(-4, 0), new T.Vector2(4, 0), new T.Vector2(0, 1.7)]),
        rg = new T.ExtrudeGeometry(rs, { depth: 15, bevelEnabled: false });
      rg.rotateY(PI / 2);
      rg.translate(-7.5, 0, 0);
      const rf = new T.Mesh(rg, std('#2f4d78', 0.45, { metalness: 0.35 }));
      rf.position.set(hx, 3.2, hz);
      rf.castShadow = true;
      S.add(rf);
      this.boxes.push(
        DS.box(hx, 3.7, hz, 15, 1, 5, 0, DS.SITE.house + 'の屋根'),
        DS.box(hx, 4.5, hz, 15, 0.7, 1.8, 0, DS.SITE.house + 'の屋根'),
      );
      const glass = std('#1e2c38', 0.08, { metalness: 0.6, envMapIntensity: 1.4 });
      for (const x of [-5, -2.2, 3.2, 5.6]) {
        this.box(std('#f3f3f0'), hx + x, 1.75, hz - 3.52, 1.9, 1.3, 0.06, 0, '', false);
        this.box(glass, hx + x, 1.75, hz - 3.56, 1.72, 1.12, 0.05, 0, '', false);
      }
      this.box(dark, hx + 0.6, 1.1, hz - 3.53, 1.7, 2.2, 0.08, 0, '', false);
      const sg = canvas(1024, 160, (x, w, h) => {
        x.fillStyle = '#fff';
        x.fillRect(0, 0, w, h);
        x.fillStyle = '#16243f';
        x.font = 'bold 104px "BIZ UDPGothic",sans-serif';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(DS.SITE.sign, w / 2, h / 2 + 6);
      });
      this.sign = sg;
      const sm = this.box(
        std('#fff', 0.5, { map: tex(sg) }),
        hx,
        2.85,
        hz - 3.58,
        6.4,
        1,
        0.08,
        0,
        '',
        false,
      );
      sm.rotation.y = PI;
      const cont = (c, x, z, a) => {
        const k = canvas(256, 128, (g, w, h) => {
          g.fillStyle = c;
          g.fillRect(0, 0, w, h);
          for (let i = 0; i < 22; i++) {
            g.fillStyle = 'rgba(0,0,0,.22)';
            g.fillRect(i * 12, 6, 5, h - 12);
            g.fillStyle = 'rgba(255,255,255,.13)';
            g.fillRect(i * 12 + 5, 6, 2, h - 12);
          }
          g.strokeStyle = 'rgba(0,0,0,.35)';
          g.lineWidth = 8;
          g.strokeRect(0, 0, w, h);
        });
        this.box(
          std('#fff', 0.6, { map: tex(k), metalness: 0.25 }),
          x,
          1.3,
          z,
          6.06,
          2.6,
          2.44,
          a,
          'コンテナ',
        );
      };
      cont('#a8432b', 18, 23, 0.1);
      cont('#33617f', 25.4, 22.2, -0.06);
      // 橋
      const gx = 40,
        gy = 6.4;
      this.box(C, gx, gy, -99, 7.4, 0.5, 62, 0, '橋');
      for (const s of [-1, 1]) {
        this.box(red, gx + s * 2.6, gy - 0.75, -99, 0.35, 1, 62, 0, '橋げた');
        this.box(steel, gx + s * 3.55, gy + 1.15, -99, 0.08, 0.08, 62, 0, '橋の手すり');
        this.box(steel, gx + s * 3.55, gy + 0.7, -99, 0.05, 0.05, 62, 0, '', false);
        for (let z = -129; z <= -69; z += 2.5)
          this.rod(steel, [gx + s * 3.55, gy + 0.2, z], [gx + s * 3.55, gy + 1.15, z], 0.035, 6);
      }
      for (const z of [-76, -99, -122]) {
        this.box(C, gx, gy - 1.6, z, 6.4, 0.7, 1.3, 0, '橋脚');
        this.box(C, gx, 1.6, z, 2.6, 6.4, 1.1, 0, '橋脚');
      }
      this.box(C, gx, 3.1, -67, 8.8, 7, 2.4, 0, '橋台');
      this.box(C, gx, 3.1, -131, 8.8, 7, 2.4, 0, '橋台');
      const rd = (z0, z1) => {
        const n = 26,
          pos = [],
          uv = [],
          ix = [];
        for (let i = 0; i <= n; i++) {
          const z = z0 + ((z1 - z0) * i) / n;
          for (const k of [-1, 1]) {
            pos.push(gx + k * 3.5, height(gx, z) + 0.05, z);
            uv.push(((k + 1) / 2) * 1.5, z / 5);
          }
          if (i < n) {
            const a = i * 2;
            ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          }
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        g.setIndex(ix);
        g.computeVertexNormals();
        const t = tex(this.asph);
        const m = new T.Mesh(
          g,
          new T.MeshStandardMaterial({ map: t, roughness: 0.95, side: T.DoubleSide }),
        );
        m.receiveShadow = true;
        S.add(m);
      };
      rd(-36, -67.3);
      rd(-130.7, -164);
      // 南の道路と電柱
      const road = new T.Mesh(new T.PlaneGeometry(700, 6), std('#5f6264', 0.95));
      road.rotation.x = -PI / 2;
      road.position.set(0, 0.012, 38);
      road.receiveShadow = true;
      S.add(road);
      const ln = new T.Mesh(new T.PlaneGeometry(700, 0.14), std('#e8e6da'));
      ln.rotation.x = -PI / 2;
      ln.position.set(0, 0.02, 38);
      S.add(ln);
      const pole = std('#8a8780', 0.9);
      for (let x = -140; x <= 140; x += 28) {
        this.rod(pole, [x, 0, 42.5], [x, 9.6, 42.5], 0.16, 10);
        this.rod(dark, [x - 0.9, 9, 42.5], [x + 0.9, 9, 42.5], 0.05, 6);
        this.rod(dark, [x - 0.7, 8.2, 42.5], [x + 0.7, 8.2, 42.5], 0.05, 6);
        this.cyls.push({ x, z: 42.5, r: 0.2, y0: 0, y1: 9.7, name: '電柱' });
        if (x < 140)
          for (const [o, y] of [
            [-0.8, 9.08],
            [0.8, 9.08],
            [0.6, 8.28],
          ]) {
            let p = null;
            for (let i = 0; i <= 8; i++) {
              const u = i / 8,
                q = [x + o * (1 - 2 * 0) + 28 * u, y - 1.1 * 4 * u * (1 - u) * 0.5, 42.5];
              if (p) this.rod(dark, p, q, 0.012, 4);
              p = q;
            }
          }
        if (x < 140) this.boxes.push(DS.box(x + 14, 8.55, 42.5, 28, 1.2, 0.3, 0, '電線'));
      }
      for (const k of Object.values(this.rods)) {
        const m = new T.Mesh(merge(k.g), k.m);
        m.castShadow = m.receiveShadow = true;
        S.add(m);
      }
    }
    gates() {
      const S = this.scene,
        st = canvas(256, 64, (x, w, h) => {
          x.fillStyle = '#f6f5f0';
          x.fillRect(0, 0, w, h);
          x.fillStyle = '#e4491f';
          for (let i = -1; i < 6; i++) {
            x.beginPath();
            x.moveTo(i * 52, h);
            x.lineTo(i * 52 + 26, h);
            x.lineTo(i * 52 + 58, 0);
            x.lineTo(i * 52 + 32, 0);
            x.fill();
          }
        }),
        fab = new T.MeshStandardMaterial({ map: tex(st, [1.6, 1]), roughness: 0.85 }),
        pole = new T.MeshStandardMaterial({ color: '#2a2e33', roughness: 0.5 });
      this.gateM = [];
      for (const g of DS.GATES) {
        const G0 = new T.Group(),
          th = 0.26,
          w = g.w + 2 * th,
          y0 = g.y - g.h / 2,
          c = Math.cos(-g.yaw),
          s = Math.sin(-g.yaw);
        const mat = fab.clone();
        mat.emissive = new T.Color('#ff6a2a');
        mat.emissiveIntensity = 0;
        this.gateM.push(mat);
        const add = (lx, y, bw, bh) => {
          const bg = new T.BoxGeometry(bw, bh, 0.13),
            uv = bg.attributes.uv;
          if (bh > bw)
            for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getY(i) * bh) / w, uv.getX(i));
          const b = new T.Mesh(bg, mat);
          b.position.set(lx, y, 0);
          b.castShadow = true;
          G0.add(b);
          this.boxes.push(DS.box(g.x + lx * c, y, g.z - lx * s, bw, bh, 0.13, -g.yaw, 'ゲート'));
          this.boxes[this.boxes.length - 1].soft = 2.2; /* 布と発泡材のゲート */
        };
        add(0, g.y + g.h / 2 + th / 2, w, th);
        add(-g.w / 2 - th / 2, g.y, th, g.h);
        add(g.w / 2 + th / 2, g.y, th, g.h);
        if (y0 > 0.45) {
          add(0, y0 - th / 2, w, th);
          for (const k of [-1, 1]) {
            const p = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, y0, 8), pole);
            p.position.set(k * (g.w / 2 + th / 2), y0 / 2, 0);
            p.castShadow = true;
            G0.add(p);
          }
        }
        const n = canvas(128, 128, (x) => {
            x.fillStyle = '#16243f';
            x.beginPath();
            x.arc(64, 64, 62, 0, 7);
            x.fill();
            x.fillStyle = '#fff';
            x.font = 'bold 84px "BIZ UDPGothic",sans-serif';
            x.textAlign = 'center';
            x.textBaseline = 'middle';
            x.fillText(g.n, 64, 70);
          }),
          d = new T.Mesh(
            new T.CircleGeometry(0.36, 28),
            new T.MeshStandardMaterial({ map: tex(n), roughness: 0.7, side: T.DoubleSide }),
          );
        d.position.set(0, g.y + g.h / 2 + 0.62, 0.02);
        G0.add(d);
        G0.position.set(g.x, 0, g.z);
        G0.rotation.y = -g.yaw;
        S.add(G0);
      }
    }
    windsock() {
      const g = new T.Group(),
        m = new T.MeshStandardMaterial({ color: '#d8dadb', roughness: 0.4, metalness: 0.5 }),
        p = new T.Mesh(new T.CylinderGeometry(0.035, 0.05, 5, 12), m);
      p.position.y = 2.5;
      p.castShadow = true;
      g.add(p);
      const a = (this.sockA = new T.Group());
      a.position.y = 4.9;
      g.add(a);
      const or = new T.MeshStandardMaterial({
          color: '#ea4a1c',
          roughness: 0.8,
          side: T.DoubleSide,
        }),
        wh = new T.MeshStandardMaterial({ color: '#f5f4ee', roughness: 0.8, side: T.DoubleSide });
      this.sock = [];
      let par = a,
        r = 0.24;
      const ring = new T.Mesh(new T.TorusGeometry(0.24, 0.012, 8, 24), m);
      a.add(ring);
      for (let i = 0; i < 6; i++) {
        const s = new T.Group();
        s.position.z = i ? -0.34 : 0;
        const r2 = r - 0.022,
          c = new T.CylinderGeometry(r2, r, 0.34, 20, 1, true);
        c.rotateX(-PI / 2);
        c.translate(0, 0, -0.17);
        const k = new T.Mesh(c, i % 2 ? wh : or);
        k.castShadow = true;
        s.add(k);
        par.add(s);
        par = s;
        r = r2;
        this.sock.push(s);
      }
      g.position.set(11.6, 0, -11.2);
      this.cyls.push({ x: 11.6, z: -11.2, r: 0.06, y0: 0, y1: 5, name: '吹き流しの柱' });
      this.scene.add(g);
    }
    guides() {
      const S = this.scene,
        G = (this.g = {});
      const mk = (c, o) =>
        new T.MeshBasicMaterial({
          color: c,
          transparent: true,
          opacity: o,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        });
      G.ring = new T.Mesh(new T.TorusGeometry(0.5, 0.018, 8, 48), mk('#ff5a1f', 0.95));
      G.ring.rotation.x = PI / 2;
      G.post = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 1, 6), mk('#ff5a1f', 0.55));
      G.base = new T.Mesh(new T.RingGeometry(0.42, 0.5, 40), mk('#ff5a1f', 0.6));
      G.base.rotation.x = -PI / 2;
      G.drop = new T.Mesh(new T.CylinderGeometry(0.0035, 0.0035, 1, 6), mk('#ffffff', 0.6));
      G.spot = new T.Mesh(new T.RingGeometry(0.16, 0.2, 32), mk('#ffffff', 0.9));
      G.spot.rotation.x = -PI / 2;
      const tg = new T.BufferGeometry();
      tg.setAttribute('position', new T.BufferAttribute(new Float32Array(900 * 3), 3));
      tg.setDrawRange(0, 0);
      G.trail = new T.Line(
        tg,
        new T.LineBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0.55,
          fog: false,
          toneMapped: false,
        }),
      );
      G.trail.frustumCulled = false;
      for (const k of ['ring', 'post', 'base', 'drop', 'spot', 'trail']) {
        G[k].visible = false;
        G[k].renderOrder = 5;
        S.add(G[k]);
      }
    }
    tick(t, dt, wind, dir, gust) {
      // 風に合わせて草木・吹き流し・川を動かす
      this.time.value = t;
      const wx = Math.sin(dir) * wind + (gust ? gust[0] : 0),
        wz = -Math.cos(dir) * wind + (gust ? gust[2] : 0),
        w = Math.hypot(wx, wz),
        k = 0.1 + Math.min(w, 12) * 0.11;
      this.gustU.value.set((wx / (w || 1)) * k, (wz / (w || 1)) * k);
      this.sw = (this.sw ?? 0) + (w - (this.sw ?? 0)) * Math.min(1, dt * 1.6);
      const yaw = Math.atan2(-wx, -wz);
      if (w > 0.3)
        this.sockA.rotation.y += DS.wrap(yaw - this.sockA.rotation.y) * Math.min(1, dt * 1.5);
      const lift = clamp(this.sw / 7.5, 0, 1);
      this.sock.forEach((s, i) => {
        s.rotation.x =
          -(1 - lift) * [0.42, 0.38, 0.3, 0.2, 0.1, 0.05][i] +
          Math.sin(t * (4 + this.sw) + i * 1.1) * 0.035 * Math.min(1, this.sw / 3);
        s.rotation.y = Math.sin(t * (3 + this.sw * 0.7) + i) * 0.05 * Math.min(1, this.sw / 3);
      });
    }
  }
  const merge = (gs) => {
    let n = 0,
      m = 0;
    for (const g of gs) {
      n += g.attributes.position.count;
      m += g.index.count;
    }
    const p = new Float32Array(n * 3),
      q = new Float32Array(n * 3),
      u = new Float32Array(n * 2),
      ix = new Uint32Array(m);
    let a = 0,
      b = 0;
    for (const g of gs) {
      p.set(g.attributes.position.array, a * 3);
      q.set(g.attributes.normal.array, a * 3);
      if (g.attributes.uv) u.set(g.attributes.uv.array, a * 2);
      for (let i = 0; i < g.index.count; i++) ix[b + i] = g.index.array[i] + a;
      a += g.attributes.position.count;
      b += g.index.count;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    g.setAttribute('normal', new T.BufferAttribute(q, 3));
    g.setAttribute('uv', new T.BufferAttribute(u, 2));
    g.setIndex(new T.BufferAttribute(ix, 1));
    return g;
  };
  DS.World = World;
  DS.gfx = { canvas, tex, merge };
})();
