export {parse} from './parse.mjs'

function validate(d){
  const int=(v,l,h)=>Number.isInteger(v)&&l<=v&&v<=h
  const rows=(arr,n,k,test)=>Array.isArray(arr)&&int(arr.length,1,n)&&
    Array.from(arr).every(r=>Array.isArray(r)&&r.length===k&&test(...r))
  const speed=(x,y)=>int(x,-2000,2000)&&int(y,-2000,2000)
  if(!d||Object.getPrototypeOf(d)!==Object.prototype||Object.keys(d).length!==6||
    Object.keys(d).sort().join()!=='distance,flow,min,modes,turn,width')throw Error('Expected distance, width, turn, min, modes, flow')
  if(!int(d.distance,1,100000)||!int(d.width,0,50000)||!int(d.min,1,3600)||!int(d.turn,0,600))
    throw Error('Check integer distance, width, min and turn')
  if(!rows(d.modes,32,2,(x,y)=>speed(x,y)&&(x!==0||y!==0))||
     new Set(d.modes.map(r=>r.join())).size!==d.modes.length)
    throw Error('Use 1–32 distinct nonzero velocity pairs in cm/s')
  if(!rows(d.flow,12,3,(t,x,y)=>int(t,1,7200)&&speed(x,y)))
    throw Error('Use 1–12 current phases with integer seconds and cm/s')
}

const abs=x=>x<0n?-x:x
const max=(a,b)=>a>b?a:b
const min=(a,b)=>a<b?a:b
const sign=x=>x<0n?-1:x>0n?1:0
function fraction(a,b){
  let x=abs(a),y=b
  while(y)[x,y]=[y,x%y]
  return (a/x)+'/'+(b/x)
}
function phases(flow){
  let l=0n,X=0n,Y=0n
  return flow.map(row=>{
    const [dt,u,v]=row.map(BigInt)
    // Integrated current on [l,h] is (x+u*t, y+v*t).
    const p={l,h:l+dt,u,v,x:X-u*l,y:Y-v*l}
    X+=dt*u;Y+=dt*v;l+=dt
    return p
  })
}
function order(a,b){
  return sign(a.t*b.d-b.t*a.d)||Number(a.j!==null)-Number(b.j!==null)||
    a.i-b.i||(a.j??0)-(b.j??0)||sign(a.s*b.d-b.s*a.d)
}

// Event times share one positive denominator d. The path is affine
// between successive events, so only these points can set a new peak.
function track({s,t,d,i,j},ctx){
  const {modes,ps,turn,target}=ctx
  const a=modes[i],b=modes[j??i]
  const end=j===null?s:s+turn*d
  const times=new Set([0n,s,end,t])
  for(const p of ps)if(p.h*d<t)times.add(p.h*d)
  let peak=0n,k=0
  const path=[]
  for(const z of [...times].sort((x,y)=>sign(x-y))){
    while(ps[k].h*d<z)k++
    const {x,y,u,v}=ps[k]
    const r=min(z,s),q=max(0n,z-end)
    const X=x*d+u*z+a[0]*r+b[0]*q
    const Y=y*d+v*z+a[1]*r+b[1]*q
    if(z===t&&(X!==target*d||Y!==0n))throw Error('Endpoint mismatch')
    peak=max(peak,abs(Y))
    path.push([Number(z)/Number(d),Number(X)/Number(100n*d),Number(Y)/Number(100n*d)])
  }
  return {peak,path}
}
function serial(p,ctx){
  if(!p)return null
  const {i,j,s,t,d}=p,{peak,path}=track(p,ctx)
  return {i,j,s:Number(s)/Number(d),t:Number(t)/Number(d),
    exact:[fraction(s,d),fraction(t,d)],path,peak:Number(peak)/Number(100n*d)}
}

