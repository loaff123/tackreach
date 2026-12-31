import {parse,solve,csv} from './engine.mjs'
import * as cases from './cases.mjs'

const $=id=>document.getElementById(id)
const put=(id,value)=>$(id).textContent=value
const words=Array.from(document.querySelectorAll('[data-cn]'),el=>[el,el.textContent])
const settings=['distance','width','turn','min']
const t=(en,cn)=>zh?cn:en
const number=x=>(Math.abs(x)<.005?0:x).toFixed(2)
const seconds=x=>number(x)+t(' s',' 秒')
const metres=x=>number(x)+t(' m',' 米')
const order=p=>'M'+(p.i+1)+(p.j===null?'':' → M'+(p.j+1))
const dataLimit=16*1024*1024
let report,plan,phases,chart,turnEnd,elapsed=0
let zh=false,scenario,preset,version=0

function phaseAt(time){
  return phases.find(p=>p.end>time)||phases.at(-1)
}
function modeAt(time){
  if(time>=plan.t)return t('Finish','抵达')
  if(time<plan.s||plan.j===null)return 'M'+(plan.i+1)
  return time<turnEnd?t('Drift','漂移'):'M'+(plan.j+1)
}

function draw(){
  const {distance,width}=report.input
  const points=plan?.path||[]
  const W=$('map').clientWidth,H=$('map').clientHeight
  if(W<=0||H<=0)return
  const left=12,right=W-12,top=33,bottom=H-32
  const minX=Math.min(0,...points.map(p=>p[1]))
  const maxX=Math.max(distance,...points.map(p=>p[1]))
  const span=Math.max(.1,width,...points.map(p=>Math.abs(p[2])))
  const X=x=>left+(right-left)*(x-minX)/(maxX-minX)
  const Y=y=>(top+bottom)/2+(bottom-top)/2*y/span
  const limit=Y(width)-Y(-width)
  const shapes=[]
  function svg(kind,attrs,label=''){
    const el=document.createElementNS('http://www.w3.org/2000/svg',kind)
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
    el.textContent=label
    shapes.push(el)
  }
  function line(x1,y1,x2,y2,stroke,w,dash='none'){
    svg('line',{x1,y1,x2,y2,stroke,'stroke-width':w,'stroke-dasharray':dash,'stroke-linecap':'round'})
  }
  function text(x,y,str,anchor='middle'){
    svg('text',{x,y,fill:'#d9eff4','text-anchor':anchor,'font-size':12,'font-weight':600},str)
  }
  svg('rect',{x:0,y:Y(-width),width:W,height:limit,fill:'#1b4858'})
  for(let i=0;i<=10;i++){
    const x=left+(right-left)*i/10
    line(x,top,x,bottom,'#376071',.85)
  }
  for(let i=1;i<8;i++){
    const y=top+(bottom-top)*i/8
    line(left,y,right,y,'#376071',.85)
  }
  if(width>0)line(left,Y(0),right,Y(0),'#9ab7c4',1.3,'3 5')
  for(const y of new Set([width,-width]))line(left,Y(y),right,Y(y),'#fea9a2',2,'6 6')
  text(left,21,'±'+width+' m','start')
  text(right,21,distance+' m →','end')
  for(const [x,label] of [[0,t('Start','起点')],[distance,t('Finish','终点')]]){
    line(X(x),Y(0),X(x),bottom,'#d7eaef',1,'2 4')
    const anchor=X(x)<45?'start':X(x)>W-45?'end':'middle'
    if(X(distance)-X(0)>=80)text(X(x),H-11,label,anchor)
    else if(!x)text(W/2,H-11,t('Start → Finish','起点 → 终点'))
    svg('circle',{cx:X(x),cy:Y(0),r:6,fill:'#163c4c',stroke:'white','stroke-width':2})
  }
  for(let i=1;i<points.length;i++){
    const [time,x,y]=points[i-1],[end,u,v]=points[i]
    const drift=plan.j!==null&&time>=plan.s&&end<=turnEnd
    line(X(x),Y(y),X(u),Y(v),drift?'#ffb284':'#9ef3d1',drift?6:3.5)
  }
  for(const [time,x,y] of points){
    if(plan.j!==null&&(time===plan.s||time===turnEnd))
      svg('rect',{x:X(x)-5,y:Y(y)-5,width:10,height:10,fill:'#ffb284',stroke:'#102f42','stroke-width':1.4})
    if(phases.some(p=>p.end===time)&&time<plan.t)
      svg('circle',{cx:X(x),cy:Y(y),r:4,fill:'white',stroke:'#102f42','stroke-width':1.5})
  }
  svg('circle',{id:'cursor',r:8,fill:'#ffdb75',stroke:'#082838','stroke-width':3,visibility:'hidden'})
  $('map').replaceChildren(...shapes)
  $('map').setAttribute('aria-label',t('Passage over ground','对地航迹')+' · '+$('tag').textContent)
  chart={X,Y}
  seek(elapsed)
}

