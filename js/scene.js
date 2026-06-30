const STATUSES=['MONITORING FLOW \u00b7 1.2M PROBES','CONGESTION FORMING','TRAFFICURE ANALYZING','REROUTING TRAFFIC','FLOW RESTORED'];
function setStatus(i){ const e=document.getElementById('statusText'); if(!e) return; const t=STATUSES[Math.max(0,Math.min(STATUSES.length-1,i))]; if(e.textContent!==t) e.textContent=t; }
function rnd(a,b){ return a+Math.random()*(b-a); }

const scene=new THREE.Scene();
scene.background=new THREE.Color(0xeceae4);
scene.fog=new THREE.Fog(0xeceae4, 340, 1150);

const camera=new THREE.PerspectiveCamera(55, innerWidth/innerHeight, 0.1, 4000);
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.setSize(innerWidth,innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.sortObjects=true;
document.getElementById('scene').appendChild(renderer.domElement);
let _resizeRaf=0;
addEventListener('resize',()=>{ if(_resizeRaf) return; _resizeRaf=requestAnimationFrame(()=>{ _resizeRaf=0; camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth,innerHeight); }); });

const ambient=new THREE.AmbientLight(0xffffff, 0.40); scene.add(ambient);
const hemi=new THREE.HemisphereLight(0xffffff, 0x9a978f, 0.42); scene.add(hemi);
const key=new THREE.DirectionalLight(0xfff4e6, 1.05); key.position.set(90,180,70); scene.add(key);
const rim=new THREE.DirectionalLight(0xcdd6df, 0.30); rim.position.set(-70,60,-90); scene.add(rim);
// ---- FOUNDATION scene dim: lit geometry (buildings, ground, cars) darkens; the unlit road ribbon stays bright ----
(function(){
  const lights=[ambient,hemi,key,rim], base=lights.map(l=>l.intensity);
  const BG=new THREE.Color(0xeceae4), DARKBG=new THREE.Color(0x0a1310);
  window.__setSceneDim=function(d){ d=d<0?0:d>1?1:d;
    for(let i=0;i<lights.length;i++) lights[i].intensity=base[i]*(1-0.86*d);
    const c=BG.clone().lerp(DARKBG,d); if(scene.background) scene.background.copy(c); if(scene.fog) scene.fog.color.copy(c);
  };
})();

const ground=new THREE.Mesh(new THREE.PlaneGeometry(2600,2600), new THREE.MeshStandardMaterial({color:0xdedcd5, roughness:1, metalness:0}));
ground.rotation.x=-Math.PI/2; ground.position.y=-0.3; ground.receiveShadow=true; scene.add(ground);

// ── RADIAL REVEAL: shader-based wavefront from city center ──
const _revealR={value:2};   // shared uniform — starts at centre, animates outward
const _revealCenter={value:new THREE.Vector2(0,0)};   // will be set to CP roundabout after projection
let _revealDone=false, _revealT=0;
function injectReveal(mat){
  const _prev=mat.onBeforeCompile;
  mat.onBeforeCompile=function(shader, renderer){
    if(_prev) _prev.call(mat, shader, renderer);
    shader.uniforms.uRevR=_revealR;
    shader.uniforms.uRevC=_revealCenter;
    shader.vertexShader='varying vec2 vRevXZ;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvRevXZ=(modelMatrix*vec4(position,1.0)).xz;');
    shader.fragmentShader='uniform float uRevR;\nuniform vec2 uRevC;\nvarying vec2 vRevXZ;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <dithering_fragment>',
      'float _rd=length(vRevXZ-uRevC);if(_rd>uRevR+6.0)discard;float _re=smoothstep(uRevR+6.0,uRevR-3.0,_rd);gl_FragColor.rgb=mix(vec3(0.18,0.82,0.35),gl_FragColor.rgb,_re);\n#include <dithering_fragment>');
  };
}

const matBase=new THREE.MeshStandardMaterial({color:0xffffff, vertexColors:true, roughness:0.92, metalness:0.02, emissive:0x000000, emissiveIntensity:0.0, flatShading:true});
const matLit =new THREE.MeshStandardMaterial({color:0xdfd8cd, roughness:0.82, metalness:0.03, emissive:0x000000, emissiveIntensity:0.0, flatShading:true});
const matDark=new THREE.MeshStandardMaterial({color:0xc0b8ac, roughness:0.95, metalness:0.02, emissive:0x000000, emissiveIntensity:0.0, flatShading:true});
const matFar =new THREE.MeshStandardMaterial({color:0xffffff, vertexColors:true, roughness:0.97, metalness:0.01, emissive:0x000000, emissiveIntensity:0.0, flatShading:true, transparent:true, opacity:0.66});
const bmats=[matBase,matBase,matLit,matDark];
// inject radial reveal into all city-geometry materials
injectReveal(matBase); injectReveal(matFar);

// ============ REAL CITY from OpenStreetMap (Delhi) ============
const ROAD_Y=0.12;
const roadGroup=new THREE.Group(); scene.add(roadGroup);
const edges=[]; const adj={};
let WORLD_R=200;                         // city is fitted to this radius (keeps existing camera framing)
const overlayMat0=()=>new THREE.MeshBasicMaterial({color:0xff5a4d, transparent:true, opacity:0, depthWrite:false});  /* normal blend: visible on light bg */
function nodePos(){ return new THREE.Vector3(); }   // legacy stub (lattice gone)

// ── Loading progress tracker ──
const _ldFill=document.getElementById('ldFill');
let _ldPct=0;
function ldProgress(pct){ _ldPct=pct; if(_ldFill) _ldFill.style.width=pct+'%'; }
ldProgress(5);

(function buildCity(){
  var gj=window.__TC_GEO; if(!gj){ console.warn('TraffiCure: no geo data'); return; }
  const feats=gj.features||[];

  // centre + equirectangular projection to metres
  const R=6378137; let mnLng=180,mxLng=-180,mnLat=90,mxLat=-90;
  const scan=c=>{ if(typeof c[0]==='number'){ if(c[0]<mnLng)mnLng=c[0]; if(c[0]>mxLng)mxLng=c[0]; if(c[1]<mnLat)mnLat=c[1]; if(c[1]>mxLat)mxLat=c[1]; } else c.forEach(scan); };
  feats.forEach(f=> f.geometry&&f.geometry.coordinates&&scan(f.geometry.coordinates));
  const lng0=(mnLng+mxLng)/2, lat0=(mnLat+mxLat)/2, cosL=Math.cos(lat0*Math.PI/180);
  const mX=(lng)=>(lng-lng0)*Math.PI/180*R*cosL;
  const mZ=(lat)=>-(lat-lat0)*Math.PI/180*R;
  const spanX=Math.abs(mX(mxLng)-mX(mnLng)), spanZ=Math.abs(mZ(mnLat)-mZ(mxLat));
  const SCALE=WORLD_R/Math.max(1,(Math.max(spanX,spanZ)/2));   // fit whole city into WORLD_R
  const X=(lng)=>mX(lng)*SCALE, Z=(lat)=>mZ(lat)*SCALE;

  // set radial reveal center to Connaught Place roundabout
  _revealCenter.value.set(X(77.2190), Z(28.6315));

  // ---- buildings: extrude footprints, DEFERRED in chunks to avoid blocking first paint ----
  const _buildingFeats=[];
  function parseH(p){ if(p&&p.height){ const h=parseFloat(p.height); if(!isNaN(h)) return h; }
    if(p&&p['building:levels']){ const l=parseFloat(p['building:levels']); if(!isNaN(l)) return l*3.2; } return 6+Math.random()*16; }
  feats.forEach(f=>{ const g=f.geometry,p=f.properties||{}; if(!g) return;
    if((g.type==='Polygon'||g.type==='MultiPolygon')&&(p.building||p['building:part'])){
      _buildingFeats.push(f);
    }
  });
  // process buildings in chunks of 80 via setTimeout — each chunk appears immediately in the scene
  const _chunkMeshes=[];
  (function chunkBuildings(){
    const CHUNK=80; let idx=0;
    function batch(){
      const end=Math.min(idx+CHUNK, _buildingFeats.length);
      const bgeos=[];
      for(;idx<end;idx++){
        const f=_buildingFeats[idx], g=f.geometry, p=f.properties||{};
        const h=Math.max(0.4, parseH(p)*SCALE);
        const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
        polys.forEach(poly=>{ const ring=poly[0]; if(!ring||ring.length<4) return;
          const sh=new THREE.Shape();
          for(let i=0;i<ring.length;i++){ const x=X(ring[i][0]), z=Z(ring[i][1]); if(i===0)sh.moveTo(x,-z); else sh.lineTo(x,-z); }
          let gg; try{ gg=new THREE.ExtrudeGeometry(sh,{depth:h,bevelEnabled:false,steps:1}); }catch(e){ return; }
          gg.rotateX(-Math.PI/2);
          { const _s=0.34+Math.random()*0.26; const _gc=new THREE.Color(_s,_s,_s); const _np=gg.attributes.position.count; const _ca=new Float32Array(_np*3); for(let _v=0;_v<_np;_v++){ _ca[_v*3]=_gc.r; _ca[_v*3+1]=_gc.g; _ca[_v*3+2]=_gc.b; } gg.setAttribute("color", new THREE.BufferAttribute(_ca,3)); }
          bgeos.push(gg);
        });
      }
      // merge this chunk and add to scene immediately — user watches buildings appear
      if(bgeos.length && THREE.BufferGeometryUtils && THREE.BufferGeometryUtils.mergeBufferGeometries){
        const cm=new THREE.Mesh(THREE.BufferGeometryUtils.mergeBufferGeometries(bgeos,false), matBase);
        cm.castShadow=true; cm.receiveShadow=true; scene.add(cm); _chunkMeshes.push(cm);
      } else if(bgeos.length){ bgeos.forEach(g=>{ const m=new THREE.Mesh(g,matBase); m.castShadow=true; scene.add(m); _chunkMeshes.push(m); }); }

      if(idx<_buildingFeats.length){ setTimeout(batch, 0); return; }
      // all chunks placed — set up shadows
      if(_chunkMeshes.length){
        key.castShadow=true; key.shadow.mapSize.set(1024,1024); key.shadow.bias=-0.0006;
        const _sc=key.shadow.camera; _sc.left=-WORLD_R*1.6; _sc.right=WORLD_R*1.6; _sc.top=WORLD_R*1.6; _sc.bottom=-WORLD_R*1.6; _sc.near=10; _sc.far=1000; _sc.updateProjectionMatrix();
        renderer.shadowMap.autoUpdate=false; renderer.shadowMap.needsUpdate=true;
      }
      // signal city is ready for the circle reveal
      window.__cityReady=true;
    }
    batch();
  })();

  // ---- filler skyline ring: DEFERRED to after first frame so initial paint is fast ----
  setTimeout(function buildFiller(){
  const fgeos=[]; const ringIn=WORLD_R*0.75, ringOut=WORLD_R*2.6;
  for(let n=0;n<300;n++){
    const a=Math.random()*Math.PI*2;
    const r=ringIn+Math.pow(Math.random(),1.6)*(ringOut-ringIn);
    const x=Math.cos(a)*r, z=Math.sin(a)*r;
    const w=1.5+Math.random()*4, d=1.5+Math.random()*4, h=1+Math.random()*6;
    const bg=new THREE.BoxGeometry(w,h,d); bg.translate(x,h/2,z); fgeos.push(bg);
  }
  if(fgeos.length){
    fgeos.forEach(bg=>{ const _s=0.40+Math.random()*0.30; const _gc=new THREE.Color(_s,_s,_s); const _np=bg.attributes.position.count; const _ca=new Float32Array(_np*3); for(let _v=0;_v<_np;_v++){ _ca[_v*3]=_gc.r; _ca[_v*3+1]=_gc.g; _ca[_v*3+2]=_gc.b; } bg.setAttribute("color", new THREE.BufferAttribute(_ca,3)); });
    const fm=(THREE.BufferGeometryUtils&&THREE.BufferGeometryUtils.mergeBufferGeometries)
      ? new THREE.Mesh(THREE.BufferGeometryUtils.mergeBufferGeometries(fgeos,false), matFar)
      : (()=>{const g=new THREE.Group();fgeos.forEach(x=>g.add(new THREE.Mesh(x,matFar)));return g;})();
    scene.add(fm);
  }
  }, 80);   // 80ms — first frame renders immediately, filler appears ~5 frames later

  // ---- roads: ALL roads → one merged visual ribbon; MAJOR roads also become the drivable graph ----
  const roadMat=new THREE.MeshBasicMaterial({color:0xffffff, vertexColors:true});
  injectReveal(roadMat);
  window.__roadMat=roadMat;
  const C_ROAD=new THREE.Color(0xf6f3ec), C_GREEN=new THREE.Color(0x2E8F5F), C_AMBER=new THREE.Color(0xF0B429), C_ORANGE=new THREE.Color(0xE8622A);
  const rgeos=[]; const SEGN=[];   // per-segment {cx,cz,r,g,b} for the scroll-driven dark->light reveal
  const Q=2.0; const nmap=new Map(); const nxy=[];
  function nid(x,z){ const k=Math.round(x/Q)+'_'+Math.round(z/Q); let id=nmap.get(k); if(id==null){ id=nxy.length; nmap.set(k,id); nxy.push(new THREE.Vector3(x,0,z)); } return id; }
  const MAJOR=/motorway|trunk|primary|secondary|tertiary/;
  const SKIP=/footway|steps|path|corridor|pedestrian|cycleway|bridleway|elevator|service|track/;
  feats.forEach(f=>{ const g=f.geometry,p=f.properties||{}; if(!g||!p.highway) return;
    if(SKIP.test(p.highway)) return;                 // thin clutter — keep named/drivable streets only
    if(g.type!=='LineString'&&g.type!=='MultiLineString') return;
    const lines=g.type==='LineString'?[g.coordinates]:g.coordinates;
    const major=MAJOR.test(p.highway);
    const wW=Math.max(0.25,( /(motorway|trunk|primary)/.test(p.highway)?9 : /(secondary|tertiary)/.test(p.highway)?6 : 3 )*SCALE);
    // one flow colour per road (not per segment) -> long consistent patches; biased green for a calmer, more uniform map
    let _rw=Math.random(), wayCol; if(_rw<0.12)wayCol=C_ROAD; else if(_rw<0.82)wayCol=C_GREEN; else if(_rw<0.93)wayCol=C_AMBER; else wayCol=C_ORANGE;
    lines.forEach(line=>{ for(let i=0;i<line.length-1;i++){
      const ax=X(line[i][0]),az=Z(line[i][1]),bx=X(line[i+1][0]),bz=Z(line[i+1][1]);
      const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz); if(len<0.5) continue;
      const ang=Math.atan2(dx,dz);
      const pg=new THREE.PlaneGeometry(wW,len); pg.rotateX(-Math.PI/2); pg.rotateY(ang); pg.translate((ax+bx)/2,ROAD_Y,(az+bz)/2);
      { const fc=wayCol; SEGN.push({cx:(ax+bx)/2,cz:(az+bz)/2,r:fc.r,g:fc.g,b:fc.b}); const np=pg.attributes.position.count; const ca=new Float32Array(np*3); for(let _v=0;_v<np;_v++){ ca[_v*3]=fc.r; ca[_v*3+1]=fc.g; ca[_v*3+2]=fc.b; } pg.setAttribute("color", new THREE.BufferAttribute(ca,3)); }
      rgeos.push(pg);
      if(major){ const ia=nid(ax,az), ib=nid(bx,bz); if(ia!==ib){
        const A=nxy[ia].clone(), B=nxy[ib].clone();
        const om=overlayMat0(); const ov=new THREE.Mesh(new THREE.BoxGeometry(Math.max(1,wW*1.2),0.32,len), om);
        ov.position.set((ax+bx)/2,ROAD_Y+0.2,(az+bz)/2); ov.rotation.y=ang; roadGroup.add(ov);
        const e={a:ia,b:ib,A,B,len,half:wW/2,cong:0,cure:0,elev:0,overlayMat:om,si:SEGN.length-1};
        const idx=edges.length; edges.push(e); (adj[ia]=adj[ia]||[]).push(idx); (adj[ib]=adj[ib]||[]).push(idx);
      }}
    }});
  });
  if(rgeos.length){ let rm;
    // sort segments inner->outer so the merged buffer is in reveal order (the wavefront becomes a contiguous slice = cheap partial uploads)
    const ord=SEGN.map((s,i)=>i).sort((a,b)=>(SEGN[a].cx*SEGN[a].cx+SEGN[a].cz*SEGN[a].cz)-(SEGN[b].cx*SEGN[b].cx+SEGN[b].cz*SEGN[b].cz));
    const rgeosS=ord.map(i=>rgeos[i]), SEGNs=ord.map(i=>SEGN[i]);
    if(THREE.BufferGeometryUtils&&THREE.BufferGeometryUtils.mergeBufferGeometries){ rm=new THREE.Mesh(THREE.BufferGeometryUtils.mergeBufferGeometries(rgeosS,false), roadMat); }
    else { rm=new THREE.Group(); rgeosS.forEach(g=>rm.add(new THREE.Mesh(g,roadMat))); }
    roadGroup.add(rm);
    // ---- scroll-driven dim->highlight reveal (FOUNDATION) ----
    if(rm.isMesh && rm.geometry && rm.geometry.attributes.color && rm.geometry.attributes.color.count===SEGNs.length*4){
      const colAttr=rm.geometry.attributes.color, arr=colAttr.array, N=SEGNs.length, RINV=N>1?N-1:1;
      const BASE=0.30, GAIN=0.74, BAND=0.16, SAT=1.55;
      // precompute saturated dim (lit=0) and bright (lit=1) colours per segment — once, not per frame
      const dimC=new Float32Array(N*3), litC=new Float32Array(N*3), cl=v=>v<0?0:v>1?1:v;
      for(let i=0;i<N;i++){ const s=SEGNs[i], L=0.299*s.r+0.587*s.g+0.114*s.b;
        const sr=L+(s.r-L)*SAT, sg=L+(s.g-L)*SAT, sb=L+(s.b-L)*SAT, o3=i*3;
        dimC[o3]=cl(sr*BASE); dimC[o3+1]=cl(sg*BASE); dimC[o3+2]=cl(sb*BASE);
        litC[o3]=cl(sr*(BASE+GAIN)); litC[o3+1]=cl(sg*(BASE+GAIN)); litC[o3+2]=cl(sb*(BASE+GAIN));
      }
      const litCache=new Float32Array(N).fill(-1);
      window.__setRoadReveal=function(p){
        let lo=Infinity, hi=-1;
        for(let i=0;i<N;i++){
          let lit=(p-i/RINV)/BAND; lit=lit<0?0:lit>1?1:lit; lit=lit*lit*(3-2*lit);
          if(lit===litCache[i]) continue;          // unchanged (fully dim or fully bright) -> skip
          litCache[i]=lit;
          const o3=i*3, dr=dimC[o3],dg=dimC[o3+1],db=dimC[o3+2];
          const r=dr+(litC[o3]-dr)*lit, g=dg+(litC[o3+1]-dg)*lit, b=db+(litC[o3+2]-db)*lit, o=i*12;
          arr[o]=r;arr[o+1]=g;arr[o+2]=b; arr[o+3]=r;arr[o+4]=g;arr[o+5]=b;
          arr[o+6]=r;arr[o+7]=g;arr[o+8]=b; arr[o+9]=r;arr[o+10]=g;arr[o+11]=b;
          if(o<lo)lo=o; if(o+12>hi)hi=o+12;
        }
        if(hi>=0){ colAttr.updateRange.offset=lo; colAttr.updateRange.count=hi-lo; colAttr.needsUpdate=true; }  // upload only the changed slice
      };
      // SCENARIO override: paint the whole network one vivid green (used with fog off) so the live map
      // reads clean; closure + reroute bars draw on top. Restored to real flow colours on leave.
      window.__roadAllGreen=false;
      window.__setRoadAllGreen=function(on){
        if(on===window.__roadAllGreen) return; window.__roadAllGreen=on;
        if(on){ const GR=0.149, GG=0.690, GB=0.408;
          for(let i=0;i<N;i++){ const o=i*12; for(let v=0;v<4;v++){ arr[o+v*3]=GR; arr[o+v*3+1]=GG; arr[o+v*3+2]=GB; } litCache[i]=-2; }
        } else { for(let i=0;i<N;i++) litCache[i]=-1; }   // force the reveal to repaint real flow colours next frame
        colAttr.updateRange.offset=0; colAttr.updateRange.count=arr.length; colAttr.needsUpdate=true;
      };
      // SCENARIO closure: recolour ONE real road (by its original segment index si) straight in the merged
      // mesh — the green road itself turns black / orange / red, no overlay bars.
      const _segInv=new Array(SEGN.length); for(let mp=0;mp<ord.length;mp++) _segInv[ord[mp]]=mp;
      window.__setEdgeRoadColor=function(si,r,g,b){
        const mp=_segInv[si]; if(mp==null) return; const o=mp*12;
        for(let v=0;v<4;v++){ arr[o+v*3]=r; arr[o+v*3+1]=g; arr[o+v*3+2]=b; }
        litCache[mp]=-3; colAttr.updateRange.offset=0; colAttr.updateRange.count=arr.length; colAttr.needsUpdate=true;
      };
    }
  }
})();

