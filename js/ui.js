(function fusionDash(){
    const card=document.getElementById('fusionDash'); if(!card) return;
    const sec=document.querySelector('[data-sec="4"]');
    const nums=[].map.call(card.querySelectorAll('[data-v]'), el=>({el:el, v:parseFloat(el.dataset.v), d:+el.dataset.d}));
    const lines=[].map.call(card.querySelectorAll('.fd-line'), p=>{ const L=p.getTotalLength()||100; p.style.strokeDasharray=L; p.style.strokeDashoffset=L; return {p:p, L:L}; });
    const bars=[].map.call(card.querySelectorAll('.fd-bar'), el=>({el:el, h:+el.dataset.h}));
    const MAXH=60; let disp=0;
    const ease=x=>x*x*(3-2*x);
    // register tick on the shared raf host
    window.__uiTicks=window.__uiTicks||[];
    window.__uiTicks.push(function(){
      const target = window.__fusionReady ? 1 : 0;
      disp += (target-disp)*0.06;
      const e=ease(disp);
      card.classList.toggle('in', disp>0.02);
      for(let i=0;i<nums.length;i++) nums[i].el.textContent=(nums[i].v*e).toFixed(nums[i].d);
      for(let i=0;i<lines.length;i++) lines[i].p.style.strokeDashoffset=lines[i].L*(1-e);
      for(let i=0;i<bars.length;i++){ let lc=(e - i*0.03)/0.6; lc=lc<0?0:lc>1?1:lc; bars[i].el.style.height=(bars[i].h/MAXH*100*ease(lc)).toFixed(1)+'%'; }
    });
  })();

document.querySelectorAll('.door[data-go]').forEach(function(d){ d.addEventListener('click', function(e){ e.preventDefault();
    var t=document.querySelector('[data-sec="'+d.dataset.go+'"]'); if(t) t.scrollIntoView({behavior:'smooth', block:'center'}); }); });

