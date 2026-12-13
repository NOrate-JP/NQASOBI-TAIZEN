// =========================================================
//  共通3Dテーブル（アソビ大全風：緑のフェルト・やわらかい影・真上寄りの視点）
//  ゲームごとの駒は this.game グループに追加して使う
// =========================================================
import * as THREE from 'three';

export const ease = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOutBack = t => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

export const TABLE_W = 30, TABLE_D = 19;

// フェルトの下地（ノイズ）は1回だけ作って使い回す。白線はその上に描き足す
let feltBase = null;
const FELT_W = 2048, FELT_H = Math.round(2048 * TABLE_D / TABLE_W);
function feltBaseCanvas() {
  if (feltBase) return feltBase;
  const c = document.createElement('canvas'); c.width = FELT_W; c.height = FELT_H;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(FELT_W / 2, FELT_H / 2, 100, FELT_W / 2, FELT_H / 2, FELT_W * 0.65);
  grad.addColorStop(0, '#45a149'); grad.addColorStop(1, '#2c7d36');
  g.fillStyle = grad; g.fillRect(0, 0, FELT_W, FELT_H);
  const img = g.getImageData(0, 0, FELT_W, FELT_H); const d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  return (feltBase = c);
}
function drawFelt(canvas, lines) {
  const g = canvas.getContext('2d');
  g.drawImage(feltBaseCanvas(), 0, 0);
  const sx = FELT_W / TABLE_W, sz = FELT_H / TABLE_D;
  const X = x => (x + TABLE_W / 2) * sx, Z = z => (z + TABLE_D / 2) * sz;
  g.save();
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 6; g.lineCap = 'round';
  g.strokeRect(X(-14.2), Z(-8.7), 28.4 * sx, 17.4 * sz);
  if (lines) lines(g, X, Z, sx);
  g.restore();
}