// Singular endpoint equations reduce to s=(k+m*t)/q. Restrict t by
// linear half spaces, splitting when either turn event crosses a phase.
function family(ctx,p,a,b,k,m,q,visit){
  if(q<0n){k=-k;m=-m;q=-q}
  const {leg,turn,limit,ps}=ctx
  const last=p.h-leg-turn
  if(last<leg)return
  let L=p.l,D=1n,H=p.h,E=1n
  function le(A,B){ // A*t <= B
    if(A>0n&&B*E<H*A){H=B;E=A}
    if(A<0n&&B*D<L*A){L=-B;D=-A}
    return (A!==0n||B>=0n)&&L*E<=H*D
  }
  if(!le(-m,k-q*leg)||!le(m-q,-k-q*(leg+turn)))return
  const emit=()=>visit(k*D+m*L,L*q,D*q)
  if(emit()||!m)return
  const saved=[L,D,H,E]
  const cuts=[leg,...ctx.cuts.filter(x=>x>leg&&x<last),last]
  for(let n=1;n<cuts.length;n++){
    ;[L,D,H,E]=saved
    const lo=cuts[n-1],hi=cuts[n],mid=lo+hi
    if(!le(-m,k-lo*q)||!le(m,hi*q-k))continue
    function band(c,h){ // |c*s+h| <= limit
      const B=c*k+h*q
      return le(c*m,limit*q-B)&&le(-c*m,limit*q+B)
    }
    let ok=true
    for(const f of ps){
      if(f.l>p.l)break
      const z=f.l,Y=f.y+f.v*z
      if(2n*z<=mid)ok=abs(Y+a*z)<=limit
      else if(2n*(z-turn)<=mid)ok=band(a,Y)
      else ok=band(a-b,Y+b*(z-turn))
      if(!ok)break
    }
    if(!ok)continue
    for(const delta of [0n,turn]){
      const f=ps.find(r=>2n*(r.h-delta)>=mid)
      if(!band(a+f.v,f.y+f.v*delta)){ok=false;break}
    }
    if(ok)emit()
  }
}

function route(ctx,i,j){
  const {modes,ps,turn,leg,target,limit}=ctx
  const [ax,ay]=modes[i], [bx,by]=modes[j??i]
  const dx=ax-bx,dy=ay-by
  let best=null,free=null
  function visit(s,t,d){
    const c={i,j,s,t,d}
    if(!free||order(c,free)<0)free=c
    if(best&&order(c,best)>=0)return true
    if(track(c,ctx).peak>limit*d)return false
    best=c
    return true
  }
  for(const p of ps){
    if(best)break
    // (A-B)*s + (B+current)*t = target - offset + B*turn
    const u=bx+p.u,v=by+p.v
    let x=target-p.x,y=-p.y
    if(j===null){
      if(x*v!==y*u)continue
      let t=u?x:y,d=u||v
      if(!d){
        if(x||y)continue
        t=max(p.l,leg);d=1n
      }
      if(d<0n){d=-d;t=-t}
      if(t>=max(p.l,leg)*d&&t<=p.h*d)visit(t,t,d)
      continue
    }
    x+=bx*turn;y+=by*turn
    let d=dx*v-dy*u,t=dx*y-dy*x
    if(d===0n){
      if(t===0n)family(ctx,p,ay,by,dx?x:y,dx?-u:-v,dx||dy,visit)
      continue
    }
    let s=x*v-y*u
    if(d<0n){d=-d;s=-s;t=-t}
    if(t>=p.l*d&&t<=p.h*d&&s>=leg*d&&t-s>=(leg+turn)*d)visit(s,t,d)
  }
  return {best,free}
}

export function solve(input){
  validate(input)
  const ps=phases(input.flow),turn=BigInt(input.turn)
  const cuts=[...new Set(ps.flatMap(f=>[f.h,f.h-turn]))].sort((a,b)=>sign(a-b))
  const modes=input.modes.map(r=>r.map(BigInt))
  const ctx={ps,turn,cuts,modes,leg:BigInt(input.min),
    target:100n*BigInt(input.distance),limit:100n*BigInt(input.width)}
  const found=[]
  let fastest=null
  for(let i=0;i<modes.length;i++)for(let j=0;j<modes.length;j++){
    const {best,free}=route(ctx,i,i===j?null:j)
    if(best)found.push(best)
    if(free&&(!fastest||order(free,fastest)<0))fastest=free
  }
  const options=found.sort(order).map(p=>serial(p,ctx))
  return {input:structuredClone(input),best:options[0]??null,options,free:serial(fastest,ctx)}
}
export function csv({options}){
  return ['first_mode_1,second_mode_1,first_s,arrival_s,peak_m,first_fraction_s,arrival_fraction_s',
    ...options.map(p=>[p.i+1,p.j===null?'':p.j+1,p.s,p.t,p.peak,...p.exact].join(','))].join('\n')+'\n'
}