(function fusionFunnel(){
    const wrap=document.getElementById('fusionFunnel'); if(!wrap) return;
    const tc=document.getElementById('ffTc'), row=document.getElementById('ffRow');
    const SVGNS='http://www.w3.org/2000/svg';
    const ICONS={
      gmap:'<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 2C7 2 3.5 5.5 3.5 10c0 5 8.5 12 8.5 12s8.5-7 8.5-12C20.5 5.5 17 2 12 2z" fill="#34A853"/><polygon points="12,9.8 4,5 12,2 20,5" fill="#4285F4"/><polygon points="12,9.8 4,5 3.6,11" fill="#EA4335"/><polygon points="12,9.8 3.6,11 8,18" fill="#FBBC04"/><circle cx="12" cy="9.8" r="3.1" fill="#fff"/></svg>',
      iot:'<svg viewBox="0 0 24 24" fill="none" stroke="#0f7a3d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.5"/><path d="M7.5 7.5a6 6 0 0 0 0 9M16.5 7.5a6 6 0 0 1 0 9M4.7 4.7a10 10 0 0 0 0 14.6M19.3 4.7a10 10 0 0 1 0 14.6"/></svg>',
      cam:'<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><g fill="#10201a"><path d="M2.5 8 L16.5 4.5 L17.4 8 L3.4 11.5 Z"/><path d="M16.8 5.6 L20.6 4.6 L21.1 6.4 L17.6 7.4 Z"/><rect x="8.6" y="10.6" width="1.5" height="2.6"/><path d="M5.5 15.4 h7 v1.5 H9.6 V20 H8.1 v-3.1 H5.5 Z"/></g></svg>',
      tl:'<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><rect x="11" y="19" width="2" height="3" fill="#1c1c1c"/><rect x="7.5" y="2.5" width="9" height="17" rx="3.2" fill="#1c1c1c"/><circle cx="12" cy="6.6" r="2" fill="#EA4335"/><circle cx="12" cy="11" r="2" fill="#FBBC04"/><circle cx="12" cy="15.4" r="2" fill="#34A853"/></svg>'
    };
    const SRC=[
      {k:'gmap', l:'Google Maps',    c:'#2563EB'},
      {k:'iot',  l:'IoT Sensors',    c:'#0f7a3d'},
      {k:'cam',  l:'Cameras',        c:'#384a40'},
      {k:'tl',   l:'Traffic Lights', c:'#e08600'}
    ];
    // static legend (no animation role)
    SRC.forEach(s=>{ const d=document.createElement('div'); d.className='ff-src';
      d.innerHTML='<span class="ff-ic">'+ICONS[s.k]+'</span><div class="ff-l">'+s.l+'</div>'; row.appendChild(d); });

    // ---- on-map points emit orbs straight to the tc logo (no lines) ----
    const intake=document.getElementById('ffIntake');
    const gMk=document.createElementNS(SVGNS,'g'); intake.appendChild(gMk);   // map point markers
    const gID=document.createElementNS(SVGNS,'g'); intake.appendChild(gID);   // orbs -> tc
    const ANCH=[ {x:0.13,y:0.88,k:'iot'}, {x:0.20,y:0.78,k:'cam'},
                 {x:0.28,y:0.90,k:'tl'},  {x:0.35,y:0.80,k:'gmap'},{x:0.42,y:0.86,k:'iot'},
                 {x:0.19,y:0.62,k:'cam'}, {x:0.39,y:0.70,k:'tl'} ];
    const COL={gmap:'#2563EB',iot:'#0f7a3d',cam:'#384a40',tl:'#e08600'};
    const mks=[];
    ANCH.forEach((a,i)=>{ a.c=COL[a.k];
      const mk=document.createElementNS(SVGNS,'svg'); mk.setAttribute('width','30'); mk.setAttribute('height','30'); mk.setAttribute('viewBox','0 0 30 30');
      mk.innerHTML='<rect x="2" y="2" width="26" height="26" rx="9" fill="#fff" stroke="'+a.c+'" stroke-width="1.6"/>'
        +'<g transform="translate(4,4)">'+ICONS[a.k].replace('<svg ','<svg width="22" height="22" ')+'</g>';
      mk.style.cssText='filter:none'; gMk.appendChild(mk);
      mks.push({a, mk, sx:0, sy:0, world:null, bow:(i-(ANCH.length-1)/2)*26}); });
    function rebuildMarks(){ const P=window.__ffProject;
      mks.forEach(m=>{ let ax, ay;
        if(m.world && P){ const s=P(m.world.x,m.world.y,m.world.z); ax=s.x; ay=s.y; }
        else { ax=m.a.x*innerWidth; ay=m.a.y*innerHeight; }
        m.sx=ax; m.sy=ay; m.mk.setAttribute('x',(ax-15).toFixed(1)); m.mk.setAttribute('y',(ay-15).toFixed(1)); }); }

    const dots=[]; const MAX=144;
    const ORBCOL={gmap:'#2563EB', iot:'#16a34a', cam:'#dc2626', tl:'#eab308'};   // per-source primaries
    function recolor(d){ const k=mks[d.mi]?mks[d.mi].a.k:'gmap'; d.el.setAttribute('fill', d.useful?ORBCOL[k]:'#9aa39d'); d.el.setAttribute('r', d.useful?3:2.2); }
    function dspawn(){ const c=document.createElementNS(SVGNS,'circle'); gID.appendChild(c);
      const d={el:c, mi:(Math.random()*mks.length)|0, t:Math.random(), sp:0.07+Math.random()*0.06, useful:Math.random()<0.72,
               ph:Math.random()*6.28, freq:(2.4+Math.random()*1.6)*6.2832, amp:14+Math.random()*16}; recolor(d); dots.push(d); }
    for(let i=0;i<MAX;i++) dspawn();

    window.addEventListener('resize', rebuildMarks); rebuildMarks();

    const smooth=x=>x*x*(3-2*x);
    const sec5El=document.querySelector('[data-sec="5"]');
    let last=performance.now(), pulseCD=0, rev=0;
    window.__uiTicks=window.__uiTicks||[];
    window.__uiTicks.push(function _ffTick(now){
      const on = (window.__curSec===4);
      let exit=0; if(sec5El){ const r5=sec5El.getBoundingClientRect(); exit=(innerHeight*0.92 - r5.top)/(innerHeight*0.32); exit=exit<0?0:exit>1?1:exit; }
      const showK = on ? (1-exit) : 0;
      wrap.classList.toggle('in', !!on);
      wrap.style.opacity=showK.toFixed(2);
      tc.style.opacity=showK.toFixed(2);
      intake.style.opacity=showK.toFixed(2);
      if(window.__webObjs){ const hideWeb=(window.__curSec===4); for(const o of window.__webObjs) o.visible=!hideWeb; }
      const dt=Math.min(0.05,(now-last)/1000); last=now;
      if(!on){ rev=0; tc.style.transform='translateX(-50%) translateY(-16px) scale(0.6)'; return; }
      rebuildMarks();
      rev += (1-rev)*Math.min(1,dt*4.0); const pe=smooth(rev);
      tc.style.transform='translateX(-50%) translateY('+((1-pe)*-16).toFixed(1)+'px) scale('+(0.6+0.4*pe).toFixed(3)+')';
      if(window.__ffUnproject && rev<0.92){ for(const m of mks){ m.world=window.__ffUnproject(m.a.x*innerWidth, m.a.y*innerHeight); } }
      for(const m of mks) m.mk.style.opacity=pe.toFixed(2);
      pulseCD-=dt;
      const tcr=tc.getBoundingClientRect(); const TCX=tcr.left+tcr.width/2, TCY=tcr.top+tcr.height/2;
      for(const d of dots){ d.t+=d.sp*dt;
        const m=mks[d.mi]; const drop = !d.useful && d.t>0.62; const tt=d.t>1?1:d.t;
        const sx=m.sx, sy=m.sy, dx=TCX-sx, dy=TCY-sy, len=Math.hypot(dx,dy)||1, px=-dy/len, py=dx/len;
        const env=Math.sin(Math.PI*tt);
        const w=Math.sin(tt*d.freq + d.ph)*d.amp*env;
        let ex=sx+dx*tt + px*w, ey=sy+dy*tt + py*w;
        let op=pe, ny=ey;
        if(drop){ op=pe*Math.max(0,1-(d.t-0.62)/0.3); ny=ey+(d.t-0.62)*22; }
        if(ny < TCY-22 || ex < 0 || ex > innerWidth) op=0;
        d.el.setAttribute('cx',ex.toFixed(1)); d.el.setAttribute('cy',ny.toFixed(1)); d.el.setAttribute('opacity',op.toFixed(2));
        if(d.useful && d.t>=1){ d.t=0; d.mi=(Math.random()*mks.length)|0; d.useful=Math.random()<0.72; d.ph=Math.random()*6.28; d.amp=14+Math.random()*16; recolor(d);
          if(pulseCD<=0){ tc.classList.remove('pulse'); void tc.offsetWidth; tc.classList.add('pulse'); pulseCD=1.8; } }
        else if(drop && op<=0.01){ d.t=0; d.mi=(Math.random()*mks.length)|0; d.useful=Math.random()<0.72; d.ph=Math.random()*6.28; d.amp=14+Math.random()*16; recolor(d); }
      }
    });
  })();

