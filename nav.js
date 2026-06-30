/* =====================================================================
   DASHBOARD CHIP — an integrated frosted launcher (label + globe) parked
   top-right. Click toggles the radial nav disk, which blooms from the
   right edge. The chip stays visible (and shows an active state) while
   open. Esc / veil / item click closes it.
   The "Dashboard" label scrambles its letters on hover / focus.
   ===================================================================== */
(() => {
  const orb   = document.getElementById('navOrb');     /* the chip button */
  const wrap  = document.getElementById('navDisk');
  const label = document.getElementById('dashLabel');
  if (!orb || !wrap) return;
  const disk    = wrap.querySelector('.nav-disk');
  const links   = [...wrap.querySelectorAll('.nav-ring a')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const A0 = 242, A1 = 118;            /* arc: top -> bottom (180 = left) */

  function layout() {
    const R = Math.min(450, innerHeight * 0.46, innerWidth * 0.62);
    disk.style.width = disk.style.height = (R * 2) + 'px';
    disk.style.setProperty('--R', R + 'px');
    const r = R - Math.max(74, R * 0.21);
    links.forEach((a, i) => {
      const deg = A0 + (A1 - A0) * (links.length === 1 ? .5 : i / (links.length - 1));
      const rad = deg * Math.PI / 180;
      a.style.left = (R + Math.cos(rad) * r) + 'px';
      a.style.top  = (R + Math.sin(rad) * r) + 'px';
    });
  }

  let open = false;
  function setOpen(v) {
    open = v;
    orb.setAttribute('aria-expanded', String(v));
    if (v) {
      layout();
      wrap.hidden = false;
      requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
      document.body.classList.add('nav-open');
      (links[0] || disk).focus({ preventScroll: true });
    } else {
      wrap.classList.remove('open');
      document.body.classList.remove('nav-open');
      const done = () => { wrap.hidden = true; };
      reduced ? done() : setTimeout(done, 480);
      orb.focus({ preventScroll: true });
    }
  }

  orb.addEventListener('click', () => setOpen(!open));
  wrap.addEventListener('click', e => { if (e.target.closest('[data-close]')) setOpen(false); });
  links.forEach(a => a.addEventListener('click', () => setOpen(false)));
  addEventListener('keydown', e => { if (e.key === 'Escape' && open) setOpen(false); });
  addEventListener('resize', () => { if (open) layout(); });

  /* ---- "Dashboard" glitch / scramble on hover & focus ---- */
  if (label) {
    const TARGET = label.textContent.trim();
    const CHARS  = '!<>-_\\/[]{}=+*^?#@%&90';
    const DUR    = 520;                 /* total scramble time, ms */
    let raf = null, timer = null;
    function finish() {
      cancelAnimationFrame(raf); clearTimeout(timer);
      label.textContent = TARGET;       /* always lands on "Dashboard" */
    }
    function scramble() {
      if (reduced) return;
      cancelAnimationFrame(raf); clearTimeout(timer);
      const start = performance.now();
      const seeds = [...TARGET].map(ch => ({
        ch,
        s: Math.random() * 0.30,                 /* fraction when it starts scrambling */
        e: 0.45 + Math.random() * 0.55           /* fraction when it settles (<=1) */
      }));
      const tick = (now) => {
        const t = (now - start) / DUR;
        let html = '', settled = 0;
        for (const q of seeds) {
          if (t >= q.e) { settled++; html += q.ch; }
          else if (t >= q.s) { html += '<span class="g">' + CHARS[Math.floor(Math.random() * CHARS.length)] + '</span>'; }
          else html += (q.ch === ' ' ? '&nbsp;' : q.ch);
        }
        label.innerHTML = html;
        if (settled < seeds.length) raf = requestAnimationFrame(tick);
        else label.textContent = TARGET;
      };
      raf = requestAnimationFrame(tick);
      timer = setTimeout(finish, DUR + 160);     /* guarantee settle even if rAF is throttled */
    }
    /* hover anywhere on the chip triggers the scramble */
    orb.addEventListener('mouseenter', scramble);
    orb.addEventListener('focus', scramble);
  }
})();
