/* Snow Post · browser script. All coordinates in CSS pixels. */
(() => {
  const tau=Math.PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
  const ease=t=>1-(1-clamp(t,0,1))**3
  window.SnowPost = function({root,ledge,target,replyTarget,skyTop,onBuild,onImpact,onEvent=()=>{},options={}}) {
    // 可调参数：落雪量 / 落雪速度 / 风力 / 积雪厚度（可见最高约 thick px）/ 雪球大小上限
    const opt={amount:1,speed:1,wind:1,thick:30,ballMax:20}
    let MAXH=34
    function normOpt(o){
      const pick=(k,a,b)=>{const v=o?Number(o[k]):NaN;if(Number.isFinite(v))opt[k]=clamp(v,a,b)}
      pick('amount',.4,2.4);pick('speed',.4,2.2);pick('wind',0,2);pick('thick',10,50);pick('ballMax',16,30)
      MAXH=Math.round(opt.thick)+4
    }
    normOpt(options)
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
        // No flying flakes in reduced motion; let a scraped bank refill quietly toward a low drift.
        for(let j=0;j<pile.length;j++){
          const target=4.2+1.05*Math.sin(j*.29)+.72*Math.cos(j*.61)
          pile[j]=pile[j]<target?Math.min(target,pile[j]+dt*.5):Math.max(target,pile[j]-dt*.7)
        }
        return
      }
      const wind=(14*Math.sin(t*.11)+9*Math.sin(t*.37+1.3)+6*Math.sin(t*.9+.4))*opt.wind
      const n=Math.min(320,Math.max(12,Math.round(130*W/390*opt.amount)))
      while(flakes.length<n){
        const z=Math.random(),[v,V,r,R,a,A,b,B,drift]=layers[z<.4?0:z<.68?1:2]
        flakes.push({x:Math.random(),y:Math.random(),v:rand(v,V),r:rand(r,R)*.605,alpha:rand(a,A),
          sway:rand(b,B),freq:rand(.6,1.6),phase:rand(0,tau),drift})
      }
      for(let i=0;i<n;i++){
        const f=flakes[i]
        f.x=(1+f.x+dt*(f.drift*wind+f.sway*Math.sin(t*f.freq+f.phase)*opt.wind)/(W+20))%1
        const x=f.x*(W+20)-10,old=f.y*(H+20)-10
        const y=old+dt*f.v*opt.speed
        if(x>=L&&x<=R){
          const j=column(x),surface=Y-pile[j]-f.r*.55
          if(old<=surface&&y>=surface&&y>old){
            deposit(j,.66+.375*f.r)
            f.x=Math.random();f.y=0
            continue
          }
        }
        f.y=((y+10)/(H+20))%1
        light(x,y,f.r,'#ffffff',f.alpha)
      }
      c.globalAlpha=1
    }
    let W,H,L,R,Y,balls=[],man=null,guest=null,drag=null,shots=[],flowers=[],chips=[],frame,look=-5000,lastT=0
    let falls=[],ruins=[]
    // 雪人动态：底栏雪地区域多久没碰算闲下来（预览临时调短，正式可改回 8000 / 10000~15000）
    const IDLE_FIRST=1200, IDLE_GAP_MIN=1500, IDLE_GAP_MAX=2200
    const IDLE_ACTIONS=['blink','tilt','nod','wave','shiver','hop']
    const IDLE_DUR={blink:520,tilt:1050,nod:900,wave:1100,shiver:760,hop:620}
    let lastTouch=-1e9,startleAt=-1e9,startleAmp=0
    const figures=()=>[man,guest].filter(Boolean)
    const now=()=>performance.now()
    // Follow a translating composer too, not just changes to its size.
    let restY,ratio,crumbs=[]
    // 雪堆是 129 列高度场：落雪局部堆积，坡度超过休止角就向低处滑落（不再按列硬截断）。
    const NC=128, SLOPE=1.9
    const pile=new Float32Array(NC+1)
    // 画轮廓时用两遍平滑高度，把山顶磨圆；物理高度仍用 pile（球和雪人照样踩实）。
    const drawPile=new Float32Array(NC+1), tmpPile=new Float32Array(NC+1)
    // 被雪球滚走/搓走的雪留下的凹痕：沉积时先按凹下去的目标高度算，凹处只能靠时间慢慢回填，不会瞬间鼓回原样。
    const dent=new Float32Array(NC+1)
    function scale(){
      const a=root.getBoundingClientRect(),b=ledge.getBoundingClientRect(),k=Math.min(devicePixelRatio,2)
      if(!a.width||!a.height||b.width<=40)return
      const left=b.left-a.left+20,right=b.right-a.left-20,y=b.top-a.top-2
      const resize=W!==a.width||H!==a.height||ratio!==k
      if(!resize&&L===left&&R===right&&Y===y)return
      if(resize){
        W=a.width;H=a.height;ratio=k
        layer.width=Math.round(W*k);layer.height=Math.round(H*k);c.setTransform(k,0,0,k,0,0)
        grainPat=null
      }
      if(R>L&&(L!==left||R!==right)){
        for(const v of [...balls,...figures()])v.x=left+(v.x-L)*(right-left)/(R-L)
      }
      L=left;R=right;Y=y
      // 雪堆最高长到 MAXH（轮廓平滑后约 MAXH-4 px 高），雪球/雪人也会被顶高，可抓取区域跟着加高。
      Object.assign(rail.style,{left:L-15+'px',top:Y-(MAXH+78)+'px',width:R-L+30+'px',height:(MAXH+84)+'px'})
      if(restY==null||drag||!balls.length)restY=Y
      if(Math.abs(restY-Y)>=10)breakBalls()
      hit()
    }

    // Heights and fragment trajectories use the moving rim as their origin.
    const column=x=>clamp(Math.round((x-L)*NC/(R-L)),0,NC)
    const ground=x=>Math.max(0,drawPile[column(x)]-3)
    function smoothPile(){
      for(let i=0;i<=NC;i++){const l=i>0?pile[i-1]:pile[i],r=i<NC?pile[i+1]:pile[i];drawPile[i]=(l+2*pile[i]+r)*.25}
      // 只再多磨两遍：保留宽阔雪台的缓坡、起伏和搓走雪球后留下的凹坑，不把凹处抹平。
      for(let pass=0;pass<2;pass++){
        for(let i=0;i<=NC;i++){const l=i>0?drawPile[i-1]:drawPile[i],r=i<NC?drawPile[i+1]:drawPile[i];tmpPile[i]=(l+2*drawPile[i]+r)*.25}
        drawPile.set(tmpPile)
      }
    }
    function edgeCap(i){return i<8?5+i*1.6:MAXH}
    const capShape=new Float32Array(NC+1);let capH=-1
    // 目标雪形：左边是薄雪，右边约 2/3 是一整片高矮起伏的宽雪台（不是单个居中尖丘），最右到边沿保持高位。
    function capTarget(i){
      if(capH!==MAXH){
        capH=MAXH
        for(let k=0;k<=NC;k++){
          const u=k/NC,sm=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
          const rise=sm(.26,.44,u)
          const crown=.15*Math.exp(-(((u-.72)/.24)**2))
          const low=.13+.07*Math.exp(-(((u-.12)/.055)**2))+.06*Math.exp(-(((u-.27)/.05)**2))
          const roll=.055*Math.sin(u*19.5+1)+.035*Math.sin(u*33.5+2.2)+.022*Math.sin(u*55+.4)
          const tail=-.09*sm(.9,1,u)
          capShape[k]=clamp(low*(1-rise*.65)+rise*(.74+crown+roll*.8+tail),.08,1)*MAXH
        }
      }
      return capShape[i]
    }
    function deposit(j,depth){
      // 雪往“还没长到目标高度”的地方补：左边薄雪先填满，右边雪台一边变宽一边保持高低起伏；
      // 搓走雪球留下的凹痕会把该处的目标高度压低（见 dent），落雪不会把凹坑立刻填平。
      const room=clamp((capTarget(j)-dent[j]-pile[j])/(MAXH*.16),0,1)
      if(room<=0)return
      const add=depth*room*(.9+.1*room)
      for(let i=Math.max(0,j-4);i<=Math.min(NC,j+4);i++){
        const gap=clamp((capTarget(i)-dent[i]-pile[i])/(MAXH*.16),0,1)
        pile[i]=Math.min(edgeCap(i),pile[i]+add*(1-Math.abs(i-j)/5)*Math.min(1,gap*1.5))
      }
    }
    // Talus relaxation: any neighbouring slope steeper than the angle of repose slumps downhill.
    function relax(dt){
      const step=Math.min(1,dt*60)
      if(step<=0)return
      const heal=dt*.22
      for(let i=0;i<=NC;i++)if(dent[i]>0)dent[i]=Math.max(0,dent[i]-heal)
      for(let pass=0;pass<2;pass++){
        const dir=pass?-1:1
        for(let k=0;k<NC;k++){
          const i=dir>0?k:k+1,j=i+dir
          const diff=pile[j]-pile[i],excess=Math.abs(diff)-SLOPE
          if(excess<=0)continue
          let move=excess*.12*step
          const from=diff>0?j:i,to=diff>0?i:j
          if(move>pile[from])move=pile[from]
          pile[from]-=move;pile[to]+=move
        }
      }
      for(let i=0;i<8;i++){
        const cap=edgeCap(i)
        if(pile[i]>cap)pile[i]=cap
        if(pile[NC-i]>cap)pile[NC-i]=cap
      }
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
        let hh;
        if(item.stage===2) hh=Math.ceil(twoLayout(item).top+12);
        else if(item.stage===3) hh=Math.ceil(threeLayout(item).top+threeLayout(item).hr*2.3+8);
        else hh=item.gift!=null?99:Math.ceil(item.y+item.r+7);
        h.style.cssText='position:absolute;bottom:3px;width:48px;left:'+(item.x-L-9)+'px;height:'+hh+'px'
        rail.append(h)
      }
    }
    const figPad=item=>item.stage===2?Math.max(24,(item.br||18)*1.45):item.stage===3?Math.max(22,(item.br||20)*1.15):20
    // 两个雪球堆成的雪人：大身体 + 圆脑袋，头顶略嵌进身体（对齐参考图比例）。
    function twoLayout(m){
      const br=m.br,hr=m.hr,ry=br*1.06
      const bodyCy=2-ry,bodyTop=bodyCy-ry,headCy=bodyTop-hr*.52
      return {br,hr,ry,bodyCy,bodyTop,headCy,top:hr-headCy}
    }
    // 三球雪人：随机两种新造型——3 梨形一体雪墩（红耳罩+灰粉围巾）、4 圆润三球（针织毛线帽+奶油红条围巾）。
    // 两个造型的球径比例和各自设计稿一致，底球半径 br 仍由升级时下面那颗雪球大小决定。
    function threeLayout(m){
      if(m&&(m.style===3||m.style===4)){
        const br=m.br||20
        if(m.style===3){
          const k=br/37.5,hr=19.4*k
          return {br,mr:br*(27.5/37.5),hr,k,style:3,top:(284.5-151.2)*k}
        }
        const k=br/38.5,hr=19.7*k
        return {br,mr:br*(27.2/38.5),hr,k,style:4,top:(284.7-120.5)*k}
      }
      const br=m.br||20
      const mr=m.mr||clamp(br*.64,br*.48,br*.68)
      const hr=m.hr||br*.42
      const bCy=2-br,bTop=bCy-br,mCy=bTop-mr*.53,mTop=mCy-mr,hCy=mTop-hr*.55
      return {br,mr,hr,bCy,mCy,hCy,top:-(hCy-hr)}
    }
    function add(x,r){const b={x,r,y:r,angle:0,vx:0,dust:0,shape:ballShape(Math.random()*1e6)};balls.push(b);return b}
    function reset(){
      balls=[];drag=man=guest=null;shots=[];flowers=[];chips=[];look=-5000;partner=null;lastT=0
      falls=[];ruins=[];lastTouch=now();startleAt=-1e9;startleAmp=0
      crumbs=[];restY=Y;dent.fill(0)
      // 一开始只有薄薄一层贴边积雪，右侧留一个小雪包当种子，后面靠落雪自己长成宽阔雪台。
      for(let i=0;i<pile.length;i++)pile[i]=Math.max(0,2.4+.7*Math.sin(i*.29+1.1)+.45*Math.cos(i*.61)+1.4*Math.exp(-(((i-90)/11)**2)))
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
    function build(x=(L+R)/2,gift=false,src=null){
      if(gift?guest:man)return false
      // 三球比例：底球最大最胖；中间球第二胖（来自叠上来的顶球）；最上面脑袋最小最瘦。
      // 造型随机二选一：3 梨形雪墩 / 4 圆润针织帽，按各自设计稿比例由 br 等比缩放。
      const baseR=src&&isFinite(src.base)?src.base:15
      const br=clamp(baseR*(20/15),17,30)
      const style=Math.random()<.5?3:4
      const mr=style===3?br*(27.5/37.5):br*(27.2/38.5)
      const hr=style===3?br*(19.4/37.5):br*(19.7/38.5)
      const figure={x:clamp(x,L+20,R-20),t:now(),gift,stage:3,br,mr,hr,style,
        shapes:[ballShape(Math.random()*1e6),ballShape(Math.random()*1e6),ballShape(Math.random()*1e6),ballShape(Math.random()*1e6)]}
      if(gift)guest=figure
      else {
        man=figure
        if(guest && Math.abs(guest.x-man.x)<62){
          guest.x=man.x<(L+R)/2?R-24:L+24
        }
        emit(man.x,Y-ground(man.x)-48)
        if(!guest)onBuild?.()
      }
      hit();return true
    }
    // 两个雪球叠在一起：直接长成参考图那种双球雪人（圆身体 + 圆脑袋 + 树枝手 + 胡萝卜鼻）。
    function buildTwo(base,top,atX){
      if(man||!base||!top)return false
      // 身体大小跟着下面那颗雪球走，脑袋跟着上面那颗雪球走（最大不超过身体半径的 .67，保持参考图比例）。
      const br=base.r*1.25
      const hr=Math.min(top.r*1.12,br*.67)
      const figure={x:clamp(atX??base.x,L+20,R-20),t:now(),gift:false,stage:2,br,hr,
        rA:base.r,rB:top.r,shapes:[ballShape(Math.random()*1e6),ballShape(Math.random()*1e6)]}
      man=figure
      if(guest&&Math.abs(guest.x-man.x)<62){guest.x=man.x<(L+R)/2?R-24:L+24}
      emit(man.x,Y-ground(man.x)-20,12)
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
      const x=item.x,two=item.stage===2
      if(item===guest)guest=null
      else man=null
      emit(x,Y-ground(x)-(two?24:42),two?22:38)
      const radii=two?[clamp(item.rA||15,10,28),clamp(item.rB||12,9,26)]
        :item.stage===3?[clamp(item.br||20,10,28),clamp(item.mr||12,8,22),clamp(item.hr||8.4,6,14)]:[15,13,12]
      for(const r of radii){
        const spot=[0,-44,44,-88,88,-132,132,-176,176].map(v=>x+v)
          .find(u=>u>=L+13 && u<=R-13 && free(u,r))
        if(spot!=null){const b=add(spot,r);b.vx=(spot===x?rand(-1,1):Math.sign(spot-x))*rand(60,150)}
      }
      hit()
    }
    function free(x,r,skip){
      return figures().every(item=>Math.abs(x-item.x)>r+figPad(item))&&balls.every(q=>q===skip||q.base||Math.abs(x-q.x)>=r+q.r+2)
    }
    const rest=b=>b.r+ground(b.x)
    // Sweep the full path, even when a fast drag skips pointer samples.
    function roll(b,to,depth=0){
      if(depth>8)return
      const dir=Math.sign(to-b.x)
      if(!dir)return
      let x=clamp(to,L+b.r,R-b.r)
      for(const m of figures())if(dir*(m.x-b.x)>0)
        x=b.x+dir*Math.min(dir*(x-b.x),Math.max(0,Math.abs(m.x-b.x)-b.r-figPad(m)))
      const next=balls.filter(q=>!q.base&&q!==b&&dir*(q.x-b.x)>0)
        .sort((a,z)=>dir*(a.x-z.x))[0]
      if(next&&dir*(next.x-x)<b.r+next.r){
        const target=x+dir*(b.r+next.r)
        if(dir*(target-next.x)>0)roll(next,target,depth+1)
        if(Math.abs(b.vx)>20&&!next.base)next.vx=b.vx*.62
        x=next.x-dir*(b.r+next.r)
      }
      const dx=x-b.x
      if(dx*dir<=0)return
      const span=b.r*.8,from=column(Math.min(x,b.x)-span),end=column(Math.max(x,b.x)+span)
      const fraction=Math.min(.42,.42*Math.abs(dx)/(span*2))
      let mass=0
      for(let j=from;j<=end;j++){
        const take=pile[j]*fraction
        pile[j]-=take;mass+=take
        dent[j]=Math.min(MAXH*.55,dent[j]+take*.8)
      }
      b.angle+=dx/b.r;b.x=x
      // 雪球从表层滚过：只带走表层一部分雪，留下浅凹雪坑；带走的雪压进球里长大，一小撮推到前面成雪棱。
      const spacing=(R-L)/NC
      // 已经比 ballMax 大的球（比如大雪人拆出来的底球）只保持原大，不会被滚一下缩回上限。
      const size=Math.max(b.r,Math.min(opt.ballMax,Math.sqrt(b.r*b.r+mass*spacing*1.06/Math.PI)))
      if(free(x,size,b)&&x>=L+size&&x<=R-size)b.r=size
      const pj=column(clamp(x+dir*b.r*.5,L,R)),push=mass*.22
      if(push>0)for(let i=Math.max(0,pj-2);i<=Math.min(NC,pj+2);i++)
        pile[i]=Math.min(edgeCap(i),pile[i]+push*(1-Math.abs(i-pj)/3))
      b.y=rest(b)
      // 滚过的地方掉一点细雪渣
      b.dust+=Math.abs(dx)
      if(b.dust>13&&chips.length<60){
        b.dust=0
        chips.push({x:x-dir*b.r*.55,y:Y-(ground(x)+b.r+rand(1,5)),t:now(),
          vx:-dir*rand(6,34),vy:-rand(4,28),r:rand(.8,2.1)})
      }
      for(const q of balls)if(q.base===b)q.x+=dx
    }
    // 松手后的惯性：沿雪面坡度往低处滚、有阻力，撞到别的球会把动量传过去。
    function driftBalls(dt){
      if(motion.matches||!dt)return
      const spacing=(R-L)/NC
      for(const b of balls){
        if(b.base||(drag&&drag.b===b))continue
        const j=column(b.x),jl=Math.max(0,j-1),jr=Math.min(NC,j+1)
        const gx=(drawPile[jr]-drawPile[jl])/((jr-jl)*spacing)
        if(Math.abs(b.vx)<.5&&Math.abs(gx)<.04)continue
        if(Math.abs(b.vx)>18)lastTouch=now()
        b.vx-=gx*520*dt
        b.vx*=Math.exp(-dt*4.2)
        if(Math.abs(b.vx)<3&&Math.abs(gx)<.06){b.vx=0;continue}
        b.vx=clamp(b.vx,-260,260)
        const steps=Math.max(1,Math.ceil(Math.abs(b.vx)*dt/2.5))
        let blocked=false
        for(let s=0;s<steps;s++){
          const before=b.x
          roll(b,b.x+b.vx*dt/steps)
          if(Math.abs(b.x-before)<.001){blocked=true;break}
        }
        if(blocked)b.vx*=-.22
      }
    }
    function point(e){
      const a=root.getBoundingClientRect()
      return {x:e.clientX-a.left,y:Y-e.clientY+a.top,t:e.timeStamp}
    }
    rail.onpointerdown=e=>{
      if(drag||e.button!==0)return
      const p=point(e),dist=b=>Math.hypot(p.x-b.x,p.y-b.y)
      let b=balls.filter(v=>dist(v)<=v.r+10).sort((a,b)=>dist(a)-dist(b))[0]
      const rub=!b&&figures().find(item=>Math.abs(p.x-item.x)<figPad(item)+6)
      const j=column(clamp(p.x,L,R))
      // 贴近雪面才能起搓；雪堆堆高后抓取范围跟着抬高。
      if(!b&&!rub&&(p.x<L+3||p.x>R-3||p.y>drawPile[j]+18||balls.length>=6||!free(p.x,6)))return
      lastTouch=now()
      e.preventDefault()
      rail.setPointerCapture(e.pointerId)
      drag={id:e.pointerId,b,rub,start:p,last:p,flickAt:-Infinity,x:b?.x,y:b?.y,moveT:-Infinity}
    }
    function move(e){
      const d=drag
      if(!d||d.id!==e.pointerId)return
      lastTouch=now()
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
        const prev=b.x
        roll(b,p.x)
        const dtm=(p.t-d.last.t)/1000
        if(Math.abs(b.x-prev)>.25&&dtm>.004&&dtm<.2){
          b.vx=clamp((b.x-prev)/dtm*.32,-240,240)
          d.moveT=p.t
        }
        d.x=b.x;d.y=b.y
      }else{
        d.x=clamp(p.x,L+b.r,R-b.r);d.y=clamp(p.y,b.r,Y-b.r)
      }
      d.last=p
    }
    rail.onpointermove=move
    rail.onpointercancel=rail.onlostpointercapture=e=>{if(e.pointerId===drag?.id){lastTouch=now();drag=null;hit()}}
    rail.onpointerup=e=>{
      lastTouch=now()
      move(e)
      if(!drag||drag.id!==e.pointerId)return
      const {b,rub,x,y,start,last,flickAt,rolling,moveT}=drag;drag=null
      if(rolling){
        // 松手时还带着横向惯性：慢慢滚一段，再被雪面阻力停下来；停住再松手就不动。
        if(b){if(last.t-moveT>110)b.vx=0;else b.vx=clamp(b.vx,-240,240)}
        hit();return
      }
      if(rub&&!b){
        if(Math.hypot(start.x-last.x,start.y-last.y)<9)pokeFigure(rub)
        hit();return
      }
      if(!b||rub||Math.hypot(start.x-last.x,start.y-last.y)<5)return
      // 大球拖到三球雪人上方松手：雪球落下砸塌雪人，变成一座雪堆。
      const bigTarget=[man,guest].filter(m=>m&&m.stage===3&&
        b.r>=Math.max(15.7,m.br*.80)&&
        Math.abs(x-m.x)<=m.br*.75+b.r*.45&&
        y>=ground(m.x)+threeLayout(m).top*.72
      ).sort((a,z)=>Math.abs(x-a.x)-Math.abs(x-z.x))[0]
      if(bigTarget){
        take(b)
        falls.push({x,cy:Y-y,vy:0,r:b.r,shape:b.shape,target:bigTarget})
        hit();return
      }
      // 双球雪人头顶再放第三颗雪球：变成原来的三球雪人。
      if(man&&man.stage===2){
        const m=man,lay=twoLayout(m),top=ground(m.x)+lay.top
        if(Math.abs(x-m.x)<=Math.max(m.hr+2,m.br*.85)+b.r*.6&&y>=top-lay.hr*1.15&&y<=top+b.r+20){
          const mx=m.x,src={base:m.rA,top:m.rB,third:b.r};take(b);man=null;build(mx,false,src);hit();return
        }
      }
      const under=balls.find(q=>q!==b&&q.base!==b&&!balls.some(v=>v!==b&&v.base===q)&&
        Math.abs(q.x-x)<=Math.max(6,q.r*.85)&&y-q.y>=q.r*.6&&y-q.y<=q.r+b.r+9)
      const rise=last.y-start.y
      if(under){
        if(under.base){
          if(!man){const base=under.base; take(b);take(under);take(base);build(base.x)}
        }else if(!man&&buildTwo(under,b,x)){
          take(b);take(under);hit()
        }else{
          detach(b);b.base=under;b.x=x
          b.y=under.y+Math.sqrt((b.r+under.r-1)**2-(x-under.x)**2)
        }
      }else if(rise>=84||(rise>=44&&last.t-flickAt<=145)){
        take(b);shoot(x,Y-y,b.r)
      }else if(y<=b.r+12&&free(x,b.r,b)){
        detach(b);b.x=x;b.y=b.r
      }
      startle(x,.55)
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
      shots.push({x,y,u,v,t:now(),r,back,duration,arc,shape:ballShape(Math.random()*1e6)})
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
    // 雪人贴地的接触阴影：只紧贴底部晕开一圈很淡的冷灰，不要像水洼一样整片压在雪面上。
    function contactShadow(x,y,rx,ry,alpha=.26){
      const g=c.createRadialGradient(0,0,rx*.12,0,0,rx)
      g.addColorStop(0,`rgba(96,126,163,${alpha})`)
      g.addColorStop(.52,`rgba(104,135,172,${alpha*.5})`)
      g.addColorStop(1,'rgba(110,140,176,0)')
      c.save();c.translate(x,y);c.scale(1,ry/rx)
      c.fillStyle=g;c.beginPath();c.arc(0,0,rx,0,tau);c.fill();c.restore()
    }
    function line(x,y,u,v,color,w){
      c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=color;c.lineWidth=w;c.lineCap='round';c.stroke()
    }
    let grainTile=null,grainPat=null
    function snowGrain(){
      if(grainTile)return grainTile
      const n=128,t=document.createElement('canvas');t.width=t.height=n
      const g=t.getContext('2d');let s=20261226
      const rnd=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}
      // fine packed-snow grain (no large blobs; unevenness comes from overlapping micro-flecks)
      for(let i=0;i<1600;i++){
        const px=rnd()*n,py=rnd()*n,small=rnd()<.8,rad=small?.16+rnd()*.34:.38+rnd()*.48
        const dark=rnd()<.67,a=dark?.06+rnd()*.085:.04+rnd()*.06
        g.fillStyle=dark?`rgba(124,144,170,${a})`:`rgba(255,255,255,${a})`
        g.beginPath();g.arc(px,py,rad,0,tau);g.fill()
      }
      return grainTile=t
    }
    function ballShape(seed=Math.random()*1e6){
      // Smooth hand-packed blob: gentle low-frequency bulges (5+ angle changes) with no sharp corners.
      let s=(Math.floor(seed*997)+17)%2147483647;if(s<=0)s=7
      const rnd=()=>{s=(s*48271)%2147483647;return s/2147483647}
      return {
        a:.028+rnd()*.022,b:.022+rnd()*.018,c:.018+rnd()*.014,d:.012+rnd()*.01,e:.008+rnd()*.006,
        p1:rnd()*tau,p2:(rnd()-.5)*.6,p3:rnd()*tau,p4:rnd()*tau,p5:rnd()*tau,
        rot:(rnd()-.5)*.32,sx:.988+rnd()*.022,sy:.945+rnd()*.03,taper:.03+rnd()*.04,
      }
    }
    function ballPath(x,y,r,shape,angle){
      const N=40,ang=shape.rot+(angle||0),ca=Math.cos(ang),sa=Math.sin(ang),pts=[]
      for(let i=0;i<N;i++){
        const th=i/N*tau
        const rr=r*(1+shape.a*Math.cos(th-shape.p1)+shape.b*Math.cos(2*(th-shape.p2))+shape.c*Math.cos(3*(th-shape.p3))+shape.d*Math.cos(4*(th-shape.p4))+shape.e*Math.cos(5*(th-shape.p5)))
        let px=Math.cos(th)*rr*shape.sx,py=Math.sin(th)*rr*shape.sy
        if(py>0)px*=(1-shape.taper*(py/r)**1.5)
        pts.push([x+px*ca-py*sa,y+px*sa+py*ca])
      }
      // Keep the lowest bulge sitting on the snow line regardless of orientation.
      let low=-Infinity;for(const p of pts)if(p[1]>low)low=p[1]
      const dy=y+r-low;if(dy)for(const p of pts)p[1]+=dy
      // Dense smooth curve through the bulges: rounded everywhere, no pointed corners.
      c.beginPath();c.moveTo((pts[N-1][0]+pts[0][0])*.5,(pts[N-1][1]+pts[0][1])*.5)
      for(let i=0;i<N;i++){
        const p=pts[i],q=pts[(i+1)%N]
        c.quadraticCurveTo(p[0],p[1],(p[0]+q[0])*.5,(p[1]+q[1])*.5)
      }
      c.closePath()
    }
    function ball(x,y,r,angle,glow=0,shape){
      // Snow-white packed snow with a faint cool tint and fine granular texture (same palette as the snow pile).
      if(!shape)shape=ballShape(r*17+3)
      const ang=shape.rot+(angle||0),span=r*1.16
      const g=c.createRadialGradient(x-r*.26,y-r*.3,r*.05,x+r*.08,y+r*.1,r*1.02)
      g.addColorStop(0,'#ffffff');g.addColorStop(.62,'#fbfdff');g.addColorStop(.86,'#f1f7fe');g.addColorStop(1,'#e5eefb')
      ballPath(x,y,r,shape,angle);c.fillStyle=g;c.fill()
      c.save();ballPath(x,y,r,shape,angle);c.clip()
      if(!grainPat)grainPat=c.createPattern(snowGrain(),'repeat')
      c.save();c.translate(x,y);c.rotate(ang)
      c.fillStyle=grainPat;c.fillRect(-span,-span,span*2,span*2);c.restore()
      c.restore()
      if(glow){
        c.save();ballPath(x,y,r,shape,angle);c.clip()
        light(x+.65*r,y-.62*r,1.38*r,'#ffbd69',glow)
        c.restore()
      }
    }
    function figureTopY(fig){
      const gy=Y-ground(fig.x)
      if(fig.stage===2){const l=twoLayout(fig);return gy-l.top}
      if(fig.style===3)return gy-(284.5-151.2)*(fig.br/37.5)
      if(fig.style===4)return gy-(284.7-120.5)*(fig.br/38.5)
      return gy-threeLayout(fig).top
    }
    function spawnPuffs(fig,t,kind){
      const br=fig.br||18,top=figureTopY(fig),n=kind==='tap'?7:5
      for(let i=0;i<n;i++){
        const a=rand(-.9,.9)
        chips.push({x:fig.x+rand(-br*.75,br*.75),y:top+rand(-2,br*.55),t,
          vx:Math.sin(a)*rand(22,62),vy:-rand(10,55),r:rand(.8,2.3)})
      }
    }
    function pokeFigure(fig){
      fig._tapT=now();fig._act=null
      spawnPuffs(fig,now(),'tap')
    }
    function startle(x,amp=1){
      startleAt=now();startleAmp=amp||1
    }
    // 雪人每帧的反应姿态：被雪球吸引视线、靠近时让开一点、被戳/受惊晃动、闲下来随机做小动作
    function computePose(m,t){
      const pose={blink:false,tilt:0,nod:0,lean:0,hop:0,wave:0,shiver:0,lookX:0,lookY:0}
      if(motion.matches)return pose
      const tapAge=t-(m._tapT??-1e9)
      if(tapAge>=0&&tapAge<650){
        const dec=Math.exp(-tapAge*.0045)
        pose.lean+=Math.sin(tapAge*.045)*.085*dec
        pose.tilt+=Math.sin(tapAge*.042)*.12*dec
        pose.hop=Math.max(pose.hop,Math.sin(clamp(tapAge/420,0,1)*Math.PI)*2.6)
        if(tapAge<140)pose.blink=true
      }
      const sa=t-startleAt
      if(sa>=0&&sa<620){
        const k=Math.sin(sa*.055)*Math.exp(-sa*.0045)*(startleAmp||1)
        pose.shiver+=k;pose.lean+=k*.055
      }
      if(m._idleNext==null){m._idleNext=t+IDLE_FIRST+(m.gift?700:0);m._idleIdx=m.gift?2:0}
      const idleSince=t-lastTouch
      if(m._act&&lastTouch>=m._act.t0)m._act=null
      if(!m._act&&!drag&&idleSince>=IDLE_FIRST&&t>=m._idleNext){
        const type=IDLE_ACTIONS[m._idleIdx++%IDLE_ACTIONS.length]
        m._act={type,t0:t,dur:IDLE_DUR[type]}
        if(type==='shiver'||type==='hop')spawnPuffs(m,t,'shiver')
      }
      if(m._act){
        const ac=m._act,age=t-ac.t0,u=clamp(age/ac.dur,0,1)
        if(age>=ac.dur){m._act=null;m._idleNext=t+rand(IDLE_GAP_MIN,IDLE_GAP_MAX)}
        else if(ac.type==='blink'){
          pose.blink=age<130||(age>250&&age<370)
        }else if(ac.type==='tilt'){
          pose.tilt+=Math.sin(Math.PI*u)*.18
          pose.lookX+=Math.sin(Math.PI*u)*.65
        }else if(ac.type==='nod'){
          pose.nod+=Math.sin(Math.PI*2*u)
        }else if(ac.type==='wave'){
          pose.wave+=Math.sin(age*.016)*Math.sin(Math.PI*u)
          pose.tilt+=Math.sin(age*.008)*.07
        }else if(ac.type==='shiver'){
          const k=Math.sin(age*.055)*Math.exp(-age*.0035)
          pose.shiver+=k;pose.lean+=k*.06
        }else if(ac.type==='hop'){
          pose.hop=Math.max(pose.hop,Math.sin(Math.PI*u)*3.2)
          pose.lean+=Math.sin(Math.PI*2*u)*.025
        }
      }
      pose.lean+=Math.sin(t*.0015+(m.gift?1.7:0))*.012
      let track=null
      if(drag&&drag.b)track={x:drag.x,y:drag.y}
      else if(falls.length){const f=falls[falls.length-1];track={x:f.x,y:Y-f.cy}}
      else {
        const mb=balls.find(b=>!b.base&&Math.abs(b.vx)>18)
        if(mb)track={x:mb.x,y:mb.y}
      }
      if(track){
        const hh=m.stage===2?-twoLayout(m).headCy
          :m.style===3?(284.5-175)*(m.br/37.5)
          :m.style===4?(284.7-167.5)*(m.br/38.5)
          :threeLayout(m).top*.85
        const hy=ground(m.x)+hh,dx=track.x-m.x,dy=hy-track.y,dist=Math.hypot(dx,dy)
        const sx=m.gift?-1:1
        pose.lookX=clamp(dx/(m.br*2.2),-1,1)*sx
        pose.lookY=clamp(dy/(m.br*2.2),-1,1)
        const near=clamp(1-dist/(m.br*4.4),0,1)
        if(near>0)pose.lean-=Math.sign(dx||0)*near*.065
      }
      return pose
    }
    // 双球雪人：大圆身体 + 嵌在里面的圆脑袋，黑豆眼、朝右的胡萝卜鼻、两根树枝手（复刻参考图）。
    function snowmanTwo(t,m,glow){
      const {br,hr,bodyCy,headCy}=twoLayout(m)
      const age=t-m.t,pop=motion.matches?1:.86+.14*ease(age/360)
      const pose=m._pose||{blink:false,tilt:0,nod:0,lean:0,hop:0,wave:0,shiver:0,lookX:0,lookY:0}
      c.save();c.translate(m.x,Y-ground(m.x));contactShadow(0,.5,br*.94,clamp(br*.15,1.9,3.4),.26)
      c.translate(0,-pose.hop);c.rotate(pose.lean)
      c.scale(pop,pop)
      // 树枝手先画，根部藏在身体后面，只露出两侧探出来的枝杈。
      const aw=Math.max(2,br*.12)
      c.strokeStyle='#44342e';c.lineWidth=aw;c.lineCap='round';c.lineJoin='round'
      const arm=(a,b,d,e)=>{c.beginPath();c.moveTo(a,b);c.lineTo(d,e);c.stroke()}
      arm(-br*.84,bodyCy-br*.02,-br*1.60,bodyCy-br*.44)
      arm(-br*1.22,bodyCy-br*.25,-br*1.30,bodyCy-br*.67)
      c.save();c.translate(br*.84,bodyCy-br*.02);c.rotate(pose.wave*.7);c.translate(-br*.84,-(bodyCy-br*.02))
      arm(br*.84,bodyCy-br*.02,br*1.57,bodyCy-br*.43)
      arm(br*1.16,bodyCy-br*.27,br*1.17,bodyCy-br*.68)
      arm(br*1.35,bodyCy-br*.36,br*1.69,bodyCy-br*.56)
      c.restore()
      // 身体稍高一点，脑袋压进身体上沿，中间只留一道很淡的接缝。
      c.save();c.translate(0,bodyCy);c.scale(.985,1.06);ball(0,0,br,null,glow,m.shapes[0]);c.restore()
      c.save();c.translate(0,headCy+pose.nod*hr*.12);c.rotate(pose.tilt+pose.lookX*.10);c.translate(0,-headCy)
      c.save();c.translate(0,headCy);c.scale(1.015,.99);ball(0,0,hr,null,glow,m.shapes[1]);c.restore()
      c.strokeStyle='rgba(150,170,197,.32)';c.lineWidth=Math.max(1.1,hr*.09);c.lineCap='round'
      c.beginPath();c.arc(0,headCy,hr*.93,Math.PI*.16,Math.PI*.84);c.stroke()
      // 黑豆眼（跟着雪球转、眨眼）
      const ey=headCy-hr*.15,er=hr*.1
      const lx=pose.lookX*hr*.10,ly=pose.lookY*hr*.07
      dot(-hr*.34+lx,ey+ly,er,'#2d2a30',pose.blink?er*.25:er);dot(hr*.34+lx,ey+ly,er,'#2d2a30',pose.blink?er*.25:er)
      // 胡萝卜鼻：从两眼中间偏下伸向右边，根部粗、尖头细。
      const ny=headCy+hr*.145,nx0=-hr*.02,nx1=hr*.95
      const ng=c.createLinearGradient(nx0,ny,nx1,ny)
      ng.addColorStop(0,'#f18852');ng.addColorStop(.55,'#e5693d');ng.addColorStop(1,'#d14b25')
      c.fillStyle=ng;c.beginPath()
      c.moveTo(nx0,ny-hr*.155)
      c.quadraticCurveTo(hr*.48,ny-hr*.13,hr*.94,ny+hr*.015)
      c.quadraticCurveTo(hr*1.01,ny+hr*.05,hr*.89,ny+hr*.075)
      c.quadraticCurveTo(hr*.46,ny+hr*.135,nx0,ny+hr*.175)
      c.quadraticCurveTo(nx0-hr*.12,ny+hr*.01,nx0,ny-hr*.155)
      c.fill()
      c.strokeStyle='rgba(255,205,170,.48)';c.lineWidth=Math.max(1,hr*.07);c.lineCap='round'
      c.beginPath();c.moveTo(nx0+hr*.16,ny-hr*.07);c.quadraticCurveTo(hr*.48,ny-hr*.065,hr*.72,ny-hr*.015);c.stroke()
      c.restore()
      c.restore()
    }
    // ===== 三球雪人随机造型（3 梨形雪墩+红耳罩 / 4 圆润三球+针织毛线帽）=====
    // 造型稿统一用 180 为中心、地面 y=284~285 的坐标，画的时候用 c.scale 按底球半径等比缩放。
    let dBlink=false
    function dRng(seed){
      let a=seed|0
      return()=>{
        a=a+0x6D2B79F5|0
        let t=Math.imul(a^a>>>15,1|a)
        t=t+Math.imul(t^t>>>7,61|t)^t
        return((t^t>>>14)>>>0)/4294967296
      }
    }
    // 往当前路径追加一段平滑的有机椭圆子路径（不 beginPath，用来把多颗球并成同一块轮廓）
    function dSub(cx,cy,rx,ry,rot,seed,amp,n){
      const r=dRng(seed),hs=[[2,.022],[3,.018],[4,.010],[5,.008],[7,.005]]
      const ph=hs.map(()=>r()*tau),pts=[],cr=Math.cos(rot||0),sr=Math.sin(rot||0)
      n=n||40
      for(let i=0;i<n;i++){
        const th=i/n*tau;let k=1
        for(let j=0;j<hs.length;j++)k+=hs[j][1]*amp*Math.sin(hs[j][0]*th+ph[j])
        const x=Math.cos(th)*rx*k,y=Math.sin(th)*ry*k
        pts.push([cx+x*cr-y*sr,cy+x*sr+y*cr])
      }
      const mid=(a,b)=>[(a[0]+b[0])*.5,(a[1]+b[1])*.5],m0=mid(pts[n-1],pts[0])
      c.moveTo(m0[0],m0[1])
      for(let i=0;i<n;i++){
        const p=pts[i],q=pts[(i+1)%n],m=mid(p,q)
        c.quadraticCurveTo(p[0],p[1],m[0],m[1])
      }
      c.closePath()
    }
    // 和设计稿一致的雪球：冷白雪白渐变 + 细雪粒，不用米白/重蓝灰阴影圈
    function dBall(cx,cy,rx,ry,rot,seed,amp,glow){
      const R=Math.max(rx,ry)
      c.save();c.beginPath();dSub(cx,cy,rx,ry,rot,seed,amp,44);c.clip()
      const base=c.createLinearGradient(cx-rx*.55,cy-ry*1.05,cx+rx*.45,cy+ry*1.05)
      base.addColorStop(0,'#ffffff');base.addColorStop(.42,'#fbfdff');base.addColorStop(.78,'#f0f6fe');base.addColorStop(1,'#e3eefb')
      c.fillStyle=base;c.fillRect(cx-R*1.5,cy-R*1.5,R*3,R*3)
      const lg=c.createRadialGradient(cx-rx*.36,cy-ry*.42,1,cx-rx*.36,cy-ry*.42,R*1.35)
      lg.addColorStop(0,'rgba(255,255,255,.55)');lg.addColorStop(.55,'rgba(255,255,255,0)')
      c.fillStyle=lg;c.fillRect(cx-R*1.5,cy-R*1.5,R*3,R*3)
      const sg=c.createLinearGradient(cx+rx*.1,cy+ry*.15,cx+rx*.35,cy+ry*1.05)
      sg.addColorStop(0,'rgba(134,160,194,0)');sg.addColorStop(1,'rgba(134,160,194,.20)')
      c.fillStyle=sg;c.fillRect(cx-R*1.5,cy-R*1.5,R*3,R*3)
      if(glow>.001){
        const wg=c.createRadialGradient(cx+R*.65,cy-R*.62,R*.1,cx+R*.65,cy-R*.62,R*1.38)
        wg.addColorStop(0,'rgba(255,189,105,'+(glow*.55).toFixed(3)+')');wg.addColorStop(1,'rgba(255,189,105,0)')
        c.fillStyle=wg;c.fillRect(cx-R*1.6,cy-R*1.6,R*3.2,R*3.2)
      }
      const grnd=dRng(seed^0x9e3779b9),count=Math.round((rx+ry)*1.45)
      for(let i=0;i<count;i++){
        const a=grnd()*tau,rr=Math.sqrt(grnd())*.94
        const px=cx+Math.cos(a)*rx*rr,py=cy+Math.sin(a)*ry*rr,rad=.3+grnd()*1.05
        c.beginPath();c.ellipse(px,py,rad,rad*(.6+grnd()*.6),grnd()*Math.PI,0,tau)
        c.fillStyle=grnd()<.68
          ?'rgba(124,146,178,'+(.045+grnd()*.085).toFixed(3)+')'
          :'rgba(255,255,255,'+(.16+grnd()*.24).toFixed(3)+')'
        c.fill()
      }
      c.restore()
    }
    function dFluffyPom(x,y,r,opt){
      const o=opt||{},light=o.light||'#ffffff',main=o.main||'#f7fbff',dark=o.dark||'#dfeaf8',seed=o.seed||77
      const rnd=dRng(seed),n=9
      c.save()
      for(let i=0;i<n;i++){
        const a=i/n*tau+rnd()*.18
        c.beginPath();c.arc(x+Math.cos(a)*r*.70,y+Math.sin(a)*r*.70,r*(.34+rnd()*.06),0,tau)
        c.fillStyle=dark;c.fill()
      }
      const gd=c.createRadialGradient(x-r*.34,y-r*.38,r*.08,x+r*.05,y+r*.06,r*1.05)
      gd.addColorStop(0,light);gd.addColorStop(.55,main);gd.addColorStop(1,dark)
      c.beginPath();c.arc(x,y,r*.86,0,tau);c.fillStyle=gd;c.fill()
      const hi=c.createRadialGradient(x-r*.3,y-r*.34,0,x-r*.3,y-r*.34,r*.6)
      hi.addColorStop(0,'rgba(255,255,255,.55)');hi.addColorStop(1,'rgba(255,255,255,0)')
      c.beginPath();c.arc(x,y,r*.86,0,tau);c.fillStyle=hi;c.fill()
      if(!o.red){
        const gr=dRng(seed^0x51ed)
        for(let i=0;i<14;i++){
          const a=gr()*tau,rr=Math.sqrt(gr())*r*.78
          c.beginPath();c.arc(x+Math.cos(a)*rr,y+Math.sin(a)*rr,.35+gr()*.6,0,tau)
          c.fillStyle=gr()<.6?'rgba(124,146,178,.10)':'rgba(255,255,255,.5)';c.fill()
        }
      }
      c.restore()
    }
    function dTwig(main,fork,w){
      c.save();c.lineCap='round';c.lineJoin='round'
      const draw=(pts,width,sx,sy,color)=>{
        c.strokeStyle=color;c.lineWidth=width;c.beginPath()
        if(pts.length===3){
          c.moveTo(pts[0][0]+sx,pts[0][1]+sy)
          c.quadraticCurveTo(pts[1][0]+sx,pts[1][1]+sy,pts[2][0]+sx,pts[2][1]+sy)
        }else{
          c.moveTo(pts[0][0]+sx,pts[0][1]+sy);c.lineTo(pts[1][0]+sx,pts[1][1]+sy)
        }
        c.stroke()
      }
      draw(fork,w*.78,0,0,'#5f3c2c')
      draw(main,w,0,0,'#5f3c2c')
      draw(main,Math.max(1,w*.30),-.5,-.9,'rgba(176,126,92,.62)')
      draw(fork,Math.max(.8,w*.22),-.4,-.7,'rgba(176,126,92,.5)')
      c.restore()
    }
    function dEye(x,y,r){
      c.save();c.fillStyle='#2c2932'
      c.beginPath();c.ellipse(x,y,r,dBlink?r*.28:r*1.06,0,0,tau);c.fill()
      if(!dBlink){
        c.fillStyle='rgba(255,255,255,.86)'
        c.beginPath();c.arc(x-r*.26,y-r*.32,Math.max(.55,r*.27),0,tau);c.fill()
      }
      c.restore()
    }
    function dBlush(x,y,r,a){
      c.save()
      const gd=c.createRadialGradient(x,y,0,x,y,r)
      gd.addColorStop(0,'rgba(255,170,164,'+(a==null?.55:a)+')');gd.addColorStop(1,'rgba(255,170,164,0)')
      c.fillStyle=gd;c.beginPath();c.arc(x,y,r,0,tau);c.fill();c.restore()
    }
    function dCarrot(bx,by,tx,ty,baseH){
      const dx=tx-bx,dy=ty-by,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len,nx=-uy,ny=ux,bh=baseH/2
      const grad=c.createLinearGradient(bx,by,tx,ty)
      grad.addColorStop(0,'#f59b4d');grad.addColorStop(.55,'#e66b36');grad.addColorStop(1,'#cd4a22')
      c.save();c.beginPath()
      c.moveTo(bx+nx*bh,by+ny*bh)
      c.quadraticCurveTo(bx+ux*len*.62+nx*bh*.55,by+uy*len*.62+ny*bh*.55,tx,ty)
      c.quadraticCurveTo(bx+ux*len*.62-nx*bh*.55,by+uy*len*.62-ny*bh*.55,bx-nx*bh,by-ny*bh)
      c.quadraticCurveTo(bx-ux*bh*.55,by-uy*bh*.55,bx+nx*bh,by+ny*bh)
      c.closePath();c.fillStyle=grad;c.fill()
      c.strokeStyle='rgba(255,214,170,.55)';c.lineWidth=Math.max(1,baseH*.14);c.lineCap='round'
      c.beginPath()
      c.moveTo(bx+ux*len*.08-nx*bh*.32,by+uy*len*.08-ny*bh*.32)
      c.quadraticCurveTo(bx+ux*len*.42-nx*bh*.22,by+uy*len*.42-ny*bh*.22,bx+ux*len*.68-nx*bh*.08,by+uy*len*.68-ny*bh*.08)
      c.stroke();c.restore()
    }
    function dSmile(x,y,w,depth,color,lw){
      c.save();c.strokeStyle=color||'#5a4752';c.lineWidth=lw||1.8;c.lineCap='round'
      c.beginPath();c.moveTo(x-w,y);c.quadraticCurveTo(x,y+depth,x+w,y);c.stroke();c.restore()
    }
    function dCoal(x,y,r){
      c.save();c.fillStyle='#3a333f';c.beginPath();c.arc(x,y,r,0,tau);c.fill()
      c.fillStyle='rgba(255,255,255,.38)';c.beginPath();c.arc(x-r*.3,y-r*.34,r*.28,0,tau);c.fill();c.restore()
    }
    // 红色针织毛线帽（圆顶 + 竖罗纹 + 奶油翻边 + 白绒球）
    function dBeanie(hx,hy,hr,rot){
      const s=hr/20
      c.save();c.translate(hx,hy);c.rotate(rot||-.03);c.scale(s,s)
      const dome=c.createLinearGradient(-18,-34,18,-6)
      dome.addColorStop(0,'#ef5b66');dome.addColorStop(.5,'#d13243');dome.addColorStop(1,'#a91e30')
      c.beginPath();c.moveTo(-20,-7);c.bezierCurveTo(-21,-25,-12,-35,1,-35);c.bezierCurveTo(13,-35,21,-24,21,-7);c.closePath()
      c.fillStyle=dome;c.fill()
      c.save();c.clip()
      for(let x=-15;x<=16;x+=5){
        c.strokeStyle=x%2===0?'rgba(110,16,32,.18)':'rgba(255,255,255,.12)';c.lineWidth=1.15
        c.beginPath();c.moveTo(x*.42+1,-34);c.quadraticCurveTo(x*.95,-22,x,-6);c.stroke()
      }
      c.restore()
      const cuff=c.createLinearGradient(0,-15,0,-2)
      cuff.addColorStop(0,'#fffdf8');cuff.addColorStop(.55,'#fbefdd');cuff.addColorStop(1,'#ead8c1')
      c.beginPath();c.moveTo(-22.5,-12.5);c.quadraticCurveTo(0,-16.6,22.5,-12.5)
      c.lineTo(21.2,-3.2);c.quadraticCurveTo(0,-7.4,-21.2,-3.2);c.closePath();c.fillStyle=cuff;c.fill()
      c.save();c.clip()
      for(let x=-19;x<=19;x+=4.2){
        c.strokeStyle='rgba(183,160,132,.24)';c.lineWidth=1
        c.beginPath();c.moveTo(x,-18);c.quadraticCurveTo(x*.98,-10,x,-1);c.stroke()
      }
      c.strokeStyle='rgba(150,128,104,.28)';c.lineWidth=1.4
      c.beginPath();c.moveTo(-21,-4.2);c.quadraticCurveTo(0,-8.4,21,-4.2);c.stroke()
      c.restore()
      dFluffyPom(4,-37.5,8.2,{seed:41})
      c.restore()
    }
    // 红绒线发箍 + 两侧红绒球耳罩
    function dEarmuffs(cx,cy,r){
      c.save();c.lineCap='round'
      c.strokeStyle='rgba(80,20,32,.30)';c.lineWidth=5.6
      c.beginPath();c.moveTo(cx-r*.94,cy-1)
      c.bezierCurveTo(cx-r*1.0,cy-r*1.27,cx+r*1.0,cy-r*1.27,cx+r*.94,cy-1);c.stroke()
      c.strokeStyle='#cf3344';c.lineWidth=4.4
      c.beginPath();c.moveTo(cx-r*.94,cy-2)
      c.bezierCurveTo(cx-r*1.0,cy-r*1.30,cx+r*1.0,cy-r*1.30,cx+r*.94,cy-2);c.stroke()
      c.restore()
      dFluffyPom(cx-r*1.02,cy+2,r*.47,{red:true,light:'#ff8a93',main:'#dc3d4c',dark:'#ad2032',seed:51})
      dFluffyPom(cx+r*1.02,cy+2,r*.47,{red:true,light:'#ff8a93',main:'#dc3d4c',dark:'#ad2032',seed:52})
    }
    let dPearSpecks=null
    function getDPearSpecks(){
      if(dPearSpecks)return dPearSpecks
      const gr=dRng(30101),arr=[]
      for(let i=0;i<240;i++){
        const x=136+gr()*90,y=148+gr()*140,r=.3+gr()*.95
        arr.push({x,y,r,ry:r*(.6+gr()*.4),rot:gr()*Math.PI,dark:gr()<.66,a:.04+gr()*.075})
      }
      return dPearSpecks=arr
    }
    // 梨形一体雪墩：底/腰/头三颗椭圆 + 两段雪桥并成一块连续轮廓，统一上冷白雪白渐变和细雪粒，腰线只留极淡的雪褶
    function dPearBody(glow){
      c.beginPath()
      dSub(180,251,37.5,33.5,0,301,.68,44)
      dSub(180,224,28.5,10,0,311,.35,32)
      dSub(180,213,27.5,25.5,0,302,.66,40)
      dSub(180,190,14.5,7.5,0,312,.35,28)
      dSub(180,174.5,19.8,19.4,0,303,.58,38)
      const base=c.createLinearGradient(140,150,218,290)
      base.addColorStop(0,'#ffffff');base.addColorStop(.45,'#fbfdff');base.addColorStop(.78,'#f0f6fe');base.addColorStop(1,'#e3eefb')
      c.fillStyle=base;c.fill()
      c.save();c.clip()
      const lg=c.createRadialGradient(164,186,5,164,186,140)
      lg.addColorStop(0,'rgba(255,255,255,.55)');lg.addColorStop(.55,'rgba(255,255,255,0)')
      c.fillStyle=lg;c.fillRect(130,140,100,160)
      const sg=c.createLinearGradient(0,244,0,286)
      sg.addColorStop(0,'rgba(134,160,194,0)');sg.addColorStop(1,'rgba(134,160,194,.20)')
      c.fillStyle=sg;c.fillRect(130,240,100,52)
      if(glow>.001){
        const wg=c.createRadialGradient(205,196,8,205,196,90)
        wg.addColorStop(0,'rgba(255,189,105,'+(glow*.5).toFixed(3)+')');wg.addColorStop(1,'rgba(255,189,105,0)')
        c.fillStyle=wg;c.fillRect(130,140,100,160)
      }
      for(const p of getDPearSpecks()){
        c.beginPath();c.ellipse(p.x,p.y,p.r,p.ry,p.rot,0,tau)
        c.fillStyle=p.dark?'rgba(124,146,178,'+p.a.toFixed(3)+')':'rgba(255,255,255,'+p.a.toFixed(3)+')'
        c.fill()
      }
      c.lineCap='round'
      const crease=(y,half,dip,alpha,w)=>{
        const sg2=c.createLinearGradient(180-half,0,180+half,0)
        sg2.addColorStop(0,'rgba(134,160,194,0)');sg2.addColorStop(.26,'rgba(134,160,194,'+alpha+')')
        sg2.addColorStop(.74,'rgba(134,160,194,'+alpha+')');sg2.addColorStop(1,'rgba(134,160,194,0)')
        c.strokeStyle=sg2;c.lineWidth=w;c.beginPath();c.moveTo(180-half,y);c.quadraticCurveTo(180,y+dip,180+half,y);c.stroke()
        const hg=c.createLinearGradient(180-half*.84,0,180+half*.84,0)
        hg.addColorStop(0,'rgba(255,255,255,0)');hg.addColorStop(.28,'rgba(255,255,255,.42)')
        hg.addColorStop(.72,'rgba(255,255,255,.42)');hg.addColorStop(1,'rgba(255,255,255,0)')
        c.strokeStyle=hg;c.lineWidth=w*.62;c.beginPath();c.moveTo(180-half*.84,y+2.2);c.quadraticCurveTo(180,y+dip+2.4,180+half*.84,y+2.2);c.stroke()
      }
      crease(224.5,27,7.5,.20,2.6)
      crease(190.5,14,5.0,.16,2.0)
      c.restore()
    }
    // 造型 3：梨形一体雪墩 + 红绒耳罩 + 灰粉条纹围巾
    function snowmanPear(t,man,glow){
      const x=man.x,br=man.br||20,k=br/37.5,age=t-man.t,gift=man.gift
      const roll=gift&&!motion.matches?ease(age/460):1
      const pop=gift&&!motion.matches?.86+.14*ease(age/360):1
      const landed=age-(gift?460:0)
      const pose=man._pose||{blink:false,tilt:0,nod:0,lean:0,hop:0,wave:0,shiver:0,lookX:0,lookY:0}
      dBlink=!motion.matches&&(Math.abs(landed-290)<68||Math.abs(landed-3660)<58)||pose.blink
      c.save()
      const gy=Y-ground(x)
      c.translate(x,gy)
      contactShadow(0,.5,br*.94,clamp(br*.13,1.8,3.2),.26)
      c.translate(0,-pose.hop);c.rotate(pose.lean)
      const dx=(roll-1)*42
      c.translate(dx,-3*Math.sin(Math.PI*roll));c.rotate(dx/br)
      c.scale(k*pop,k*pop)
      if(gift)c.scale(-1,1)
      c.translate(-180,-284.5)
      // 短一点的树枝手，根部藏在雪身后
      dTwig([[158,214],[145,207],[133,200]],[[146,205],[141,194]],4.0)
      c.save();c.translate(202,214);c.rotate(-pose.wave*.7);c.translate(-202,-214)
      dTwig([[202,214],[215,207],[227,200]],[[214,205],[219,194]],4.0)
      c.restore()
      dPearBody(glow)
      // 脸 + 耳罩跟着雪球/动作轻轻歪头和点头
      c.save();c.translate(180,190+pose.nod*2.2);c.rotate(pose.tilt+pose.lookX*.11);c.translate(-180,-190)
      const lx=pose.lookX*2.2,ly=pose.lookY*1.7
      c.save();c.translate(180,175)
      dBlush(-11.5,4.6,4.2,.55);dBlush(11.5,4.6,4.2,.55)
      dEye(-5.8+lx,-1.4+ly,2.3);dEye(5.8+lx,-1.4+ly,2.3)
      dCarrot(1.0+lx*1.2,1.2+ly*1.1,17.0+lx*1.5,3.6+ly,6.4)
      dSmile(0,9.2,3.0,2.9,'#5b4a54',1.7)
      c.restore()
      dEarmuffs(180,175,19.8)
      c.restore()
      // 灰粉围巾：左前方短尾巴 + 绕脖一圈
      const breeze=Math.sin(t*.0024+(gift?1.7:0))*.055
      c.save()
      c.save();c.translate(164,190);c.rotate(breeze);c.translate(-164,-190)
      c.strokeStyle='rgba(120,146,180,.18)';c.lineWidth=9.5;c.lineCap='round'
      c.beginPath();c.moveTo(167,196);c.quadraticCurveTo(160,207,158,219);c.stroke()
      const tail=c.createLinearGradient(156,194,171,222)
      tail.addColorStop(0,'#f09aa7');tail.addColorStop(.55,'#e37e8f');tail.addColorStop(1,'#c96377')
      c.beginPath();c.moveTo(163,191);c.bezierCurveTo(157,201,154,211,154,217.5)
      c.quadraticCurveTo(153.5,222.6,159,223);c.quadraticCurveTo(164.6,223,165.2,217.2)
      c.bezierCurveTo(166,207,169,200,172,193.5);c.closePath();c.fillStyle=tail;c.fill()
      c.save();c.clip()
      c.strokeStyle='rgba(255,244,236,.9)';c.lineWidth=2.8
      c.beginPath();c.moveTo(150,211.5);c.lineTo(169,207.5);c.stroke()
      c.beginPath();c.moveTo(150,217.5);c.lineTo(169,213.5);c.stroke()
      c.strokeStyle='rgba(255,255,255,.25)';c.lineWidth=1.7
      c.beginPath();c.moveTo(164,194);c.quadraticCurveTo(158,204,158,218);c.stroke()
      c.restore()
      c.strokeStyle='#fff1e4';c.lineWidth=1.6
      for(const [x1,y1,x2,y2] of [[157,222,156,227],[161,223,161,228],[165,222,166,227]]){
        c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke()
      }
      c.restore()
      const band=c.createLinearGradient(0,185,0,201)
      band.addColorStop(0,'#f4a6b1');band.addColorStop(.5,'#e58595');band.addColorStop(1,'#c96579')
      c.beginPath();c.moveTo(162,187.5);c.quadraticCurveTo(180,192.5,198,187.5)
      c.quadraticCurveTo(201.5,192,198,196.5);c.quadraticCurveTo(180,202.5,162,196.5)
      c.quadraticCurveTo(159,192,162,187.5);c.closePath();c.fillStyle=band;c.fill()
      c.strokeStyle='rgba(255,255,255,.32)';c.lineWidth=1.4;c.lineCap='round'
      c.beginPath();c.moveTo(165,191);c.quadraticCurveTo(180,195.9,195,191);c.stroke()
      c.restore()
      dCoal(180,211.5,2.2);dCoal(180,236,2.65);dCoal(180,257,2.45)
      c.restore()
    }
    // 造型 4：圆润三球 + 红针织毛线帽 + 奶油红条大围巾 + 一只小手挥起
    function snowmanKnit(t,man,glow){
      const x=man.x,br=man.br||20,k=br/38.5,age=t-man.t,gift=man.gift
      const roll=gift&&!motion.matches?ease(age/460):1
      const pop=gift&&!motion.matches?.86+.14*ease(age/360):1
      const landed=age-(gift?460:0)
      const pose=man._pose||{blink:false,tilt:0,nod:0,lean:0,hop:0,wave:0,shiver:0,lookX:0,lookY:0}
      dBlink=!motion.matches&&(Math.abs(landed-290)<68||Math.abs(landed-3660)<58)||pose.blink
      c.save()
      const gy=Y-ground(x)
      c.translate(x,gy)
      contactShadow(0,.5,br*.94,clamp(br*.13,1.8,3.2),.26)
      c.translate(0,-pose.hop);c.rotate(pose.lean)
      const dx=(roll-1)*42
      c.translate(dx,-3*Math.sin(Math.PI*roll));c.rotate(dx/br)
      c.scale(k*pop,k*pop)
      if(gift)c.scale(-1,1)
      c.translate(-180,-284.7)
      dTwig([[155,212],[137,203],[121,194]],[[139,202],[132,188]],4.4)
      c.save();c.translate(204,208);c.rotate(-pose.wave*.72);c.translate(-204,-208)
      dTwig([[204,208],[222,193],[235,175]],[[222,193],[236,190]],4.4)
      c.restore()
      dBall(180,250.5,38.5,34.2,.01,401,.72,glow)
      dBall(180,207,27.2,25.6,-.01,402,.68,glow)
      c.save();c.translate(180,184+pose.nod*2.2);c.rotate(pose.tilt+pose.lookX*.11);c.translate(-180,-184)
      dBall(180,167.5,20.2,19.7,0,403,.58,glow)
      c.save();c.translate(180,167.5);c.rotate(-.02)
      const lx=pose.lookX*2.4,ly=pose.lookY*1.9
      dBlush(-12.3,6.6,4.6,.55);dBlush(12.3,6.6,4.6,.55)
      dEye(-6.1+lx,1.0+ly,2.55);dEye(6.1+lx,1.0+ly,2.55)
      dCarrot(1.4+lx*1.15,4.0+ly*1.1,19.6+lx*1.5,6.1+ly,7.4)
      dSmile(0,12.2,3.5,3.4,'#5b4752',1.9)
      c.restore()
      dBeanie(180,167.5,20.2,-.03)
      c.restore()
      // 奶油底红条大围巾：右侧垂尾 + 绕脖两圈
      const breeze=Math.sin(t*.0024+(gift?1.7:0)+.6)*.055
      c.save()
      c.save();c.translate(196,193);c.rotate(breeze);c.translate(-196,-193)
      c.strokeStyle='rgba(120,146,180,.20)';c.lineWidth=12;c.lineCap='round'
      c.beginPath();c.moveTo(201,197);c.quadraticCurveTo(208,212,211,226);c.stroke()
      const tailGrad=c.createLinearGradient(196,194,216,232)
      tailGrad.addColorStop(0,'#fff8ed');tailGrad.addColorStop(.58,'#f5e8d5');tailGrad.addColorStop(1,'#e2cfb8')
      c.beginPath();c.moveTo(198,193);c.bezierCurveTo(205,203,210,214,211.5,224)
      c.quadraticCurveTo(212.4,230,205.5,231);c.quadraticCurveTo(198.5,231.4,197.8,225)
      c.bezierCurveTo(196.4,214,194.2,203,191.5,195);c.closePath();c.fillStyle=tailGrad;c.fill()
      c.save();c.clip()
      c.strokeStyle='#d53848';c.lineWidth=4.2
      c.beginPath();c.moveTo(190,213);c.lineTo(216,208);c.stroke()
      c.beginPath();c.moveTo(190,222);c.lineTo(216,217);c.stroke()
      c.strokeStyle='rgba(255,255,255,.4)';c.lineWidth=1.8
      c.beginPath();c.moveTo(196,196);c.quadraticCurveTo(203,207,204,225);c.stroke()
      c.restore()
      c.strokeStyle='#f7ead8';c.lineWidth=1.9;c.lineCap='round'
      for(const [x1,y1,x2,y2] of [[199,230,198,236],[203,231,203,237],[207,231,208,237],[210,229,213,234]]){
        c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke()
      }
      c.restore()
      const drawBand=(y0,w,thick)=>{
        c.save()
        c.strokeStyle='rgba(120,146,180,.16)';c.lineWidth=thick+2;c.lineCap='round'
        c.beginPath();c.moveTo(180-w,y0+4.5);c.quadraticCurveTo(180,y0+thick*.70,180+w,y0+2.5);c.stroke()
        const gd=c.createLinearGradient(0,y0-4,0,y0+thick)
        gd.addColorStop(0,'#fffaf1');gd.addColorStop(.55,'#f7ebd9');gd.addColorStop(1,'#e4d2bc')
        c.strokeStyle=gd;c.lineWidth=thick
        c.beginPath();c.moveTo(180-w,y0+1);c.quadraticCurveTo(180,y0+thick*.62,180+w,y0-1);c.stroke()
        c.strokeStyle='rgba(176,150,120,.20)';c.lineWidth=1.1
        const n=8
        for(let i=0;i<=n;i++){
          const tt=i/n,xx=180-w+2*w*tt,yy=y0+1+(1-(2*tt-1)**2)*thick*.28
          c.beginPath();c.moveTo(xx,yy-thick*.34);c.lineTo(xx,yy+thick*.34);c.stroke()
        }
        c.restore()
      }
      drawBand(194.5,26,10.5)
      drawBand(185,22.5,9.5)
      c.restore()
      dCoal(180,212,2.35);dCoal(180,236,2.8);dCoal(180,257,2.55)
      c.restore()
    }
    function snowman(t,man){
      man._pose=computePose(man,t)
      const {gift,x}=man,age=t-man.t,up=motion.matches?0:clamp((t-look)/720,0,1)*clamp((3480-t+look)/1000,0,1)
      // Use the first shell's burst time, not the start of its flight.
      const since=flowers.length?t-flowers[0].t:-1
      const glow=.08+(!motion.matches&&since>=0 ? .85*Math.exp(-since*.0019) : 0)
      if(man.stage===2){snowmanTwo(t,man,glow);return}
      if(man.style===3||man.style===4){(man.style===3?snowmanPear:snowmanKnit)(t,man,glow);return}
      const {br,mr,hr,bCy,mCy,hCy}=threeLayout(man)
      const aw=Math.max(2.2,br*.135)
      c.save();const gy=Y-ground(x);c.translate(x,gy);contactShadow(0,.5,br*.94,clamp(br*.15,1.9,3.4),.26)
      const lpose=man._pose||{blink:false,tilt:0,nod:0,lean:0,hop:0,wave:0}
      c.translate(0,-(lpose.hop||0));c.rotate(lpose.lean||0)
      const roll=gift&&!motion.matches?ease(age/460):1
      const dx=(roll-1)*42
      // 最下面的雪球最大最胖，横向略宽、坐稳在雪面上。
      c.save();c.translate(dx,bCy-3*Math.sin(Math.PI*roll));c.rotate(dx/br);c.scale(1.035,.985);ball(0,0,br,null,glow,man.shapes[0]);c.restore()
      const step=gift&&!motion.matches?ease((age-410)/500):1
      // 中间雪球第二胖，压进底球上沿。
      if(step>0)ball((step-1)*37,bCy-(bCy-mCy)*step-24*Math.sin(Math.PI*step),mr,null,glow,man.shapes[1])
      const landed=age-(gift?1730:0)
      const pop=motion.matches?1:ease(1+landed/670)
      if(pop===1){
        for(const side of [-1,1]){
          line(side*mr*.78,mCy+1,side*br*1.4,mCy-mr*.88-6*up,'#945b41',aw)
          line(side*br*1.12,mCy-mr*.55-5*up,side*br*1.17,mCy-mr*1.06-5*up,'#af7451',aw*.78)
        }
        for(const yy of [mCy+1,bCy-br*.82,bCy-br*.2]) dot(0,yy,Math.max(1.6,br*.09),'#3d3541')
      }
      if(pop>0){
        // Start the nod and blinks at landing, not when the first ball rolls in.
        const awake=pop===1&&!motion.matches
        const nod=awake&&landed<1400?Math.sin(landed*.013)*Math.exp(-landed*.004):0
        const blink=awake&&(Math.abs(landed-290)<68||Math.abs(landed-3660)<58)||!!lpose.blink
        // 最上面的雪球脑袋最小最瘦，五官随脑袋半径一起缩放。
        c.save();c.translate((pop-1)*42,bCy-(bCy-hCy)*pop-23*Math.sin(Math.PI*pop)+2.4*nod)
        c.rotate(.1*nod);ball(0,0,hr,null,glow,man.shapes[2])
        c.save()
        c.translate(0,-hr*.06*up)
        dot(-hr*.57,hr*.3,hr*.23,'#ffb8b0',1.6);dot(hr*.57,hr*.3,hr*.23,'#ffb8b0',1.6)
        const er=Math.max(.85,hr*.105)
        for(const i of [-1,1])dot(i*hr*.36,0,er,'#302a36',blink ? 0.32 : 1.85)
        line(0,hr*.22,hr*.62,hr*.3-up*2,'#e67e32',Math.max(2,hr*.2))
        for(let i=-1;i<=1;i++)dot(i*hr*.19,hr*.5-i*i*hr*.07,Math.max(.55,hr*.07),'#55464e')
        c.restore()
        if(pop===1){
          // 圣诞帽沿用原来的造型，按脑袋半径等比例缩小。
          c.save();const hk=hr/14;c.scale(gift?-1:1,1);c.scale(hk,hk)
          c.fillStyle='#be2335';c.beginPath();c.moveTo(-14,-9);c.bezierCurveTo(-9,-32,15,-32,20,-14);c.lineTo(11,-19);c.lineTo(14,-8);c.fill()
          line(-13,-10,13,-9,'#fffafa',6);ball(20,-14,5,null,0,man.shapes[3])
          c.restore()
        }
        c.restore()
        if(pop===1){
          const ny=hCy+hr*.84,sx=gift?-1:1,sw=Math.max(4,hr*.55)
          const wave=motion.matches?0:Math.sin(t/350)*hr*.18
          line(sx*-mr*.52,ny+1,sx*-mr*1.16,ny+mr*.96+wave,'#c82e42',sw)
          line(sx*-mr*.95,ny+mr*.72+wave*.8,sx*-mr*.85,ny+mr*.9+wave*.8,'#ffd590',sw*.32)
          line(-mr*.88,ny,mr*.88,ny+1,'#da3549',sw)
        }
      }
      c.restore()
    }
    // 大球从上方落下砸中三球雪人：雪人整个塌成一座雪堆，围巾/树枝/胡萝卜先露出一点再被雪埋住。
    function smashSnowman(fig,f,t){
      const x=fig.x,br=fig.br||20,gy=ground(x),style=fig.style||3
      if(fig===man)man=null;else if(fig===guest)guest=null
      const peak=Math.min(br*1.42,br*1.02+f.r*.24)
      const spacing=(R-L)/NC,skew=fig.gift?-1:1
      for(let i=0;i<=NC;i++){
        const dx=L+i*spacing-x
        if(Math.abs(dx)>br*3.9)continue
        const sig=dx*skew>0?br*1.16:br*1.36
        let add=peak*Math.exp(-.5*Math.pow(Math.abs(dx/sig),2.15))
        add+=peak*.11*Math.exp(-.5*((dx-skew*br*1.0)/(br*.78))**2)
        pile[i]=Math.max(pile[i],Math.min(pile[i]+add,MAXH+br*.45))
      }
      ruins.push({t,x,br,hr:fig.hr||br*.42,style,gy,peak,gift:!!fig.gift})
      for(let i=0;i<36;i++){
        const side=i%2?1:-1
        chips.push({x:x+rand(-br*.8,br*.8),y:Y-gy-rand(peak*.15,peak*1.15),t:now(),
          vx:side*rand(28,235),vy:-rand(24,210),r:rand(.9,3.8)})
      }
      for(let i=0;i<12;i++){
        const side=i%2?1:-1
        crumbs.push({t:now(),x:x+rand(-br*.5,br*.5),h:gy+rand(peak*.25,peak*1.05),
          vx:side*rand(35,125),vy:rand(18,95),r:rand(.10,.24)*br})
      }
      hit()
      startle(x,1)
    }
    function updateFalls(t,dt){
      if(!falls.length)return false
      let changed=false
      for(let i=falls.length-1;i>=0;i--){
        const f=falls[i]
        f.vy=Math.min(1400,f.vy+1500*dt)
        f.cy+=f.vy*dt
        const tgt=f.target
        if(tgt&&tgt.stage===3&&figures().includes(tgt)){
          const topY=Y-ground(tgt.x)-threeLayout(tgt).top
          if(f.cy+f.r>=topY-1.5){
            falls.splice(i,1);smashSnowman(tgt,f,t);changed=true;continue
          }
        }else{
          const landY=Y-ground(f.x)
          if(f.cy+f.r>=landY-1){
            falls.splice(i,1)
            for(let k=0;k<10;k++){
              const side=k%2?1:-1
              chips.push({x:f.x,y:landY-2,t:now(),vx:side*rand(20,120),vy:-rand(10,80),r:rand(.8,2.6)})
            }
            startle(f.x,1);lastTouch=now()
            changed=true
          }
        }
      }
      return changed
    }
    function drawFalls(){
      for(const f of falls)ball(f.x,f.cy,f.r,Math.min(.4,f.vy*.0005),0,f.shape)
    }
    function drawRuins(t){
      if(!ruins.length)return
      for(let i=ruins.length-1;i>=0;i--){
        const r=ruins[i],age=t-r.t
        if(age>720){ruins.splice(i,1);continue}
        const sink=age>240?Math.min(1,(age-240)/420):0
        const alpha=age<300?1:Math.max(0,1-(age-300)/400)
        const {x,br,style,gy,peak}=r
        const top=Y-gy-peak
        c.save();c.globalAlpha=alpha;c.translate(0,sink*br*.28)
        c.strokeStyle='#5f3c2c';c.lineWidth=Math.max(1.7,br*.085);c.lineCap='round';c.lineJoin='round'
        c.beginPath();c.moveTo(x-br*.78,top+peak*.60);c.quadraticCurveTo(x-br*1.16,top+peak*.52,x-br*1.42,top+peak*.34);c.stroke()
        c.beginPath();c.moveTo(x+br*.72,top+peak*.60);c.quadraticCurveTo(x+br*1.10,top+peak*.50,x+br*1.36,top+peak*.28);c.stroke()
        c.lineWidth*=0.68
        c.beginPath();c.moveTo(x-br*1.06,top+peak*.50);c.lineTo(x-br*1.20,top+peak*.67);c.stroke()
        c.beginPath();c.moveTo(x+br*1.02,top+peak*.48);c.lineTo(x+br*1.15,top+peak*.64);c.stroke()
        // 塌下来还露在外面的胡萝卜鼻和围巾一角
        c.save();c.translate(x+br*.12,top+peak*.36);c.rotate(.28)
        c.fillStyle='#e66b36';c.beginPath();c.ellipse(0,0,br*.27,br*.085,0,0,tau);c.fill();c.restore()
        const w=br*.30,h=br*.68
        c.save();c.translate(x+(style===4?br*.30:-br*.30),top+peak*.53);c.rotate(style===4?.42:-.42)
        c.fillStyle=style===4?'#f5e8d5':'#e37e8f'
        c.beginPath();c.moveTo(-w*.5,-h*.5);c.lineTo(w*.5,-h*.5);c.lineTo(w*.5,h*.5);c.lineTo(-w*.5,h*.5);c.closePath();c.fill()
        c.strokeStyle=style===4?'#d53848':'#fff1e4';c.lineWidth=Math.max(1.2,br*.075)
        c.beginPath();c.moveTo(-w*.46,-h*.10);c.lineTo(w*.46,-h*.28);c.stroke()
        if(style===3){c.beginPath();c.moveTo(-w*.46,h*.16);c.lineTo(w*.46,-h*.02);c.stroke()}
        c.restore()
        c.fillStyle='#3a333f';c.beginPath();c.arc(x-br*.05,top+peak*.57,Math.max(1.2,br*.06),0,tau);c.fill()
        c.restore()
      }
    }
    function paint(t){
      scale()
      const dt=lastT?Math.min(.05,Math.max(0,(t-lastT)/1000)):0;lastT=t
      c.clearRect(0,0,W,H)
      snow(t/1000)
      relax(dt)
      smoothPile()
      if(updateFalls(t,dt))smoothPile()
      if(flowers.length){
        const age=t-look
        if(age>(motion.matches?1200:4900))flowers.length=0
        for(const f of flowers)sparks(f,motion.matches?1.04-(f.t-look-870)/1000:(t-f.t)/1000)
        c.globalAlpha=1
      }
      settle(t)
      driftBalls(dt)
      // Snow follows the input's rounded top edge; a faint vertical tint gives the drift some volume.
      const shade=c.createLinearGradient(0,Y-MAXH,0,Y+2)
      shade.addColorStop(0,'#ffffff');shade.addColorStop(.55,'#f8fcff');shade.addColorStop(1,'#eff5fd')
      c.fillStyle=shade;c.beginPath();c.moveTo(L-19,Y+17)
      c.quadraticCurveTo(L-14,Y-drawPile[0],L,Y-drawPile[0])
      const spacing=(R-L)/128
      for(let j=0;j<128;j++){
        const x=L+j*spacing
        c.quadraticCurveTo(x,Y-drawPile[j],x+spacing*.5,Y-(drawPile[j]+drawPile[j+1])*.5)
      }
      c.lineTo(R,Y-drawPile[128])
      c.quadraticCurveTo(R+14,Y-drawPile[128],R+19,Y+17);c.quadraticCurveTo(R+14,Y+2,R,Y+2)
      c.lineTo(L,Y+2);c.quadraticCurveTo(L-14,Y+2,L-19,Y+17);c.fill()
      drawRuins(t)
      for(const b of balls){
        b.y=b.base?rest(b.base)+Math.sqrt(Math.max(0,(b.r+b.base.r-1)**2-(b.x-b.base.x)**2)):rest(b)
        if(b!==drag?.b||drag.rolling)ball(b.x,Y-b.y,b.r,b.angle,0,b.shape)
      }
      if(man)snowman(t,man)
      if(guest)snowman(t,guest)
      drawFalls()
      if(drag?.b&&!drag.rolling)ball(drag.x,Y-drag.y,drag.b.r,drag.b.angle,0,drag.b.shape)
      shots=shots.filter(s=>{
        const goal=aim(s.back)
        s.u=goal.x;s.v=goal.y
        const duration=motion.matches?Math.min(80,s.duration):s.duration
        const k=duration?clamp((now()-s.t)/duration,0,1):1
        if(k===1){
          emit(s.u,s.v);startle(s.u,.65);onImpact?.(goal.el,s.back)
          if(!s.back)onEvent('snowball')
          return false
        }
        ball(s.x+(s.u-s.x)*k,s.y+(s.v-s.y)*k-s.arc*4*k*(1-k),s.r,null,0,s.shape);return true
      })
      chips=chips.filter(a=>{
        const dt=(t-a.t)/1000
        if(dt>.65)return false
        dot(a.x+a.vx*dt,a.y+a.vy*dt+360*dt*dt,a.r*(1-dt/.65),'#fff');return true
      })
      frame=requestAnimationFrame(paint)
    }
    function setOptions(next){
      const prev=Object.assign({},opt)
      normOpt(Object.assign({},opt,next||{}))
      if(W){
        if(prev.thick!==opt.thick){
          if(L!=null)Object.assign(rail.style,{top:Y-(MAXH+78)+'px',height:(MAXH+84)+'px'})
          for(let i=0;i<=NC;i++){const cap=edgeCap(i);if(pile[i]>cap)pile[i]=cap}
          hit()
        }
        if(prev.ballMax!==opt.ballMax){
          let clamped=false
          for(const b of balls)if(!b.base&&b.r>opt.ballMax){b.r=opt.ballMax;clamped=true}
          if(clamped)hit()
        }
      }
      return Object.assign({},opt)
    }
    scale();reset();frame=requestAnimationFrame(paint)
    return {reset,refresh:scale,fire,scatter,setOptions,
      get options(){return Object.assign({},opt)},
      get hasGuest(){return !!guest},get hasLocal(){return !!man},get stage(){return man?(man.stage||3):0},get look(){return man?(man.style||0):0},get pile(){return Array.from(pile)},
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
