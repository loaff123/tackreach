import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {parse,solve,csv} from '../engine.mjs'
import {demo,blocked,drift,example,direct} from '../cases.mjs'

const d=solve(demo)
assert.deepEqual(d.best.exact,['565080/1589','263000/227'])
assert.deepEqual(d.free.exact,['46645/98','7220/7'])
assert.equal(solve({...demo,width:474}).best.t,d.best.t)
assert.equal(solve({...demo,width:475}).best.t,d.free.t)
assert.equal(solve(blocked).best,null)
assert.equal(csv(solve(blocked)).trim().split('\n').length,1)
assert.equal(solve(direct).best.j,null)
assert.equal(solve(drift).best.t,590)
assert.equal(solve(example).best.exact[1],'791580/263')
const stall={distance:10,width:0,min:15,turn:0,modes:[[100,0]],flow:[[13,0,0],[10,-200,0]]}
assert.equal(solve(stall).best.t,16)
const singular={distance:30,width:7,min:1,turn:0,modes:[[175,175],[100,100]],
  flow:[[10,0,-100],[10,0,-200],[60,0,0]]}
assert.deepEqual(solve(singular).options.filter(p=>p.j!==null).map(p=>p.exact),
  [['20/3','20/1'],['28/3','23/1']])
const tie={distance:120,width:60,min:30,turn:0,modes:[[100,100],[100,-100],[100,0]],flow:[[120,0,0]]}
assert.equal(solve(tie).best.j,null)
assert.equal(solve({...tie,width:59,modes:tie.modes.slice(0,2)}).best,null)
const samples=[demo,blocked,drift,direct,example,singular,stall,tie]
const key=p=>p&&[p.i,p.j,p.exact,p.peak]
for(const x of samples){
  const base=solve(x)
  const mirror={...x,modes:x.modes.map(([a,b])=>[a,-b]),flow:x.flow.map(([t,a,b])=>[t,a,-b])}
  const split={...x,flow:x.flow.flatMap(([t,a,b],i)=>i?[[t,a,b]]:[[1,a,b],[t-1,a,b]])}
  for(const variant of [mirror,split]){
    const r=solve(variant)
    assert.deepEqual(r.options.map(key),base.options.map(key))
    assert.deepEqual(key(r.free),key(base.free))
  }
  assert.deepEqual(parse(JSON.stringify(base)),base)
}
const invalid=[null,{},[demo],{...demo,x:0}, ...Object.entries({
  width:[-1,50001,.1,null,'0'],distance:[0,100001,Infinity],min:[0,3601,NaN],turn:[-1,601,true],
  modes:[[],[[0,0]],[[0]],[[1,2],[1,2]],[[1,2001]],Array(1),Array(33).fill([20,30])],
  flow:[[],[[7201,1,1]],[[0,0,0]],[[1,-2001,0]],[[1,0,.3]],Array(13).fill([1,0,0]),[Array(3)]]})
  .flatMap(([name,values])=>values.map(v=>({...demo,[name]:v})))]
for(const x of invalid)assert.throws(()=>solve(x))
const bad=['{"a":1,"\\u0061":2}','{"x":2e0}','{"x":4.0000000000000001}','{"x":-0}','{"input":{"min":1.1}}']
for(const s of bad)assert.throws(()=>parse(s))
function fail(args,input,pattern){
  const r=spawnSync(process.execPath,['cli.mjs',...args],{input,encoding:'utf8'})
  assert.equal(r.status,1);assert.equal(r.stdout,'');assert.match(r.stderr,pattern)
}
fail(['-'],Buffer.from([255]),/utf-8/i)
fail(['-'],Buffer.alloc(2**24+1,32),/16 MiB/)
fail(['--batch'],JSON.stringify(Array(101).fill(demo)),/100 inputs/)
fail(['--batch'],JSON.stringify(Array(9).fill({...demo,modes:Array.from({length:32},(_,k)=>[k,1])})),/8192/)
console.log(JSON.stringify({invarianceCases:samples.length,rejected:invalid.length+bad.length+4,
  allowed:d.best.exact,relaxed:d.free.exact,returnAfterPassing:16},null,2))