(function proofMaps(){
    function init(){
      if(typeof L==='undefined'){ return; }
      document.querySelectorAll('#proofMaps .pm-map').forEach(function(el){
        if(el._done) return; el._done=true;
        const lat=parseFloat(el.dataset.lat), lng=parseFloat(el.dataset.lng), z=parseInt(el.dataset.z,10)||12;
        const map=L.map(el,{ zoomControl:false, attributionControl:true, dragging:false, scrollWheelZoom:false,
          doubleClickZoom:false, boxZoom:false, keyboard:false, touchZoom:false, tap:false }).setView([lat,lng],z);
        L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',{
          subdomains:'abcd', maxZoom:19, attribution:'&copy; OSM &copy; CARTO' }).addTo(map);
        L.circleMarker([lat,lng],{ radius:7, color:'#2E8F5F', weight:2, fillColor:'#2E8F5F', fillOpacity:.85 }).addTo(map);
        setTimeout(function(){ map.invalidateSize(); }, 60);
      });
    }
    const sec=document.querySelector('[data-sec="7"]');
    if('IntersectionObserver' in window && sec){
      const io=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ init(); io.disconnect(); } }); }, {rootMargin:'600px'});
      io.observe(sec);
    } else { window.addEventListener('load', init); }

    // ── float fade: driven by shared rAF loop, skips work when section is far away ──
    const grid=document.getElementById('proofMaps');
    const mqDesk=window.matchMedia('(min-width:981px)');
    window.__uiTicks=window.__uiTicks||[];
    window.__uiTicks.push(function(){
      if(!grid||!sec) return;
      if(mqDesk.matches){
        // force hide when we've scrolled past sec 7 to the close page (or any later section)
        var cs=window.__curSec; if(cs!=null && cs!==7){ grid.style.opacity='0'; return; }
        const r=sec.getBoundingClientRect(), vh=innerHeight||1;
        // skip expensive calc when section is far from viewport
        if(r.top > vh*2 || r.bottom < -vh){ grid.style.opacity='0'; return; }
        const center=r.top+r.height/2, d=Math.abs(center-vh/2);
        const plateau=r.height*0.35, band=vh*0.45;
        let op=1-(d-plateau)/band; op=op<0?0:op>1?1:op;
        grid.style.opacity=op.toFixed(3);
      } else if(grid.style.opacity!==''){
        grid.style.opacity='';
      }
    });
  })();