function seek(time){
  time=plan?Math.max(0,Math.min(time,plan.t)):0
  elapsed=time
  for(const id of ['clock','along','right','current','leg'])put(id,'—')
  $('timeline').value=plan?1000*time/plan.t:0
  $('timeline').setAttribute('aria-valuetext',plan?seconds(time):t('Unavailable','不可用'))
  if(!plan||!chart)return
  const {path}=plan
  const index=path.findIndex(p=>p[0]>=time)
  const [t0,x0,y0]=path[Math.max(0,index-1)]
  const [t1,x1,y1]=path[index]
  const f=t1===t0?0:(time-t0)/(t1-t0)
  const x=x0+(x1-x0)*f,y=y0+(y1-y0)*f
  $('cursor').setAttribute('cx',chart.X(x))
  $('cursor').setAttribute('cy',chart.Y(y))
  $('cursor').setAttribute('visibility','visible')
  put('clock',seconds(time))
  put('along',metres(x))
  put('right',metres(y))
  put('leg',modeAt(time))
  const phase=phaseAt(time)
  put('current',phase.x+' / '+phase.y)
  for(const row of $('phases').rows)row.classList.toggle('active',row.sectionRowIndex===phase.index)
}

function rows(id,values){
  $(id).replaceChildren(...values.map(items=>{
    const row=document.createElement('tr')
    for(const item of items)row.insertCell().textContent=item
    return row
  }))
}
function showRoute(){
  const {options,best,free,input}=report
  const relaxed=$('route').value==='free'
  plan=relaxed?free:options[+$('route').value]
  if(plan){
    // Use the solver's event time. Adding two rounded times can shift a boundary.
    const target=plan.j===null?plan.t:plan.s+input.turn
    turnEnd=plan.path.reduce((nearest,[time])=>
      Math.abs(time-target)<Math.abs(nearest-target)?time:nearest,0)
  }
  $('status').classList.toggle('warn',!best||relaxed)
  const noSolution=t('No crossing within these limits and time.','限宽及时限内无解。')
  const unbounded=t('Showing the route without lateral limits.','当前显示不受侧偏限制的航线。')
  put('status',!best?noSolution+(free?' '+unbounded:''):relaxed?unbounded:
    +$('route').value===0?t('Fastest crossing within the corridor.','航道内最快方案。'):
    t('Fastest for this order. Difference from first ','此顺序的最快方案，与首选相差 ')+seconds(plan.t-best.t))
  put('arrival',plan?seconds(plan.t):'—')
  put('peak',plan?metres(plan.peak):'—')
  put('tag',plan?(relaxed?t('Preview · ','预览 · '):'')+order(plan):t('No route','无航线'))
  put('itinerary',!plan?'':plan.j===null?t('One mode throughout.','全程同一模式。'):
    t('Turn at ','转向时刻 ')+seconds(plan.s)+t(' · drift for ',' · 漂移 ')+seconds(input.turn))
  put('free',free?t('Without limits ','取消限宽 ')+order(free)+' · '+seconds(free.t):
    t('Even removing the lateral limits gives no crossing.','即使取消侧偏限制也无法抵达。'))
  put('chartText',!plan?noSolution:relaxed?
    t('Preview only. This route ignores both lateral limits.','仅供对比，此路线忽略两侧限宽。'):
    t('Closest clearance to a side limit ','距边界最小余量 ')+metres(input.width-plan.peak))
  put('exact',plan?(plan.j===null?t('Arrival (s) ','抵达（秒） ')+plan.exact[1]:
    t('Turn / arrival (s) ','转向 / 抵达（秒） ')+plan.exact.join(' · ')):noSolution)
  for(const id of ['timeline','start','arrivalJump'])$(id).disabled=!plan
  $('change').disabled=plan?.j==null
  rows('events',(plan?.path||[]).map(([time,x,y])=>[number(time),number(x),number(y),modeAt(time)]))
  rows('phases',phases.map(({end,x,y})=>[end,x,y]))
  elapsed=0
  draw()
}

