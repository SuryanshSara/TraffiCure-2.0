/* =====================================================================
   city-bands.js — scroll-driven CAMERA fly-through for the RMI page.
   Each .city-band becomes a tall scroll runway with a pinned full-stage
   inside. Scroll position drives a "camera-car" along an auto-generated
   route through the city's road network (derived from the texture, so it
   always sits on real roads). Medium zoom: a few blocks around the car,
   rendered as TraffiCure's dot print — leaf road dots, blue water dots,
   a glowing trail behind the car. The city name glitches in at the start.
   Reduced-motion: a static wide dot print, clean name, no camera.

   MARKUP (between sections in rmi.html):
     <section class="city-band"
              data-tex="assets/city-mumbai.png"  data-mode="osm"
              data-label="RMI coverage · live"
              data-name="MUMBAI"
              data-meta="18,900 segments · severity-ranked"></section>

   data-mode="osm" (default): white bg, BLACK roads, BLUE water (OSMnx).
   data-mode="neon": bright roads on dark bg (map-routes.png placeholder).
   ===================================================================== */
(function () {
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- tuning knobs ---- */
  var SCROLL_VH = 300;   /* band scroll runway height (vh) — more = slower drive */
  var VIEW_FRAC = 0.06;  /* fraction of the map width visible = zoom. smaller = closer */
  var CELL      = 12;    /* dot spacing on screen (px). smaller = denser/heavier */
  var TRAIL     = 64;    /* route points of glowing trail behind the car */
  var MASKMAX   = 1100;  /* mask resolution cap (longer side) */
  var WATER     = '60,150,235';

  var css =
    '.city-band{position:relative;background:var(--ink,#07291B)}' +
    '.city-band .cb-stage{position:sticky;top:0;height:100vh;overflow:hidden;' +
      'border-top:1px solid rgba(184,245,210,.08);border-bottom:1px solid rgba(184,245,210,.08)}' +
    '.city-band canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
    '.city-band .cb-car{position:absolute;left:50%;top:50%;width:13px;height:13px;margin:-6.5px;' +
      'border-radius:50%;background:var(--pulse,#B8F5D2);z-index:3;pointer-events:none;' +
      'box-shadow:0 0 0 0 rgba(184,245,210,.55);animation:cbPulse 1.8s ease-out infinite}' +
    '@keyframes cbPulse{0%{box-shadow:0 0 14px 2px rgba(184,245,210,.9),0 0 0 0 rgba(184,245,210,.5)}' +
      '100%{box-shadow:0 0 14px 2px rgba(184,245,210,.5),0 0 0 26px rgba(184,245,210,0)}}' +
    '.city-band .cb-stage::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:2;' +
      'background:radial-gradient(130% 100% at 50% 50%,transparent 30%,rgba(7,41,27,.66) 100%)}' +
    '.city-band .cb-name{position:absolute;left:0;right:0;bottom:9%;text-align:center;z-index:4;pointer-events:none}' +
    '.city-band .cb-label{font-family:"IBM Plex Mono",monospace;font-size:11px;letter-spacing:.34em;' +
      'text-transform:uppercase;color:var(--leaf,#2E8F5F);display:block;margin-bottom:10px}' +
    '.city-band .cb-city{font-family:"Archivo",sans-serif;font-weight:800;letter-spacing:-.02em;' +
      'font-size:clamp(46px,11vw,150px);line-height:.9;color:var(--pulse-hot,#EFFFF6);position:relative;display:inline-block}' +
    '.city-band .cb-meta{font-family:"IBM Plex Mono",monospace;font-size:12px;letter-spacing:.1em;' +
      'color:rgba(239,255,246,.6);display:block;margin-top:14px}' +
    '.cb-city.gl::before,.cb-city.gl::after{content:attr(data-t);position:absolute;left:0;top:0;width:100%}' +
    '.cb-city.gl::before{color:var(--t-jam,#FF4136);clip-path:inset(0 0 60% 0);animation:cbA .5s steps(2,end) 1 both}' +
    '.cb-city.gl::after{color:var(--pulse,#B8F5D2);clip-path:inset(58% 0 0 0);animation:cbB .5s steps(2,end) 1 both}' +
    '.cb-city.gl{animation:cbMain .5s steps(3,end) 1 both}' +
    '@keyframes cbA{0%{transform:translate(-7px,-2px);opacity:.9}60%{opacity:.4}100%{transform:translate(0,0);opacity:0}}' +
    '@keyframes cbB{0%{transform:translate(7px,2px);opacity:.9}60%{opacity:.4}100%{transform:translate(0,0);opacity:0}}' +
    '@keyframes cbMain{0%{clip-path:inset(0 0 0 0);transform:translateX(-3px)}25%{clip-path:inset(22% 0 30% 0);transform:translateX(4px)}' +
      '50%{clip-path:inset(50% 0 8% 0);transform:translateX(-2px)}100%{clip-path:inset(0 0 0 0);transform:translateX(0)}}' +
    '@media (prefers-reduced-motion:reduce){.city-band{height:auto!important}.city-band .cb-stage{position:relative;height:80vh}' +
      '.city-band .cb-car{display:none}.cb-city.gl,.cb-city.gl::before,.cb-city.gl::after{animation:none}.cb-city.gl::before,.cb-city.gl::after{display:none}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function clamp(v,a,b){ return v<a?a:v>b?b:v; }

  /* separable max filter (dilation) — thickens thin road lines */
  function maxFilter(src, tw, th, rad){
    var tmp=new Uint8Array(tw*th), out=new Uint8Array(tw*th), x,y,k,m,xx,yy,row;
    for(y=0;y<th;y++){ row=y*tw;
      for(x=0;x<tw;x++){ m=0; for(k=-rad;k<=rad;k++){ xx=x+k; if(xx<0||xx>=tw) continue; if(src[row+xx]>m)m=src[row+xx]; } tmp[row+x]=m; } }
    for(x=0;x<tw;x++){
      for(y=0;y<th;y++){ m=0; for(k=-rad;k<=rad;k++){ yy=y+k; if(yy<0||yy>=th) continue; if(tmp[yy*tw+x]>m)m=tmp[yy*tw+x]; } out[y*tw+x]=m; } }
    return out;
  }

  function init(band){
    var tex  = band.getAttribute('data-tex');
    var mode = band.getAttribute('data-mode') || 'osm';
    var nm   = band.getAttribute('data-name') || '';

    if(!reduced) band.style.height = SCROLL_VH + 'vh';
    var stage = document.createElement('div'); stage.className = 'cb-stage';
    stage.innerHTML = '<canvas></canvas><div class="cb-car"></div>' +
      '<div class="cb-name"><span class="cb-label">' + (band.getAttribute('data-label')||'') + '</span>' +
      '<span class="cb-city" data-t="' + nm + '">' + nm + '</span>' +
      '<span class="cb-meta">' + (band.getAttribute('data-meta')||'') + '</span></div>';
    band.appendChild(stage);

    var cv = stage.querySelector('canvas'), ctx = cv.getContext('2d');
    var car = stage.querySelector('.cb-car');
    var dpr = Math.min(devicePixelRatio||1, 1.5);

    var tw=0, th=0, road=null, nav=null, water=null, ready=false, route=[], W=0, H=0;

    var img = new Image();
    img.onload = function(){
      var r=img.width/img.height;
      tw = img.width>=img.height ? MASKMAX : Math.round(MASKMAX*r);
      th = img.width>=img.height ? Math.round(MASKMAX/r) : MASKMAX;
      var oc=document.createElement('canvas'); oc.width=tw; oc.height=th;
      var octx=oc.getContext('2d',{willReadFrequently:true});
      octx.drawImage(img,0,0,tw,th);
      var d=octx.getImageData(0,0,tw,th).data;
      road=new Uint8Array(tw*th); water=new Uint8Array(tw*th);
      for(var i=0;i<tw*th;i++){
        var R=d[i*4],G=d[i*4+1],B=d[i*4+2], lum=(0.299*R+0.587*G+0.114*B);
        if(mode==='neon'){ road[i]=lum; }
        else{
          if(B>120 && B-R>35 && B-G>12){ water[i]=200; }
          else if(R>232 && G>232 && B>232){ /* white bg */ }
          else { road[i]=255-lum; }
        }
      }
      nav  = maxFilter(road, tw, th, 4);   // routing corridor
      road = maxFilter(road, tw, th, 1);   // render continuity
      ready=true;
      buildRoute();
      resize();
    };
    img.onerror=function(){ console.warn('[city-bands] texture failed to load:', tex); };
    if(tex) img.src=tex;

    function rAt(x,y){ x|=0; y|=0; if(x<0||y<0||x>=tw||y>=th) return 0; return road[y*tw+x]/255; }
    function wAt(x,y){ x|=0; y|=0; if(x<0||y<0||x>=tw||y>=th) return 0; return water[y*tw+x]/255; }
    function nAt(x,y){ x|=0; y|=0; if(x<0||y<0||x>=tw||y>=th) return 0; return nav[y*tw+x]/255; }
    function look(x,y,a,d){ return nAt(x+Math.cos(a)*d, y+Math.sin(a)*d); }

    /* ---- auto-route: forward-biased walk that hugs the brightest roads ---- */
    function walkFrom(sx,sy,sa){
      var pts=[], x=sx,y=sy,a=sa, vis={}, R=6;
      for(var s=0;s<2200;s++){
        var best=-1,ba=a;
        var turns=[0,.22,-.22,.5,-.5,.85,-.85];
        for(var t=0;t<turns.length;t++){
          var ca=a+turns[t];
          var v=look(x,y,ca,R)*0.5 + look(x,y,ca,R*2)*0.5 - Math.abs(turns[t])*0.10;
          var kx=((x+Math.cos(ca)*R)/10)|0, ky=((y+Math.sin(ca)*R)/10)|0;
          if(vis[kx+','+ky]) v-=0.5;                 /* discourage loops */
          if(v>best){best=v;ba=ca;}
        }
        if(best<0.12) break;                         /* dead end */
        a=ba; x+=Math.cos(a)*3; y+=Math.sin(a)*3;
        if(x<2||y<2||x>=tw-2||y>=th-2) break;
        vis[((x/10)|0)+','+((y/10)|0)]=1;
        if(s%2===0) pts.push([x,y]);
      }
      return pts;
    }
    function buildRoute(){
      var bestRoute=[];
      for(var tries=0; tries<60 && bestRoute.length<260; tries++){
        var x=Math.random()*tw, y=Math.random()*th;
        if(nAt(x,y)<0.5) continue;
        var a0=Math.random()*6.2832, p=walkFrom(x,y,a0);
        if(p.length>bestRoute.length) bestRoute=p;
      }
      /* resample to even spacing for constant camera speed */
      route=resample(bestRoute, 2.4);
    }
    function resample(pts, gap){
      if(pts.length<2) return pts.slice();
      var out=[pts[0]], acc=0;
      for(var i=1;i<pts.length;i++){
        var dx=pts[i][0]-pts[i-1][0], dy=pts[i][1]-pts[i-1][1], d=Math.hypot(dx,dy);
        acc+=d;
        while(acc>=gap){ var t=1-(acc-gap)/d; out.push([pts[i-1][0]+dx*t, pts[i-1][1]+dy*t]); acc-=gap; }
      }
      return out;
    }

    function resize(){
      if(!ready) return;
      W=stage.clientWidth; H=stage.clientHeight;
      cv.width=Math.round(W*dpr); cv.height=Math.round(H*dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      draw();
    }

    function camAt(p){
      if(route.length<2) return [tw/2, th/2];
      var f=p*(route.length-1), i=Math.floor(f), t=f-i;
      var A=route[i], B=route[Math.min(route.length-1,i+1)];
      return [A[0]+(B[0]-A[0])*t, A[1]+(B[1]-A[1])*t];
    }

    var lastP=-1;
    function draw(){
      if(!ready||!W) return;
      var p = progress();
      var view = Math.max(40, Math.round(tw*VIEW_FRAC));
      var zoom = W/view;
      var cam = camAt(p), cx=cam[0], cy=cam[1];

      ctx.clearRect(0,0,W,H);
      /* dotted city under the camera */
      for(var sy=CELL/2; sy<H; sy+=CELL){
        for(var sx=CELL/2; sx<W; sx+=CELL){
          var mx=cx+(sx-W/2)/zoom, my=cy+(sy-H/2)/zoom;
          var wv=wAt(mx,my);
          if(wv>0.4){ ctx.fillStyle='rgba('+WATER+',0.4)'; ctx.beginPath(); ctx.arc(sx,sy,1.7,0,6.2832); ctx.fill(); continue; }
          var rv=rAt(mx,my);
          if(rv<0.16) continue;
          ctx.fillStyle='rgba(46,143,95,'+(0.12+0.55*rv).toFixed(3)+')';
          ctx.beginPath(); ctx.arc(sx,sy,(0.8+2.4*rv),0,6.2832); ctx.fill();
        }
      }
      /* glowing trail behind the car */
      if(route.length>2){
        var idx=Math.floor(p*(route.length-1));
        for(var k=Math.max(0,idx-TRAIL); k<=idx; k++){
          var P=route[k], px=W/2+(P[0]-cx)*zoom, py=H/2+(P[1]-cy)*zoom;
          var f=(k-(idx-TRAIL))/TRAIL;
          ctx.fillStyle='rgba(184,245,210,'+(0.05+0.6*f).toFixed(3)+')';
          ctx.beginPath(); ctx.arc(px,py,(1.0+2.6*f),0,6.2832); ctx.fill();
        }
      }
      lastP=p;
    }

    function progress(){
      if(reduced) return 0.5;
      var r=band.getBoundingClientRect();
      var scrollable=r.height-innerHeight;
      if(scrollable<=0) return 0;
      return clamp((0-r.top)/scrollable, 0, 1);
    }

    /* render on scroll (throttled) only while the band is in view */
    var inView=false, ticking=false;
    var io=new IntersectionObserver(function(es){ es.forEach(function(e){ inView=e.isIntersecting; if(inView) draw(); }); });
    io.observe(band);
    addEventListener('scroll', function(){
      if(!inView||ticking) return; ticking=true;
      requestAnimationFrame(function(){ draw(); ticking=false; });
    }, {passive:true});
    var rt; addEventListener('resize', function(){ clearTimeout(rt); rt=setTimeout(resize,180); });

    /* glitch the name in when the band first enters */
    var city=stage.querySelector('.cb-city');
    var gio=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting&&!reduced){ city.classList.remove('gl'); void city.offsetWidth; city.classList.add('gl'); setTimeout(function(){city.classList.remove('gl');},650); gio.unobserve(city); } }); },{threshold:0.4});
    gio.observe(stage);
  }

  function boot(){ [].slice.call(document.querySelectorAll('.city-band')).forEach(init); }
  if(document.readyState!=='loading') boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