// pick N long, spread-out edges for the instrumented-coverage beat / sensors
function pickGraphEdges(n){ if(!edges.length) return [];
  const order=edges.map((e,i)=>i).sort((a,b)=> edges[b].len-edges[a].len);   // longest first
  const out=[]; const step=Math.max(1,(order.length/(n*4))|0);
  for(let k=0;k<order.length&&out.length<n;k+=step) out.push(edges[order[k]]);
  return out;
}


// ================= TRAFFICURE — live traffic, crawling jams, cure =================
const clock=new THREE.Clock();
const JAMRED=new THREE.Color(0xff5a4d);

// ---- data uplink target: tracks the TraffiCure panel HEADER so all arcs join right into it ----
const HUB=new THREE.Vector3(170,70,40);
let _headEl=null;
function updateHubAnchor(){
  if(!_headEl) _headEl=document.querySelector('.p-head');
  if(!_headEl) return;
  const r=_headEl.getBoundingClientRect();
  if(!r.width && !r.height) return; // panel not rendered yet
  const cx=r.left+8, cy=r.top+r.height/2;                 // left edge of the header, vertically centered
  const nx=(cx/innerWidth)*2-1, ny=-((cy/innerHeight)*2-1);
  const ndc=new THREE.Vector3(nx,ny,0.5); ndc.unproject(camera);
  const dir=ndc.sub(camera.position).normalize();
  HUB.copy(camera.position).addScaledVector(dir, 230);
}

// ---- TraffiCure panel API ----
const PANEL={
  el:document.getElementById('panel'),
  ico:document.getElementById('pIco'), phase:document.getElementById('pPhase'),
  route:document.getElementById('pRoute'), segs:document.getElementById('pSegs'),
  stat:document.getElementById('pStat'), clock:document.getElementById('pClock'),
};
function panelPhase(text,color){ PANEL.phase.textContent=text; PANEL.ico.style.background=color; PANEL.ico.style.color=color; }
function panelActive(on){ PANEL.el.classList.toggle('active',on); }
function panelReset(){ PANEL.segs.innerHTML=''; PANEL.route.textContent='1.24M probes \u00b7 flow nominal'; PANEL.stat.textContent='NETWORK STABLE'; }
function panelReport(routeName, segList){
  PANEL.route.textContent=routeName;
  PANEL.segs.innerHTML='';
  PANEL.stat.textContent='ANALYZING \u00b7 '+segList.length+' SEGMENTS';
  segList.forEach((s,i)=>{
    const row=document.createElement('div'); row.className='seg';
    const lv=s.lvl; const cls=lv===2?'max':lv===1?'mid':'low'; const txt=lv===2?'MAX':lv===1?'MID':'LOW';
    row.innerHTML='<span class="nm">'+s.name+'</span><span class="lv '+cls+'">'+txt+'</span>';
    PANEL.segs.appendChild(row);
    setTimeout(()=>row.classList.add('show'), 120*i+60);
  });
}
// live clock for the footer
setInterval(()=>{ const d=new Date(); const t=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); PANEL.clock.textContent=t; const ae=document.getElementById('aitTime'); if(ae) ae.textContent=t; },1000);

// ---- cars on every road (instanced) ----
const CARN=Math.min(80, edges.length*3);   /* ~30% fewer cars — still reads busy, much less per-frame work */
/* little low-poly car: lower chassis + raised cabin, merged into one geometry for the InstancedMesh */
const carGeo=(function(){
  const body=new THREE.BoxGeometry(0.86,0.30,2.04); body.translate(0,-0.05,0);
  const cabin=new THREE.BoxGeometry(0.70,0.30,1.06); cabin.translate(0,0.20,-0.10);   /* greenhouse sits up + slightly back, leaving a short hood */
  const g=THREE.BufferGeometryUtils.mergeBufferGeometries([body,cabin],false);
  g.computeVertexNormals();
  return g;
})();
const carMat=new THREE.MeshStandardMaterial({roughness:0.72, metalness:0.04, emissive:0x000000, emissiveIntensity:0.0, flatShading:true});
injectReveal(carMat);
const carMesh=new THREE.InstancedMesh(carGeo,carMat,CARN); carMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(carMesh);
const carBaseCol=[0x3a4248,0x4a545b,0x2f363b,0x545f67,0x424b52];   /* dark-grey bodies — visible on the light map (still lerp to red in jams) */
const cars=[]; const dummy=new THREE.Object3D(); const tmpCol=new THREE.Color();
const perp=new THREE.Vector3(); const dirv=new THREE.Vector3();
function pickEdgeFrom(node, avoid){ const list=(adj[node]||[]).filter(e=>e!==avoid); const pool=list.length?list:(adj[node]||[]); return pool[(Math.random()*pool.length)|0]; }
for(let k=0;k<CARN;k++){ const ei=(Math.random()*edges.length)|0;
  cars.push({edge:ei, fwd:Math.random()<0.5, p:Math.random(), base:rnd(3.5,5.5), v:1, lane:(Math.random()<0.5?1:-1), col:carBaseCol[(Math.random()*carBaseCol.length)|0]});
  carMesh.setColorAt(k,tmpCol.setHex(cars[k].col)); }
carMesh.instanceColor.needsUpdate=true;

// ---- camera: hold the zoomed-out map framing, drift gently ----
/* HERO frame: zoomed-IN low oblique, held STATIC (no drift). The circle is pushed to
   the right of frame by offsetting the look-target to the LEFT in world space.
   Tweak: HERO_TX more negative => circle further right; BASE_R smaller => more zoom. */
const HERO={ az:Math.atan2(70,215), r:130, h:40, tx:-58, ty:10, tz:0 };
let BASE_AZ=HERO.az, BASE_R=HERO.r, BASE_H=HERO.h;
let HERO_TX=HERO.tx, HERO_TY=HERO.ty, HERO_TZ=HERO.tz;
const camPos=new THREE.Vector3(Math.sin(BASE_AZ)*BASE_R,BASE_H,Math.cos(BASE_AZ)*BASE_R), camTgt=new THREE.Vector3(HERO_TX,HERO_TY,HERO_TZ);

// ===================== SCROLL NARRATIVE CONTROLLER =====================
const RM=matchMedia('(prefers-reduced-motion:reduce)').matches;
const camGoal=new THREE.Vector3().copy(camPos), tgtGoal=new THREE.Vector3();
let _railDx=0;   // current camera view-offset (px) used to pan the map left when the RHS rail is open
let curSec=0, dimK=1;
let roadDimK=1;   // 1=roads full bright, <1=background network dimmed (THE GAP / hero)
const _RDFULL=new THREE.Color(0xffffff), _RDDIM=new THREE.Color(0x5a5a5a);

// per-section camera pose + scene state (index = data-sec)
const SECS=[
  { pos:new THREE.Vector3(46,72,152),    tgt:new THREE.Vector3(-50,8,6),  fov:52, dim:1    }, // 0 hero — low oblique, horizon high, open foreground so the heading sits over empty ground
  { pos:new THREE.Vector3(Math.sin(HERO.az)*HERO.r, HERO.h, Math.cos(HERO.az)*HERO.r), tgt:new THREE.Vector3(HERO.tx,HERO.ty,HERO.tz), fov:55, dim:0.15 }, // 1 gap — SAME frame as hero, lights just turn on (dim only)
  { pos:new THREE.Vector3(14,104,140),   tgt:new THREE.Vector3(0,0,0),    fov:56, dim:1    }, // 2 why-now
  { pos:new THREE.Vector3(6,196,52),     tgt:new THREE.Vector3(0,0,0),    fov:52, dim:0.20 }, // 3 foundation (top-down) — dark-ish scene, routes read
  { pos:new THREE.Vector3(-46,58,104),   tgt:new THREE.Vector3(-12,2,-8), fov:54, dim:1    }, // 4 fusion (junction)
  { pos:new THREE.Vector3(64,92,150),    tgt:new THREE.Vector3(0,0,0),    fov:55, dim:1    }, // 5 intelligence
  { pos:new THREE.Vector3(0,150,168),    tgt:new THREE.Vector3(0,0,0),    fov:54, dim:1    }, // 6 fork
  { pos:new THREE.Vector3(78,116,150),   tgt:new THREE.Vector3(0,0,0),    fov:54, dim:1    }, // 7 proof
  { pos:new THREE.Vector3(70,168,200),   tgt:new THREE.Vector3(0,0,0),    fov:58, dim:1    }, // 8 close (finale pull-back)
  { pos:new THREE.Vector3(54,108,164),   tgt:new THREE.Vector3(-6,2,4),   fov:54, dim:1    }, // 9 police (incidents over the city)
  { pos:new THREE.Vector3(54,108,164),   tgt:new THREE.Vector3(-6,2,4),   fov:54, dim:1    }, // 10 government — shares the police framing so the map holds still across tabs
  { pos:new THREE.Vector3(54,108,164),   tgt:new THREE.Vector3(-6,2,4),   fov:54, dim:0.34 }  // 11 enterprise — same framing as the other tabs; only dims so roads/pulses + CityPulse panel read
];

// dim/restore: scale ambient + building emissive together (the "black box" beat)
const baseAmb=0.40, baseEm=[];
[matBase,matLit,matDark,matFar].forEach((m,i)=>baseEm[i]=m.emissiveIntensity);
const ambLight=scene.children.find(o=>o.isAmbientLight);
const hemiLight=scene.children.find(o=>o.isHemisphereLight);
const baseKey=1.05, baseRim=0.30, baseHemi=0.42;   // dim these with dimK too, so buildings/ground fall away in THE GAP
const _BGLIGHT=new THREE.Color(0xeceae4), _BGDARK=new THREE.Color(0x080d0b), _GNDLIGHT=new THREE.Color(0xdedcd5);   // sky/fog/ground: paper -> near-black, follows the dim
function applyDim(){
  if(ambLight) ambLight.intensity=0.06+baseAmb*dimK;
  if(hemiLight) hemiLight.intensity=baseHemi*(0.12+0.88*dimK);
  if(typeof key!=='undefined' && key) key.intensity=baseKey*(0.12+0.88*dimK);
  if(typeof rim!=='undefined' && rim) rim.intensity=baseRim*(0.12+0.88*dimK);
  [matBase,matLit,matDark,matFar].forEach((m,i)=>m.emissiveIntensity=baseEm[i]*(0.14+0.86*dimK));
  const m=1-(dimK<0?0:dimK>1?1:dimK);   // 0 bright -> 1 fully dimmed
  if(scene.background) scene.background.copy(_BGLIGHT).lerp(_BGDARK,m);
  if(scene.fog) scene.fog.color.copy(scene.background);
  if(typeof ground!=='undefined' && ground) ground.material.color.copy(_GNDLIGHT).lerp(_BGDARK,m);   // sink the ground into the backdrop so no lit wedge shows
}

// "instrumented dots" — the few lit nodes that survive while the rest goes dark
const litGroup=new THREE.Group(); scene.add(litGroup); litGroup.visible=false;
litGroup.position.set(0,0,0);   // single-cam focus uses world coords directly
let GAP_FOCUS=new THREE.Vector3();   // world point the GAP camera zooms in on / blur hole tracks
const YEL=0x12368E, RED=0xff2222, METAL=0x1a3326, HOUSE=0x0f2218;  /* emphasis recoloured yellow->light blue (reads on the light map) */
const gapLeds=[], coverEdges=[], gapSensorAnim=[];
function _edgeBetween(a,b){ const cc=(p,q)=>Math.abs(p.x-q.x)<0.6&&Math.abs(p.z-q.z)<0.6;
  return edges.find(e=>(cc(e.A,a)&&cc(e.B,b))||(cc(e.A,b)&&cc(e.B,a))); }
function _led(x,y,z){
  const m=new THREE.Mesh(new THREE.SphereGeometry(0.9,12,12),new THREE.MeshBasicMaterial({color:RED})); m.position.set(x,y,z);
  const g1=new THREE.Mesh(new THREE.SphereGeometry(2.4,12,12),new THREE.MeshBasicMaterial({color:RED,transparent:true,opacity:0.50,blending:THREE.AdditiveBlending,depthWrite:false})); g1.position.set(x,y,z);
  const g2=new THREE.Mesh(new THREE.SphereGeometry(5.0,12,12),new THREE.MeshBasicMaterial({color:RED,transparent:true,opacity:0.18,blending:THREE.AdditiveBlending,depthWrite:false})); g2.position.set(x,y,z);
  litGroup.add(m); litGroup.add(g1); litGroup.add(g2); gapLeds.push(g1); gapLeds.push(g2);
}
function _scan(from,rim){
  const pos=[]; rim.forEach(r=>{pos.push(from.x,from.y,from.z,r.x,r.y,r.z);});
  const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  litGroup.add(new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:YEL,transparent:true,opacity:0.9,depthWrite:false})));
}
function _patch(cx,cz,r,op){
  const outer=new THREE.Mesh(new THREE.CircleGeometry(r*1.6,36),new THREE.MeshBasicMaterial({color:YEL,transparent:true,opacity:op*0.55,side:THREE.DoubleSide,depthWrite:false}));
  outer.rotation.x=-Math.PI/2; outer.position.set(cx,0.4,cz); litGroup.add(outer);
  const m=new THREE.Mesh(new THREE.CircleGeometry(r,36),new THREE.MeshBasicMaterial({color:YEL,transparent:true,opacity:Math.min(1,op*2.4),side:THREE.DoubleSide,depthWrite:false}));
  m.rotation.x=-Math.PI/2; m.position.set(cx,0.6,cz); litGroup.add(m);
}
function _roadStrip(A,B){
  const dx=B.x-A.x,dz=B.z-A.z,L=Math.hypot(dx,dz)||1,ux=dx/L,uz=dz/L,ppx=-uz,ppz=ux;
  [[14,0.08],[9,0.16],[5,0.30]].forEach(([w,op],idx)=>{
    const y=0.7+idx*0.18;
    const p0=[A.x+ppx*w/2,y,A.z+ppz*w/2],p1=[B.x+ppx*w/2,y,B.z+ppz*w/2];
    const p2=[B.x-ppx*w/2,y,B.z-ppz*w/2],p3=[A.x-ppx*w/2,y,A.z-ppz*w/2];
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute([...p0,...p1,...p2,...p0,...p2,...p3],3));
    litGroup.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:YEL,transparent:true,opacity:Math.min(1,op*2.4),side:THREE.DoubleSide,depthWrite:false})));
  });
}
function makeGapLabel(txt){
  const W=300,Hc=100, c=document.createElement('canvas'); c.width=W; c.height=Hc;
  const ctx=c.getContext('2d');
  function draw(dotOn){
    ctx.clearRect(0,0,W,Hc);
    const pad=8, w=W-pad*2, h=Hc-pad*2, rr=h/2, x0=pad, y0=pad;
    ctx.beginPath(); ctx.moveTo(x0+rr,y0);
    ctx.arcTo(x0+w,y0,x0+w,y0+h,rr); ctx.arcTo(x0+w,y0+h,x0,y0+h,rr);
    ctx.arcTo(x0,y0+h,x0,y0,rr); ctx.arcTo(x0,y0,x0+w,y0,rr); ctx.closePath();
    ctx.fillStyle='rgba(14,18,22,0.55)'; ctx.fill();
    ctx.lineWidth=3; ctx.strokeStyle='rgba(226,59,46,0.8)'; ctx.stroke();
    ctx.font='700 44px Inter, Arial, sans-serif';
    const tw=ctx.measureText(txt).width, dotR=10, gap=16, total=dotR*2+gap+tw, sx=(W-total)/2, cyM=Hc/2;
    if(dotOn){ ctx.beginPath(); ctx.arc(sx+dotR,cyM,dotR,0,Math.PI*2);
      ctx.fillStyle='#ff3b30'; ctx.shadowColor='#ff3b30'; ctx.shadowBlur=14; ctx.fill(); ctx.shadowBlur=0; }
    ctx.textAlign='left'; ctx.textBaseline='middle'; ctx.fillStyle='#ffffff';
    ctx.fillText(txt, sx+dotR*2+gap, cyM+2);
  }
  draw(true);
  const tex=new THREE.CanvasTexture(c); tex.minFilter=THREE.LinearFilter; tex.magFilter=THREE.LinearFilter;
  const m=new THREE.SpriteMaterial({map:tex,transparent:true,opacity:0.96,depthTest:false,depthWrite:false});
  const sp=new THREE.Sprite(m); sp.scale.set(2.7,0.9,1);
  sp.userData={draw:draw, tex:tex, dotOn:true};
  return sp;
}
let gapCamLabel=null;
(function buildGapCam(){
  // THE GAP: a single camera. Zoom in on it, highlight the one small area it can see,
  // and (via the #gapfocus overlay) blur + darken everything else — "you see almost none of it."
  const anchor=(function(){
    const ranked=edges.map((e,i)=>i).sort((a,b)=>edges[b].len-edges[a].len);
    const pool=ranked.slice(0, Math.max(1,(ranked.length*0.4)|0));   // longer 40% of roads
    let best=null,bd=Infinity;                                       // ...nearest the city centre
    for(const i of pool){ const e=edges[i]; const mx=(e.A.x+e.B.x)/2,mz=(e.A.z+e.B.z)/2; const d=mx*mx+mz*mz; if(d<bd){bd=d;best=e;} }
    return best;
  })();
  if(!anchor) return;
  const p=anchor.A, look=anchor.B;
  const dx=look.x-p.x,dz=look.z-p.z,L=Math.hypot(dx,dz)||1;
  const ppx=-(dz/L),ppz=(dx/L);                 // perpendicular (pole/arm side + scene-camera side) — kept as-is
  const ux=dx/L,uz=dz/L;                        // forward = along the road toward B (keeps the lit patch ON the road)
  const H=12;
  const metal=new THREE.MeshStandardMaterial({color:0x828c94,roughness:0.6,metalness:0.35,emissive:0x3a424a,emissiveIntensity:0.45});
  const pbx=p.x+ppx*1.5, pbz=p.z+ppz*1.5;
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.32,0.42,H,10),metal); pole.position.set(pbx,H/2,pbz); litGroup.add(pole);
  const arm=new THREE.Mesh(new THREE.BoxGeometry(0.3,0.3,5.0),metal); arm.position.set(pbx-ppx*1.1,H-0.7,pbz-ppz*1.1); arm.rotation.y=Math.atan2(ppx,ppz); litGroup.add(arm);
  const hp=new THREE.Vector3(pbx-ppx*2.4, H-1.0, pbz-ppz*2.4);
  const head=new THREE.Mesh(new THREE.BoxGeometry(1.9,1.35,3.0),new THREE.MeshStandardMaterial({color:0x5b656d,roughness:0.5,metalness:0.2,emissive:0x474f57,emissiveIntensity:0.6}));
  head.position.copy(hp); head.rotation.y=Math.atan2(ux,uz); head.rotation.x=0.5; litGroup.add(head);
  const lens=new THREE.Mesh(new THREE.CylinderGeometry(0.5,0.5,0.5,14),new THREE.MeshBasicMaterial({color:0x05130c}));
  lens.position.set(hp.x+ux*1.3, hp.y-1.1, hp.z+uz*1.3); lens.rotation.set(Math.PI/2+0.5,0,Math.atan2(ux,uz)); litGroup.add(lens);
  // the one patch of road this camera actually sees
  const tgt=new THREE.Vector3(p.x+ux*15, 0.5, p.z+uz*15);
  const up=new THREE.Vector3().subVectors(hp,tgt); const hgt=up.length()||1; up.normalize();
  const cone=new THREE.Mesh(new THREE.CylinderGeometry(0.06,7.5,hgt,24,1,true), new THREE.MeshBasicMaterial({color:RED,transparent:true,opacity:0.14,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}));
  cone.position.copy(hp).add(tgt).multiplyScalar(0.5); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), up); litGroup.add(cone);
  const patch=new THREE.Mesh(new THREE.CircleGeometry(8.0,40), new THREE.MeshBasicMaterial({color:RED,transparent:true,opacity:0.32,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}));
  patch.rotation.x=-Math.PI/2; patch.position.set(tgt.x,0.5,tgt.z); litGroup.add(patch);
  const ring=new THREE.Mesh(new THREE.RingGeometry(7.6,8.5,48), new THREE.MeshBasicMaterial({color:RED,transparent:true,opacity:0.6,side:THREE.DoubleSide,depthWrite:false}));
  ring.rotation.x=-Math.PI/2; ring.position.set(tgt.x,0.55,tgt.z); litGroup.add(ring);
  // "CAM" label on the camera head (replaces the old blinking green LED + halo)
  const camLabel=makeGapLabel("CAM"); gapCamLabel=camLabel;
  camLabel.position.set(hp.x - ux*0.8 - ppx*0.5, hp.y+1.5, hp.z - uz*0.8 - ppz*0.5); litGroup.add(camLabel);
  gapSensorAnim.push({cone:cone,patch:patch,led:null,halo:null,phase:0});
  // 3/4 zoom framed on the MIDPOINT of the camera device + its lit patch (so the device
  // always stays in view). Viewed from the FAR side of the road (-ppx) so the camera reads
  // as looking the opposite way down the street while its coverage patch stays ON the road;
  // the rail-pan (setViewOffset) then nudges it into the clear left of frame.
  const _devG=new THREE.Vector3(hp.x,0,hp.z);
  const _mid=_devG.clone().add(tgt).multiplyScalar(0.5); _mid.y=2.5;        // subject centre
  const _span=_devG.distanceTo(tgt)+18;                                     // device→patch + patch radius/margin
  const _gfov=44;
  const _dist=Math.max(42, _span/(2*Math.tan(_gfov*Math.PI/360)) + 8);
  const _cpos=_mid.clone().addScaledVector(new THREE.Vector3(ppx,0,ppz), -_dist); _cpos.y=20;
  const _look=_mid.clone();
  SECS[1].pos.copy(_cpos);
  SECS[1].tgt.copy(_look);
  SECS[1].fov=_gfov; SECS[1].dim=0.14;
  GAP_FOCUS.set(tgt.x, 3.0, tgt.z);   // dark-overlay hole stays over the lit patch
})();
function setGapCoverage(on){for(const e of coverEdges){if(on){e.overlayMat.color.setHex(YEL);e.overlayMat.opacity=0.82;}else{e.overlayMat.opacity=0;}}}
function pulseGap(now){if(!litGroup.visible)return;const k=0.5+0.5*Math.sin(now/240);for(const g of gapLeds){g.material.opacity=0.16+0.34*k;}
  for(var i=0;i<gapSensorAnim.length;i++){var s=gapSensorAnim[i];var kk=0.5+0.5*Math.sin(now/420+s.phase);
    s.cone.material.opacity=0.10+0.14*kk; s.patch.material.opacity=0.18+0.20*kk; if(s.led)s.led.material.opacity=0.45+0.55*kk; if(s.halo)s.halo.material.opacity=0.12+0.26*kk;}
  if(gapCamLabel){var on=Math.sin(now/300)>0; if(on!==gapCamLabel.userData.dotOn){gapCamLabel.userData.dotOn=on; gapCamLabel.userData.draw(on); gapCamLabel.userData.tex.needsUpdate=true;}}}