function render(){
  const {input,options,free}=report
  const source=scenario==='example'?t(
    'NOAA ca0101 · Bin 14 · 1 Jul 2025 from 00:02 UTC · Observed currents, north along and east right. OpenCPN polar example. Hypothetical open water.',
    'NOAA ca0101 · 第 14 层 · 2025 年 7 月 1 日 00:02 UTC 起实测水流，纵向为北、右侧为东。采用 OpenCPN 极坐标示例，假设开阔水域。'):
    scenario==='custom'?t('Custom input','自定义输入'):t('Simulated exercise','模拟练习')
  put('origin',source+t(' · Switch modes at most once. Drift with the current during the turn.',' · 至多切换一次速度模式，转向时仅随流漂移。'))
  put('count',options.length+t(' feasible',' 种可行'))
  $('route').replaceChildren(...options.map((p,k)=>new Option((k+1)+'. '+order(p)+' · '+seconds(p.t),String(k))))
  if(free)$('route').add(new Option(t('No limits · ','取消限宽 · ')+order(free)+' · '+seconds(free.t),'free'))
  else if(!options.length)$('route').add(new Option(t('No route','无航线'),'none'))
  $('route').disabled=!free&&!options.length
  put('horizon',t('Deadline ','时限 ')+seconds(phases.at(-1).end)+
    t(' · Both velocity tables list along and right components.',' · 两表列出纵向与向右速度分量。'))
  rows('modes',input.modes.map(([x,y],i)=>['M'+(i+1),x,y]))
  showRoute()
}

function update(input,name='custom'){
  const result=solve(input)
  version++
  report=result
  let end=0
  phases=input.flow.map(([duration,x,y],index)=>{
    end+=duration
    return {end,x,y,index}
  })
  scenario=name
  $('example').value=name
  for(const id of settings)$(id).value=input[id]
  $('dirty').hidden=$('notice').hidden=true
  render()
}
function load(name){preset=name;update(cases[name],name)}
$('example').onchange=e=>load(e.target.value)
$('reset').onclick=()=>load(preset)
$('route').onchange=showRoute
$('timeline').oninput=e=>seek(plan.t*(+e.target.value/1000))
$('start').onclick=()=>seek(0)
$('change').onclick=()=>seek(plan.s)
$('arrivalJump').onclick=()=>seek(plan.t)
$('lang').onclick=()=>{
  zh=!zh
  document.documentElement.lang=t('en','zh-CN')
  document.title=t('TackReach · Sailing lab','TackReach · 帆船教学')
  $('example').setAttribute('aria-label',t('Scenario','情景'))
  $('lang').lang=t('zh-CN','en')
  put('lang',t('简中','English'))
  for(const [el,en] of words)el.textContent=t(en,el.dataset.cn)
  const choice=$('route').value,time=elapsed
  $('notice').hidden=true
  render()
  $('route').value=choice
  showRoute()
  seek(time)
}
$('method').onclick=()=>$('guide').showModal()
function invalid(id,e){
  put(id,t('Check the input and its units. Limit 16 MiB.','请检查输入与单位。文件上限 16 MiB。')+
    (e instanceof SyntaxError?'':' '+e.message))
  $(id).hidden=false
}
function fields(){
  const input={...report.input}
  for(const key of settings)input[key]=+$(key).value
  return input
}
$('settings').oninput=()=>{$('dirty').hidden=false;version++}
$('settings').onsubmit=e=>{
  e.preventDefault()
  try{update(fields())}catch(err){invalid('notice',err)}
}
$('edit').onclick=()=>{
  if(!$('settings').reportValidity())return
  const {distance,width,turn,min,modes,flow}=fields()
  const lines=rows=>rows.map(row=>'    '+JSON.stringify(row)).join(',\n')
  $('source').value=JSON.stringify({distance,width,turn,min},null,2).slice(0,-2)+
    ',\n  "modes": [\n'+lines(modes)+'\n  ],\n  "flow": [\n'+lines(flow)+'\n  ]\n}'
  $('invalid').hidden=true
  $('editor').showModal()
}
$('cancel').onclick=()=>$('editor').close()
$('apply').onclick=()=>{
  try{
    const text=$('source').value
    if(new Blob([text]).size>dataLimit)throw Error()
    update(parse(text))
    $('editor').close()
  }catch(err){invalid('invalid',err)}
}
$('import').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  const job=++version
  try{
    if(file.size>dataLimit)throw Error()
    const input=parse(new TextDecoder('utf8',{fatal:true}).decode(await file.arrayBuffer()))
    if(job===version)update(input?.input??input)
  }catch(err){if(job===version)invalid('notice',err)}
}
function download(ext,content){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type:ext==='csv'?'text/csv':'application/json'}))
  a.download='tackreach.'+ext
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('json').onclick=()=>download('json',JSON.stringify(report)+'\n')
$('csv').onclick=()=>download('csv',csv(report))
load('demo')
new ResizeObserver(draw).observe($('map'))
