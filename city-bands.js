/* =====================================================================
   city-bands.js — scroll-driven "route" panel for the RMI page.
   NO external image. A stylised road map is generated procedurally; a
   bright dot rides the main route from TOP to BOTTOM as the page scrolls,
   and the trail it leaves is coloured by SCROLL SPEED:
       fast scroll  -> green   (flowing)
       medium       -> amber   (slow)
       slow / stop  -> red     (jammed)
   Pinned on the left of .rmi-split; drives off a rAF loop that samples
   scroll position every frame (robust to sticky / scroll containers).
   ===================================================================== */
(function () {
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- tuning knobs ---- */
  var FAST = 0.16;   /* progress/sec above this  -> green trail            */
  var MED  = 0.045;  /* progress/sec above this  -> amber; below -> red    */
  var AMP1 = 0.26, AMP2 = 0.07;  /* route wiggle amplitudes (0..1 of width) */

  /* landing-page traffic palette */
  var C_FLOW='61,220,104', C_SLOW='255,197,61', C_JAM='255,65,54', C_DIM='46,143,95';

  var css =
    '.city-band{position:relative;background:var(--ink,#07291B);height:100vh;overflow:hidden;' +
      'border-top:1px solid rgba(184,245,210,.08);border-bottom:1px solid rgba(184,245,210,.08)}' +
    '.city-band .cb-stage{position:absolute;inset:0}' +
    '.city-band canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
    '.city-band .cb-stage::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:2;' +
      'background:radial-gradient(130% 100% at 50% 40%,transparent 46%,rgba(7,41,27,.5) 100%)}' +
    '.city-band .cb-top{position:absolute;top:18px;left:0;right:0;text-align:center;z-index:3;pointer-events:none}' +
    '.city-band .cb-label{font-family:"IBM Plex Mono",monospace;font-size:10px;letter-spacing:.28em;' +
      'text-transform:uppercase;color:var(--leaf,#2E8F5F)}' +
    '.city-band .cb-legend{position:absolute;bottom:16px;left:0;right:0;text-align:center;z-index:3;pointer-events:none;' +
      'font-family:"IBM Plex Mono",monospace;font-size:10px;letter-spacing:.1em;color:rgba(239,255,246,.55)}' +
    '.city-band .cb-legend i{display:inline-block;width:7px;height:7px;border-radius:50%;margin:0 4px 0 13px;vertical-align:middle}';
  var st=document.createElement('style'); st.textContent=css; document.head.appendChild(st);

  function clamp(v,a,b){ return v<a?a:v>b?b:v; }

  function init(band){
    var stage=document.createElement('div'); stage.className='cb-stage';
    stage.innerHTML='<canvas></canvas>' +
      '<div class="cb-top"><span class="cb-label">'+(band.getAttribute('data-label')||'RMI flow · live')+'</span></div>' +
      '<div class="cb-legend"><i style="background:#3DDC68"></i>fast<i style="background:#FFC53D"></i>slow<i style="background:#FF4136"></i>stopped</div>';
    band.appendChild(stage);

    var cv=stage.querySelector('canvas'), ctx=cv.getContext('2d');
    var dpr=Math.min(devicePixelRatio||1,1.5);
    var W=0,H=0,ready=false;
    var route=[], trailCol=[], vroads=[], hroads=[];

    function buildScene(){
      var N=240, i;
      /* main route: a wiggling spine from top to bottom */
      route=[];
      for(i=0;i<=N;i++){
        var ty=i/N;
        var x=0.5 + AMP1*Math.sin(ty*6.1+0.5) + AMP2*Math.sin(ty*13.7+1.2);
        route.push([clamp(x,0.06,0.94), 0.04+ty*0.92]);
      }
      trailCol=new Array(route.length);
      /* faint background roads so it reads like a map */
      vroads=[]; var lanes=[0.14,0.30,0.70,0.86], L;
      for(L=0;L<lanes.length;L++){
        var arr=[], base=lanes[L];
        for(i=0;i<=N;i++){ var t=i/N; arr.push([clamp(base+0.05*Math.sin(t*5.0+L*1.4),0.03,0.97), 0.02+t*0.96]); }
        vroads.push(arr);
      }
      hroads=[]; for(var r=0;r<9;r++){ hroads.push(0.07+r*0.105); }
      ready=true; resize();
    }

    function resize(){
      W=band.clientWidth; H=band.clientHeight;
      if(!W||!H) return;
      cv.width=Math.round(W*dpr); cv.height=Math.round(H*dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      draw(progress());
    }
    function X(nx){ return nx*W; }
    function Y(ny){ return ny*H; }
    function dab(x,y,r,col){ ctx.fillStyle=col; ctx.beginPath(); ctx.arc(x,y,r,0,6.2832); ctx.fill(); }

    function draw(p){
      if(!ready||!W) return;
      ctx.clearRect(0,0,W,H);
      var rB=Math.max(1.4, W*0.014);
      var i,j;
      /* background roads (dim) */
      for(i=0;i<vroads.length;i++){ var rd=vroads[i]; for(j=0;j<rd.length;j+=2){ dab(X(rd[j][0]),Y(rd[j][1]),rB*0.65,'rgba('+C_DIM+',0.15)'); } }
      for(i=0;i<hroads.length;i++){ var yy=hroads[i]; for(var xx=0.06; xx<=0.94; xx+=0.045){ dab(X(xx),Y(yy),rB*0.55,'rgba('+C_DIM+',0.12)'); } }
      /* main route */
      var fp=p*(route.length-1), fi=Math.floor(fp);
      for(i=0;i<route.length;i++){
        var P=route[i], x=X(P[0]), y=Y(P[1]);
        if(i<=fi){ dab(x,y,rB*1.15,'rgba('+(trailCol[i]||C_DIM)+',0.97)'); }
        else     { dab(x,y,rB*0.68,'rgba('+C_DIM+',0.32)'); }
      }
      /* moving head */
      var A=route[fi], B=route[Math.min(route.length-1,fi+1)], t=fp-fi;
      var hx=X(A[0]+(B[0]-A[0])*t), hy=Y(A[1]+(B[1]-A[1])*t);
      dab(hx,hy,rB*4.2,'rgba(184,245,210,0.16)');
      dab(hx,hy,rB*2.4,'rgba(184,245,210,0.40)');
      dab(hx,hy,rB*1.5,'rgba(239,255,246,1)');
    }

    function progress(){
      if(reduced) return 1;
      var track = band.closest && band.closest('.rmi-split');
      if(track){
        var rs=track.getBoundingClientRect(), span=rs.height-innerHeight;
        if(span<=0) return clamp((innerHeight-rs.top)/(innerHeight+rs.height),0,1);
        return clamp((0-rs.top)/span, 0, 1);
      }
      var r=band.getBoundingClientRect();
      return clamp((innerHeight - r.top)/(innerHeight + r.height), 0, 1);
    }

    var inView=false, inSplit=!!(band.closest && band.closest('.rmi-split'));
    var io=new IntersectionObserver(function(es){ es.forEach(function(e){ inView=e.isIntersecting; }); });
    io.observe(band);

    /* rAF loop: sample scroll position + speed every frame */
    var lastP=-1, lastT=0, vel=0, lastFi=-1;
    function frame(){
      if(ready && (inView || inSplit)){
        var now=performance.now(), p=progress();
        if(lastP<0){ lastP=p; lastT=now; }
        var dt=Math.max(1, now-lastT);
        var inst=Math.abs(p-lastP)/(dt/1000);     /* progress units / second */
        vel = vel*0.78 + inst*0.22;                /* smoothed */
        var fi=Math.floor(p*(route.length-1));
        if(fi>lastFi){
          var col = vel>FAST ? C_FLOW : vel>MED ? C_SLOW : C_JAM;
          for(var k=Math.max(0,lastFi+1); k<=fi; k++){ trailCol[k]=col; }
          lastFi=fi;
        }
        if(p!==lastP){ draw(p); }
        lastP=p; lastT=now;
      }
      requestAnimationFrame(frame);
    }
    if(!reduced) requestAnimationFrame(frame);

    var rt; addEventListener('resize', function(){ clearTimeout(rt); rt=setTimeout(resize,160); });

    /* debug hook */
    try{ window.__cbDebug=function(){ return {progress_p:+progress().toFixed(3), vel:+vel.toFixed(3), routeLen:route.length, ready:ready, W:W, H:H, inSplit:inSplit, inView:inView, reducedMotion:reduced, splitFound:!!(band.closest&&band.closest('.rmi-split'))}; }; }catch(e){}

    buildScene();   /* no image -> ready immediately */
    if(reduced){ for(var z=0;z<trailCol.length;z++) trailCol[z]=C_FLOW; draw(1); }
  }

  function boot(){ console.log('%c[city-bands] build v5 — procedural route + scroll-speed trail','color:#3DDC68;font-weight:bold'); [].slice.call(document.querySelectorAll('.city-band')).forEach(init); }
  if(document.readyState!=='loading') boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