// GAP focus: project the one visible area to screen space so the blur/dark overlay keeps a sharp hole over it
const GAPFOCUS_EL=document.getElementById('gapfocus');
const _gfv=new THREE.Vector3();
const _ffv=new THREE.Vector3();
window.__ffProject=function(x,y,z){ _ffv.set(x,y,z).project(camera);
  return { x:(_ffv.x*0.5+0.5)*innerWidth, y:(-_ffv.y*0.5+0.5)*innerHeight, vis:(_ffv.z<1) }; };
window.__ffUnproject=function(sx,sy,gy){ const v=new THREE.Vector3((sx/innerWidth)*2-1, -(sy/innerHeight)*2+1, 0.5);
  v.unproject(camera); const dir=v.sub(camera.position).normalize(); const g=(gy==null?0.6:gy);
  const t=(g-camera.position.y)/dir.y; return camera.position.clone().add(dir.multiplyScalar(t)); };
(function buildFfOrigins(){ if(!edges||!edges.length) return;
  const ord=edges.map((e,i)=>i).sort((a,b)=>edges[b].len-edges[a].len);   // longest, spread
  const out=[]; const step=Math.max(1,(ord.length/120)|0);
  for(let k=0;k<ord.length&&out.length<24;k+=step){ const e=edges[ord[k]]; out.push({x:e.A.x,y:0.6,z:e.A.z}); }
  window.__ffOrigins=out;
})();

function updateGapFocus(){
  if(!GAPFOCUS_EL || curSec!==1) return;
  _gfv.copy(GAP_FOCUS).project(camera);
  const x=(_gfv.x*0.5+0.5)*innerWidth, y=(-_gfv.y*0.5+0.5)*innerHeight;
  GAPFOCUS_EL.style.setProperty('--fx', x.toFixed(1)+'px');
  GAPFOCUS_EL.style.setProperty('--fy', y.toFixed(1)+'px');
}
// white text-focus vignette, positioned over each section's copy (hero = localized to the headline only)
const TEXTFOCUS_EL=document.getElementById('textfocus');
const TEXT_FOCUS_SECS=new Set([4,5,6,7,8,9,10,11]);   // light content sections only — FOUNDATION (3) is dark, no overlay needed
function applyTextFocus(i){
  if(!TEXTFOCUS_EL) return;
  TEXTFOCUS_EL.classList.toggle('show', TEXT_FOCUS_SECS.has(i));
}

// WHY-NOW: wave intro then persistent yellow network glow
let whyNowActive=false, whyNowWave=0;
function startFlood(){ whyNowActive=true; whyNowWave=0; }
function stopFlood(){ whyNowActive=false; for(const e of edges){if(e.cong<0.01&&e.cure<0.01)e.overlayMat.opacity=0;} }
function updateFlood(dt){
  if(!whyNowActive) return;
  whyNowWave=Math.min(1,whyNowWave+dt*0.6);
  const maxD=WORLD_R;
  for(const e of edges){ if(e.cong>0.01||e.cure>0.01) continue;
    const mx=(e.A.x+e.B.x)/2,mz=(e.A.z+e.B.z)/2; const d=Math.hypot(mx,mz)/maxD;
    const wavePeak=Math.max(0,1-Math.abs(whyNowWave-d)*6);
    const settled=whyNowWave>0.95?0.55:0;
    const op=Math.max(settled,wavePeak*0.92);
    if(op>0.01){e.overlayMat.color.setHex(0x12368E); e.overlayMat.opacity=op;}
  }
}

// sensor halos for FUSION (created once, then toggled)
let sensorGroup=null, _sensorAnim=[];
function showSensors(){
  if(sensorGroup){ sensorGroup.visible=true; return; }
  sensorGroup=new THREE.Group(); scene.add(sensorGroup); _sensorAnim=[];
  const anchor=pickGraphEdges(1)[0]; if(!anchor) return;
  const node=anchor.a;
  const inc=(adj[node]||[]).slice(0,3); if(!inc.length) return;
  const center=anchor.A.clone();
  inc.forEach(function(ei){
    const e=edges[ei];
    const start=(e.a===node)? e.A : e.B;
    const other=(e.a===node)? e.B : e.A;
    const dx=other.x-start.x, dz=other.z-start.z, L=Math.hypot(dx,dz)||1, ux=dx/L, uz=dz/L, ppx=-uz, ppz=ux;
    const rp=new THREE.Vector3(start.x+ux*11, 0, start.z+uz*11);
    const H=8, pbx=rp.x+ppx*4, pbz=rp.z+ppz*4;
    const metal=new THREE.MeshStandardMaterial({color:0x707b83,roughness:0.6,metalness:0.35});
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.22,H,10),metal); pole.position.set(pbx,H/2,pbz); sensorGroup.add(pole);
    const arm=new THREE.Mesh(new THREE.BoxGeometry(0.14,0.14,4.4),metal); arm.position.set(pbx-ppx*2,H-0.5,pbz-ppz*2); arm.rotation.y=Math.atan2(ppx,ppz); sensorGroup.add(arm);
    const hp=new THREE.Vector3(pbx-ppx*4, H-0.7, pbz-ppz*4);
    const head=new THREE.Mesh(new THREE.BoxGeometry(0.85,0.6,1.35), new THREE.MeshStandardMaterial({color:0x222a30,roughness:0.5,metalness:0.2}));
    head.position.copy(hp); head.rotation.y=Math.atan2(ux,uz); head.rotation.x=0.55; sensorGroup.add(head);
    const lens=new THREE.Mesh(new THREE.CylinderGeometry(0.24,0.24,0.32,14), new THREE.MeshBasicMaterial({color:0x05130c}));
    lens.position.set(hp.x+ux*0.6, hp.y-0.55, hp.z+uz*0.6); lens.rotation.set(Math.PI/2+0.55,0,Math.atan2(ux,uz)); sensorGroup.add(lens);
    const tgt=new THREE.Vector3(rp.x+ux*7, 0.4, rp.z+uz*7);
    const up=new THREE.Vector3().subVectors(hp,tgt); const hgt=up.length()||1; up.normalize();
    const cone=new THREE.Mesh(new THREE.CylinderGeometry(0.05,5.0,hgt,22,1,true), new THREE.MeshBasicMaterial({color:0x3F8EFC,transparent:true,opacity:0.15,side:THREE.DoubleSide,depthWrite:false}));
    cone.position.copy(hp).add(tgt).multiplyScalar(0.5);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), up); sensorGroup.add(cone);
    const patch=new THREE.Mesh(new THREE.CircleGeometry(5.2,30), new THREE.MeshBasicMaterial({color:0x2E8F5F,transparent:true,opacity:0.28,side:THREE.DoubleSide,depthWrite:false}));
    patch.rotation.x=-Math.PI/2; patch.position.set(tgt.x,0.45,tgt.z); sensorGroup.add(patch);
    const led=new THREE.Mesh(new THREE.SphereGeometry(0.2,10,10), new THREE.MeshBasicMaterial({color:0xB8F5D2,transparent:true}));
    led.position.set(hp.x,hp.y+0.95,hp.z); sensorGroup.add(led);
    _sensorAnim.push({cone:cone,patch:patch,led:led,phase:Math.random()*6.28});
    center.add(rp);
  });
  center.multiplyScalar(1/(inc.length+1));
  // zoom the FUSION camera down to street level on this junction
  SECS[4].pos.set(center.x+30, 38, center.z+58);
  SECS[4].tgt.set(center.x, 9, center.z);
  SECS[4].fov=50;
}
function tickSensors(now){
  if(!sensorGroup||!sensorGroup.visible) return;
  for(var i=0;i<_sensorAnim.length;i++){ var s=_sensorAnim[i]; var k=0.5+0.5*Math.sin(now/420+s.phase);
    s.cone.material.opacity=0.09+0.16*k; s.patch.material.opacity=0.18+0.22*k; s.led.material.opacity=0.45+0.55*k; }
}
function hideSensors(){ if(sensorGroup) sensorGroup.visible=false; }

// ── FUSION: insights placed ON the map (canvas-sprite chips) instead of a side card ──
let insightGroup=null;
function makeInsightTag(value, unit, label, accent){
  const W=440, Hc=150, c=document.createElement('canvas'); c.width=W; c.height=Hc; const ctx=c.getContext('2d');
  const pad=10, w=W-pad*2, h=Hc-pad*2, rr=22, x0=pad, y0=pad;
  ctx.beginPath(); ctx.moveTo(x0+rr,y0);
  ctx.arcTo(x0+w,y0,x0+w,y0+h,rr); ctx.arcTo(x0+w,y0+h,x0,y0+h,rr);
  ctx.arcTo(x0,y0+h,x0,y0,rr); ctx.arcTo(x0,y0,x0+w,y0,rr); ctx.closePath();
  ctx.fillStyle='rgba(255,255,255,0.97)'; ctx.fill();
  ctx.lineWidth=2; ctx.strokeStyle='rgba(15,42,29,0.10)'; ctx.stroke();
  ctx.fillStyle=accent; ctx.fillRect(x0+16, y0+20, 6, h-40);                          // accent bar
  ctx.textAlign='left'; ctx.textBaseline='alphabetic';
  ctx.fillStyle='#7c8a82'; ctx.font='600 26px Inter, Arial, sans-serif'; ctx.fillText(label.toUpperCase(), x0+38, y0+46);
  ctx.fillStyle='#0f2a1d'; ctx.font='800 60px Inter, Arial, sans-serif'; ctx.fillText(value, x0+38, y0+112);
  if(unit){ const vw=ctx.measureText(value).width; ctx.fillStyle='#9aa6a0'; ctx.font='500 26px Inter, Arial, sans-serif'; ctx.fillText(unit, x0+38+vw+10, y0+112); }
  const tex=new THREE.CanvasTexture(c); tex.minFilter=THREE.LinearFilter; tex.magFilter=THREE.LinearFilter;
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex, transparent:true, depthTest:false, depthWrite:false}));
  sp.scale.set(W/Hc*5.2, 5.2, 1);
  return sp;
}
let _flow=null, _glowTex=null;
function _softTex(){ if(_glowTex) return _glowTex; const cc=document.createElement('canvas'); cc.width=cc.height=64; const cx=cc.getContext('2d');
  const g=cx.createRadialGradient(32,32,0,32,32,32); g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(0.4,'rgba(255,255,255,0.55)'); g.addColorStop(1,'rgba(255,255,255,0)');
  cx.fillStyle=g; cx.fillRect(0,0,64,64); _glowTex=new THREE.CanvasTexture(cc); return _glowTex; }
