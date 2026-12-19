// Chat (network games): T or ; opens a line, Enter sends, Esc (or ; with nothing typed) closes. Bottom left.
// Closed: only fresh lines (10 s, at most the last 10), fading out; nothing = no box. Open: whole history, scroll.
// PC -> host {t:'chat', s}; host adds the sender's name + team color -> everyone {t:'say', n, c, s}. n = '' = game line (left / back)
const Chat = {
  log: [], open: false, MAX: 100, LIFE: 10, SHOW: 10, // LIFE s on screen, SHOW newest lines when closed
  init() {
    const st = document.createElement('style');
    st.textContent = `#chat { position: absolute; left: 12px; bottom: 34px; z-index: 6; width: min(460px, 60vw); font-size: 14px; color: #dde; pointer-events: none; }
      #chat.open { pointer-events: auto; }
      #chatL { max-height: 40vh; overflow-y: auto; }
      #chat.open #chatL { background: rgba(10, 14, 30, 0.85); border: 1px solid #446; padding: 4px 8px; }
      #chatL div { padding: 1px 0; text-shadow: 0 0 3px #000, 0 0 3px #000; overflow-wrap: anywhere; }
      #chatL i { color: #889; }
      #chatI { display: none; width: 100%; box-sizing: border-box; margin-top: 4px; font: inherit; background: #112; color: #fd8; border: 1px solid #fd8; padding: 5px 8px; }
      #chat.open #chatI { display: block; }`;
    document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'chat';
    this.list = document.createElement('div'); this.list.id = 'chatL';
    this.inp = document.createElement('input'); this.inp.id = 'chatI'; this.inp.maxLength = 120; this.inp.placeholder = 'Enter = send, Esc = close';
    this.el.append(this.list, this.inp); document.body.appendChild(this.el);
    this.inp.onkeydown = e => { // typing is not game keys
      e.stopPropagation();
      if (e.key === 'Enter') { const s = this.inp.value.trim(); if (s) this.send(s); this.close(); }
      else if (e.key === 'Escape' || (e.key === ';' && !this.inp.value)) { e.preventDefault(); this.close(); } // ; on empty line = toggle off
    };
    this.inp.onblur = () => this.close();
    setInterval(() => { if (!this.open) this.draw(); }, 200); // fade
    this.draw();
  },
  add(n, c, s) {
    this.log.push({ n, c, s: String(s).slice(0, 120), t: performance.now() });
    if (this.log.length > this.MAX) this.log.shift();
    this.draw();
  },
  send(s) { if (Net.role === 'host') Net.say(Net.id, s); else Net.send({ t: 'chat', s }); },
  show() {
    if (this.open) return;
    for (const k in keys) keys[k] = false; // keys held now must not stay down
    this.open = true; this.el.classList.add('open'); this.inp.value = ''; this.draw(); this.inp.focus();
  },
  close() { if (!this.open) return; this.open = false; this.el.classList.remove('open'); this.inp.blur(); this.draw(); },
  draw() {
    const now = performance.now(), L = this.open ? this.log : this.log.slice(-this.SHOW).filter(m => now - m.t < this.LIFE * 1000);
    this.el.style.display = this.open || L.length ? 'block' : 'none';
    this.list.textContent = ''; // user text only as text, never as html
    for (const m of L) {
      const d = document.createElement('div');
      if (m.n) { const b = document.createElement('b'); b.style.color = m.c || '#fd8'; b.textContent = m.n + ': '; d.append(b, m.s); }
      else { const i = document.createElement('i'); i.textContent = m.s; d.append(i); }
      if (!this.open) d.style.opacity = Math.min(1, (this.LIFE * 1000 - (now - m.t)) / 1500); // last 1.5 s fade
      this.list.appendChild(d);
    }
    this.list.scrollTop = this.list.scrollHeight; // newest at bottom
  },
};
