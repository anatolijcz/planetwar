// Touch buttons (phone / tablet, or ?touch in the URL): arrows bottom right, wide Space bottom left.
// Each button fakes the real key down / up, so all game input (network too) works as with a keyboard.
const Pad = {
  on: matchMedia('(pointer: coarse)').matches || /[?&]touch/.test(location.search),
  init() {
    if (!this.on) return;
    const css = document.createElement('style');
    css.textContent = `.tb { position: absolute; z-index: 4; display: none; touch-action: none; user-select: none; -webkit-user-select: none;
  background: rgba(255,255,255,0.12); border: 2px solid rgba(255,255,255,0.35); border-radius: 14px; color: rgba(255,255,255,0.8);
  font: bold 6vmin monospace; padding: 0; margin: 0; }
.tb.down { background: rgba(255,255,255,0.35); }
.tb.ar { width: 15vmin; height: 15vmin; }
#menu.tall #opts { min-width: 340px; } #menu.tall #opts > div.r { margin: 10px 0; grid-template-columns: 1fr; gap: 4px; } #menu.tall .r > span { text-align: left; } #menu.tall .seg > button { padding: 16px 6px; } #menu.tall h1 { margin-bottom: 30px; } #menu.tall #go { padding: 16px 60px; margin-top: 30px; }
.tb.sm { height: 10vmin; font-size: 3.5vmin; }
#tbSp { left: 3vmin; bottom: 3vmin; width: 32vmin; height: 15vmin; font-size: 5vmin; }`;
    document.head.appendChild(css);
    // [id, label, key, code, right, bottom] in vmin; Up Down on top, Left Right under them
    const B = [['tbU', '\u25B2', 'ArrowUp', 'ArrowUp', 20, 20], ['tbD', '\u25BC', 'ArrowDown', 'ArrowDown', 3, 20],
      ['tbL', '\u25C0', 'ArrowLeft', 'ArrowLeft', 20, 3], ['tbR', '\u25B6', 'ArrowRight', 'ArrowRight', 3, 3], ['tbSp', 'SPACE', ' ', 'Space'],
      ['tbF', 'VIEW', 'f', 'KeyF', 3, 37, 1], ['tbE', 'EXIT', 'Escape', 'Escape', 20, 37, 1], ['tbP', 'PAUSE', 'p', 'KeyP', 3, 50, 1]]; // VIEW = F (universe / planet / car), EXIT = Esc (twice = menu), PAUSE = P
    this.btns = B.map(([id, t, key, code, r, b, sm]) => {
      const e = document.createElement('button');
      e.id = id; e.className = 'tb' + (r !== undefined ? ' ar' : '') + (sm ? ' sm' : ''); e.textContent = t;
      if (r !== undefined) { e.style.right = r + 'vmin'; e.style.bottom = b + 'vmin'; }
      let held = false;
      const down = ev => { ev.preventDefault(); if (held) return; held = true; e.classList.add('down'); dispatchEvent(new KeyboardEvent('keydown', { key, code })); try { e.setPointerCapture(ev.pointerId); } catch (x) {} };
      const up = ev => { ev.preventDefault(); if (!held) return; held = false; e.classList.remove('down'); dispatchEvent(new KeyboardEvent('keyup', { key, code })); };
      e.addEventListener('pointerdown', down);
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(n, up);
      e.addEventListener('contextmenu', ev => ev.preventDefault()); // long press: no menu
      document.body.appendChild(e);
      return e;
    });
    this.gestures();
    setInterval(() => { // show only in a running game
      const show = G.state !== 'menu' && G.state !== 'over' && !Help.open ? 'block' : 'none';
      for (const e of this.btns) if (e.style.display !== show) e.style.display = show;
      const t = show === 'block' && G.cur && Render.bar ? Render.bar.y1 + 8 + 'px' : ''; // sound + help buttons: under the weapon bar
      this.fitMenu();
      const pb = document.getElementById('tbP'), pt = G.paused ? 'PLAY' : 'PAUSE'; if (pb && pb.textContent !== pt) pb.textContent = pt;
      for (const id of ['snd', 'hlp']) { const e = document.getElementById(id); if (e && e.style.top !== t) e.style.top = t; }
    }, 200);
  },
  // menu: scale up to fill ~95 % of the screen. Tries layout widths (narrow = more rows) and keeps the one that grows most
  fitMenu() {
    const m = document.getElementById('menu');
    if (!m || m.style.display === 'none' || !m.offsetWidth) return;
    const sig = innerWidth + 'x' + innerHeight + ':' + m.innerHTML.length;
    if (sig === this.menuSig) return; // same menu, same screen: done
    m.style.maxHeight = 'none'; m.style.overflowY = 'visible';
    m.classList.toggle('tall', innerHeight > innerWidth * 1.3); // phone upright: taller rows fill the height
    const fit = () => Math.min(0.95 * innerWidth / Math.max(m.offsetWidth, m.scrollWidth), 0.95 * innerHeight / m.offsetHeight);
    let best = 0, bw = '';
    for (let w = m.classList.contains('tall') ? 400 : 520; w <= 820; w += 30) { m.style.width = w + 'px'; const k = fit(); if (k > best) { best = k; bw = m.style.width; } }
    m.style.width = bw; this.menuSig = sig;
    m.style.transform = 'translate(-50%, -50%) scale(' + best.toFixed(3) + ')';
  },
  // canvas: 2 fingers = pinch zoom + pan (not the browser's zoom), 1 finger drag = pan, tap = click as before
  gestures() {
    document.body.style.touchAction = 'none'; Render.cv.style.touchAction = 'none';
    const cv = Render.cv, R = Render; let pin = null, one = null;
    const mid = t => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1 });
    cv.addEventListener('touchstart', e => {
      if (e.touches.length >= 2) { e.preventDefault(); pin = mid(e.touches); one = null; R.tw = null; R.zt = 0; }
      else one = { x: e.touches[0].clientX, y: e.touches[0].clientY, pan: false };
    }, { passive: false });
    cv.addEventListener('touchmove', e => {
      e.preventDefault();
      if (pin && e.touches.length >= 2) {
        const m = mid(e.touches), a = R.toWorld(m.x, m.y);
        R.cam.z = Math.min(4, Math.max(0.08, R.cam.z * m.d / pin.d));
        const b = R.toWorld(m.x, m.y); R.cam.x += a.x - b.x; R.cam.y += a.y - b.y; // point under fingers stays
        R.cam.x -= (m.x - pin.x) / R.cam.z; R.cam.y -= (m.y - pin.y) / R.cam.z; // fingers moved = pan
        pin = m; R.follow = false; R.zt = 0;
      } else if (one && e.touches.length === 1) {
        const t = e.touches[0], dx = t.clientX - one.x, dy = t.clientY - one.y;
        if (!one.pan && Math.hypot(dx, dy) < 12) return; // small wobble = still a tap
        one.pan = true; R.cam.x -= dx / R.cam.z; R.cam.y -= dy / R.cam.z; one.x = t.clientX; one.y = t.clientY; R.follow = false; R.tw = null;
      }
    }, { passive: false });
    cv.addEventListener('touchend', e => {
      if (one && one.pan) e.preventDefault(); // a pan is not a click
      if (e.touches.length < 2) pin = null;
      if (!e.touches.length) one = null;
    }, { passive: false });
  },
};
Pad.init();