function _cong(i){ const s=Math.sin(i*12.9898)*43758.5453, h=s-Math.floor(s); return h<0.62? h*0.30 : h<0.88? 0.34+(h-0.62)*1.0 : Math.min(1,0.7+(h-0.88)*2.4); }
function _congCol(c){ return c>0.66?0xE0473E : c>0.34?0xF0B429 : 0x2E8F5F; }
function makeHotspotPin(title, sub, accent){
  const W=380, Hc=132, c=document.createElement('canvas'); c.width=W; c.height=Hc; const ctx=c.getContext('2d');
  const pad=10, w=W-pad*2, h=Hc-pad*2, rr=20, x0=pad, y0=pad;
  ctx.beginPath(); ctx.moveTo(x0+rr,y0); ctx.arcTo(x0+w,y0,x0+w,y0+h,rr); ctx.arcTo(x0+w,y0+h,x0,y0+h,rr); ctx.arcTo(x0,y0+h,x0,y0,rr); ctx.arcTo(x0,y0,x0+w,y0,rr); ctx.closePath();
  ctx.fillStyle='rgba(255,255,255,0.97)'; ctx.fill(); ctx.lineWidth=2; ctx.strokeStyle='rgba(15,42,29,0.10)'; ctx.stroke();
  ctx.textAlign='left'; ctx.textBaseline='alphabetic';
  ctx.beginPath(); ctx.arc(x0+34,y0+40,9,0,Math.PI*2); ctx.fillStyle=accent; ctx.fill();
  ctx.fillStyle='#5d6b63'; ctx.font='700 28px Inter, Arial, sans-serif'; ctx.fillText(title.toUpperCase(), x0+52, y0+50);
  ctx.fillStyle='#0f2a1d'; ctx.font='800 48px Inter, Arial, sans-serif'; ctx.fillText(sub, x0+34, y0+104);
  const tex=new THREE.CanvasTexture(c); tex.minFilter=THREE.LinearFilter; tex.magFilter=THREE.LinearFilter;
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex, transparent:true, depthTest:false, depthWrite:false})); sp.scale.set(W/Hc*5.4, 5.4, 1); return sp;
}
function showInsights(){
  if(insightGroup){ insightGroup.visible=true; return; }
  insightGroup=new THREE.Group(); scene.add(insightGroup);
  if(!edges.length) return;
  const ROADY=(typeof ROAD_Y!=='undefined'?ROAD_Y:0.12), tex=_softTex();
  const order=edges.map((e,i)=>i).sort((a,b)=>edges[b].len-edges[a].len);
  const pick=order.slice(0, Math.min(80, order.length));   // major roads only — keep it readable
  // comet pulses (speed: fast on free roads, crawling on jams)
  const pulses=[]; pick.forEach(function(ei){ const e=edges[ei], c=_cong(ei), n=Math.max(1,Math.min(4,Math.round(e.len/14)));
    for(let k=0;k<n;k++) pulses.push({ei:ei, c:c, p:k/n, spd:0.5*(1-0.8*c)+0.05}); });
  const P=pulses.length, pos=new Float32Array(P*3), col=new Float32Array(P*3), tc=new THREE.Color();
  for(let i=0;i<P;i++){ tc.setHex(_congCol(pulses[i].c)); col[i*3]=tc.r; col[i*3+1]=tc.g; col[i*3+2]=tc.b; }
  const pg=new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos,3)); pg.setAttribute('color', new THREE.BufferAttribute(col,3));
  const pts=new THREE.Points(pg, new THREE.PointsMaterial({size:3.6, map:tex, vertexColors:true, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, sizeAttenuation:true})); insightGroup.add(pts);
  // severity glow on the worst segments
  const halos=[]; pick.forEach(function(ei){ const c=_cong(ei); if(c<=0.66) return; const e=edges[ei], mx=(e.A.x+e.B.x)/2, mz=(e.A.z+e.B.z)/2;
    const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex, color:0xE0473E, transparent:true, opacity:0.5, depthWrite:false, blending:THREE.AdditiveBlending}));
    sp.position.set(mx, ROADY+0.6, mz); sp.scale.set(11,11,1); insightGroup.add(sp); halos.push(sp); });
  // 2 hotspot pins on the reddest, well-separated junctions
  const red=pick.map(ei=>({ei:ei,c:_cong(ei)})).sort((a,b)=>b.c-a.c), chosen=[];
  for(const r of red){ if(chosen.length>=2) break; const e=edges[r.ei], mx=(e.A.x+e.B.x)/2, mz=(e.A.z+e.B.z)/2;
    if(chosen.some(ch=>Math.hypot(ch.x-mx,ch.z-mz)<45)) continue; chosen.push({x:mx,z:mz}); }
  const pinData=[{t:'Jam',s:'92% · +9 min',a:'#E0473E'}, {t:'Slow',s:'31 km/h',a:'#F0B429'}];
  chosen.forEach(function(ch,idx){ const d=pinData[idx]||pinData[0];
    const pin=makeHotspotPin(d.t,d.s,d.a); pin.position.set(ch.x, 15, ch.z); insightGroup.add(pin);
    insightGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(ch.x,ROADY+0.4,ch.z), new THREE.Vector3(ch.x,11.5,ch.z)]), new THREE.LineBasicMaterial({color:0x223322, transparent:true, opacity:0.45})));
    const dot=new THREE.Mesh(new THREE.CircleGeometry(1.1,20), new THREE.MeshBasicMaterial({color:d.a})); dot.rotation.x=-Math.PI/2; dot.position.set(ch.x,ROADY+0.45,ch.z); insightGroup.add(dot); });
  _flow={pulses:pulses, pos:pos, attr:pg.attributes.position, halos:halos, roady:ROADY};
  buildCanopy();
}
function hideInsights(){ if(insightGroup) insightGroup.visible=false; }
let _rpGroup=null, _rp=null;
function showRoadPulses(){
  if(_rpGroup){ _rpGroup.visible=true; return; }
  if(!edges.length) return;
  _rpGroup=new THREE.Group(); scene.add(_rpGroup);
  const tex=_softTex();
  // per-edge congestion + colour, cached once
  const EC=edges.length, eCong=new Float32Array(EC), eR=new Float32Array(EC), eG=new Float32Array(EC), eB=new Float32Array(EC), tc=new THREE.Color();
  for(let i=0;i<EC;i++){ const c=_cong(i); eCong[i]=c; tc.setHex(_congCol(c)); eR[i]=tc.r; eG[i]=tc.g; eB[i]=tc.b; }
  // circles seeded on the longer roads; they then flow node-to-node across the network
  const order=edges.map((e,i)=>i).sort((a,b)=>edges[b].len-edges[a].len);
  const seed=order.slice(0, Math.min(140, order.length));
  const NCOMET=Math.min(90, seed.length), TL=11;        // TL = points per circle (head + fading tail)
  const comets=[];
  for(let k=0;k<NCOMET;k++){ const ei=seed[k%seed.length]; comets.push({ei:ei, fwd:Math.random()<0.5, p:Math.random(), ph:Math.random()*6.283}); }
  const P=NCOMET*TL, pos=new Float32Array(P*3), col=new Float32Array(P*3);
  const pg=new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(pos,3)); pg.setAttribute("color", new THREE.BufferAttribute(col,3));
  _rpGroup.add(new THREE.Points(pg, new THREE.PointsMaterial({size:4.8, map:tex, vertexColors:true, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, sizeAttenuation:true})));
  _rp={comets:comets, TL:TL, pos:pos, col:col, pAttr:pg.attributes.position, cAttr:pg.attributes.color, roady:ROAD_Y, eCong:eCong, eR:eR, eG:eG, eB:eB};
}
function hideRoadPulses(){ if(_rpGroup) _rpGroup.visible=false; }
function tickRoadPulses(now, dt){
  if(!_rpGroup || !_rpGroup.visible || !_rp) return;
  const cm=_rp.comets, TL=_rp.TL, pos=_rp.pos, col=_rp.col, y=_rp.roady+0.4;
  const eCong=_rp.eCong, eR=_rp.eR, eG=_rp.eG, eB=_rp.eB;
  let w=0;
  for(let k=0;k<cm.length;k++){ const o=cm[k]; let e=edges[o.ei];
    const c=eCong[o.ei], spd=0.55*(1-0.85*c)+0.05;     // slows to a crawl crossing a red (jammed) road
    o.p+=spd*dt;
    if(o.p>1){ o.p-=1; const arrive=o.fwd?e.b:e.a, list=adj[arrive]||[];
      let nxt=o.ei; if(list.length){ for(let t=0;t<5;t++){ const cand=list[(Math.random()*list.length)|0]; if(cand!==o.ei){ nxt=cand; break; } } }
      o.ei=nxt; e=edges[nxt]; o.fwd=(e.a===arrive); }
    const ax=o.fwd?e.A.x:e.B.x, az=o.fwd?e.A.z:e.B.z, bx=o.fwd?e.B.x:e.A.x, bz=o.fwd?e.B.z:e.A.z;
    const dx=bx-ax, dz=bz-az, cr=eR[o.ei], cg=eG[o.ei], cb=eB[o.ei];
    const span=0.55, blink=0.5+0.5*Math.sin(now*0.013+o.ph);   // head pulses / blinks
    for(let j=0;j<TL;j++){ const frac=TL>1?j/(TL-1):1;          // 0 = back of tail, 1 = head
      let pp=o.p-(1-frac)*span; if(pp<0)pp=0;
      const idx=(w+j)*3;
      pos[idx]=ax+dx*pp; pos[idx+1]=y; pos[idx+2]=az+dz*pp;
      let b=0.06+0.94*Math.pow(frac,1.8);                       // bright saturated head, faded tail behind
      if(frac>0.82) b*=(0.55+0.45*blink);                       // the front blinks
      col[idx]=cr*b; col[idx+1]=cg*b; col[idx+2]=cb*b; }
    w+=TL; }
  _rp.pAttr.needsUpdate=true; _rp.cAttr.needsUpdate=true;
}

// ---- ENTERPRISE: highlight the CityPulse "Degrading Roads" corridor on the map ----
// (Connaught Place: Inner Circle -> Sansad Marg). Driven via e.cong so it reuses the
// red overlay + car-jam pipeline: the corridor glows red and its traffic visibly slows.
let _entRoute=null;
function buildEntRoute(){
  if(_entRoute || !edges.length) return;
  let start=-1, best=0;                                    // pick a long, central road as the corridor head
  for(let i=0;i<edges.length;i++){ const e=edges[i]; const cx=(e.A.x+e.B.x)/2, cz=(e.A.z+e.B.z)/2;
    if(Math.hypot(cx,cz)<95 && e.len>best){ best=e.len; start=i; } }
  if(start<0){ for(let i=0;i<edges.length;i++) if(edges[i].len>best){ best=edges[i].len; start=i; } }
  const chain=[start], used=new Set([start]); let node=edges[start].b;
  for(let s=0;s<8;s++){                                    // walk a connected run of streets to form the corridor
    const list=(adj[node]||[]).filter(x=>!used.has(x)); if(!list.length) break;
    list.sort((a,b)=>edges[b].len-edges[a].len); const nx=list[0];
    used.add(nx); chain.push(nx); node = edges[nx].a===node ? edges[nx].b : edges[nx].a;
  }
  _entRoute={chain:chain};
}
function holdEntRoute(now){                                // re-assert each frame (the cong loop decays it)
  if(curSec!==11) return; buildEntRoute(); if(!_entRoute) return;
  const lvl=0.72+0.18*Math.sin(now*0.0035);               // breathing deep-red on the degrading corridor
  for(const i of _entRoute.chain) edges[i].cong=lvl;
}

// ---- ENTERPRISE: CityPulse "Alert Count" — scatter warning markers over the congested/orange roads ----
let _alTex=null;
function _alertTex(){
  if(_alTex) return _alTex;
  const c=document.createElement('canvas'); c.width=c.height=64; const x=c.getContext('2d');
  x.translate(32,36);
  x.beginPath(); x.moveTo(0,-27); x.lineTo(28,21); x.lineTo(-28,21); x.closePath();
  x.lineJoin='round'; x.lineWidth=5; x.fillStyle='#F4A623'; x.strokeStyle='#6b3d00'; x.fill(); x.stroke();
  x.fillStyle='#3a2400'; x.fillRect(-3,-13,6,17); x.beginPath(); x.arc(0,11,3.6,0,7); x.fill();
  _alTex=new THREE.CanvasTexture(c); return _alTex;
}
let _entAlerts=null;
function showEntAlerts(){
  if(_entAlerts){ _entAlerts.group.visible=true; return; }
  if(!edges.length) return;
  const tex=_alertTex();
  const cand=[]; for(let i=0;i<edges.length;i++){ if(_cong(i)>0.46) cand.push(i); }   // amber/orange/red roads
  if(!cand.length) return;
  const N=Math.min(39, cand.length), grp=new THREE.Group(); grp.renderOrder=4; scene.add(grp);
  const sprites=[];
  for(let k=0;k<N;k++){ const ei=cand[(k*7+3)%cand.length], e=edges[ei], p=0.18+0.64*Math.random();
    const x=e.A.x+(e.B.x-e.A.x)*p, z=e.A.z+(e.B.z-e.A.z)*p;
    const m=new THREE.SpriteMaterial({map:tex, transparent:true, depthWrite:false, depthTest:false});
    const s=new THREE.Sprite(m); s.position.set(x, ROAD_Y+3.0+Math.random()*2, z); s.scale.set(0.001,0.001,1);
    grp.add(s); sprites.push({s:s, ph:Math.random()*6.283, base:5.0+Math.random()*2.4});
  }
  _entAlerts={group:grp, sprites:sprites};
}
function hideEntAlerts(){ if(_entAlerts) _entAlerts.group.visible=false; }
function tickEntAlerts(now){
  if(!_entAlerts || !_entAlerts.group.visible) return;
  for(const a of _entAlerts.sprites){ const b=0.5+0.5*Math.sin(now*0.006+a.ph);   // each blinks on its own phase
    const sc=a.base*(0.7+0.4*b); a.s.scale.set(sc,sc,1); a.s.material.opacity=0.4+0.6*b; }
}
// ── dark-blue sensor canopy: cameras + traffic lights + phones-on-cars interlinked into one grid ──
let _canopy=null, _phoneTex=null;
function _phoneIcon(){ if(_phoneTex) return _phoneTex; const c=document.createElement('canvas'); c.width=c.height=64; const x=c.getContext('2d');
  x.fillStyle='#ffffff'; x.strokeStyle='#1E40AF'; x.lineWidth=4; const r=15;
  x.beginPath(); x.moveTo(9+r,9); x.arcTo(55,9,55,55,r); x.arcTo(55,55,9,55,r); x.arcTo(9,55,9,9,r); x.arcTo(9,9,55,9,r); x.closePath(); x.fill(); x.stroke();
  x.fillStyle='#1E40AF'; const pw=15, ph=25, px=32-pw/2, py=32-ph/2;
  x.beginPath(); x.moveTo(px+3,py); x.arcTo(px+pw,py,px+pw,py+ph,3); x.arcTo(px+pw,py+ph,px,py+ph,3); x.arcTo(px,py+ph,px,py,3); x.arcTo(px,py,px+pw,py,3); x.closePath(); x.fill();
  x.fillStyle='#ffffff'; x.fillRect(px+3,py+4,pw-6,ph-9);
  _phoneTex=new THREE.CanvasTexture(c); _phoneTex.minFilter=THREE.LinearFilter; return _phoneTex; }
function _iconBg(x){ x.fillStyle='#ffffff'; x.strokeStyle='#1E40AF'; x.lineWidth=4; const r=15;
  x.beginPath(); x.moveTo(9+r,9); x.arcTo(55,9,55,55,r); x.arcTo(55,55,9,55,r); x.arcTo(9,55,9,9,r); x.arcTo(9,9,55,9,r); x.closePath(); x.fill(); x.stroke(); }
let _camTex=null, _lightTex=null;
function _camIcon(){ if(_camTex) return _camTex; const c=document.createElement('canvas'); c.width=c.height=64; const x=c.getContext('2d'); _iconBg(x);
  x.fillStyle='#1E40AF';
  x.beginPath(); x.moveTo(17,28); x.lineTo(38,28); x.lineTo(38,33); x.lineTo(46,29); x.lineTo(46,43); x.lineTo(38,39); x.lineTo(38,44); x.lineTo(17,44); x.closePath(); x.fill();   // camera body + viewfinder
  x.beginPath(); x.arc(26,36,5,0,Math.PI*2); x.fillStyle='#ffffff'; x.fill(); x.lineWidth=2.5; x.strokeStyle='#1E40AF'; x.stroke();   // lens
  _camTex=new THREE.CanvasTexture(c); _camTex.minFilter=THREE.LinearFilter; return _camTex; }
function _lightIcon(){ if(_lightTex) return _lightTex; const c=document.createElement('canvas'); c.width=c.height=64; const x=c.getContext('2d'); _iconBg(x);
  x.fillStyle='#1E40AF'; const r=5; x.beginPath(); x.moveTo(26+r,16); x.arcTo(38,16,38,48,r); x.arcTo(38,48,26,48,r); x.arcTo(26,48,26,16,r); x.arcTo(26,16,38,16,r); x.closePath(); x.fill();   // housing
  const cols=['#E0473E','#F0B429','#2E8F5F']; for(let k=0;k<3;k++){ x.beginPath(); x.arc(32,23+k*9,3.4,0,Math.PI*2); x.fillStyle=cols[k]; x.fill(); }   // R/A/G lamps
  _lightTex=new THREE.CanvasTexture(c); _lightTex.minFilter=THREE.LinearFilter; return _lightTex; }
let _dotTexC=null;
function _dotTex(){ if(_dotTexC) return _dotTexC; const c=document.createElement('canvas'); c.width=c.height=32; const x=c.getContext('2d');
  x.beginPath(); x.arc(16,16,11,0,Math.PI*2); x.fillStyle='#ffffff'; x.fill(); _dotTexC=new THREE.CanvasTexture(c); _dotTexC.minFilter=THREE.LinearFilter; return _dotTexC; }
function buildCanopy(){
  if(!insightGroup || !edges.length) return;
  const tex=_softTex(), DBLUE=0x1E3A8A, ACC=0x2563EB;
  const HGT={light:8, cam:10, sensor:3};
  const sites=pickGraphEdges(12).map((e,i)=>({x:(e.A.x+e.B.x)/2, z:(e.A.z+e.B.z)/2, kind:['light','cam','sensor'][i%3]}));
  if(sites.length<4) return;
  const nodes=sites.map(s=>({x:s.x, y:HGT[s.kind], z:s.z, kind:s.kind, v:new THREE.Vector3(s.x,HGT[s.kind],s.z)}));
  const sensNodes=nodes.filter(n=>n.kind!=='light');   // cameras + sensors
  const lightNodes=nodes.filter(n=>n.kind==='light');
  const blinks=[];
  // ground hardware + icons
  sites.forEach((s,i)=>{ const n=nodes[i];
    const dot=new THREE.Mesh(new THREE.SphereGeometry(0.85,12,12), new THREE.MeshBasicMaterial({color:0x1E40AF, transparent:true, opacity:1, depthWrite:false})); dot.position.set(n.x,n.y,n.z); insightGroup.add(dot); blinks.push({m:dot.material, ph:Math.random()*6.28});
    if(s.kind==='cam'){
      const metal=new THREE.MeshStandardMaterial({color:0x707b83, roughness:0.6, metalness:0.35});
      const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.24,9,10), metal); pole.position.set(s.x,4.5,s.z); insightGroup.add(pole);
      const head=new THREE.Mesh(new THREE.BoxGeometry(1.0,0.7,1.5), new THREE.MeshStandardMaterial({color:0x222a30, roughness:0.5, metalness:0.25})); head.position.set(s.x,9,s.z); head.rotation.x=0.5; insightGroup.add(head);
      const badge=new THREE.Sprite(new THREE.SpriteMaterial({map:_camIcon(), transparent:true, depthTest:false, depthWrite:false})); badge.position.set(s.x,11.2,s.z); badge.scale.set(4.6,4.6,1); insightGroup.add(badge);
    } else if(s.kind==='light'){
      const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.13,0.16,7,8), new THREE.MeshStandardMaterial({color:0x3a4048, roughness:0.6, metalness:0.4})); pole.position.set(s.x,3.5,s.z); insightGroup.add(pole);
      const box=new THREE.Mesh(new THREE.BoxGeometry(0.5,1.5,0.5), new THREE.MeshStandardMaterial({color:0x15191d})); box.position.set(s.x,6.6,s.z); insightGroup.add(box);
      const cols=[0xE0473E,0xF0B429,0x2E8F5F]; for(let k=0;k<3;k++){ const d=new THREE.Mesh(new THREE.SphereGeometry(0.17,10,10), new THREE.MeshBasicMaterial({color:cols[k], transparent:true, opacity:k===2?1:0.22})); d.position.set(s.x+0.28, 7.05-k*0.45, s.z); insightGroup.add(d); }
      const badge=new THREE.Sprite(new THREE.SpriteMaterial({map:_lightIcon(), transparent:true, depthTest:false, depthWrite:false})); badge.position.set(s.x,8.6,s.z); badge.scale.set(4.6,4.6,1); insightGroup.add(badge);
    } else {
      const disc=new THREE.Mesh(new THREE.CircleGeometry(3.2,24), new THREE.MeshBasicMaterial({color:0x2554D6, transparent:true, opacity:0.32, side:THREE.DoubleSide, depthWrite:false})); disc.rotation.x=-Math.PI/2; disc.position.set(s.x,0.55,s.z); insightGroup.add(disc);
    }
  });
  // STATIC WEB — curved dashed arcs between nearby nodes (the connected-graph look)
  function arcPts(a,b){ const mid=new THREE.Vector3((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);
    const dist=Math.hypot(b.x-a.x,b.z-a.z); mid.y += Math.max(3, Math.min(14, dist*0.14));
    return new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone()).getPoints(22); }
  const arcs=[], seen={}, glowPts=[];
  nodes.forEach((n,i)=>{ nodes.map((m,j)=>({j:j,d:(m.x-n.x)*(m.x-n.x)+(m.z-n.z)*(m.z-n.z)})).filter(o=>o.j!==i).sort((a,b)=>a.d-b.d).slice(0,4)
    .forEach(o=>{ const k=i<o.j?i+'_'+o.j:o.j+'_'+i; if(seen[k])return; seen[k]=1;
      const pts=arcPts(n.v, nodes[o.j].v);
      const ln=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({color:0x0C1A45, transparent:true, opacity:0.8, dashSize:2.4, gapSize:2.0})); ln.computeLineDistances(); insightGroup.add(ln); (window.__webObjs=window.__webObjs||[]).push(ln);
      for(let g=0;g<pts.length;g++) glowPts.push(pts[g].x,pts[g].y,pts[g].z);
      arcs.push({pts:pts, t:Math.random(), spd:0.16+Math.random()*0.16}); }); });
  // small crisp pulses gliding along the web (no big smeary glow)
  const apos=new Float32Array(arcs.length*3), ageo=new THREE.BufferGeometry(); ageo.setAttribute('position', new THREE.BufferAttribute(apos,3));
  { const _ap=new THREE.Points(ageo, new THREE.PointsMaterial({size:2.6, map:_dotTex(), color:0x2554D6, transparent:true, opacity:0.95, depthWrite:false, sizeAttenuation:true})); insightGroup.add(_ap); (window.__webObjs=window.__webObjs||[]).push(_ap); }
  // DYNAMIC WEB — phones on cars, each linked to nearest sensor + nearest light (lights<->cars<->sensors)
  const picon=_phoneIcon(), phones=[], step=Math.max(1,(CARN/6)|0);
  function dline(){ const g=new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6),3));
    const l=new THREE.Line(g, new THREE.LineDashedMaterial({color:0x10286E, transparent:true, opacity:0.7, dashSize:1.8, gapSize:1.5})); insightGroup.add(l); (window.__webObjs=window.__webObjs||[]).push(l); return {l:l, g:g}; }
  for(let ci=0; ci<CARN && phones.length<6; ci+=step){
    const ic=new THREE.Sprite(new THREE.SpriteMaterial({map:picon, transparent:true, depthTest:false, depthWrite:false})); ic.scale.set(3.2,3.2,1); ic.position.set(0,-999,0); insightGroup.add(ic);
    const rg=new THREE.Mesh(new THREE.RingGeometry(1.2,1.7,32), new THREE.MeshBasicMaterial({color:0x2554D6, transparent:true, opacity:0.7, side:THREE.DoubleSide, depthWrite:false})); rg.rotation.x=-Math.PI/2; rg.position.set(0,-999,0); insightGroup.add(rg);
    phones.push({ci:ci, ic:ic, rg:rg, ph:Math.random(), toS:dline(), toL:dline()});
  }
  _canopy={arcs:arcs, apos:apos, aAttr:ageo.attributes.position, phones:phones, sensNodes:sensNodes, lightNodes:lightNodes, blinks:blinks};
}
function _nearest(list,x,z){ let bn=null,bd=Infinity; for(let j=0;j<list.length;j++){ const n=list[j], d=(n.x-x)*(n.x-x)+(n.z-z)*(n.z-z); if(d<bd){bd=d; bn=n;} } return bn; }
function _setSeg(seg, x,y,z, n){ const p=seg.g.attributes.position.array;
  p[0]=x; p[1]=y; p[2]=z; if(n){ p[3]=n.x; p[4]=n.y; p[5]=n.z; } else { p[3]=x; p[4]=y; p[5]=z; }
  seg.g.attributes.position.needsUpdate=true; seg.l.computeLineDistances(); }