export class Table3D {
  constructor(container, overlay) {
    this.container = container;
    this.overlay = overlay;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6b4a30);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, 300);
    this.pitch = 58;            // 見下ろし角（度）
    this.lookAt = new THREE.Vector3(0, 0, 0.6);
    this.camDist = 30;
    this.fitPoints = null;
    this.fitMargin = { top: 70, bottom: 90, left: 20, right: 20 };

    this.tweens = [];
    this.tickers = new Set();
    this.anchors = new Set();
    this.pickables = [];
    this.onPick = null;
    this.onHover = null;
    this.hovered = null;
    this.clock = new THREE.Clock();

    this._buildRoom();
    this.game = new THREE.Group();
    this.scene.add(this.game);
    this._bindInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    r.setAnimationLoop(() => this._tick());
  }

  _buildRoom() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xffffff, 0x5a4a3a, 1.15));
    const sun = this.sun = new THREE.DirectionalLight(0xfff4e6, 1.55);
    sun.position.set(-5, 22, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 12, bottom: -12, near: 1, far: 60 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 6;
    s.add(sun);

    // テーブル天板（木）
    const wood = new THREE.MeshStandardMaterial({ color: 0xa8743f, roughness: 0.55 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(TABLE_W + 3, 1, TABLE_D + 3), wood);
    top.position.y = -0.52; top.receiveShadow = true;
    s.add(top);
    // フェルト
    this.feltCanvas = document.createElement('canvas'); this.feltCanvas.width = FELT_W; this.feltCanvas.height = FELT_H;
    drawFelt(this.feltCanvas, null);
    const ft = new THREE.CanvasTexture(this.feltCanvas); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = 8;
    this.feltMat = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.95 });
    const felt = this.felt = new THREE.Mesh(new THREE.PlaneGeometry(TABLE_W, TABLE_D), this.feltMat);
    felt.rotation.x = -Math.PI / 2; felt.position.y = 0.0; felt.receiveShadow = true;
    s.add(felt);
    // 床
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x5a3c26, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -6; s.add(floor);
  }

  // ゲームごとにフェルトの白線を描き直す
  // 同じテクスチャを描き直すだけ（差し替えないので一瞬消えることがない）
  setFeltLines(fn) { drawFelt(this.feltCanvas, fn); this.feltMat.map.needsUpdate = true; }
  // テクスチャを先にGPUへ送っておく（初登場時の白飛び・ちらつき防止）
  warm(textures) { for (const t of textures) { try { this.renderer.initTexture(t); } catch (e) {} } }

  // テーブルに文字のステンシル（"LAST CARD" 風の薄い模様）
  addStencil(text, x, z, w, opts = {}) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
    const g = c.getContext('2d');
    g.font = `900 150px ${opts.font || '"Dela Gothic One", sans-serif'}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.strokeText(text, 512, 132);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillText(text, 512, 132);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: opts.opacity ?? 0.35, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.01, z);
    this.game.add(m);
    return m;
  }

  // ---------------- カメラ ----------------
  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 40 : 30;
    this.camera.updateProjectionMatrix();
    this._applyShift();
    this.fit();
  }
  _camPose(cam, dist, look = this.lookAt, pitch = this.pitch, yaw = 0) {
    const p = THREE.MathUtils.degToRad(pitch);
    cam.position.set(look.x + Math.sin(yaw) * Math.cos(p) * dist, look.y + Math.sin(p) * dist, look.z + Math.cos(yaw) * Math.cos(p) * dist);
    cam.lookAt(look);
    cam.updateMatrixWorld();
  }
  _placeCamera(dist) {
    this.goal = { dist, look: this.lookAt.clone(), pitch: this.pitch, yaw: 0 };
    if (!this.camInit) { this.camInit = true; this._camPose(this.camera, dist); this.curLook = this.lookAt.clone(); }
  }
  // 特定の場所に寄って、ドラッグで回せるようにする（null で解除）
  // shift: {x,y}px … パネルに隠れないよう、描画を画面上でずらす
  setFocus(f) {
    this.focus = f ? { look: f.look.clone(), dist: f.dist || 9, pitch: f.pitch ?? 45, yaw: f.yaw ?? 0, shift: f.shift || null } : null;
    this._applyShift();
  }
  _applyShift() {
    const w = this.renderer.domElement.clientWidth || window.innerWidth, h = this.renderer.domElement.clientHeight || window.innerHeight;
    const sh = this.focus && this.focus.shift ? (typeof this.focus.shift === 'function' ? this.focus.shift() : this.focus.shift) : null;
    if (sh) this.camera.setViewOffset(w, h, -sh.x, -sh.y, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }
  // points が画面（余白を除く）に収まる距離を二分探索
  setFit(points, margin) { this.fitPoints = points; if (margin) this.fitMargin = { ...this.fitMargin, ...margin }; this.fit(); }
  fit() {
    const pts = this.fitPoints;
    if (!pts) { this._placeCamera(this.camDist); return; }
    this.camera.updateProjectionMatrix();
    const w = this.renderer.domElement.clientWidth || window.innerWidth, h = this.renderer.domElement.clientHeight || window.innerHeight;
    const m = this.fitMargin;
    const cam = this.fitCam || (this.fitCam = this.camera.clone());
    cam.copy(this.camera); cam.clearViewOffset(); cam.updateProjectionMatrix();
    const ok = d => {
      this._camPose(cam, d);
      for (const p of pts) {
        const v = p.clone().project(cam);
        const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
        if (x < m.left || x > w - m.right || y < m.top || y > h - m.bottom) return false;
      }
      return true;
    };
    // 中心のずれも合わせて調整：上下の余白差ぶん注視点をずらす
    let lo = 8, hi = 120;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
    this.camDist = hi;
    this._placeCamera(hi);
  }

  // ---------------- 入力・ピック ----------------
  _bindInput() {
    const el = this.renderer.domElement;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    let down = null;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, yaw: this.focus?.yaw, pitch: this.focus?.pitch, drag: false }; });
    el.addEventListener('pointermove', e => {
      this._setPointer(e);
      if (down && e.buttons && this.focus) {
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (Math.hypot(dx, dy) > 8) down.drag = true;
        if (down.drag) {
          this.focus.yaw = down.yaw - dx * 0.008;
          this.focus.pitch = Math.max(12, Math.min(85, down.pitch + dy * 0.3));
          return;
        }
      }
      const h = this._pick();
      this.onHover && this.onHover(h, this.lastHit);
      this.hovered = h;
      el.style.cursor = h ? 'pointer' : (this.focus ? 'grab' : 'default');
    });
    el.addEventListener('pointerup', e => {
      if (down && !down.drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) {
        this._setPointer(e);
        const h = this._pick();
        this.onPick && this.onPick(h, e, this.lastHit);
      }
      down = null;
    });
    el.addEventListener('wheel', e => {
      if (!this.focus) return;
      e.preventDefault();
      this.focus.dist = Math.max(4, Math.min(20, this.focus.dist * (1 + Math.sign(e.deltaY) * 0.1)));
    }, { passive: false });
  }
  _setPointer(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }
  _pick() {
    if (!this.pickables.length) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true).filter(h => h.object.visible && !h.object.userData.noPick);
    this.lastHit = hits[0] || null;
    if (!hits.length) return null;
    let o = hits[0].object;
    while (o && !this.pickables.includes(o)) o = o.parent;
    return o;
  }

  // 3D座標 → 画面座標(px)
  toScreen(v3) {
    const v = v3.clone().project(this.camera);
    const el = this.renderer.domElement;
    return { x: (v.x * 0.5 + 0.5) * el.clientWidth, y: (-v.y * 0.5 + 0.5) * el.clientHeight, behind: v.z > 1 };
  }
  // HTML要素を3D座標に追従させる（getPoint は Vector3 を返す関数）
  anchor(el, getPoint, opts = {}) {
    el.style.visibility = 'hidden'; // 位置が決まるまで出さない（左上に一瞬出るのを防ぐ）
    const a = { el, getPoint, opts };
    this.anchors.add(a);
    return () => this.anchors.delete(a);
  }

  // ---------------- トゥイーン ----------------
  tween(obj, to, dur = 0.5, delay = 0, onDone, easing = ease) {
    const tw = { obj, to, from: null, dur, t: -delay, onDone, easing };
    this.tweens.push(tw);
    return tw;
  }
  killTweens(obj) { this.tweens = this.tweens.filter(t => t.obj !== obj); }
  wait(sec) { return new Promise(r => setTimeout(r, sec * 1000)); }

  _tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const time = this.clock.elapsedTime;
    for (const tw of this.tweens) {
      tw.t += dt;
      if (tw.t < 0) continue;
      if (!tw.from) { tw.from = {}; for (const k in tw.to) tw.from[k] = tw.obj[k]; }
      const p = Math.max(0, Math.min(1, tw.t / tw.dur));
      const e = tw.easing(p);
      for (const k in tw.to) tw.obj[k] = tw.from[k] + (tw.to[k] - tw.from[k]) * e;
      if (p >= 1) { tw.done = true; tw.onDone && tw.onDone(); }
    }
    this.tweens = this.tweens.filter(t => !t.done);
    for (const f of this.tickers) f(dt, time);

    // カメラをなめらかに目標へ
    const G = this.focus || this.goal;
    if (G) {
      const tmp = this.tmpCam || (this.tmpCam = new THREE.PerspectiveCamera());
      this._camPose(tmp, G.dist, G.look, G.pitch, G.yaw);
      const k = 1 - Math.exp(-dt * 7);
      this.camera.position.lerp(tmp.position, k);
      this.curLook = this.curLook || G.look.clone();
      this.curLook.lerp(G.look, k);
      this.camera.lookAt(this.curLook);
      this.camera.updateMatrixWorld();
    }

    this.renderer.render(this.scene, this.camera);

    const el = this.renderer.domElement, W = el.clientWidth, H = el.clientHeight;
    for (const a of this.anchors) {
      const pt = a.getPoint();
      if (!pt) { a.el.style.display = 'none'; continue; }
      const s = this.toScreen(pt);
      const pad = a.opts.clamp ?? 40;
      const x = Math.max(pad, Math.min(W - pad, s.x)), y = Math.max(pad, Math.min(H - pad, s.y));
      a.el.style.display = '';
      a.el.style.transform = `translate(${x}px, ${y}px)`;
      if (a.el.style.visibility) a.el.style.visibility = '';
    }
  }

  // ゲームの駒を全部片付け
  clear() {
    for (const c of [...this.game.children]) { this.game.remove(c); }
    this.tweens = []; this.tickers.clear();
    for (const a of this.anchors) a.el.remove();
    this.anchors.clear();
    this.pickables = []; this.onPick = null; this.onHover = null; this.hovered = null;
  }
}
