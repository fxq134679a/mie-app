/*! Crab Runway 1.4.3 (小螃蟹跑道) — classic browser bundle built from official index.js + turn-browser.js. MIT License, see ./LICENSE and ./NOTICE.md */
(function () {
'use strict';
var __crabBase = (function () {
  try {
    var s = document.currentScript;
    if (s && s.src) return new URL('.', s.src).href;
  } catch (e) {}
  try { return new URL('js/lib/crab-runway/', location.href).href; } catch (e) { return ''; }
})();
const managed=new WeakMap();

/// Apply a server-prepared event to the actual composer, not a gallery preview.
function applyCrabToolEvent(pet, event) {
  if (!event || typeof event.state?.action!=='string') return false;
  const {state,asset}=event;
  const previous=managed.get(pet);
  const fallback=()=>pet.setState({action:'dad-kid',status:state.status});
  const sameOrigin=src=>{
    try {
      if(typeof src!=='string'||!src)return false;
      const u=new URL(src,document.baseURI);
      return u.origin===location.origin&&['https:','http:'].includes(u.protocol)&&!u.username&&!u.password;
    } catch {return false;}
  };
  if(asset && (asset.id!==state.action || !sameOrigin(asset.src) ||
      (asset.still!=null&&!sameOrigin(asset.still)))) return fallback();
  if(asset) {
    if(previous!==asset.id&&pet.actions.includes(asset.id)) return fallback();
    if(!pet.registerAction(asset.id,asset)) return fallback();
  }
  const applied=pet.setState(state);
  if(!applied)return fallback();
  if(previous&&previous!==asset?.id) pet.removeAction(previous);
  if(asset)managed.set(pet,asset.id);
  else managed.delete(pet);
  return true;
}

// [速度, 宽, 高]：高按每张图自己的比例算，统一写成 60 会让高的图沉进输入框
const SVG = {"love":[0,60,60],"miss":[0,68,76],"hug":[60,70,60],"shy":[0,60,60],"excited":[100,60,60],"laugh":[0,65,60],"proud":[24,60,60],"comfort":[0,73,60],"wronged":[0,60,60],"gloomy":[14,60,68],"jealous":[0,60,60],"sulk":[0,60,60],"guilty":[30,60,60],"puzzled":[0,60,68],"startled":[0,65,68],"wave":[0,60,60],"type":[0,60,60],"read":[0,60,60],"tea":[0,60,60],"hop":[55,60,65],"cartwheel":[70,65,60],"scooter":[75,76,60],"cart":[45,89,60],"umbrella":[32,65,65],"snowball":[30,89,60],"balloon":[26,60,73],"paperplane":[80,91,60],"butterfly":[85,89,60],"chick":[34,76,60],"angry-run":[130,60,60]};
// 头顶有东西的动作，短句要抬到它上面
const TALL = new Set(["love","miss","hug","excited","laugh","gloomy","sulk","jealous","puzzled","startled","hop","cartwheel","scooter","umbrella","balloon","butterfly","paperplane"]);
// 整条跑道的风景：铺满宽度，自己不平移。数字是宽÷高
const SCENE = {rain:6,beach:6};
// Compact sprites have transparent pixels above their character. Keep the
// caption near the character, not the top of the square artboard.
const COMPACT_CAPTION = {proud:34,shy:36,sulk:40,guilty:36,jealous:40,wronged:36,comfort:36,read:36,wave:36};
// Sample once per loaded custom image. Keep a little headroom for motion;
// opaque, unavailable or unreadable art keeps the normal top alignment.
function transparentTop(img){
  try {
    const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx)return 0;
    ctx.drawImage(img,0,0,96,96);
    const pixels=ctx.getImageData(0,0,96,96).data;
    for(let y=0;y<96;y++)for(let x=0;x<96;x++)
      if(pixels[(y*96+x)*4+3]>24)return y/96;
  }catch{}
  return 0;
}
const WIDE = 3;
const ACTIONS = Object.freeze([
  'walk', 'run', 'watch', 'sleep', 'dance', 'sweep', 'carry', 'dad-kid',
  'chase', 'skate', 'angry-run', 'juggle', 'cry',
  ...["love","miss","hug","shy","excited","laugh","proud","comfort","wronged","gloomy","jealous","sulk","guilty","puzzled","startled","wave","type","read","tea","hop","cartwheel","scooter","cart","umbrella","snowball","balloon","paperplane","butterfly","chick"],
  'rain', 'beach',
]);
const accepted = new Set(ACTIONS);
const graphemes = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, {granularity:'grapheme'}) : null;
function normalizeCrabState(value = {}, custom=[]) {
  const {action, status = ''} = value ?? {};
  if (!accepted.has(action) && !custom.includes(action)) return null;
  const s = typeof status === 'string' ? status.replace(/\s+/gu, ' ').trim() : '';
  const parts = graphemes ? Array.from(graphemes.segment(s), x => x.segment) : Array.from(s);
  return {action, status: parts.length > 10 ? parts.slice(0, 9).join('') + '…' : s};
}
// Internal animation is independent of travel. Positive values are
// deliberate walking/running speeds; all other actions stay in place.
const pace = { 'angry-run':3500, chase:5200, skate:5200, cry:5200, 'dad-kid':8000, walk:8000, run:8000 };
function runwaySpeed(action, customSpeed, scene=false, reduced=false){
  if(scene||reduced)return 0;
  if(customSpeed!==undefined)return Number.isFinite(customSpeed)&&customSpeed>0?Math.min(400,Math.max(1,customSpeed)):0;
  return pace[action]?270000/pace[action]:Object.hasOwn(SVG,action)?SVG[action][0]:0;
}
const ground = { chase:81, skate:86, 'angry-run':87, juggle:84, cry:83 };
const aliases = Object.freeze({
  walking:'walk', running:'run', watching:'watch', typing:'type', 'idle-reading':'watch',
  sleeping:'sleep', sweeping:'sweep', groove:'dance', happy:'dance',
  'headphones-groove':'dance', carrying:'carry', building:'carry'
});
function resolveAction({action,typing=false,cue,cueAt}={}, now=Date.now()) {
  if (accepted.has(action)) return action;
  if (typing) return 'watch';
  const elapsed = now - cueAt;
  if (typeof cueAt==='number' && elapsed>=-5000 && elapsed<16000) {
    const normalized = Object.hasOwn(aliases,cue) ? aliases[cue] : cue;
    if (accepted.has(normalized)) return normalized;
  }
  return 'dad-kid';
}
const Host = globalThis.HTMLElement ?? class {};
class CrabRunway extends Host {
  #custom=new Map();
  #ready=false; #failedSrc=null; #status=''; #typing=false; #action=null; #cue=null; #cueAt=null; #runtime=null;
  #track; #sprite; #shot; #anim; #label; #tap;
  #motion; #labelMotion; #lap; #lastPace; #lastLabel; #resize; #pose; #cueTimer; #hopTimer; #reduced;
  #mediaListener=()=>this.#render();
  constructor(){
    super();
    const root=this.attachShadow({mode:'open'});
    root.innerHTML=`<style>
:host{position:absolute;display:block;right:var(--crab-inset,10px);bottom:calc(100% - 1px);width:min(var(--crab-width,100%),calc(100% - var(--crab-inset,10px)));height:68px;z-index:var(--crab-z,2);pointer-events:none}
.track{position:absolute;inset:0;container-type:inline-size}
.group{position:absolute;inset:0 auto 0 0;width:min(var(--sprite-width,84px),100%);transform:translateX(calc(100cqw - 100%));pointer-events:none}
.sprite{position:absolute;left:0;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:stretch;isolation:isolate}
img{grid-area:1/1;width:100%;height:100%;object-fit:contain;image-rendering:pixelated}
.sprite.own img{object-position:center bottom}
.group.scene{width:100%;transform:none}
.scene .sprite{right:0;width:100%!important;height:auto!important}
.track.scene .label{left:0!important;right:0;width:100%;max-width:none;text-align:center}
.sprite.hop{transform:translateY(-17%);transition:transform .18s ease-out}
.label{position:absolute;left:0;bottom:39px;width:max-content;max-width:min(124px,100%);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;font:400 10.5px/1.22 system-ui,sans-serif;color:var(--crab-status-color,#553f62);text-shadow:0 0 4px #ffffffef,0 1px 1px #fffc}
.tap{position:absolute;right:8px;bottom:0;border:none;background:transparent;width:62px;height:32px;pointer-events:auto;cursor:pointer;padding:0}
[hidden]{display:none!important}
</style><div class="track" hidden><div class="group"><div class="sprite"><img class="still" draggable="false" alt=""><img class="animated" draggable="false" alt="" hidden></div><button class="tap" type="button" aria-label="让小螃蟹跳一下" hidden></button></div><span class="label" role="status"></span></div>`;
    this.#track=root.querySelector('.track');this.#lap=root.querySelector('.group');this.#sprite=root.querySelector('.sprite');
    this.#shot=root.querySelector('.still');this.#anim=root.querySelector('.animated');
    this.#label=root.querySelector('.label');this.#tap=root.querySelector('.tap');
    for(const img of [this.#shot,this.#anim])img.addEventListener('load',()=>{
      const asset=this.#custom.get(this.#pose);
      const url=img.getAttribute('src');
      if(!asset||!img.naturalHeight||![asset.src,asset.still].includes(url))return;
      asset.ratio??=img.naturalWidth/img.naturalHeight;
      if(!asset.samples.has(url))asset.samples.set(url,transparentTop(img));
      this.#render();
    });
    this.#anim.addEventListener('load',()=>{this.#failedSrc=null;if(!this.#reduced?.matches){this.#anim.hidden=false;this.#shot.style.visibility='hidden';}});
    this.#anim.addEventListener('error',()=>{
      this.#anim.hidden=true;this.#shot.style.visibility='visible';
      // A broken or temporarily unavailable custom sprite is not a new
      // conversation action. Keep its state and retry on the next update.
      this.#failedSrc=this.#anim.getAttribute('src');
    });
    this.#tap.addEventListener('click',()=>{
      this.#sprite.classList.add('hop');clearTimeout(this.#hopTimer);
      this.#hopTimer=setTimeout(()=>this.#sprite.classList.remove('hop'),180);
    });
  }
  connectedCallback(){
    this.#reduced=matchMedia('(prefers-reduced-motion: reduce)');
    this.#reduced.addEventListener('change',this.#mediaListener);
    this.#resize=new ResizeObserver(()=>this.#render());
    this.#resize.observe(this.#track);
    this.#resize.observe(this.#label);
    this.#render();
  }
  disconnectedCallback(){
    this.#reduced?.removeEventListener('change',this.#mediaListener);
    this.#resize?.disconnect();
    this.#motion?.cancel();this.#motion=undefined;this.#lastPace=undefined;
    this.#labelMotion?.cancel();this.#labelMotion=undefined;this.#lastLabel=undefined;
    clearTimeout(this.#cueTimer);clearTimeout(this.#hopTimer);
  }
  get ready(){return this.#ready;}
  get state(){return {action:this.#pose??'dad-kid',status:this.#label.textContent};}
  reset(){
    this.#ready=false;this.#action=null;this.#pose=null;this.#status='';
    this.#typing=false;this.#cue=null;this.#cueAt=null;this.#runtime=null;
    this.#failedSrc=null;
    this.#anim.hidden=true;this.#anim.removeAttribute('src');
    this.#shot.hidden=true;this.#shot.removeAttribute('src');
    this.#label.textContent='';this.#label.hidden=true;
    this.#motion?.cancel();this.#motion=undefined;this.#lastPace=undefined;
    this.#labelMotion?.cancel();this.#labelMotion=undefined;this.#lastLabel=undefined;
    clearTimeout(this.#cueTimer);clearTimeout(this.#hopTimer);
    this.#sprite.classList.remove('hop');this.#render();
  }
  #retryAsset(){
    if(this.#failedSrc&&this.#anim.getAttribute('src')===this.#failedSrc)
      this.#anim.removeAttribute('src');
    this.#failedSrc=null;
  }
  setState(value){
    const state=normalizeCrabState(value,[...this.#custom.keys()]);
    if(!state)return false;
    this.#ready=true;this.#retryAsset();this.#action=state.action;this.#status=state.status;
    this.#render();return true;
  }
  registerAction(id, {src,still,label,speed}={}) {
    if(typeof id!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(id)||accepted.has(id))return false;
    const imageURL=value=>{
      if(typeof value!=='string')return null;
      if(/^data:image\/(gif|webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)&&value.length<1500000)return value;
      try {
        const u=new URL(value,document.baseURI);
        return (u.origin===location.origin && ['http:','https:'].includes(u.protocol) && !u.username && !u.password) ? u.href : null;
      } catch {return null;}
    };
    const safeSrc=imageURL(src),safeStill=still?imageURL(still):null;
    if(!safeSrc||(still&&!safeStill))return false;
    const previous=this.#custom.get(id);
    // The server may reaffirm the same asset every turn. Reuse its measured
    // shape rather than waiting for a load event that will not fire again.
    const same=previous?.src===safeSrc&&previous?.still===safeStill;
    const ratio=same?previous.ratio:undefined;
    const samples=same?previous.samples:new Map();
    this.#custom.set(id,{src:safeSrc,still:safeStill,ratio,samples,label:typeof label==='string'?label.trim().slice(0,60):id,
      speed:Number.isFinite(speed)&&speed>0?Math.max(1,Math.min(speed,400)):0});
    if(this.isConnected&&id===this.#action){this.#retryAsset();this.#render();}
    this.dispatchEvent(new Event('crab-actions-change'));
    return true;
  }
  removeAction(id){
    if(!this.#custom.delete(id))return false;
    if(this.#action===id){this.#action=null;this.#status='';this.#render();}
    this.dispatchEvent(new Event('crab-actions-change'));
    return true;
  }
  get customActionPreviews(){return Array.from(this.#custom,([id,{samples,...a}])=>({id,...a}));}
  get customActions(){return Array.from(this.#custom,([id,a])=>({id,label:a.label}));}
  get actions(){return [...ACTIONS,...this.#custom.keys()];}
  update({action,typing,status,runtime,cue,cueAt}={}){
    if(action===null||accepted.has(action)||this.#custom.has(action)){
      this.#action=action;this.#ready=true;
    }
    if(typing===true||(typeof cue==='string'&&Number.isFinite(cueAt)))this.#ready=true;
    this.#retryAsset();
    if(typeof typing==='boolean')this.#typing=typing;
    if(typeof status==='string')this.#status=status;
    if(runtime===null||typeof runtime==='string')this.#runtime=runtime;
    if(cue===null||typeof cue==='string')this.#cue=cue;
    if(cueAt===null||Number.isFinite(cueAt))this.#cueAt=cueAt;
    this.#render();
  }
  #render(){
    this.#track.hidden=!this.#ready;
    if(!this.#ready)return;
    const now=Date.now(), still=this.#reduced?.matches??false;
    const pose=this.#custom.has(this.#action)?this.#action:resolveAction({action:this.#action,typing:this.#typing,cue:this.#cue,cueAt:this.#cueAt},now);
    clearTimeout(this.#cueTimer);
    if(this.isConnected&&Number.isFinite(this.#cueAt)){
      const age=now-this.#cueAt;
      const next=age<-5000?-5000-age:16000-age;
      if(next>0&&next<=21000)this.#cueTimer=setTimeout(()=>this.#render(),next+4);
    }
    const status=normalizeCrabState({action:pose,status:this.#runtime??this.#status},[...this.#custom.keys()]).status;
    if(this.#label.textContent!==status)this.#label.textContent=status;
    this.#label.hidden=!status;
    const custom=this.#custom.get(pose);
    if(custom){
      for(const img of [this.#anim,this.#shot]){
        const url=img.getAttribute('src');
        if(!img.complete||!img.naturalHeight||![custom.src,custom.still].includes(url))continue;
        custom.ratio??=img.naturalWidth/img.naturalHeight;
        if(!custom.samples.has(url))custom.samples.set(url,transparentTop(img));
      }
    }
    const ratio=custom?custom.ratio:SCENE[pose], scene=ratio>=WIDE;
    this.#lap.classList.toggle('scene',scene);this.#track.classList.toggle('scene',scene);
    this.#sprite.style.aspectRatio=scene?String(ratio):'';
    const duo=pose==='dad-kid', row=ground[pose], svg=Object.hasOwn(SVG,pose)||Object.hasOwn(SCENE,pose);
    this.#sprite.classList.toggle('own',!!custom);
    const high=scene?60:svg?SVG[pose][2]:duo?56:60;
    const spriteWidth=custom?Math.min(84,high*(custom.ratio??1.4)):scene?84:svg?SVG[pose][1]:row?102:duo?80:60;
    this.#lap.style.setProperty('--sprite-width',spriteWidth+'px');
    this.#sprite.style.width='100%';
    this.#sprite.style.height=high+'px';
    const paintedHeight=custom&&ratio?Math.min(high,Math.min(spriteWidth,this.#track.clientWidth||spriteWidth)/ratio):high;
    const padding=custom?.samples.size?Math.min(...custom.samples.values()):0;
    const customCaption=Math.max(12,paintedHeight+2-Math.max(0,Math.min(24,paintedHeight*padding-6)));
    this.#label.style.bottom=scene?`calc(100cqw / ${ratio} + 2px)`:(custom?customCaption:COMPACT_CAPTION[pose]??(TALL.has(pose)?high-4:pose==='juggle'?56:39))+'px';
    this.#sprite.style.bottom=(custom||scene?0:row?1-(92-row)*60/92:-3)+'px';
    this.#tap.hidden=!duo||still;
    const png=custom ? custom.still : new URL(svg?`./assets/${pose}-still.svg`:`./assets/${pose}.png`,__crabBase).href, webp=custom ? custom.src : new URL(svg?`./assets/${pose}.svg`:`./assets/${pose}.webp`,__crabBase).href;
    if(png&&this.#shot.getAttribute('src')!==png){this.#shot.style.visibility='visible';this.#shot.src=png;}
    this.#shot.hidden=!png;
    if(!png)this.#shot.removeAttribute('src');
    if(still){this.#shot.style.visibility='visible';this.#anim.hidden=true;this.#anim.removeAttribute('src');}
    else if(this.#anim.getAttribute('src')!==webp){
      this.#anim.hidden=true;this.#shot.style.visibility='visible';this.#anim.src=webp;
    }
    this.#pose=pose;
    this.#layoutMotion(pose,runwaySpeed(pose,custom?.speed,scene,still),scene);
  }
  #layoutMotion(pose,speed,scene){
    if(!this.isConnected)return;
    const width=this.#track.getBoundingClientRect().width;
    const spriteWidth=this.#lap.getBoundingClientRect().width;
    const distance=Math.max(0,width-spriteWidth);
    const duration=speed&&distance?Math.max(1,distance/speed*1000):0;
    const key=[pose,width,spriteWidth,speed,scene].join(':');
    const restart=key!==this.#lastPace;
    if(restart){
      this.#lastPace=key;
      this.#motion?.cancel();
      this.#motion=duration?this.#lap.animate([
        {transform:'translateX(0px)',offset:0},
        {transform:`translateX(${distance}px)`,offset:duration/(duration+1400)},
        {transform:`translateX(${distance}px)`,offset:1}
      ],{duration:duration+1400,iterations:Infinity,easing:'linear'}):undefined;
    }
    const labelWidth=this.#label.getBoundingClientRect().width;
    const labelKey=[key,labelWidth,this.#label.hidden].join(':');
    if(!restart&&labelKey===this.#lastLabel)return;
    this.#lastLabel=labelKey;
    this.#labelMotion?.cancel();this.#labelMotion=undefined;
    if(scene){this.#label.style.left='0';return;}
    const center=(spriteWidth-labelWidth)/2;
    const bound=Math.max(0,width-labelWidth);
    const clamp=x=>Math.max(0,Math.min(bound,x));
    this.#label.style.left=clamp(distance+center)+'px';
    if(!duration||this.#label.hidden)return;
    // Let the caption follow the sprite, but clamp it at either edge
    // instead of reserving an invisible 132px group ahead of the crab.
    const points=[0,1,...[-center/distance,(bound-center)/distance].filter(t=>t>0&&t<1)].sort((a,b)=>a-b);
    const end=duration/(duration+1400);
    const frames=Array.from(new Set(points),t=>({left:clamp(distance*t+center)+'px',offset:t*end}));
    frames.push({left:clamp(distance+center)+'px',offset:1});
    this.#labelMotion=this.#label.animate(frames,{duration:duration+1400,iterations:Infinity,easing:'linear'});
    this.#labelMotion.currentTime=this.#motion?.currentTime??0;
    if(this.#motion?.startTime!==null&&this.#motion?.startTime!==undefined)this.#labelMotion.startTime=this.#motion.startTime;

  }
}
if(globalThis.customElements&&!customElements.get('crab-runway'))customElements.define('crab-runway',CrabRunway);
function mountCrabRunway(composer,{initialState,initialEvent,showDefault=false}={}){
  if(!(composer instanceof HTMLElement))throw new TypeError('传入原有输入框外层容器');
  let el=Array.from(composer.children).find(child=>child instanceof CrabRunway);
  const existing=!!el;
  if(!el)el=document.createElement('crab-runway');
  // Restore this conversation's confirmed state before connecting the element.
  // With no state yet, remain invisible instead of painting the default pair.
  if(initialEvent)applyCrabToolEvent(el,initialEvent);
  else if(initialState)el.setState(initialState);
  else if(showDefault&&!el.ready)el.setState({action:'dad-kid'});
  if(!existing){
    if(getComputedStyle(composer).position==='static')composer.style.position='relative';
    composer.append(el);
  }
  return el;
}

window.CrabRunwayLib = {
  ACTIONS: ACTIONS,
  normalizeCrabState: normalizeCrabState,
  resolveAction: resolveAction,
  runwaySpeed: runwaySpeed,
  CrabRunway: CrabRunway,
  mountCrabRunway: mountCrabRunway,
  applyCrabToolEvent: applyCrabToolEvent
};
})();