(function(){var b=document.getElementById('dashLaunch'),m=document.getElementById('dashMenu');if(b&&m){
b.addEventListener('click',function(e){e.stopPropagation();var o=m.classList.toggle('open');b.setAttribute('aria-expanded',o);});
document.addEventListener('click',function(e){if(!m.contains(e.target)&&e.target!==b){m.classList.remove('open');b.setAttribute('aria-expanded','false');}});
document.addEventListener('keydown',function(e){if(e.key==='Escape'){m.classList.remove('open');b.setAttribute('aria-expanded','false');}});}})();

(function(){
  var card=document.getElementById('dash-card'); if(!card) return;
  var done=false;
  function run(){
    if(done) return; done=true;
    card.querySelectorAll('[data-to]').forEach(function(el){
      var to=parseFloat(el.dataset.to), dec=parseInt(el.dataset.dec||'0',10), dur=1150, t0=performance.now();
      (function step(t){
        var k=Math.min(1,(t-t0)/dur), e=1-Math.pow(1-k,3);
        el.firstChild.nodeValue=(to*e).toFixed(dec);
        if(k<1) requestAnimationFrame(step); else el.firstChild.nodeValue=to.toFixed(dec);
      })(t0);
    });
    card.querySelectorAll('.dbar').forEach(function(b){ requestAnimationFrame(function(){ b.style.height=b.dataset.h+'%'; }); });
    card.querySelectorAll('.al-bar i').forEach(function(b){ requestAnimationFrame(function(){ b.style.width=b.dataset.w+'%'; }); });
  }
  new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting) run(); }); },{threshold:0.35}).observe(card);
})();

/* Stacking-card recede (safest version): as the next section's text rises into
   view, the current section's .copy panel scales back, lifts and dims — the RMI
   stacking feel — WITHOUT touching the fixed 3D scene, the scroll length, or the
   FX/interactive layers (only .copy is transformed). Desktop + motion-ok only,
   and it hands control back to the entrance transition whenever it isn't active. */
(function(){
  var mqW = window.matchMedia('(min-width:900px)');
  var mqR = window.matchMedia('(prefers-reduced-motion: reduce)');
  var secs = [].slice.call(document.querySelectorAll('.story .sec'));
  if(secs.length < 2) return;
  var copies = secs.map(function(s){ return s.querySelector('.copy'); });
  function activeFx(){ return mqW.matches && !mqR.matches; }
  function reset(c){ if(!c) return; c.style.transform=''; c.style.opacity=''; c.style.transition=''; c.style.willChange=''; }
  var ticking=false;
  function frame(){
    ticking=false;
    if(!activeFx()){ copies.forEach(reset); return; }
    var vh = window.innerHeight||1;
    for(var i=0;i<secs.length;i++){
      var c = copies[i]; if(!c) continue;
      var nextEl = secs[i+1];
      var e = 0;
      if(nextEl){
        var nt = nextEl.getBoundingClientRect().top;
        e = 1 - Math.min(Math.max(nt/vh,0),1);   /* 0 -> next just entering, 1 -> next covers viewport */
      }
      if(e > 0.002){
        c.style.transition = 'none';              /* scroll-linked: no lag from the .9s entrance ease */
        c.style.transform  = 'translateY(' + (-20*e).toFixed(2) + 'px) scale(' + (1 - 0.05*e).toFixed(4) + ')';
        c.style.opacity    = (1 - 0.4*e).toFixed(3);
        c.style.willChange = 'transform,opacity';
      } else {
        reset(c);                                  /* give the entrance transition back */
      }
    }
  }
  function onScroll(){ if(!ticking){ ticking=true; requestAnimationFrame(frame); } }
  addEventListener('scroll', onScroll, {passive:true});
  addEventListener('resize', onScroll);
  if(mqW.addEventListener){ mqW.addEventListener('change', onScroll); mqR.addEventListener('change', onScroll); }
  frame();
})();

// ── Single shared rAF loop for all ui.js tick functions ──
// Eliminates 3 separate requestAnimationFrame chains (fusionDash, fusionFunnel, proofFade)
(function uiLoop(){
  const ticks=window.__uiTicks||[];
  if(!ticks.length) return;
  function loop(now){
    requestAnimationFrame(loop);
    for(let i=0;i<ticks.length;i++) ticks[i](now);
  }
  requestAnimationFrame(loop);
})();