let policeGroup=null, _polRings=[], _polTex={};
function _incTex(kind){ if(_polTex[kind]) return _polTex[kind]; const S=128, c=document.createElement('canvas'); c.width=c.height=S; const x=c.getContext('2d');
  x.beginPath(); x.arc(64,64,42,0,Math.PI*2); x.fillStyle='#C62828'; x.fill(); x.lineWidth=8; x.strokeStyle='rgba(255,255,255,0.96)'; x.stroke();
  x.fillStyle='#ffffff';
  if(kind==='crash'){
    x.beginPath(); x.moveTo(38,80); x.lineTo(38,68); x.lineTo(48,68); x.lineTo(56,54); x.lineTo(80,54); x.lineTo(86,68); x.lineTo(92,70); x.lineTo(92,80); x.closePath(); x.fill();
    x.fillStyle='#C62828'; x.beginPath(); x.arc(52,82,6.5,0,Math.PI*2); x.fill(); x.beginPath(); x.arc(80,82,6.5,0,Math.PI*2); x.fill();
  } else {
    x.beginPath(); x.moveTo(72,24); x.lineTo(42,70); x.lineTo(60,70); x.lineTo(52,104); x.lineTo(88,54); x.lineTo(68,54); x.lineTo(78,24); x.closePath(); x.fill();
  }
  const t=new THREE.CanvasTexture(c); t.minFilter=THREE.LinearFilter; t.anisotropy=4; _polTex[kind]=t; return t; }
const POLICE_ALERTS=[
  {name:"Jangli Maharaj Road",                  delay:"+9m", spd:"7 km/h", type:"Congestion", crash:false},
  {name:"Rani Laxmi Bai Chowk \u2192 Garware",  delay:"+8m", spd:"5 km/h", type:"Congestion", crash:false},
  {name:"Nimantran Hotel \u2192 Sugar Factory", delay:"+7m", spd:"4 km/h", type:"Crash",      crash:true}
];
let _polLabels=[], _polSites=[], _polAssigned=false, _polCamPrev=null, _polSettle=0, _polLimit=0;
function _polLabelHost(){ let h=document.getElementById('policeMapLabels'); if(!h){ h=document.createElement('div'); h.id='policeMapLabels'; document.body.appendChild(h); } return h; }
function showPolice(){
  if(policeGroup){ policeGroup.visible=true; for(let i=0;i<_polLabels.length;i++){ _polLabels[i].el.classList.add('show'); _polLabels[i].line.classList.add('show'); } return; }
  policeGroup=new THREE.Group(); scene.add(policeGroup); _polRings=[]; _polLabels=[]; _polSites=[]; _polAssigned=false; _polCamPrev=null; _polSettle=0;
  const sites=pickGraphEdges(7); if(!sites.length) return;
  sites.forEach(function(e){ const x=(e.A.x+e.B.x)/2, z=(e.A.z+e.B.z)/2;
    const ic=new THREE.Sprite(new THREE.SpriteMaterial({map:_incTex('bolt'), transparent:true, depthTest:false, depthWrite:false})); ic.scale.set(8,8,1); ic.position.set(x,7,z); policeGroup.add(ic);
    for(let r=0;r<2;r++){ const rg=new THREE.Mesh(new THREE.RingGeometry(2.0,2.7,40), new THREE.MeshBasicMaterial({color:0xC62828, transparent:true, opacity:0.5, side:THREE.DoubleSide, depthWrite:false})); rg.rotation.x=-Math.PI/2; rg.position.set(x,0.6,z); policeGroup.add(rg); _polRings.push({m:rg, ph:r*0.5+Math.random()}); }
    _polSites.push({x:x, z:z, ic:ic});
  });
}
// attach the callouts to pins that sit comfortably LEFT of the copy column, spread across the open space; geometry is cached so they don't thrash
function _polAssign(){
  const vis=[]; for(let i=0;i<_polSites.length;i++){ const s=_polSites[i], p=window.__ffProject(s.x,7,s.z); if(p.vis) vis.push({s:s, x:p.x}); }
  if(vis.length<Math.min(POLICE_ALERTS.length,_polSites.length)) return false;
  let copyLeft=innerWidth*0.52; const ce=document.querySelector('[data-sec="9"] .copy'); if(ce) copyLeft=ce.getBoundingClientRect().left-22;
  _polLimit=copyLeft;
  const k=POLICE_ALERTS.length;
  let pool=null;
  [170,95,25].forEach(function(buf){ if(pool) return; const f=vis.filter(function(o){ return o.x < copyLeft-buf; }); if(f.length>=k) pool=f; });
  if(!pool) pool=vis.filter(function(o){ return o.x<copyLeft; });
  if(pool.length<k) pool=vis.slice();
  pool.sort(function(a,b){ return a.x-b.x; });
  const picks=[];
  if(pool.length<=k){ for(let j=0;j<pool.length;j++) picks.push(pool[j]); }
  else { for(let j=0;j<k;j++){ const idx=Math.round(j*(pool.length-1)/(k-1)); if(picks.indexOf(pool[idx])<0) picks.push(pool[idx]); } }
  const host=_polLabelHost();
  picks.forEach(function(o,ki){ const a=POLICE_ALERTS[ki], s=o.s;
    s.ic.material.map=_incTex(a.crash?'crash':'bolt'); s.ic.material.needsUpdate=true;
    const el=document.createElement('div'); el.className='maplabel'+(a.crash?' crash':'');
    el.innerHTML='<div class="ml-row"><span class="ml-name">'+a.name+'</span><span class="ml-delay">'+a.delay+'</span></div>'+
      '<div class="ml-sub"><span>'+a.spd+'</span><i class="ml-dot '+(a.crash?'b':'r')+'"></i><span>'+a.type+'</span></div>';
    const ln=document.createElement('div'); ln.className='ml-leader'+(a.crash?' crash':'');
    host.appendChild(ln); host.appendChild(el); el.style.left='-9999px';
    _polLabels.push({x:s.x, y:7, z:s.z, el:el, line:ln, w:el.offsetWidth, h:el.offsetHeight});
  });
  return _polLabels.length>0;
}
function hidePolice(){ if(policeGroup) policeGroup.visible=false; for(let i=0;i<_polLabels.length;i++){ _polLabels[i].el.classList.remove('show'); _polLabels[i].line.classList.remove('show'); } }
function tickPolice(now){ if(!policeGroup || !policeGroup.visible) return;
  for(let i=0;i<_polRings.length;i++){ const r=_polRings[i], p=((now/1700)+r.ph)%1, s=1+p*5; r.m.scale.set(s,s,1); r.m.material.opacity=0.55*(1-p); }
  if(!_polAssigned && _polSites.length){   // wait until the camera has basically stopped, so labels don't get placed mid-scroll
    const cp=camera.position;
    if(_polCamPrev){ if(cp.distanceTo(_polCamPrev)<0.35) _polSettle++; else _polSettle=0; } else _polCamPrev=new THREE.Vector3();
    _polCamPrev.copy(cp);
    if(_polSettle>=2) _polAssigned=_polAssign();
  }
  if(!_polLabels.length) return;
  const GAP=20, LIM=_polLimit||(innerWidth*0.52);
  for(let i=0;i<_polLabels.length;i++){ const L=_polLabels[i], pr=window.__ffProject(L.x,L.y,L.z);
    if(!pr.vis){ L.el.classList.remove('show'); L.line.classList.remove('show'); continue; }
    const px=pr.x, py=pr.y, cw=L.w, ch=L.h;
    let cx=px, cby=py-GAP;
    const maxCx=LIM-cw/2-6; if(cx>maxCx) cx=maxCx; cx=Math.max(cw/2+8, cx);
    if(cby-ch<8) cby=ch+8;
    L.el.style.left=cx.toFixed(1)+'px'; L.el.style.top=cby.toFixed(1)+'px'; L.el.classList.add('show');
    const ax=Math.max(cx-cw/2+8, Math.min(px, cx+cw/2-8)), ay=cby;
    const dx=px-ax, dy=py-ay, len=Math.hypot(dx,dy), ang=Math.atan2(dy,dx)*180/Math.PI;
    L.line.style.left=ax.toFixed(1)+'px'; L.line.style.top=ay.toFixed(1)+'px'; L.line.style.width=len.toFixed(1)+'px';
    L.line.style.transform='rotate('+ang.toFixed(2)+'deg)'; L.line.classList.add('show');
  }
}
let govGroup=null;
function _hexCol(spd){ return spd<10?0xD6453B : spd<15?0xEC6E2E : spd<20?0xF0A93E : spd<26?0xF1CF54 : spd<33?0x8FC06A : 0x4C9A5A; }
function showGov(){
  if(govGroup){ govGroup.visible=true; return; }
  govGroup=new THREE.Group(); scene.add(govGroup);
  const R=12, colStep=1.5*R, rowStep=Math.sqrt(3)*R, RAD=180, cells=[], fract=function(v){ return v-Math.floor(v); };
  for(let col=-16; col<=16; col++){ for(let row=-16; row<=16; row++){
    const cx=col*colStep, cz=row*rowStep + ((col&1)?rowStep/2:0), dist=Math.hypot(cx,cz); if(dist>RAD) continue;
    const n1=fract(Math.sin(col*12.9898+row*78.233)*43758.5), n2=fract(Math.sin(col*39.346+row*11.135)*24634.6);
    let spd=7 + dist*0.17 + (n1-0.5)*14 + (n2-0.5)*8; spd=Math.max(5,Math.min(48,spd));
    cells.push({x:cx,z:cz,spd:spd}); } }
  const geo=new THREE.CircleGeometry(R*0.96,6); geo.rotateX(-Math.PI/2);   // flat-top hexes; tiling matches the geometry so they tessellate cleanly (no 30deg spin)
  const mesh=new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({transparent:true, opacity:0.56, depthWrite:false, side:THREE.DoubleSide}), cells.length);
  const d=new THREE.Object3D(), col=new THREE.Color();
  for(let i=0;i<cells.length;i++){ d.position.set(cells[i].x,0.06,cells[i].z); d.updateMatrix(); mesh.setMatrixAt(i,d.matrix); mesh.setColorAt(i, col.setHex(_hexCol(cells[i].spd))); }
  mesh.instanceColor.needsUpdate=true; mesh.renderOrder=2; govGroup.add(mesh);
}
function hideGov(){ if(govGroup) govGroup.visible=false; }
function tickFlow(now, dt){
  if(!insightGroup || !insightGroup.visible) return;
  if(_flow){
    const ps=_flow.pulses, pos=_flow.pos, y=_flow.roady+0.35;
    for(let i=0;i<ps.length;i++){ const o=ps[i]; o.p+=o.spd*dt; if(o.p>1)o.p-=1; const e=edges[o.ei];
      pos[i*3]=e.A.x+(e.B.x-e.A.x)*o.p; pos[i*3+1]=y; pos[i*3+2]=e.A.z+(e.B.z-e.A.z)*o.p; }
    _flow.attr.needsUpdate=true;
    const op=0.34+0.3*Math.sin(now/360); for(let i=0;i<_flow.halos.length;i++) _flow.halos[i].material.opacity=op;
  }
  if(_canopy){
    const c=_canopy;
    // pulses gliding along the web arcs
    for(let i=0;i<c.arcs.length;i++){ const a=c.arcs[i]; a.t+=a.spd*dt; if(a.t>1)a.t-=1;
      const f=a.t*(a.pts.length-1), k=Math.floor(f), fr=f-k, p=a.pts[k], q=a.pts[Math.min(k+1,a.pts.length-1)];
      c.apos[i*3]=p.x+(q.x-p.x)*fr; c.apos[i*3+1]=p.y+(q.y-p.y)*fr; c.apos[i*3+2]=p.z+(q.z-p.z)*fr; }
    c.aAttr.needsUpdate=true;
    for(let i=0;i<c.blinks.length;i++){ const bl=c.blinks[i], k=0.5+0.5*Math.sin(now/360+bl.ph); bl.m.opacity=0.2+0.8*k*k; }
    // living links: light <-> car <-> sensor
    for(let i=0;i<c.phones.length;i++){ const o=c.phones[i], car=cars[o.ci]; if(!car || car.wx==null) continue;
      const x=car.wx, z=car.wz, y=(car.wy==null?0.4:car.wy);
      o.ic.position.set(x, y+3.6, z); o.rg.position.set(x, y+0.3, z);
      const rp=((now/2000)+o.ph)%1, s=1+rp*4; o.rg.scale.set(s,s,1); o.rg.material.opacity=0.8*(1-rp);
      _setSeg(o.toS, x, y+1.4, z, _nearest(c.sensNodes,x,z));
      _setSeg(o.toL, x, y+1.4, z, _nearest(c.lightNodes,x,z));
    }
  }
}

// panel visibility tied to the section (the live demo only appears at INTELLIGENCE)
const panelEl=document.getElementById('panel');
panelEl.style.transition='opacity .6s ease'; panelEl.style.opacity='0';
// ---- pop-in message-box data feed (replaces hard-to-read in-scene labels) ----
const MSG_FEED=document.getElementById("msgfeed");
let _msgShown=false, _msgTimers=[];
function _typeInto(el,text,speed,done){ el.textContent=text; done&&done(); }   // typing effect removed — show text instantly
function _spawnMsg(m){ const card=document.createElement("div"); card.className="msgcard";
  card.innerHTML='<div class="mc-head"><span class="mc-dot" style="background:'+m.dot+';box-shadow:0 0 0 4px '+m.dot+'22"></span>'+m.head+'<span class="mc-time">now</span></div><div class="mc-body"></div>';
  MSG_FEED.appendChild(card);
  _msgTimers.push(setTimeout(()=>{ card.classList.add("in"); _typeInto(card.querySelector(".mc-body"),m.body,20); }, m.delay));
}
function runMsgFeed(){ if(_msgShown) return; _msgShown=true; MSG_FEED.innerHTML="";
  [ {dot:"#2E8F5F", head:"RMI · LIVE",     body:"Golf Course Rd — flowing freely at 47 km/h.",            delay:250},
    {dot:"#F0B429", head:"SLOWING",        body:"Sohna Rd backing up near the toll — ETA +6 min.",        delay:1600},
    {dot:"#E8622A", head:"JAM DETECTED",   body:"NH-48 stalled past Shankar Chowk. Rerouting 1,240 trips.", delay:3200},
    {dot:"#3F8EFC", head:"MODEL RESPONSE", body:"Signal plan retimed — NH-48 clearing, flow restored.",   delay:5200},
  ].forEach(_spawnMsg);
}
function resetMsgFeed(){ _msgShown=false; _msgTimers.forEach(clearTimeout); _msgTimers=[]; if(MSG_FEED) MSG_FEED.innerHTML=""; }
// segment-aware typewriter (supports an em-styled segment), then GAP dialogue runner
// typing effect removed — fill the dialogue text instantly (same em-span DOM shape) and fire the callback
function _typeSegments(el, segs, speed, done){ _fillSegments(el, segs); done&&done(); }
/* same DOM shape as _typeSegments (em spans), but written all at once — no typing animation */
function _fillSegments(el, segs){ el.textContent="";
  segs.forEach(function(seg){ if(seg.em){ var em=document.createElement("em"); em.textContent=seg.t; el.appendChild(em); }
    else { el.appendChild(document.createTextNode(seg.t)); } });
}
let _gapDone=false;
function runGapDialogue(){ if(_gapDone) return; _gapDone=true;
  const d1=document.getElementById("gapDlg1"), d2=document.getElementById("gapDlg2");
  if(!d1||!d2) return; const H=d1.querySelector("h2"), P=d2.querySelector("p"); H.textContent=""; P.textContent="";
  _msgTimers.push(setTimeout(()=>{ d1.classList.add("in");
    _typeSegments(H,[{t:"You run the most important system in the city \u2014 and see "},{t:"almost none of it.",em:true}],24,()=>{
      _msgTimers.push(setTimeout(()=>{ d2.classList.add("in");
        _typeSegments(P,[{t:"Control rooms run on a handful of camera feeds and a few scattered sensors. You understand the corners you paid to instrument. Everything else is a black box."}],13);
      },420));
    });
  },250));
}
function resetGapDialogue(){ _gapDone=false; _msgTimers.forEach(clearTimeout); _msgTimers=[];
  const d1=document.getElementById("gapDlg1"), d2=document.getElementById("gapDlg2");
  if(d1){ d1.classList.remove("in"); d1.querySelector("h2").textContent=""; }
  if(d2){ d2.classList.remove("in"); d2.querySelector("p").textContent=""; }
}
/* ---- generalized dialogue-box typing (per section), dash-free + humanized ---- */
const DLG_SEGS = {
  1: [ ["h2",24,[{t:"You run the most important system in the city, and you see "},{t:"almost none of it.",em:true}]],
       ["p",13,[{t:"A few cameras and sensors cover the spots you paid to wire, just a handful of green dots on the map. Every other street is in the dark. You're running the city's most important network nearly blind. So what changed?"}], {instant:true}] ],
  2: [ ["h2",22,[{t:"Every driver is already "},{t:"a sensor.",em:true}]],
       ["p",13,[{t:"Every phone on the road already traces its street through Google Maps, so the data exists without installing a single device. It's finally dense and fresh enough to model every road, and AI can now reason over that live model in real time."}], {instant:true}] ],
  3: [ ["h2",22,[{t:"A complete model of "},{t:"every segment.",em:true}]],
       ["p",13,[{t:"Built on Google Maps RMI from real journeys, refreshed continuously. Total coverage, never a sample. It is the living skeleton of your entire network."}], {instant:true}] ],
  4: [ ["h2",22,[{t:"Your own eyes, fused into "},{t:"the same model.",em:true}]],
       ["p",13,[{t:"Your cameras and sensors merge straight into the twin, so it gets sharper wherever you already have hardware. One unified network, not a wall of disconnected feeds."}], {instant:true}] ],
  5: [ ["h2",22,[{t:"Now you can\n"},{t:"ask the network\n",em:true},{t:"anything.",em:true}]] ],
  6: [ ["h2",26,[{t:"Who it\u2019s for."}]] ],
  7: [ ["h2",22,[{t:"Already trusted. "},{t:"Already live.",em:true}]],
       ["p",13,[{t:"One of the oldest Google Maps Platform partners, the team Google trusted to help build RMI tooling. Live and active across:"}]] ],
  8: [ ["h2",22,[{t:"The road network "},{t:"finally has a brain.",em:true}]] ],
  9: [ ["h2",22,[{t:"See every incident "},{t:"the moment it forms.",em:true}], {instant:true}],
       ["p",13,[{t:"Live alerts across the whole network, ranked by delay and validated by the crowd \u2014 not just the junctions you can see."}], {instant:true}] ],
  10: [ ["h2",22,[{t:"Prove every decision "},{t:"before you spend.",em:true}], {instant:true}],
        ["p",13,[{t:"Diagnose, simulate and show the before/after on the real network, segment by segment."}], {instant:true}] ],
  11: [ ["h2",22,[{t:"Build on a "},{t:"living model of the road.",em:true}], {instant:true}],
        ["p",13,[{t:"Tap the full RMI twin through feeds and APIs, fused with your own hardware."}], {instant:true}] ]
};
const _dlgDone = {};
let gapTextReady=false;   // true once THE GAP paragraph has finished typing — gates the visibility bar
function runSecDialogue(i){
  if(i===9||i===10||i===11) return;   // persona boxes are static; they fade in with the copy column
  if(_dlgDone[i]) return; const cfg=DLG_SEGS[i]; if(!cfg) return;
  const sec=document.querySelector('[data-sec="'+i+'"]'); if(!sec) return;
  const boxes=sec.querySelectorAll('.dlg'); if(!boxes.length) return;
  _dlgDone[i]=true; let delay=140;
  cfg.forEach(function(item,idx){
    var tag=item[0], speed=Math.max(5,Math.round(item[1]*0.5)), segs=item[2], opts=item[3]||null;
    var el=sec.querySelector('.dlg '+tag); if(!el) return; var box=el.closest('.dlg'); if(!box) return; el.textContent="";
    var chars=segs.reduce(function(a,s){return a+s.t.length;},0);
    var isLast=(idx===cfg.length-1), instant=!!(opts&&opts.instant);
    var doneCb=(isLast&&(i===1||i===4))?function(){ if(i===1) gapTextReady=true; else if(i===4) window.__fusionReady=true; }:undefined;
    _msgTimers.push(setTimeout(function(){ box.classList.add("in");
      if(instant){ _fillSegments(el,segs); if(doneCb) doneCb(); } else { _typeSegments(el,segs,speed,doneCb); } }, delay));
    delay += 220;   // small, consistent stagger between heading/paragraph (no typing-length wait)
  });
}
function resetSecDialogue(i){
  if(i===9||i===10||i===11) return;
  _dlgDone[i]=false; if(i===1) gapTextReady=false; if(i===4) window.__fusionReady=false; const sec=document.querySelector('[data-sec="'+i+'"]'); if(!sec) return;
  sec.querySelectorAll('.dlg').forEach(function(b){ b.classList.remove("in"); b.querySelectorAll("h2,p").forEach(function(t){ t.textContent=""; }); });
}

