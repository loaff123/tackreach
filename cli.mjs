import {openSync,readSync,closeSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {solve,csv,parse} from './engine.mjs'
import {demo,example} from './cases.mjs'

function read(path){
  const fd=path&&path!=='-'?openSync(path,'r'):0
  try{
    const b=Buffer.alloc(2**24+1)
    let size=0
    while(size<b.length){
      const n=readSync(fd,b,size,b.length-size)
      if(!n)break
      size+=n
    }
    if(size===b.length)throw Error('Input exceeds 16 MiB')
    return parse(new TextDecoder('utf8',{fatal:true}).decode(b.subarray(0,size)))
  }finally{if(fd!==0)closeSync(fd)}
}

try{
  const [op,file,...extra]=process.argv.slice(2)
  if(extra.length||file!==undefined&&!['--csv','--verify'].includes(op))throw Error('See --help')
  const show=x=>console.log(JSON.stringify(x))
  if(op==='--help')console.log(`TackReach · 帆船运动学
node cli.mjs                 Sailing example / 示例报告
node cli.mjs --example       Example input / 示例输入
node cli.mjs --current       NOAA input / 实测水流输入
node cli.mjs --study         NOAA worked example / 实测水流示例
node cli.mjs file.json       Plan passage / 航行方案
node cli.mjs --csv file.json   Options / 方案表
node cli.mjs --verify report.json   Replay / 重算核对
node cli.mjs --summary < file.json   Summary / 简报
Use - in place of a file for stdin / 用 - 从标准输入读取
node cli.mjs --batch < list.json   Up to 100 inputs and 8192 mode choices / 最多 100 组、8192 种选择`)
  else if(op==='--batch'){
    const list=read()
    if(!Array.isArray(list)||list.length>100||
       list.reduce((n,x)=>n+(x?.modes?.length??0)**2,0)>8192)
      throw Error('Up to 100 inputs and 8192 mode pairs')
    show(list.map(solve))
  }else if(op==='--verify'){
    const report=read(file)
    if(!isDeepStrictEqual(report,solve(report.input)))throw Error('Report differs from replay')
    console.log('Verified')
  }else if(op==='--example')show(demo)
  else if(op==="--current")show(example)
  else if(op==='--csv')process.stdout.write(csv(solve(read(file))))
  else if(!op||op==="--study"||op==="--summary"){
    const {best,free,options}=solve(!op?demo:op==="--study"?example:read())
    const summary={best,free,feasibleOptions:options.length}
    console.log(JSON.stringify(summary,null,2))
  }else show(solve(read(op)))
}catch(e){console.error(e.message);process.exitCode=1}
