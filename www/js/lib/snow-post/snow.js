/* Snow Post · browser script. All coordinates in CSS pixels. */
(() => {
  const tau=Math.PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
  const ease=t=>1-(1-clamp(t,0,1))**3
  window.SnowPost = function({root,ledge,target,replyTarget,skyTop,onBuild,onImpact,onEvent=()=>{}}) {
    const layer=document.createElement('canvas'), rail=document.createElement('div')
    layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:10'
    rail.style.cssText='position:absolute;z-index:11;cursor:grab;touch-action:none;user-select:none;-webkit-touch-callout:none'
    layer.setAttribute('aria-hidden','true')
    root.append(layer,rail)
    const c=layer.getContext('2d'), motion=matchMedia('(prefers-reduced-motion: reduce)')
    const flakes=[]
    // Three speeds measured in CSS pixels per second, not frames.
    const layers=[[33,57,1.8,3,.30,.50,5,10,.5],[60,97.5,3,4.8,.60,.80,9,16,.8],[105,157.5,4.8,7.5,.85,1,14,24,1.1]]
    const rand=(a,b)=>a+(b-a)*Math.random()
    let tick=0
    function snow(t){
      const dt=Math.min(.1,Math.max(0,t-tick));tick=t
      if(motion.matches){
        // No flying flakes in reduced motion; let a scraped bank refill quietly.
        for(let j=0;j<pile.length;j++)pile[j]=Math.min(cap(j),pile[j]+dt*.5)
        return
      }
      const wind=14*Math.sin(t*.11)+9*Math.sin(t*.37+1.3)+6*Math.sin(t*.9+.4)
      const n=Math.min(320,Math.round(130*W/390))
      while(flakes.length<n){
        const z=Math.random(),[v,V,r,R,a,A,b,B,drift]=layers[z<.4?0:z<.68?1:2]
        flakes.push({x:Math.random(),y:Math.random(),v:rand(v,V),r:rand(r,R)*.605,alpha:rand(a,A),
          sway:rand(b,B),freq:rand(.6,1.6),phase:rand(0,tau),drift})
      }
      for(let i=0;i<n;i++){
        const f=flakes[i]
        f.x=(1+f.x+dt*(f.drift*wind+f.sway*Math.sin(t*f.freq+f.phase))/(W+20))%1
        const x=f.x*(W+20)-10,old=f.y*(H+20)-10
        const y=old+dt*f.v
        if(x>=L&&x<=R){
          const j=column(x),surface=Y-pile[j]-f.r*.55
          if(old<=surface&&y>=surface&&y>old){
            deposit(j,.62+.36*f.r)
            f.x=Math.random();f.y=0
            continue
          }
        }
        f.y=((y+10)/(H+20))%1
        light(x,y,f.r,'#ffffff',f.alpha)
      }
      c.globalAlpha=1
    }
    let W,H,L,R,Y,balls=[],man=null,guest=null,drag=null,shots=[],flowers=[],chips=[],frame,look=-5000
    const figures=()=>[man,guest].filter(Boolean)
    const now=()=>performance.now()
    // Follow a translating composer too, not just changes to its size.
    let restY,ratio,crumbs=[]
    const pile=new Float32Array(129)
    function scale(){
      const a=root.getBoundingClientRect(),b=ledge.getBoundingClientRect(),k=Math.min(devicePixelRatio,2)
      if(!a.width||!a.height||b.width<=40)return
      const left=b.left-a.left+20,right=b.right-a.left-20,y=b.top-a.top-2
      const resize=W!==a.width||H!==a.height||ratio!==k
      if(!resize&&L===left&&R===right&&Y===y)return
      if(resize){
        W=a.width;H=a.height;ratio=k
        layer.width=Math.round(W*k);layer.height=Math.round(H*k);c.setTransform(k,0,0,k,0,0)
      }
      if(R>L&&(L!==left||R!==right)){
        for(const v of [...balls,...figures()])v.x=left+(v.x-L)*(right-left)/(R-L)
      }
      L=left;R=right;Y=y
      Object.assign(rail.style,{left:L-15+'px',top:Y-37+'px',width:R-L+30+'px',height:'42px'})
      if(restY==null||drag||!balls.length)restY=Y
      if(Math.abs(restY-Y)>=10)breakBalls()
      hit()
    }

    // Heights and fragment trajectories use the moving rim as their origin.
    const column=x=>clamp(Math.round((x-L)*128/(R-L)),0,128)
    const cap=j=>Math.min(12,4+Math.min(j,128-j)*.84)+1.05*Math.sin(.34*j)+.75*Math.sin(.63*j)
    function deposit(j,depth){
      for(let i=Math.max(0,j-4);i<=Math.min(128,j+4);i++)
        pile[i]=Math.min(cap(i),pile[i]+depth*(1-Math.abs(i-j)/5))
    }
    function breakBalls(){
      const t=now()
      for(const b of balls){
        for(let i=0;i<9;i++){
          const side=(i-4)/4
          crumbs.push({t,x:b.x+side*b.r*.65,h:b.y+rand(-.35,.35)*b.r,
            vx:side*b.r*5,vy:rand(52,122),r:rand(.13,.30)*b.r})
        }
      }
      balls=[];restY=Y
    }
    function settle(t){
      if(!crumbs.length)return
      crumbs=crumbs.filter(p=>{
        const dt=Math.max(0,(t-p.t)/1000)
        const x=clamp(p.x+p.vx*Math.min(dt,.48),L,R),j=column(x)
        const h=p.h+dt*(p.vy-370*dt)
        if(!motion.matches&&h>pile[j]){
          dot(x,Y-h,p.r,'#f8fcff',p.r*.85)
          return true
        }
        deposit(j,p.r*.52)
        return false
      })
    }
    function hit(){
      rail.replaceChildren()
      for(const item of [...balls.filter(b=>b.base),...figures()]){
        const h=document.createElement('div')
        h.style.cssText='position:absolute;bottom:3px;width:48px;left:'+(item.x-L-9)+'px;height:'+(item.gift!=null?99:Math.ceil(item.y+item.r+7))+'px'
        rail.append(h)
      }
    }
    function add(x,r){const b={x,r,y:r,angle:0};balls.push(b);return b}
    function reset(){
      balls=[];drag=man=guest=null;shots=[];flowers=[];chips=[];look=-5000;partner=null
      crumbs=[];restY=Y
      for(let i=0;i<pile.length;i++)pile[i]=Math.min(cap(i),5+1.12*Math.sin(i*.29)+.72*Math.cos(i*.61))
      const x=(L+R)/2
      add(x-48,13);add(x,15);add(x+48,12);hit()
    }
    function emit(x,y,n=22){
      for(let i=0;i<n;i++)chips.push({x,y,t:now(),vx:Math.random()*180-90,vy:-Math.random()*150,r:Math.random()*3+1})
    }
    function detach(b){
      for(const q of balls)if(q.base===b){q.base=null;q.y=q.r}
      b.base=null
    }
    function take(b){detach(b);balls=balls.filter(q=>q!==b)}
    function build(x=(L+R)/2,gift=false){
      if(gift?guest:man)return false
      const figure={x:clamp(x,L+20,R-20),t:now(),gift}
      if(gift)guest=figure
      else {
        man=figure
        if(guest && Math.abs(guest.x-man.x)<62){
          guest.x=man.x<(L+R)/2?R-24:L+24
        }
        emit(man.x,Y-48)
        if(!guest)onBuild?.()
      }
      hit();return true
    }
    function giftSnowman(){
      if(guest){guest.t=now();return true}
      const center=(L+R)/2
      const spots=[L+26,R-26,center,center-70,center+70]
      const x=spots.find(x=>x>=L+20 && x<=R-20 && free(x,42))
        ?? spots.find(x=>x>=L+20 && x<=R-20 && free(x,19) && (!man||Math.abs(man.x-x)>=62))
      return x!=null && build(x,true)
    }
    function scatter(item=man){
      if(!item)return
      const x=item.x
      if(item===guest)guest=null
      else man=null
      emit(x,Y-42,38)
      for(const r of [15,13,12]){
        const spot=[0,-44,44,-88,88,-132,132,-176,176].map(v=>x+v)
          .find(u=>u>=L+13 && u<=R-13 && free(u,r))
        if(spot!=null)add(spot,r)
      }
      hit()
    }
    function free(x,r,skip){
      return figures().every(item=>Math.abs(x-item.x)>r+20)&&balls.every(q=>q===skip||q.base||Math.abs(x-q.x)>=r+q.r+2)
    }
    const rest=b=>b.r+Math.max(0,pile[column(b.x)]-3)
    // Sweep the full path, even when a fast drag skips pointer samples.
    function roll(b,to){
      const dir=Math.sign(to-b.x)
      if(!dir)return
      let x=clamp(to,L+b.r,R-b.r)
      for(const m of figures())if(dir*(m.x-b.x)>0)
        x=b.x+dir*Math.min(dir*(x-b.x),Math.abs(m.x-b.x)-b.r-20)
      const next=balls.filter(q=>!q.base&&dir*(q.x-b.x)>0)
        .sort((a,z)=>dir*(a.x-z.x))[0]
      if(next&&dir*(next.x-x)<b.r+next.r){
        roll(next,x+dir*(b.r+next.r))
        x=next.x-dir*(b.r+next.r)
      }
      const dx=x-b.x
      if(dx*dir<=0)return
      const span=b.r*.8,from=column(Math.min(x,b.x)-span),end=column(Math.max(x,b.x)+span)
      const fraction=Math.min(.84,.84*Math.abs(dx)/(span*2))
      let mass=0
      for(let j=from;j<=end;j++){
        const take=pile[j]*fraction
        pile[j]-=take;mass+=take
      }
      b.angle+=dx/b.r;b.x=x
      const size=Math.min(15,Math.sqrt(b.r*b.r+mass*(R-L)/128*.86/Math.PI))
      if(free(x,size,b)&&x>=L+size&&x<=R-size)b.r=size
      b.y=rest(b)
      for(const q of balls)if(q.base===b)q.x+=dx
    }
    function point(e){
      const a=root.getBoundingClientRect()
      return {x:e.clientX-a.left,y:Y-e.clientY+a.top,t:e.timeStamp}
    }
    rail.onpointerdown=e=>{
      if(drag||e.button!==0)return
      const p=point(e),dist=b=>Math.hypot(p.x-b.x,p.y-b.y)
      let b=balls.filter(v=>dist(v)<=v.r+10).sort((a,b)=>dist(a)-dist(b))[0]
      const rub=!b&&figures().find(item=>Math.abs(p.x-item.x)<26)
      if(!b&&!rub&&(p.x<L+3||p.x>R-3||p.y>29||balls.length>=6||!free(p.x,6)))return
      e.preventDefault()
      rail.setPointerCapture(e.pointerId)
      drag={id:e.pointerId,b,rub,start:p,last:p,flickAt:-Infinity,x:b?.x,y:b?.y}
    }
    function move(e){
      const d=drag
      if(!d||d.id!==e.pointerId)return
      const p=point(e),dx=p.x-d.start.x,dy=p.y-d.start.y
      if(d.rub){
        if(Math.abs(dx)>14){drag=null;scatter(d.rub)}
        return
      }
      if(!d.b){
        if(Math.abs(dx)<5||Math.abs(dx)<Math.abs(dy))return
        d.b=add(clamp(d.start.x,L+9,R-9),6);d.rolling=true
      }
      const b=d.b
      // Use motion samples, not a stationary pointerup as the entire throw.
      if(p.y>d.last.y && dy>=44 && (p.y-d.last.y)*1000>=280*Math.max(1,p.t-d.last.t))d.flickAt=p.t
      if(p.y<d.last.y-2)d.flickAt=-Infinity
      if(d.rolling==null&&!b.base&&Math.abs(dx)>4&&Math.abs(dx)>Math.abs(dy))d.rolling=true
      if(dy>12)d.rolling=false
      if(d.rolling){
        roll(b,p.x)
        d.x=b.x;d.y=b.y
      }else{
        d.x=clamp(p.x,L+b.r,R-b.r);d.y=clamp(p.y,b.r,Y-b.r)
      }
      d.last=p
    }
    rail.onpointermove=move
    rail.onpointercancel=rail.onlostpointercapture=e=>{if(e.pointerId===drag?.id){drag=null;hit()}}
    rail.onpointerup=e=>{
      move(e)
      if(!drag||drag.id!==e.pointerId)return
      const {b,rub,x,y,start,last,flickAt,rolling}=drag;drag=null
      if(rolling){hit();return}
      if(!b||rub||Math.hypot(start.x-last.x,start.y-last.y)<5)return
      const under=balls.find(q=>q!==b&&q.base!==b&&!balls.some(v=>v!==b&&v.base===q)&&
        Math.abs(q.x-x)<=Math.max(6,q.r*.85)&&y-q.y>=q.r*.6&&y-q.y<=q.r+b.r+9)
      const rise=last.y-start.y
      if(under){
        if(under.base){
          if(!man){const base=under.base; take(b);take(under);take(base);build(base.x)}
        }else{
          detach(b);b.base=under;b.x=x
          b.y=under.y+Math.sqrt((b.r+under.r-1)**2-(x-under.x)**2)
        }
      }else if(rise>=84||(rise>=44&&last.t-flickAt<=145)){
        take(b);shoot(x,Y-y,b.r)
      }else if(y<=b.r+12&&free(x,b.r,b)){
        detach(b);b.x=x;b.y=b.r
      }
      hit()
    }
    // Resolve selectors on every frame: lists can scroll or recycle avatar elements.
    function aim(back,incoming=back){
      const a=root.getBoundingClientRect()
      const bottom=Math.max(0,Math.min(Y-28,H-170))
      const top=Math.min(clamp(H*.12,64,96),Math.max(0,bottom-120))
      const end=Math.max(top+120,bottom)
      const side=clamp(W*.11,32,48)
      const anchor=back?replyTarget:target
      const src=typeof anchor==='function'?anchor():anchor
      const list=typeof src==='string'?root.querySelectorAll(src):src?.getBoundingClientRect?[src]:src||[]
      let best=null,score=Infinity
      for(const el of list){
        if(!el?.isConnected||!el.getBoundingClientRect)continue
        const b=el.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2
        const x=cx-a.left,y=cy-a.top
        if(!b.width||!b.height||x<0||x>W||y<0||y>=Y-24||incoming&&(y<top||y>end))continue
        let hidden=false
        for(let p=el;p&&p!==root;p=p.parentElement){
          const style=getComputedStyle(p)
          if(style.visibility==='hidden'||style.display==='none'){hidden=true;break}
          if(p!==el&&(style.overflowX!=='visible'||style.overflowY!=='visible')){
            const clip=p.getBoundingClientRect()
            if(cx<clip.left||cx>clip.right||cy<clip.top||cy>clip.bottom){hidden=true;break}
          }
        }
        if(hidden)continue
        const rank=incoming?Math.abs(y-(top+end)/2):-y
        if(rank<=score){score=rank;best={x,y,el}}
      }
      return best||{x:back?W-side:side,y:Math.min(Y-26,top+(end-top)*(back ? .62 : .34)),el:null}
    }
    function shoot(x,y,r,back=false){
      if(back)({x,y}=aim(false,true))
      const {x:u,y:v}=aim(back)
      const distance=Math.hypot(u-x,v-y)
      // Never force a full lob when the ball is already near its target.
      const duration=distance<=r+10 ? 0 : Math.min(420,distance*.84)
      const arc=Math.min(46,Math.abs(y-v)*.115+(back?Math.abs(x-u)*.11:0))
      shots.push({x,y,u,v,t:now(),r,back,duration,arc})
    }
    // One launch at a time. The companion can join a gold launch for 60 seconds.
    let partner=null
    function fire(mode='gold'){
      const t=now(),rose=mode!=='gold'
      const pair=mode==='pair'||(partner && partner.rose!==rose && t-partner.t<(rose?60000:4900))
      partner=pair?null:{t,rose}
      look=t
      flowers.length=0
      const w=Math.min(W,Math.max(360,R-L+40),H*.65),h=Math.min(H,w*2.16)
      const top=skyTop?Math.max(0,skyTop()-h*.235+w*.125):0
      const offset=Math.min(top,Math.max(0,Y-110-h*.43-w*.16))
      const burst=(x,y,pink,delay=0)=>{
        const r=Math.min(w*.23,h*.19)*(delay ? .5 : 1)
        const tint=pink?'#ff8aa1':'#ffbc59',hot=pink?'#ffd4ce':'#ffeda7'
        const rays=Array.from({length:delay?38:pink?82:104},(_,i)=>{
          const k=i+(pink?700:0),angle=i*2.39996
          const radius=r*(.56+noise(k+40)*.5)*(i%5===1 ? .52 : 1)
          return {angle,k,vx:Math.cos(angle)*radius,vy:Math.sin(angle)*radius,
            life:1.3+noise(33+k)*1.66,wait:.07*noise(211+k),gravity:(20+noise(k+16)*14)*.61,
            color:i%4===0?'#fff9ee':i%3===0?hot:tint,dot:.62+noise(k+61)*.68}
        })
        flowers.push({x:W/2+(x-.5)*w,y:offset+h*y,t:t+870+delay,tint,hot,rays,small:!!delay})
      }
      if(rose||pair)burst(.29,.36,true)
      if(!rose||pair)burst(.71,.30,false)
      burst(rose ? .49 : .44,.235,rose||pair,530)
      burst(rose ? .57 : .51,.43,rose&&!pair,860)
      if(!rose)onEvent('firework')
    }
    function noise(i){
      const v=Math.sin(i*257.4+89.15)*19210
      return v-Math.floor(v)
    }
    // Reuse soft spots; no per-spark blur filters.
    const spots=new Map()
    function light(x,y,r,color,alpha){
      if(alpha<.002)return
      if(!spots.has(color)){
        const tile=document.createElement('canvas');tile.width=tile.height=64
        const ctx=tile.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32)
        g.addColorStop(0,color);g.addColorStop(.5,color==='#ffffff'?'#ffffff99':color+'47');g.addColorStop(1,color+'00')
        ctx.fillStyle=g;ctx.fillRect(0,0,64,64);spots.set(color,tile)
      }
      c.globalAlpha=alpha;c.drawImage(spots.get(color),x-r,y-r,r*2,r*2)
    }
    function star(x,y,r,color,alpha){
      if(alpha<.02)return
      const a=r*.76,b=r*.17
      c.globalAlpha=alpha;c.fillStyle=color;c.beginPath()
      c.moveTo(x+a,y);c.lineTo(x+b*.76,y+b);c.lineTo(x,y+r);c.lineTo(x-b*.76,y+b)
      c.lineTo(x-a,y);c.lineTo(x-b*.76,y-b);c.lineTo(x,y-r);c.lineTo(x+b*.76,y-b);c.fill()
    }
    function sparks(f,t){
      const {x,y,tint,hot,rays}=f
      if(t<=-.87||t>=3.1)return
      if(t<.35)for(let i=0;i<48;i++){
        const a=i/47,age=(t+.87-a*.36)/.87
        if(age<=0||age>1)continue
        const u=x+(W/2-(R-L)*.08-x)*(1-age)**1.45+a*6*(noise(i)-.5)
        const v=y+(Math.max(y,Y-88)-y)*(1-age)**1.5+a*9*noise(132+i)
        c.globalAlpha=(1-a)*.9;dot(u,v,.3+.83*noise(i),hot)
        if(!i){light(u,v,16,tint,.8);star(u,v,5,'#ffffce',1)}
      }
      if(t<=0)return
      const a=Math.exp(-t*3.7)
      light(x,y,f.small?48:107,tint,.3*Math.exp(-1.5*t))
      light(x,y,24,'#ffefb6',.82*a);star(x,y,10*Math.exp(-2.8*t),'#fff9d7',a)
      c.lineWidth=.64;c.lineCap='round'
      for(let i=0;i<rays.length;i++){
        const {k,angle,vx,vy,life,wait,color,gravity,dot:r}=rays[i],s=t-wait
        if(s<0||s>life)continue
        const fade=1-s/life,tw=.5+.5*Math.cos(29*s+k)
        if(i%4===0&&s>.28){
          const d=(1-Math.exp(-2.1*(s-.28)))*.46
          star(x+d*vx,y+d*vy+17*s*s,2.5,hot,fade*Math.abs(Math.sin(s*9+angle)))
        }
        const d=1-Math.exp(-2.52*s),xx=x+vx*d+s*s*.85,yy=y+vy*d+gravity*s*s
        let px=xx,py=yy
        c.strokeStyle=color
        const step=Math.min(.52,.13+s*.57)/12
        for(let j=1;j<12;j++){
          const z=Math.max(0,s-j*step),l=1-Math.exp(-2.52*z)
          const u=x+vx*l+z*z*.85,v=y+vy*l+gravity*z*z,alpha=(1-j/12)*fade
          c.globalAlpha=alpha*(.74+.30*tw)
          c.beginPath();c.moveTo(px,py);c.lineTo(u,v);c.stroke()
          if(j%3===0){c.globalAlpha=alpha*noise(k+3*j);dot(u,v,.72,color)}
          px=u;py=v
          if(!z)break
        }
        if(i%2===0)light(xx,yy,5.8,tint,fade*.69*tw)
        c.globalAlpha=Math.min(1,fade*2)*(.4+.6*tw);dot(xx,yy,r,hot)
        if(tw>.76&&i%4===0)star(xx,yy,4.7*tw,'#fffdea',fade*tw)
      }
    }
    function dot(x,y,r,color,h=r){
      c.beginPath();c.ellipse(x,y,r,h,0,0,tau);c.fillStyle=color;c.fill()
    }
    function line(x,y,u,v,color,w){
      c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=color;c.lineWidth=w;c.lineCap='round';c.stroke()
    }
    function ball(x,y,r,angle,glow=0){
      const g=c.createRadialGradient(x-r*.42,y-r*.47,0,x,y,r)
      g.addColorStop(0,'#fff');g.addColorStop(.58,'#fafbff');g.addColorStop(1,'#c5d8ef')
      dot(x,y,r,g)
      if(angle==null){
        for(let j=1;j<10;j++)dot(x+r*.74*Math.sin(j*33),y+r*.54*Math.cos(j*14),r*.037,'#9ab6d355')
      }else{
        c.save();c.translate(x,y);c.rotate(angle)
        for(let j=0;j<10;j++)dot(r*.72*Math.sin(j*33),r*.54*Math.cos(j*14),r*(j%3?.055:.093),'#92acd99e')
        c.restore()
      }
      if(glow){
        c.save();c.beginPath();c.arc(x,y,r,0,tau);c.clip()
        light(x+.65*r,y-.62*r,1.38*r,'#ffbd69',glow)
        c.restore()
      }
    }
    function snowman(t,man){
      const {gift,x}=man,age=t-man.t,up=motion.matches?0:clamp((t-look)/720,0,1)*clamp((3480-t+look)/1000,0,1)
      // Use the first shell's burst time, not the start of its flight.
      const since=flowers.length?t-flowers[0].t:-1
      const glow=.08+(!motion.matches&&since>=0 ? .85*Math.exp(-since*.0019) : 0)
      c.save();c.translate(x,Y);dot(0,1,23,'#7797be77',3)
      const roll=gift&&!motion.matches?ease(age/460):1
      const dx=(roll-1)*42
      c.save();c.translate(dx,-16-3*Math.sin(Math.PI*roll));c.rotate(dx/18);ball(0,0,18,null,glow);c.restore()
      const step=gift&&!motion.matches?ease((age-410)/500):1
      if(step>0)ball((step-1)*37,-16-26*step-24*Math.sin(Math.PI*step),15,null,glow)
      const landed=age-(gift?1730:0)
      const pop=motion.matches?1:ease(1+landed/670)
      if(pop===1){
        for(const side of [-1,1]){
          line(side*11,-43,side*30,-54-6*up,'#945b41',2.6)
          line(side*23,-50-5*up,side*24,-58-5*up,'#af7451',2)
          for(let j=0;j<3;j++)dot(0,-42+11*j,1.75,'#3d3541')
        }
      }
      if(pop>0){
        // Start the nod and blinks at landing, not when the first ball rolls in.
        const awake=pop===1&&!motion.matches
        const nod=awake&&landed<1400?Math.sin(landed*.013)*Math.exp(-landed*.004):0
        const blink=awake&&(Math.abs(landed-290)<68||Math.abs(landed-3660)<58)
        c.save();c.translate((pop-1)*42,-16-49*pop-23*Math.sin(Math.PI*pop)+2.4*nod)
        c.rotate(.1*nod);ball(0,0,14,null,glow)
        c.save()
        c.translate(0,-3*up)
        dot(-8,4,3.2,'#ffb8b0',1.9);dot(8,4,3.2,'#ffb8b0',1.9)
        for(const i of [-5,5])dot(i,0,1.45,'#302a36',blink ? .38 : 1.85)
        line(0,3,6,4-up*3,'#e67e32',2.6)
        for(let i=-1;i<=1;i++)dot(i*2.6,7-i*i,1,'#55464e')
        c.restore()
        if(pop===1){
          c.scale(gift?-1:1,1)
          c.fillStyle='#be2335';c.beginPath();c.moveTo(-14,-9);c.bezierCurveTo(-9,-32,15,-32,20,-14);c.lineTo(11,-19);c.lineTo(14,-8);c.fill()
          line(-13,-10,13,-9,'#fffafa',6);ball(20,-14,5)
        }
        c.restore()
        if(pop===1){
          c.save();c.translate(0,-65);c.scale(gift?-1:1,1)
          const wave=motion.matches?0:Math.sin(t/350)*2
          line(-7,12,-18,26+wave,'#c82e42',6);line(-16,21+wave,-13,24+wave,'#ffd590',2)
          line(-12,11,12,12,'#da3549',6)
          c.restore()
        }
      }
      c.restore()
    }
    function paint(t){
      scale()
      c.clearRect(0,0,W,H)
      snow(t/1000)
      if(flowers.length){
        const age=t-look
        if(age>(motion.matches?1200:4900))flowers.length=0
        for(const f of flowers)sparks(f,motion.matches?1.04-(f.t-look-870)/1000:(t-f.t)/1000)
        c.globalAlpha=1
      }
      settle(t)
      // Snow follows the input's rounded top edge.
      c.fillStyle='#f8fcff';c.beginPath();c.moveTo(L-19,Y+17)
      c.quadraticCurveTo(L-14,Y-pile[0],L,Y-pile[0])
      const spacing=(R-L)/128
      for(let j=0;j<128;j++){
        const x=L+j*spacing
        c.quadraticCurveTo(x,Y-pile[j],x+spacing*.5,Y-(pile[j]+pile[j+1])*.5)
      }
      c.lineTo(R,Y-pile[128])
      c.quadraticCurveTo(R+14,Y-pile[128],R+19,Y+17);c.quadraticCurveTo(R+14,Y+2,R,Y+2)
      c.lineTo(L,Y+2);c.quadraticCurveTo(L-14,Y+2,L-19,Y+17);c.fill()
      for(const b of balls){
        b.y=b.base?rest(b.base)+Math.sqrt(Math.max(0,(b.r+b.base.r-1)**2-(b.x-b.base.x)**2)):rest(b)
        if(b!==drag?.b||drag.rolling)ball(b.x,Y-b.y,b.r,b.angle)
      }
      if(man)snowman(t,man)
      if(guest)snowman(t,guest)
      if(drag?.b&&!drag.rolling)ball(drag.x,Y-drag.y,drag.b.r,drag.b.angle)
      shots=shots.filter(s=>{
        const goal=aim(s.back)
        s.u=goal.x;s.v=goal.y
        const duration=motion.matches?Math.min(80,s.duration):s.duration
        const k=duration?clamp((now()-s.t)/duration,0,1):1
        if(k===1){
          emit(s.u,s.v);onImpact?.(goal.el,s.back)
          if(!s.back)onEvent('snowball')
          return false
        }
        ball(s.x+(s.u-s.x)*k,s.y+(s.v-s.y)*k-s.arc*4*k*(1-k),s.r);return true
      })
      chips=chips.filter(a=>{
        const dt=(t-a.t)/1000
        if(dt>.65)return false
        dot(a.x+a.vx*dt,a.y+a.vy*dt+360*dt*dt,a.r*(1-dt/.65),'#fff');return true
      })
      frame=requestAnimationFrame(paint)
    }
    scale();reset();frame=requestAnimationFrame(paint)
    return {reset,refresh:scale,fire,scatter,
      get hasGuest(){return !!guest},get hasLocal(){return !!man},
      toggle(){if(man)scatter();else {balls=[];build()}},
      receive(type){
        if(type==='snowball')shoot(0,0,13,true)
        if(type==='firework')fire('rose')
        if(type==='snowman')return giftSnowman()
      },
      destroy(){cancelAnimationFrame(frame);layer.remove();rail.remove()}
    }
  }
})()