function setSection(i){
  if(i===curSec) return; const prev=curSec; curSec=i; window.__curSec=i;
  { const _sc=document.getElementById("scene"); if(_sc) _sc.classList.toggle("up", i===0); }   // lift the map on the hero so the heading sits over clean space
  document.body.classList.toggle("rail-open", i>0);   // hero = full-bleed; scrolling into THE GAP opens the white rail and keeps it for the rest
  { var _dv=(SECS[i]&&SECS[i].dim!=null)?SECS[i].dim:1; var _persona=(i===9||i===10||i===11);
    document.body.classList.toggle("rail-dark", _dv<0.6 && !_persona); }   // LHS dims (THE GAP / FOUNDATION) -> RHS rail turns translucent black
  window.__railFrac = (i>0) ? 0.18 : 0;   // pan the map view left while the rail is open so the subject isn't hidden under the column
  { const _hz=document.getElementById("heroHaze"); if(_hz) _hz.classList.toggle("show", i===0); }   // paper haze keeps the headline clean
  litGroup.visible=(i===1); setGapCoverage(i===1);
  { const _veil=document.querySelector(".dimveil"); if(_veil) _veil.classList.toggle("show", false); }
  { const _gf=document.getElementById("gapfocus"); if(_gf) _gf.classList.toggle("show", i===1); if(i===1) updateGapFocus(); }
  applyTextFocus(i);
  _msgTimers.forEach(clearTimeout); _msgTimers=[];
  for(var _k=1;_k<=11;_k++){ if(_k===i) runSecDialogue(_k); else resetSecDialogue(_k); }
  if(i===2 && prev!==2) startFlood(); if(prev===2 && i!==2) stopFlood();
  hideSensors(); if(i===4) showInsights(); else hideInsights();
  if(i===11) showRoadPulses(); else hideRoadPulses();
  if(i===11) showEntAlerts(); else hideEntAlerts();
  if(i===9) showPolice(); else hidePolice();
  if(i===10) showGov(); else hideGov();
  { const gm=document.getElementById('govMods');   if(gm) gm.classList.toggle('in', i===10); }
  { const em=document.getElementById('entMods');   if(em) em.classList.toggle('in', i===11); }
  { const rl=document.getElementById('roadLegend'); if(rl) rl.classList.toggle('in', i===11); }
  syncPersonaUI(i);
  panelEl.style.opacity=(i>=6)?'1':'0';
}
(function wireSections(){
  // reveal: cards/copy fade in as a section enters — cosmetic, unchanged timing
  const revealIO=new IntersectionObserver((ents)=>{ ents.forEach(e=>{ if(e.isIntersecting) e.target.classList.add('in'); });
  },{threshold:0.2, rootMargin:'-5% 0px -5% 0px'});
  // separator: the active section (drives the 3D scene beats — traffic-light/red/yellow
  // layer, flood, sensors, panel) only switches once that section crosses the viewport's
  // centre band. So the hero stays clean until THE GAP actually arrives, and the beats
  // don't bleed into each other on the way down OR back up.
  const sectionIO=new IntersectionObserver((ents)=>{ ents.forEach(e=>{ if(e.isIntersecting) setSection(+e.target.dataset.sec); });
  },{threshold:0, rootMargin:'-45% 0px -45% 0px'});
  document.querySelectorAll('[data-sec]').forEach(s=>{ revealIO.observe(s); sectionIO.observe(s); });
})();
// ===================== /SCROLL CONTROLLER =====================

// ── "Who it's for" tabs: clicking a tab drives the SAME setSection() the scroll uses,
//    so the map, dim, road look, animations (police rings / gov hexes / enterprise pulses)
//    and the copy column all swap together. Camera framing is shared across 9/10/11, so the map holds still.
const PERSONA_IDX = { police:9, gov:10, ent:11 };
const PERSONA_KEY = { 9:'police', 10:'gov', 11:'ent' };
function syncPersonaUI(i){
  const key = PERSONA_KEY[i]; if(!key) return;   // only the persona beats own the tab UI
  document.querySelectorAll('.aud-tab').forEach(b=>{ b.classList.toggle('on', b.dataset.persona===key); b.setAttribute('aria-selected', b.dataset.persona===key?'true':'false'); });
  document.querySelectorAll('.aud-pane').forEach(p=>{ p.classList.toggle('on', p.dataset.persona===key); });
}
(function wirePersonaTabs(){
  document.querySelectorAll('.aud-tab').forEach(btn=>{
    btn.addEventListener('click', ()=>{ const idx=PERSONA_IDX[btn.dataset.persona]; if(idx==null) return;
      syncPersonaUI(idx);            // instant UI feedback even if setSection no-ops on the active tab
      setSection(idx);               // drives scene + animations + dim (no-op if already on this persona)
    });
  });
})();

// ── VISIBILITY BAR: fixed bottom-left, scroll-driven red(cameras)->blue(TraffiCure) ──
// ---- shared layout-read cache: section rects change only on scroll/resize, so read once per frame and reuse.
//      Kills the per-frame getBoundingClientRect()/querySelector() thrash across the scroll loops
//      (sec3 was measured twice/frame; 4 DOM lookups/frame never changed). Behaviour-preserving: identical values.
const _secEls=new Map(), _secRects=new Map(); let _layoutDirty=true;
addEventListener('scroll', ()=>{ _layoutDirty=true; }, {passive:true});
addEventListener('resize', ()=>{ _layoutDirty=true; });
function secRect(sel){
  if(_layoutDirty){ _secRects.clear(); _layoutDirty=false; }
  if(_secRects.has(sel)) return _secRects.get(sel);
  let el=_secEls.get(sel); if(el===undefined){ el=document.querySelector(sel); _secEls.set(sel,el); }
  const r=el?el.getBoundingClientRect():null; _secRects.set(sel,r); return r;
}

// ── visibilityBar: merged into main frame loop (was a separate rAF) ──
const _vb=(function(){
  const bar=document.getElementById('visBar'); if(!bar) return null;
  const fill=bar.querySelector('.vb-fill'), read=bar.querySelector('.vb-read'), src=bar.querySelector('.vb-src');
  const LOW=8, HIGH=96, RED=[224,82,74], BLUE=[91,157,255];
  const lerp=(a,b,t)=>a+(b-a)*t, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const mix=(t)=>'rgb('+RED.map((c,i)=>Math.round(lerp(c,BLUE[i],t))).join(',')+')';
  let jitter=0, dispPct=LOW, shown=0;
  return function tickVisBar(now){
    const r1=secRect('[data-sec="1"]'), r2=secRect('[data-sec="2"]');
    if(!r1||!r2) return;
    const y=window.scrollY, r3=secRect('[data-sec="3"]');
    const s3top=r3?(y+r3.top):(y+r2.top+r2.height/2+innerHeight*0.6);
    const c1=y+r1.top+r1.height/2, c2=y+r2.top+r2.height/2;
    const view=y+innerHeight/2;
    let t=(view-c1)/Math.max(1,(c2-c1));
    const vis=clamp((view-(c1-innerHeight*0.55))/(innerHeight*0.5),0,1)
            * clamp(((s3top-innerHeight*0.2)-view)/(innerHeight*0.3),0,1);
    t=clamp(t,0,1); const e=t*t*(3-2*t);
    const live=(1-e), targetJ=live*((Math.sin(now/90)*0.6+Math.sin(now/37)*0.4)*1.6);
    jitter+=(targetJ-jitter)*0.4;
    const pct=clamp(lerp(LOW,HIGH,e)+jitter,2,99); dispPct+=(pct-dispPct)*0.16;
    const col=mix(e);
    fill.style.width=dispPct+'%'; fill.style.setProperty('--c',col);
    read.textContent=Math.round(clamp(lerp(LOW,HIGH,e),0,100))+'%';
    read.style.setProperty('--c',col); src.style.setProperty('--c',col);
    src.textContent=e<0.5?'CAMERA COVERAGE':'TRAFFICURE';
    const gateOK=gapTextReady||t>0.06, target=(gateOK?1:0)*clamp(vis,0,1);
    shown+=(target-shown)*0.09;
    bar.style.setProperty('--enter',shown.toFixed(3)); bar.style.opacity=shown.toFixed(3);
  };
})();

// ── roadReveal: merged into main frame loop (was a separate rAF) ──
const _rv=(function(){
  const clamp=(v,a,b)=>v<a?a:v>b?b:v;
  let dispR=1, lastR=-1;
  return function tickRoadReveal(){
    if(document.body.classList.contains('scn-active')){
      if(window.__roadMat && window.__roadMat.fog){ window.__roadMat.fog=false; window.__roadMat.needsUpdate=true; }
      if(window.__setRoadAllGreen) window.__setRoadAllGreen(true);
      return;
    }
    if(window.__roadMat && !window.__roadMat.fog){ window.__roadMat.fog=true; window.__roadMat.needsUpdate=true; }
    if(window.__roadAllGreen){ if(window.__setRoadAllGreen) window.__setRoadAllGreen(false); lastR=-999; }
    const r=secRect('[data-sec="3"]');
    if(r && window.__setRoadReveal){
      const vh=innerHeight, range=Math.max(1, r.height - vh);
      let tRev;
      if(r.top >= vh*0.5)       tRev = 1;
      else if(r.top >= 0)       tRev = clamp(r.top/(vh*0.5), 0, 1);
      else if(-r.top >= range)  tRev = 1;
      else                      tRev = clamp((-r.top)/range, 0, 1);
      dispR += (tRev-dispR)*0.12;
      if(Math.abs(dispR-lastR)>0.0025){ window.__setRoadReveal(dispR); lastR=dispR; }
    }
  };
})();// ── Phone-screen popups on WHY-NOW ─────────────────────────────
const GML=document.getElementById('gml');
const DESTS=['Cyber Hub','Rajiv Chowk','Iffco Chowk','DLF Phase 3','Huda City','MG Road Metro',
  'Medanta','Ambience Mall','Udyog Vihar','Signature Tower','Sector 29','Galleria Mkt',
  'Rapid Metro','Subhash Chowk','Sikanderpur'];
const ETAS=['2 min','4 min','6 min','3 min','8 min','5 min','11 min','7 min'];

// To use the official licensed Google Maps logo, set GMAPS_ASSET to its path (e.g. 'assets/google-maps-logo.svg').
// Left blank => render the built-in styled recreation below.
const GMAPS_ASSET='';
let _gmId=0;
function makePhone(){
  const wrap=document.createElement('div'); wrap.className='gmaps-pin gone';
  if(GMAPS_ASSET){
    wrap.innerHTML='<img class="gmaps-svg" src="'+GMAPS_ASSET+'" alt="" draggable="false">';
    GML.appendChild(wrap); return wrap;
  }
  wrap.innerHTML='<svg class="gmaps-svg" viewBox="0 0 48 48" aria-hidden="true">'
    +'<circle cx="24" cy="24" r="22" fill="#ffffff"/>'
    +'<circle cx="24" cy="24" r="22" fill="none" stroke="#5B9DFF" stroke-width="2"/>'
    +'<rect x="16.5" y="11" width="15" height="26" rx="3.2" fill="#1f3a63"/>'
    +'<rect x="18.2" y="14.5" width="11.6" height="17" rx="1.2" fill="#5B9DFF"/>'
    +'<rect x="21.2" y="12.6" width="5.6" height="1.3" rx=".65" fill="#cfe0ff" opacity=".8"/>'
    +'<circle cx="24" cy="34.2" r="1.2" fill="#cfe0ff"/>'
    +'</svg>';
  GML.appendChild(wrap); return wrap;
}

const PHONE_COUNT=7;
const phones=[];
for(let i=0;i<PHONE_COUNT;i++){
  const el=makePhone();
  phones.push({ el, carIdx:0, vis:false, lastX:-9999, lastY:-9999,
    next:performance.now()+i*450+Math.random()*1800 });
}

// pre-allocate reusable vector (no GC pressure per frame)
const _phoneV=new THREE.Vector3();

function _getCarScreen(ci){
  const car=cars[ci]; if(!car) return null;
  const e=edges[car.edge]; if(!e) return null;
  const A=car.fwd?e.A:e.B, B=car.fwd?e.B:e.A;
  _phoneV.set(A.x+(B.x-A.x)*car.p, 6, A.z+(B.z-A.z)*car.p).project(camera);
  if(_phoneV.z>0.999) return null;
  const sx=(_phoneV.x*.5+.5)*innerWidth, sy=(-_phoneV.y*.5+.5)*innerHeight;
  // sec 2 (WHY NOW) text is on the RIGHT — keep markers in the left ~52%, clear of top/bottom copy
  const maxX=innerWidth*0.52, minY=innerHeight*0.16, maxY=innerHeight*0.86, margin=50;
  if(sx<margin || sx>maxX || sy<minY || sy>maxY) return null;
  return {sx,sy};
}

const _pickCarUsed=new Set();
function _pickCar(){
  // a moving car (not already used) currently inside the visible band
  const used=_pickCarUsed; used.clear(); for(const p of phones) if(p.vis) used.add(p.carIdx);
  for(let a=0;a<40;a++){
    const ci=(Math.random()*CARN)|0;
    if(!used.has(ci) && cars[ci] && cars[ci].v>0.25 && _getCarScreen(ci)) return ci;
  }
  return null;
}

function tickPhones(now){
  const active=(curSec===2);   // markers live ONLY during WHY NOW

  for(const p of phones){
    if(!active){
      if(p.vis){ p.vis=false; p.el.classList.remove('show'); p.next=now+300+Math.random()*600; }
      else if(!p.el.classList.contains('gone')) p.el.classList.add('gone');
      continue;
    }

    // ride the car: update position every frame (smooth — cars flow through junctions)
    if(p.vis){
      const sc=_getCarScreen(p.carIdx);
      if(sc){
        const nx=Math.round(sc.sx), ny=Math.round(sc.sy);
        if(p.lastX!==nx){ p.el.style.left=nx+'px'; p.lastX=nx; }
        if(p.lastY!==ny){ p.el.style.top=ny+'px';  p.lastY=ny; }
      } else {
        // car left the visible band — fade out and respawn on another car (no flicker)
        p.vis=false; p.el.classList.remove('show'); p.next=now+250+Math.random()*500;
      }
    }

    if(now>p.next){
      if(!p.vis){
        const ci=_pickCar();
        const sc=(ci!=null)?_getCarScreen(ci):null;
        if(sc){
          p.carIdx=ci;
          p.el.style.left=Math.round(sc.sx)+'px';
          p.el.style.top=Math.round(sc.sy)+'px';
          p.lastX=Math.round(sc.sx); p.lastY=Math.round(sc.sy);
          requestAnimationFrame(()=>{ p.el.classList.remove('gone'); p.el.classList.add('show'); });
          p.vis=true;
          p.next=now+3500+Math.random()*2500;
        } else {
          p.next=now+400;
        }
      } else {
        p.vis=false;
        p.el.classList.remove('show');
        p.next=now+700+Math.random()*1200;
      }
    }
  }
}

// ══ AI Query Terminal ══════════════════════════════════════════
const AIT = document.getElementById('ai-terminal');
const AIT_HISTORY = document.getElementById('ait-history');
const AIT_INPUT = document.getElementById('ait-input');

