import assert from 'node:assert/strict'
import {cpus,arch,platform,release} from 'node:os'
import {writeFileSync} from 'node:fs'
import {solve} from '../engine.mjs'
import {demo} from '../cases.mjs'

// Baseline for this corpus only. Positive along-ground speed while sailing.
// Enumerate every order and switch grid point. Solve the final crossing
// continuously in each phase, including a separate relaxed endpoint check.
function lattice(d,step){
  const horizon=d.flow.reduce((n,[dt])=>n+dt,0),limit=100*d.width
  let best=Infinity,near=Infinity,refined=Infinity
  function sail(a,b,s,onGrid=true){
    let x=0,y=0,t=0,peak=0
    const start=b?s+d.turn:0
    for(const [dt,u,v] of d.flow){
      const end=t+dt
      while(t<end){
        const before=b&&t<s,drifting=!before&&t<start
        const [p,q]=before?a:drifting?[0,0]:b||a
        const until=Math.min(end,before?s:drifting?start:end)
        const dx=p+u,dy=q+v
        if(!drifting)assert(dx>0)
        if(!before&&!drifting){
          const gap=d.distance*100-x, offset=y*dx+gap*dy
          if(gap>=0&&gap<=dx*(until-t)&&gap>=(start+d.min-t)*dx){
            const arrival=t+gap/dx
            if(onGrid&&peak<=limit&&Math.abs(offset)<=limit*dx){
              if(offset===0)best=Math.min(best,arrival)
              if(Math.abs(offset)<=1000*dx)near=Math.min(near,arrival)
            }
            // Keep the residual even for a track outside the corridor.
            // A root between two such samples may be admissible.
            if(peak<=limit+1e-6&&Math.abs(offset)<=1e-6*dx)
              refined=Math.min(refined,arrival)
            return offset/dx
          }
        }
        x+=dx*(until-t);y+=dy*(until-t);t=until
        peak=Math.max(peak,Math.abs(y))
      }
    }
  }
  for(const a of d.modes){
    sail(a,null,0)
    for(const b of d.modes)if(a!==b){
      let previous
      for(let s=d.min;s<=horizon-d.min-d.turn;s+=step){
        const y=sail(a,b,s)
        if(y*previous<0){
          let lo=s-step,hi=s
          for(let k=0;k<45;k++){
            const mid=(lo+hi)/2,z=sail(a,b,mid,false)
            if(z===undefined||z===0)break
            if(z*previous>0)lo=mid
            else hi=mid
          }
        }
        previous=y
      }
    }
  }
  return {best,near,refined}
}
const seed=849115
let state=seed
function pick(n){
  state=(Math.imul(1664525,state)+1013904223)>>>0
  return Math.floor(state/4294967296*n)
}
const results=[]
for(const style of ['aligned','reversing','axial']){
  let feasible=0,hits=0,match=0,close=0,blocked=0,slower=0,unsafe=0,relaxed=0
  let miss=null,bracketHits=0,bracketMatches=0,firstBracketLoss=null
  for(let i=0;i<80;i++){
    const design={distance:480+pick(2200),min:30,turn:15+pick(60),width:80+pick(850),
      modes:demo.modes,flow:Array.from({length:4},(_,j)=>[480,pick(41)-20,(j%2?-1:1)*(10+pick(80))])}
    if(style==='aligned')Object.assign(design,{distance:(4+pick(20))*120,turn:30,
      modes:[[200,100],[200,-100],[100,0]],flow:[[1920,0,0]]})
    if(style==='axial')for(const row of design.flow)row[2]=0
    const {best,free}=solve(design)
    const g=lattice(design,30)
    assert((best?.t??Infinity)<=g.best+1e-8)
    if(free){
      relaxed++
      if(free.peak>design.width)unsafe++
      if(!best)blocked++
      else if(best.t>free.t+1e-8)slower++
    }
    assert((best?.t??Infinity)<=g.refined+1e-6)
    if(!best)continue
    if(isFinite(g.refined))bracketHits++
    if(Math.abs(g.refined-best.t)<1e-6)bracketMatches++
    else if(!firstBracketLoss)firstBracketLoss={index:i,design,optimal:best.exact,
      refined:isFinite(g.refined)?+g.refined.toFixed(5):null}
    feasible++
    if(isFinite(g.best))hits++
    if(Math.abs(g.best-best.t)<1e-8)match++
    else if(!miss)miss={index:i,design,optimal:best.exact,grid:isFinite(g.best)?g.best:null}
    if(isFinite(g.near))close++
  }
  results.push({style,n:80,feasible,gridFeasible:hits,gridMatches:match,bracketHits,bracketMatches,firstBracketLoss,
    gridWithinTenMetresOfTargetOnFeasible:close,freeFeasible:relaxed,freeWinnerOutside:unsafe,
    corridorBlocks:blocked,corridorDelays:slower,firstGridLoss:miss})
}
const base=lattice({...demo,min:30},30)
assert(base.best===Infinity&&isFinite(base.near))
// A deliberately short second-leg window leaves no pair of eligible
// grid samples around the root. Keep this outside the randomized totals.
const short={distance:75,width:50,min:30,turn:0,modes:[[100,100],[100,-100]],flow:[[100,0,0]]}
const exact=solve(short).best
assert.deepEqual(exact.exact,['75/2','75/1'])
assert.equal(lattice(short,30).refined,Infinity)
assert.equal(lattice(short,5).refined,75)
const counterexample={short,optimal:exact.exact,refined30:null,refined5:75}
writeFileSync('dist/baseline.json',JSON.stringify({seed,results,counterexample},null,2)+'\n')
const ms=[],size=[]
for(let i=0;i<30;i++){
  const d={distance:4000,width:5000,turn:45,min:30,
    modes:Array.from({length:32},(_,j)=>[180+j*3,(j%2?-1:1)*(80+pick(110))]),
    flow:Array.from({length:12},()=>[200,pick(101)-50,pick(121)-60])}
  if(i%3===1){ // Singular endpoint families, including every ordered pair.
    for(const v of d.modes)v[1]=0
    for(const f of d.flow)f[2]=0
  }
  if(i%3===2){ // Large dependent family with corridor violations.
    d.distance=3000;d.width=350;d.turn=0
    for(const v of d.modes)v[1]=v[0]
    d.flow=Array.from({length:12},(_,k)=>[200,0,k<6?-250:0])
  }
  const start=performance.now()
  const report=solve(d)
  const bytes=Buffer.byteLength(JSON.stringify(report))
  ms.push(+(performance.now()-start).toFixed(3))
  size.push([report.options.length,bytes])
  if(i%3===1)assert.equal(report.options.length,1024)
}
const p95=ms.toSorted((a,b)=>a-b)[28],peakMiB=process.resourceUsage().maxRSS/1024
console.log(JSON.stringify({seed,node:process.version,cpu:cpus()[0].model,
  os:[platform(),release(),arch()],ms,p95,peakMiB,optionsAndBytes:size},null,2))
assert(p95<1000&&peakMiB<400)