const QA = [
  {
    q: "Which stretch is most congested right now?",
    a: `<span class="rd">Outer Circle → Radial 4</span> is at <span class="rd">91% capacity</span>. Average speed down to <span class="hi">12 km/h</span>. Probe density: 1,180 vehicles/hr.`,
    hl: 0xdc2626, tag: "91% · 12 km/h"
  },
  {
    q: "Where will jams build in the next 30 mins?",
    a: `Model predicts buildup on <span class="rd">Barakhamba Road</span> and the <span class="rd">Inner Circle (Rajiv Chowk)</span> — peak expected in <span class="hi">20 minutes</span>.`,
    hl: 0xe0a33d, tag: "peak in 20 min"
  },
  {
    q: "Fastest route: Janpath → Barakhamba Rd now?",
    a: `<span class="gr">Outer Circle via Radial 3</span> — ETA <span class="hi">6 min</span>. Saves 2 min vs the Inner Circle. Avoid Sansad Marg (event flagged).`,
    hl: 0x0f7a4f, tag: "ETA 6 min"
  },
  {
    q: "Which corridor is most probe-dense today?",
    a: `<span class="gr">Sansad Marg</span> leads with <span class="hi">1.9M probes</span> logged today. Coverage: 98.1% of segments updated in the last 5 min.`,
    hl: 0x0f7a4f, tag: "1.9M probes"
  },
  {
    q: "Is the Kasturba Gandhi Marg signal optimal?",
    a: `Current green split: <span class="hi">40s/30s</span>. Model suggests <span class="gr">36s/34s</span> would cut avg wait by <span class="hi">16%</span> on today's flow.`,
    hl: 0xe0a33d, tag: "−16% wait"
  },
  {
    q: "Show segments degraded since 8am",
    a: `<span class="rd">5 segments</span> flagged — worst: <span class="rd">Radial 5</span> (speed −58%), Connaught Lane (−41%). Cause: merge conflict near the Inner Circle.`,
    hl: 0xdc2626, tag: "−58% speed"
  }
];

let aitActive = false;
let aitQIdx = 0;
let aitPhase = 'idle'; // idle | typing-q | thinking | typing-a | pause
let aitCharIdx = 0;
let aitLastTick = 0;
let aitCurrentEntry = null; // the DOM nodes being built

const AIT_TYPE_SPEED = 20;    // ms per char while typing question
const AIT_THINK_TIME = 600;   // ms of "thinking..."
const AIT_PAUSE_TIME = 1700;  // ms after answer before next question
const AIT_A_TYPE_SPEED = 10;  // ms per char for answer

function aitClear(){
  AIT_HISTORY.innerHTML = '';
  aitQIdx = 0; aitPhase = 'idle'; aitCharIdx = 0; aitCurrentEntry = null;
  AIT_INPUT.textContent = '';
}

// fill the chat instantly on arrival so it reads as already-live (no waiting for typing)
function aitPrefill(){
  AIT_HISTORY.innerHTML = '';
  const show = 2;
  for(let i=0;i<show;i++){ const qa = QA[i % QA.length];
    const qRow=document.createElement('div'); qRow.className='ait-q';
    qRow.innerHTML = `<span class="ait-q-label">&gt;</span><span class="ait-q-text">${qa.q}</span>`; AIT_HISTORY.appendChild(qRow);
    const aRow=document.createElement('div'); aRow.className='ait-a';
    aRow.innerHTML = `<span class="ait-a-label">tc</span><span class="ait-a-text">${qa.a}</span>`; AIT_HISTORY.appendChild(aRow);
  }
  while(AIT_HISTORY.children.length > 6) AIT_HISTORY.removeChild(AIT_HISTORY.firstChild);
  AIT_HISTORY.scrollTop = AIT_HISTORY.scrollHeight;
  AIT_INPUT.textContent = '';
  aitQIdx = show; aitPhase = 'pause'; aitCharIdx = 0; aitCurrentEntry = null;
}

function aitAddEntry(){
  const qa = QA[aitQIdx % QA.length];
  // question row in input bar — handled via AIT_INPUT
  // answer row in history
  aitCurrentEntry = { q: qa.q, a: qa.a, aEl: null };
}

function aitNextPhase(now){
  const qa = QA[aitQIdx % QA.length];
  if(aitPhase === 'idle'){
    aitPhase = 'typing-q'; aitCharIdx = 0;
    AIT_INPUT.textContent = '';
    aitCurrentEntry = { q: qa.q, a: qa.a, aEl: null };
    aitLastTick = now;
    AIT.classList.remove('ait-blink'); void AIT.offsetWidth; AIT.classList.add('ait-blink');   // blink when a question is asked
  } else if(aitPhase === 'typing-q'){
    // done typing — flush to history, show thinking
    const qRow = document.createElement('div'); qRow.className = 'ait-q';
    qRow.innerHTML = `<span class="ait-q-label">&gt;</span><span class="ait-q-text">${qa.q}</span>`;
    AIT_HISTORY.appendChild(qRow);
    AIT_INPUT.textContent = '';
    // add thinking row
    const thinkRow = document.createElement('div'); thinkRow.className = 'ait-a';
    thinkRow.innerHTML = `<span class="ait-a-label">tc</span><span class="ait-think ait-a-text"></span>`;
    AIT_HISTORY.appendChild(thinkRow);
    aitCurrentEntry.thinkEl = thinkRow;
    aitPhase = 'thinking'; aitLastTick = now;
    AIT_HISTORY.scrollTop = AIT_HISTORY.scrollHeight;
  } else if(aitPhase === 'thinking'){
    // replace think row with answer row
    const aRow = document.createElement('div'); aRow.className = 'ait-a';
    aRow.innerHTML = `<span class="ait-a-label">tc</span><span class="ait-a-text"></span>`;
    aitCurrentEntry.thinkEl.replaceWith(aRow);
    aitCurrentEntry.aEl = aRow.querySelector('.ait-a-text');
    aitCurrentEntry.aPlain = qa.a; // HTML string, type char by char stripping tags
    // pre-render to get plain length for typing simulation
    const tmp = document.createElement('div'); tmp.innerHTML = qa.a;
    aitCurrentEntry.aPlainText = tmp.textContent;
    aitCharIdx = 0;
    aitPhase = 'typing-a'; aitLastTick = now;
  } else if(aitPhase === 'typing-a'){
    // done — show full HTML answer
    aitCurrentEntry.aEl.innerHTML = aitCurrentEntry.aPlain;
    aitPhase = 'pause'; aitLastTick = now;
    AIT_HISTORY.scrollTop = AIT_HISTORY.scrollHeight;
    // trim history if > 3 Q&A pairs
    while(AIT_HISTORY.children.length > 6){
      AIT_HISTORY.removeChild(AIT_HISTORY.firstChild);
    }
  } else if(aitPhase === 'pause'){
    aitQIdx++;
    aitPhase = 'idle'; aitLastTick = now;
  }
}

const _sec5el = document.querySelector('[data-sec="5"]');
function tickAITerminal(now){
  let shouldShow = false;
  if(_sec5el){ const r=_sec5el.getBoundingClientRect();
    // Show only once the INTELLIGENCE header has risen to the top of the viewport, and
    // hide as soon as the section starts to leave. Because the terminal is position:fixed
    // at screen-centre, this keeps it from overlapping the FUSION beat above or the
    // persona beat below — it's visible only while this section owns the screen.
    shouldShow = r.top < innerHeight*0.12 && r.bottom > innerHeight*0.55;
  }
  if(shouldShow !== aitActive){
    aitActive = shouldShow;
    AIT.classList.toggle('visible', aitActive);
    if(aitActive){ aitPrefill(); aitLastTick = now; }
    else { aitClear(); }
  }
  if(!aitActive) return;

  const elapsed = now - aitLastTick;
  const qa = QA[aitQIdx % QA.length];

  if(aitPhase === 'idle'){
    if(elapsed > 300) aitNextPhase(now);
  } else if(aitPhase === 'typing-q'){
    aitNextPhase(now);   // no typing — flush the question straight to history
  } else if(aitPhase === 'thinking'){
    if(elapsed > AIT_THINK_TIME) aitNextPhase(now);
  } else if(aitPhase === 'typing-a'){
    aitNextPhase(now);   // no typing — aitNextPhase renders the full answer immediately
  } else if(aitPhase === 'pause'){
    if(elapsed > AIT_PAUSE_TIME) aitNextPhase(now);
  }
}
// ═══════════════════════════════════════════════════════════════

// ══ Phone model (hand + phone) — FUSION section ════════════════
// Place your exported GLB at: assets/trafficure-phone.glb
// (Blender → File → Export → glTF 2.0 → .glb, embed textures, Draco on)
let phoneModel=null, phoneReady=false, phoneFloat=0;
const PHONE_PATH='assets/trafficure-phone.glb';

(function loadPhone(){
  if(typeof THREE.GLTFLoader==='undefined'){ console.warn('GLTFLoader not ready'); return; }
  const loader=new THREE.GLTFLoader();
  try{
    const draco=new THREE.DRACOLoader();
    draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/libs/draco/');
    loader.setDRACOLoader(draco);
  }catch(e){ /* draco optional */ }

  loader.load(PHONE_PATH, (gltf)=>{
    phoneModel=gltf.scene;
    // ── tune these to fit your model ──
    phoneModel.scale.set(18,18,18);          // SCALE: adjust to taste
    phoneModel.position.set(-46,30,40);      // POSITION: left-ish, mid-height, toward camera
    phoneModel.rotation.set(0,0.5,0);        // base orientation
    // make materials a touch emissive so it reads against the dark scene
    phoneModel.traverse(o=>{
      if(o.isMesh && o.material){
        o.material.envMapIntensity=1.2;
        if(o.material.emissive) o.material.emissiveIntensity=Math.max(o.material.emissiveIntensity||0,0.15);
      }
    });
    phoneModel.visible=false;
    scene.add(phoneModel);
    phoneReady=true;
  }, undefined, (err)=>{
    console.warn('phone model failed to load (drop GLB at '+PHONE_PATH+')', err);
  });
})();

function tickPhoneModel(now, dt){
  if(!phoneReady || !phoneModel) return;
  const show=(curSec===4);
  phoneModel.visible=show;
  if(!show) return;
  // gentle float + slow rotate
  phoneFloat+=dt;
  phoneModel.position.y = 30 + Math.sin(phoneFloat*0.8)*2.5;       // bob
  phoneModel.rotation.y = 0.5 + Math.sin(phoneFloat*0.4)*0.18;     // sway
  phoneModel.rotation.x = Math.sin(phoneFloat*0.3)*0.06;
  // scroll parallax: nudge with scroll position within the section
  const sc=document.querySelector('[data-sec="4"]');
  if(sc){
    const r=sc.getBoundingClientRect();
    const prog=Math.max(0,Math.min(1, 1-(r.top+r.height)/(innerHeight+r.height)));
    phoneModel.position.z = 40 + (prog-0.5)*30;   // moves toward/away on scroll
  }
}
// ═══════════════════════════════════════════════════════════════

let _frameCt=0;   // frame counter for throttling non-critical updates
function frame(now){ 
  requestAnimationFrame(frame); // schedule FIRST so errors don't kill loop
  try{
  _frameCt++;
  const dt=Math.min(0.05,clock.getDelta());

  // ── RADIAL REVEAL: expand the visible city from center outward ──
  if(!_revealDone){
    _revealT+=dt*0.45;   // ~2.2s for full reveal
    const t=_revealT>1?1:_revealT;
    const ease=t<0.15?(t/0.15)*0.08 : 0.08+(t-0.15)*1.08;   // slow creep at centre, then accelerate
    _revealR.value=Math.min(ease,1)*WORLD_R*2.8;
    ldProgress(5+Math.round(90*t));
    if(t>=1){ _revealDone=true; _revealR.value=9999; ldProgress(100); }
  }
  panelPhase('MONITORING NETWORK','#2E8F5F'); setStatus(0);

  // congestion overlays: only iterate edges with active congestion (tracked set)
  holdEntRoute(now);
  for(const e of edges){ if(e.cong>0){ e.cong=Math.max(0,e.cong-dt*0.10);
    if(e.cong>0.01){ e.overlayMat.color.setHSL(0.33-0.33*Math.min(1,e.cong),0.95,0.5-0.06*e.cong); e.overlayMat.opacity=0.30+0.68*e.cong; }
    else if(!whyNowActive) e.overlayMat.opacity=0; }}

  // cars: update positions every frame (smooth), but colors only every 2nd frame (saves ~40% of car loop cost)
  const doCarColor=(_frameCt&1)===0;
  let colorDirty=false;
  for(let k=0;k<CARN;k++){ const c=cars[k]; const e=edges[c.edge];
    const target=Math.max(0, 1-1.18*e.cong);
    c.v += (target-c.v)*Math.min(1,dt*4.5);
    if(c.v<0.02) c.v=0;
    c.p += (c.base*c.v)*dt/e.len;
    if(c.p>=1){ c.p-=1; const arriveNode=c.fwd?e.b:e.a; const ne=pickEdgeFrom(arriveNode,c.edge); c.edge=ne; c.fwd=(edges[ne].a===arriveNode); }
    const ed=edges[c.edge]; const A=c.fwd?ed.A:ed.B, B=c.fwd?ed.B:ed.A;
    dummy.position.lerpVectors(A,B,c.p);
    const tgtY=0.32+(ed.elev||0); c.y=(c.y==null?tgtY:c.y+(tgtY-c.y)*Math.min(1,dt*3));
    dummy.position.y=c.y;
    dirv.subVectors(B,A); const ang=Math.atan2(dirv.x,dirv.z);
    perp.set(-dirv.z,0,dirv.x).normalize(); dummy.position.addScaledVector(perp,c.lane*0.95);
    dummy.rotation.set(0,ang,0); dummy.updateMatrix(); carMesh.setMatrixAt(k,dummy.matrix);
    c.wx=dummy.position.x; c.wy=dummy.position.y; c.wz=dummy.position.z;
    if(doCarColor){ const jam=edges[c.edge].cong; tmpCol.setHex(c.col); if(jam>0.18){ tmpCol.lerp(JAMRED,Math.min(0.92,jam)); colorDirty=true; } carMesh.setColorAt(k,tmpCol); } }
  carMesh.instanceMatrix.needsUpdate=true;
  if(doCarColor) carMesh.instanceColor.needsUpdate=true;

  // ---- scroll-driven camera ----
  const S=SECS[curSec]||SECS[0];
  if(curSec===0){ BASE_AZ=HERO.az; BASE_R=HERO.r; BASE_H=HERO.h; HERO_TX=HERO.tx; HERO_TY=HERO.ty; HERO_TZ=HERO.tz;
    camGoal.set(Math.sin(BASE_AZ)*BASE_R, BASE_H, Math.cos(BASE_AZ)*BASE_R); tgtGoal.set(HERO_TX,HERO_TY,HERO_TZ); }   // held still; motion starts at THE GAP
  else { camGoal.copy(S.pos); tgtGoal.copy(S.tgt); }
  // frame-rate-independent damping: at 60fps dt*60≈1, so these reduce to the old fixed factors (0.055 / 0.05)
  const ease=1-Math.pow(1-(RM?0.16:0.055), dt*60);
  const dimEase=1-Math.pow(1-0.05, dt*60);
  camPos.lerp(camGoal,ease); camTgt.lerp(tgtGoal,ease);
  camera.fov += ((S.fov||55)-camera.fov)*ease; camera.updateProjectionMatrix();
  { const _dxT=innerWidth*(window.__railFrac||0); _railDx += (_dxT-_railDx)*ease;   // pan the view left when the RHS rail is open; HTML markers project via this camera so they stay aligned
    if(_railDx>0.5) camera.setViewOffset(innerWidth, innerHeight, _railDx, 0, innerWidth, innerHeight);
    else if(camera.view && camera.view.enabled) camera.clearViewOffset(); }
  camera.position.copy(camPos); camera.lookAt(camTgt);
  // ---- scene dim / flood ----
  dimK += ((S.dim==null?1:S.dim)-dimK)*dimEase; applyDim(); pulseGap(now); updateGapFocus();
  // road look: flat subtle grey for the persona beats (sec 9/10), coloured traffic-flow everywhere else;
  // dim the background network during THE GAP / hero so the focus area reads.
  { const rm2=window.__roadMat;
    if(rm2){
      if(document.body.classList.contains('scn-active')){
        // SCENARIO: keep vertex colours ON + white material so the all-green network paint shows true
        // (this section has no data-sec, so curSec is stuck on the grey terminal beat otherwise).
        if(window.__roadGrey!==false){ window.__roadGrey=false; rm2.vertexColors=true; rm2.needsUpdate=true; }
        rm2.color.setHex(0xffffff);
      } else {
        const grey=(curSec===0||curSec===4||curSec===5||curSec===6||curSec===9||curSec===10);
        if(grey!==window.__roadGrey){ window.__roadGrey=grey; rm2.vertexColors=!grey; rm2.needsUpdate=true; }
        if(grey){ rm2.color.setHex(curSec===0?0x4a4a4a:0x9a968d); }   // hero: flat dark grey; persona/fusion beats: light grey
        else { const rdT=(curSec<=1)?0.45:1; roadDimK += (rdT-roadDimK)*dimEase; rm2.color.copy(_RDDIM).lerp(_RDFULL,roadDimK); }
      }
    } }
  updateFlood(dt);

  tickPhones(now);
  tickSensors(now);
  tickFlow(now, dt);
  tickRoadPulses(now, dt);
  tickEntAlerts(now);
  tickPolice(now);
  tickAITerminal(now);
  tickPhoneModel(now, dt);
  // ── merged subsidiary loops (were separate rAF chains — eliminated 2 extra rAF callbacks per frame) ──
  if(_vb) _vb(now);
  if(_rv) _rv();
  _layoutDirty=true;   // invalidate cached rects for next frame
  renderer.render(scene,camera);
  }catch(e){ console.warn('frame err',e); }
}
// ── COMPLETION: wait for both radial reveal AND city build to finish ──
frame(performance.now());
(function waitForReady(){
  if(!_revealDone || !window.__cityReady){ requestAnimationFrame(waitForReady); return; }
  const scEl=document.getElementById('scene');
  const bootEl=document.getElementById('boot');
  requestAnimationFrame(()=>{
    bootEl.classList.add('gone');    // fade the overlay text
    setTimeout(()=>{
      scEl.classList.add('up');                                 // shift scene up for hero layout
      const hl=document.querySelector('.hero-left');
      if(hl) hl.classList.add('in');                           // reveal heading
    }, 800);
  });
})();



/* ── HERO CAMERA TUNER (only with ?cam in URL) ─────────────────────────
   Drag sliders, watch the hero update live, copy the printed line to me. */
if(location.search.indexOf('cam')>=0){(function(){
  const wrap=document.createElement('div');
  wrap.style.cssText='position:fixed;top:90px;left:16px;z-index:9999;background:rgba(6,28,20,.94);border:1px solid #2E8F5F;border-radius:10px;padding:14px;font:12px/1.5 monospace;color:#B8F5D2;width:240px;box-shadow:0 10px 40px rgba(0,0,0,.5);pointer-events:auto';
  const defs=[
    ['Zoom (r)','r',60,260,1],
    ['Height (h)','h',10,220,1],
    ['Angle (az)','az',-1.4,1.4,0.01],
    ['Circle L/R (tx)','tx',-160,160,1],
    ['Circle up/down (ty)','ty',-40,60,1],
    ['Circle fwd/back (tz)','tz',-120,120,1],
  ];
  let html='<b>HERO CAMERA</b><br>';
  defs.forEach(([label,key,min,max,step])=>{
    html+=`<label style="display:block;margin:8px 0 2px">${label}: <span id="v_${key}"></span></label>`+
          `<input type="range" id="s_${key}" min="${min}" max="${max}" step="${step}" value="${HERO[key]}" style="width:100%">`;
  });
  html+='<pre id="camOut" style="white-space:pre-wrap;margin:10px 0 0;color:#8fd9b0;font-size:11px"></pre>'+
        '<button id="camCopy" style="margin-top:6px;width:100%;padding:6px;background:#2E8F5F;border:0;color:#04150e;border-radius:6px;cursor:pointer;font:600 11px monospace">COPY VALUES</button>';
  wrap.innerHTML=html; document.body.appendChild(wrap);
  const out=wrap.querySelector('#camOut');
  function refresh(){
    defs.forEach(([,key])=>{ wrap.querySelector('#v_'+key).textContent=(+HERO[key]).toFixed(key==='az'?2:0); });
    out.textContent=`az:${HERO.az.toFixed(3)}, r:${HERO.r}, h:${HERO.h}, tx:${HERO.tx}, ty:${HERO.ty}, tz:${HERO.tz}`;
  }
  defs.forEach(([,key])=>{
    const s=wrap.querySelector('#s_'+key);
    s.addEventListener('input',()=>{ HERO[key]=parseFloat(s.value); refresh(); });
  });
  wrap.querySelector('#camCopy').addEventListener('click',()=>{ navigator.clipboard&&navigator.clipboard.writeText(out.textContent); });
  refresh();
})();}

try{ window.__scnEdges=edges; window.__scnCamera=camera; window.__scnScene=scene; }catch(e){}

/* LAYER 04 — SCENARIO MODE. Plays out on the REAL 3D map. The green road network IS the canvas:
   closing a road recolours that actual road segment (in the merged road mesh, via __setEdgeRoadColor)
   rather than drawing an overlay bar on top of it. Sequence: pick a green road -> on close it turns
   BLACK -> the connected corridors then ramp ORANGE, then RED, spreading outward along genuinely
   connected roads (graph adjacency). Popup + readout float over the map; cursor + closure marker
   project onto the actual road. NO data-sec; roads restored to flow colours on leave. */
(function(){
  var sec=document.getElementById('scnSec'); if(!sec) return;
  var pop=document.getElementById('scnPop');
  var cursor=document.getElementById('scnCursor');
  var ripple=document.getElementById('scnRipple');
  var chip=document.getElementById('scnChip');
  var xmark=document.getElementById('scnXmark');
  var closeBtn=document.getElementById('scnCloseBtn');
  var mqR=window.matchMedia('(prefers-reduced-motion: reduce)');
  var mqD=window.matchMedia('(min-width:981px)');
  var TH=window.THREE;

  function getEdges(){ try{ if(window.__scnEdges) return window.__scnEdges; return edges; }catch(e){ return window.__scnEdges||null; } }
  function getCam(){ try{ if(window.__scnCamera) return window.__scnCamera; return camera; }catch(e){ return window.__scnCamera||null; } }
  function getScene(){ try{ if(window.__scnScene) return window.__scnScene; return scene; }catch(e){ return window.__scnScene||null; } }

  // colours painted straight onto the real road segments (green matches __setRoadAllGreen base)
  var COL={ green:0x26B068, orange:0xF26C1E, red:0xFF3B30, black:0x0A0A0A };
  var E=null, CAM=null, closeIdx=-1, closed=[], alts=[], built=false;
  var _c=new TH.Color();
  function mid(e){ return {x:(e.A.x+e.B.x)/2, z:(e.A.z+e.B.z)/2}; }
  function dist(a,b){ var dx=a.x-b.x, dz=a.z-b.z; return Math.sqrt(dx*dx+dz*dz); }

  // recolour the actual green road for edge idx (no overlay bar) — the road geometry itself changes
  function setRoad(idx,hex){ var e=E[idx]; if(!e||e.si==null||!window.__setEdgeRoadColor) return; _c.setHex(hex); window.__setEdgeRoadColor(e.si,_c.r,_c.g,_c.b); }

  // two traffic cones that sit on the closed road while it's shut
  var cones=null, closeEndsW=null;
  function buildCones(){
    if(cones) return cones; cones=[]; var SC=getScene(); if(!SC||!TH) return cones;
    var H=2.6, R=0.8;
    for(var n=0;n<2;n++){
      var g=new TH.Group();
      var base=new TH.Mesh(new TH.BoxGeometry(R*2.1,0.2,R*2.1), new TH.MeshBasicMaterial({color:0x1A1A1A})); base.position.y=0.1;
      var body=new TH.Mesh(new TH.ConeGeometry(R,H,18), new TH.MeshBasicMaterial({color:0xFF6A00})); body.position.y=H/2+0.05;
      var band=new TH.Mesh(new TH.CylinderGeometry(R*0.6,R*0.7,H*0.16,18), new TH.MeshBasicMaterial({color:0xffffff})); band.position.y=H*0.45+0.05;
      g.add(base); g.add(body); g.add(band); g.visible=false; SC.add(g); cones.push(g);
    }
    return cones;
  }
  function placeCones(){
    var cs=buildCones(); if(!cs.length||!closeEndsW||!closeEndsW.length) return;
    for(var n=0;n<cs.length;n++){ var p=closeEndsW[Math.min(n,closeEndsW.length-1)]; cs[n].position.set(p.x,p.y,p.z); }
  }
  function showCones(v){ var cs=buildCones(); for(var n=0;n<cs.length;n++) cs[n].visible=v; }

  // find parallel carriageways of a road — its overlapping reverse edge and/or the road alongside it.
  // (a divided road is two separate edges; many roads also carry a reverse-direction duplicate at d~0.)
  function findTwins(idx){
    var e=E[idx]; if(!e) return [];
    var dx=e.B.x-e.A.x, dz=e.B.z-e.A.z, L=Math.hypot(dx,dz)||1, ux=dx/L, uz=dz/L, M=mid(e), out=[];
    for(var i=0;i<E.length;i++){ if(i===idx) continue; var f=E[i];
      if(Math.abs(f.len-e.len) > Math.max(10,e.len*0.6)) continue;
      var Mf=mid(f), d=dist(M,Mf); if(d>16) continue;                                    // overlapping or alongside
      var fdx=f.B.x-f.A.x, fdz=f.B.z-f.A.z, Lf=Math.hypot(fdx,fdz)||1;
      if(Math.abs((fdx*ux+fdz*uz)/Lf) < 0.94) continue;                                  // near-parallel
      if(Math.abs((Mf.x-M.x)*ux+(Mf.z-M.z)*uz) > e.len*0.5) continue;                    // alongside, not end-to-end
      out.push(i);
    }
    return out;
  }

  function build(){
    if(built) return true;
    E=getEdges(); CAM=getCam(); var SC=getScene();
    if(!E||!E.length||!CAM||!TH||!SC){ console.warn('[ScenarioMode] scene not ready',{edges:E&&E.length,cam:!!CAM,scene:!!SC,three:!!TH}); return false; }

    // node -> edge adjacency
    var nodeEdges={};
    for(var i=0;i<E.length;i++){ var na=E[i].a, nb=E[i].b; (nodeEdges[na]=nodeEdges[na]||[]).push(i); (nodeEdges[nb]=nodeEdges[nb]||[]).push(i); }

    // shortest path between two nodes avoiding a set of banned edges — the loop traffic diverts onto
    function detourPath(src,dst,ban){
      var prevN={}, prevE={}, vis={}, q=[src]; vis[src]=1;
      while(q.length){ var u=q.shift(); if(u===dst) break;
        var el=nodeEdges[u]||[];
        for(var k=0;k<el.length;k++){ var ei=el[k]; if(ban[ei]) continue;
          var e=E[ei], v=(e.a===u)?e.b:e.a;
          if(!vis[v]){ vis[v]=1; prevN[v]=u; prevE[v]=ei; q.push(v); } } }
      if(!(dst in prevE)) return null;
      var path=[], cur=dst, guard=0;
      while(cur!==src && (cur in prevE) && guard++<500){ path.push(prevE[cur]); cur=prevN[cur]; }
      path.reverse(); return path;
    }
    function dirOf(i){ var e=E[i], dx=e.B.x-e.A.x, dz=e.B.z-e.A.z, L=Math.hypot(dx,dz)||1; return {x:dx/L,z:dz/L}; }
    // expand a segment to its full ROUTE: parallel carriageways + collinear continuations (the whole street)
    function routeOf(start){
      var inR={}, q=[start], n=0, M0=mid(E[start]);
      while(q.length && n<14){ var cur=q.shift(); if(inR[cur]) continue; inR[cur]=1; n++;
        findTwins(cur).forEach(function(t){ if(!inR[t] && dist(mid(E[t]),M0)<=45) q.push(t); });
        var d0=dirOf(cur);
        [E[cur].a, E[cur].b].forEach(function(node){ (nodeEdges[node]||[]).forEach(function(ei){
          if(inR[ei] || dist(mid(E[ei]),M0)>45) return;                 // keep the closed route a local, visible stretch
          if(Math.abs(d0.x*dirOf(ei).x + d0.z*dirOf(ei).z) > 0.93) q.push(ei); }); });
      }
      return Object.keys(inR).map(function(x){return +x;});
    }
    // the two farthest-apart endpoints of a route — where traffic must get from, to
    function routeEnds(rt){
      var pts={}; for(var i=0;i<rt.length;i++){ pts[E[rt[i]].a]=E[rt[i]].A; pts[E[rt[i]].b]=E[rt[i]].B; }
      var ns=Object.keys(pts), best=[+ns[0],+ns[0]], bd=-1;
      for(var a=0;a<ns.length;a++) for(var b2=a+1;b2<ns.length;b2++){ var P=pts[ns[a]],Q=pts[ns[b2]], d=Math.hypot(P.x-Q.x,P.z-Q.z); if(d>bd){ bd=d; best=[+ns[a],+ns[b2]]; } }
      return best;
    }

    // project a road's midpoint to normalised screen space using the scenario camera
    function scrN(i){ var m=mid(E[i]); var v=new TH.Vector3(m.x,0.5,m.z); v.project(CAM); return {x:v.x*0.5+0.5,y:-v.y*0.5+0.5,z:v.z}; }
    function inView(i){ var s=scrN(i); return s.z<1 && s.x>0.06 && s.x<0.54 && s.y>0.22 && s.y<0.92; } // on the visible map, clear of the right rail

    // choose a visibly divided arterial that's on the map AND whose FULL route can be rerouted around
    var order=E.map(function(e,i){return i;}).sort(function(a,b){return E[b].len-E[a].len;});
    closeIdx=-1; var pickRoute=null, pickEnds=null, pickBase=null, fallbackIdx=-1;
    for(var pass=0; pass<2 && closeIdx<0; pass++){
      for(var k=0;k<order.length;k++){ var ci=order[k];
        if(pass===0){ if(!inView(ci)) continue; } else { var mm=mid(E[ci]); var dc=Math.hypot(mm.x,mm.z); if(dc<=18||dc>=120) continue; }
        var tw=findTwins(ci); var divided=false; for(var t=0;t<tw.length;t++){ if(dist(mid(E[ci]),mid(E[tw[t]]))>3){ divided=true; break; } }
        if(!divided) continue;                                   // want a visibly divided road (two lanes)
        if(fallbackIdx<0) fallbackIdx=ci;
        var rt=routeOf(ci); var bs={}; for(var r=0;r<rt.length;r++) bs[rt[r]]=1;
        var ends=routeEnds(rt); var dp=detourPath(ends[0], ends[1], bs);
        if(dp && dp.length>=3){ closeIdx=ci; pickRoute=rt; pickEnds=ends; pickBase=dp; break; }
      }
    }
    if(closeIdx<0){ closeIdx=(fallbackIdx>=0?fallbackIdx:order[0]); pickRoute=routeOf(closeIdx); pickEnds=routeEnds(pickRoute); }

    // close the ENTIRE route (both carriageways along its whole visible length) -> all of it goes black
    closed=pickRoute.slice();
    var banSet={}; for(var c=0;c<closed.length;c++) banSet[closed[c]]=1;

    var mode='detour', base=(pickBase&&pickBase.length>=2)?pickBase:detourPath(pickEnds[0],pickEnds[1],banSet);
    if(base && base.length>=2){ base=base.slice(0,16); }
    else {
      mode='spread';
      var seen={}; for(var s=0;s<closed.length;s++) seen[closed[s]]=1;
      var nodeSeen={}; var frontier=[pickEnds[0],pickEnds[1]]; nodeSeen[pickEnds[0]]=1; nodeSeen[pickEnds[1]]=1; var MAXN=12; base=[];
      while(frontier.length && base.length<MAXN){ var nx=[];
        for(var i2=0;i2<E.length;i2++){ if(seen[i2]) continue; var na2=E[i2].a, nb2=E[i2].b;
          if(frontier.indexOf(na2)>=0||frontier.indexOf(nb2)>=0){ seen[i2]=1;
            if(E[i2].len>7 && base.length<MAXN) base.push(i2);
            if(!nodeSeen[na2]){ nodeSeen[na2]=1; nx.push(na2); } if(!nodeSeen[nb2]){ nodeSeen[nb2]=1; nx.push(nb2); } } }
        frontier=nx; }
    }

    // colour the detour, then flood the connected arterials around the closure (both carriageways)
    // so the whole visible reroute corridor the user sees actually lights up
    var altObj={};
    function addOne(i){ if(banSet[i]) return; altObj[i]=1; findTwins(i).forEach(function(t){ if(!banSet[t]) altObj[t]=1; }); }
    for(var bi=0;bi<base.length;bi++) addOne(base[bi]);
    var ctr={x:0,z:0}; for(var ce=0;ce<closed.length;ce++){ var cm=mid(E[closed[ce]]); ctr.x+=cm.x; ctr.z+=cm.z; } ctr.x/=closed.length; ctr.z/=closed.length;
    var seenN={}, fr=[]; for(var pe=0;pe<pickEnds.length;pe++){ seenN[pickEnds[pe]]=1; fr.push(pickEnds[pe]); }
    var hop=0;
    while(fr.length && hop<7){ var nf=[]; hop++;
      for(var fi=0;fi<fr.length;fi++){ var nd=fr[fi], el=nodeEdges[nd]||[];
        for(var ej=0;ej<el.length;ej++){ var ei=el[ej]; if(banSet[ei]) continue;
          if(E[ei].len>0.5 && dist(mid(E[ei]),ctr)<95) addOne(ei);
          var o=(E[ei].a===nd)?E[ei].b:E[ei].a; if(!seenN[o] && dist(E[ei].B,ctr)<95){ seenN[o]=1; nf.push(o); } } }
      fr=nf; }
    alts=Object.keys(altObj).map(function(n){return +n;});

    // two cones sit just inside each END of the closed route (its edges), not the middle
    function endPoint(node){
      for(var i=0;i<closed.length;i++){ var e=E[closed[i]], L=e.len||1, t=Math.min(0.4, 2.5/L);
        if(e.a===node) return {x:e.A.x+(e.B.x-e.A.x)*t, y:(isFinite(e.A.y)?e.A.y:0.2), z:e.A.z+(e.B.z-e.A.z)*t};
        if(e.b===node) return {x:e.B.x+(e.A.x-e.B.x)*t, y:(isFinite(e.B.y)?e.B.y:0.2), z:e.B.z+(e.A.z-e.B.z)*t}; }
      return null;
    }
    closeEndsW=[endPoint(pickEnds[0]), endPoint(pickEnds[1])].filter(function(p){return !!p;});

    built=true;
    try{ placeCones(); }catch(e){}
    return true;
  }

  // restore the scenario roads to green (real flow colours come back when the section is left)
  function hideAll(){ if(!E) return; for(var c=0;c<closed.length;c++) setRoad(closed[c],COL.green); for(var i=0;i<alts.length;i++) setRoad(alts[i],COL.green); showCones(false); }

  function project(m){ var v=new TH.Vector3(m.x,0.5,m.z); v.project(CAM); return { x:(v.x*0.5+0.5)*window.innerWidth, y:(-v.y*0.5+0.5)*window.innerHeight }; }
  function moveCursor(p){ cursor.style.left=p.x.toFixed(1)+'px'; cursor.style.top=p.y.toFixed(1)+'px'; }
  function clickAt(p){ ripple.style.left=p.x.toFixed(1)+'px'; ripple.style.top=p.y.toFixed(1)+'px'; ripple.classList.remove('go'); void ripple.offsetWidth; ripple.classList.add('go'); }
  function btnCenter(){ var r=closeBtn.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2}; }

  var timers=[], running=false;
  function clr(){ for(var i=0;i<timers.length;i++) clearTimeout(timers[i]); timers=[]; }
  function later(fn,ms){ timers.push(setTimeout(fn,ms)); }

  function greenAll(){ for(var c=0;c<closed.length;c++) setRoad(closed[c],COL.green); for(var i=0;i<alts.length;i++) setRoad(alts[i],COL.green); }
  function reset(){
    greenAll(); showCones(false);
    xmark.classList.remove('on'); chip.classList.remove('on');
    pop.classList.remove('mode-b'); pop.classList.add('mode-a');
    var cm=mid(E[closeIdx]); moveCursor(project({x:cm.x-48,z:cm.z-30}));
  }
  function closeIt(){
    for(var c=0;c<closed.length;c++) setRoad(closed[c],COL.black);
    showCones(true);
    var pm=project(mid(E[closeIdx])); xmark.style.left=pm.x.toFixed(1)+'px'; xmark.style.top=pm.y.toFixed(1)+'px'; xmark.classList.add('on');
    later(function(){ chip.classList.add('on'); }, 300);
    var N=alts.length, oStart=360, oStep=160, hold=600, rStep=130;
    for(var j=0;j<N;j++){ (function(jj){ later(function(){ setRoad(alts[jj],COL.orange); }, oStart+jj*oStep); })(j); }
    var rBase=oStart+N*oStep+hold;
    for(var j=0;j<N;j++){ (function(jj){ later(function(){ setRoad(alts[jj],COL.red); }, rBase+jj*rStep); })(j); }
  }
  function cycle(){
    clr(); reset(); pop.classList.add('show');
    var roadPt=project(mid(E[closeIdx]));
    later(function(){ moveCursor(roadPt); }, 1000);
    later(function(){ clickAt(roadPt); }, 1720);
    later(function(){ pop.classList.remove('mode-a'); pop.classList.add('mode-b'); }, 2250);
    later(function(){ moveCursor(btnCenter()); }, 3550);
    later(function(){ clickAt(btnCenter()); closeBtn.classList.add('press'); }, 4250);
    later(function(){ closeBtn.classList.remove('press'); }, 4480);
    later(function(){ closeIt(); }, 4380);
    later(function(){ pop.classList.remove('show'); }, 4920);
    later(function(){ cycle(); }, 4380 + (360+alts.length*160+600+alts.length*130) + 2200);
  }
  function start(){
    if(running) return; running=true;
    if(!mqD.matches) return;
    if(!build()){ pop.classList.add('show'); return; }
    if(mqR.matches){
      later(function(){ greenAll(); for(var c=0;c<closed.length;c++) setRoad(closed[c],COL.black);
        for(var i=0;i<alts.length;i++) setRoad(alts[i],COL.red); showCones(true);
        var pm=project(mid(E[closeIdx])); xmark.style.left=pm.x.toFixed(1)+'px'; xmark.style.top=pm.y.toFixed(1)+'px'; xmark.classList.add('on');
        chip.classList.add('on'); }, 200);
      return;
    }
    cycle();
  }
  function stop(){ running=false; clr(); hideAll(); }

  var io=new IntersectionObserver(function(es){ for(var i=0;i<es.length;i++){ var e=es[i];
    if(e.isIntersecting){ sec.classList.add('in'); document.body.classList.add('scn-active'); start(); }
    else { document.body.classList.remove('scn-active'); stop(); }
  } }, {threshold:0.2});
  io.observe(sec);

  addEventListener('resize', function(){
    if(running && built && mqD.matches && xmark.classList.contains('on')){
      var pm=project(mid(E[closeIdx])); xmark.style.left=pm.x.toFixed(1)+'px'; xmark.style.top=pm.y.toFixed(1)+'px';
    }
  }, {passive:true});
})();