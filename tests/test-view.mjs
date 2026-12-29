import app from '../dist/server/index.js'
import { archive, labels } from '../src/archive.mjs'
let d = archive(':memory:'),
  ui = {},
  get = (id) =>
    (ui[id] ??= { value: '', children: [], hidden: true, innerHTML: '', selectedIndex: 0 })
const html = await (await app.fetch(new Request('http://localhost/'))).text()
const js = html.split('<script>')[1].split('</script>')[0].split("$('refresh').onclick")[0]
const fn = Function(
  'document',
  'dashboard',
  js +
    `
const mock={day:'2026-12-29',at:10000,stake:2,chance:.25,legs:[0,1].map(i=>({no:'001',i,h:'=test',a:'客',start:'2026-12-30 01:00',line:-1,p:.5,name:'胜',odd:2,latest:{at:20000,p:.4,odd:2.2}}))}
if(!ticket(mock).includes('2.00 → 2.20'))throw Error('audit')
const csv=monthlyCsv([mock],'test')
if(!csv.includes("'=test")||csv.split(String.fromCharCode(10)).length!==3)throw Error('csv')
offline=false;data={at:Date.now(),rows:[0,1].map(()=>({date:today(),start:'2099-01-01 00:01',pass:[],single:[]}))}
if(!emptyDay(today(),0).includes('开放过关')||!emptyDay(today(),1).includes('开放单场'))throw Error('availability')
data=seed;offline=true
const salesState={good:true,rows:[{day:today(),start:'2026-12-31 23:45',h:'主',a:'客',pass:['HAD'],single:[],sales:{HAD:{status:'Selling',pass:1,single:0},TTG:{status:'Selling',pass:0,single:0}}}]}
if(!salesView(salesState).includes('当前未开放')||!salesSummary(salesState).includes('1 / 1'))throw Error('sales')
const fallbackState={providers:{order:['official'],checks:[{kind:'schedule',source:'official',error:'HTTP 567',at:Date.now()}]},reference:{success:1,total:16,at:Date.now(),events:[{h:'<test>',a:'Away',start:'2099-01-01 18:00',league:'League',odds:null}]}}
const boardHtml=sourceOverview(fallbackState)
if(!boardHtml.includes('ESPN')||!boardHtml.includes('HTTP 567')||boardHtml.includes('<test>')||!sourceChecks(fallbackState).includes('HTTP 567'))throw Error('reference screen')
const snap={day:today(),at:Date.now(),decisions:[{floor:.3,reason:'今日模拟额度已用完'}],used:4,policy:{daily:4,perMatch:1},matches:[]}
if(!screeningView(snap,['模拟']).includes('今日模拟额度已用完')||!screenSummary(snap).includes('¥4 / 4'))throw Error('risk summary')
bookState.skips={'2000-01-01':{at:Date.now(),decisions:['暂停新增']}}
if(!emptyDay('2000-01-01',0).includes('暂停新增'))throw Error('skip history')
const state={now:Date.now(),good:false,alerts:['赛程接口失败'],rows:[],failures:{schedule:true},quality:{n:0,alerts:[]}}
if(!monitorView(state).includes('还需 60 场')||!monitorBadge(state).includes('赛程接口失败'))throw Error('monitor')
reviewData=dashboard;bookState={book:{},books:dashboard.books,labels:dashboard.labels}
for(reviewMode=0;reviewMode<=15;reviewMode++){reviewPaint();console.log(reviewMode,$('reportBody').innerHTML.length)}
const point={at:1000,p:[.6,.2,.2],od:[2,3,4],xi:[true,false],notes:[]}
const fixture={id:1,h:'Home',a:'Away',start:'2026-12-31 00:30',kick:10000000,ft:'2:0',i:0,points:[point,point,point,{...point,p:[.1,.2,.7]}]}
timeGame=1;const sampleTiming=timingView({now:20000000,minutes:[120,60,30,15],games:[fixture,{...fixture,id:2,points:[point,null,null,null]}]},()=>true)
for(const phrase of ['1 / 1','0 / 1','2 / 2','1 / 2','倾向改变 1 次','50.0 个百分点','仅主队'])if(!sampleTiming.includes(phrase))throw Error(phrase)
for(const k of [false,true]){
 const s=validation(dashboard.report.tests,k)
 console.log(k,s.b,s.log,s.ece)
}
const series=Array.from({length:32},(_,i)=>({day:new Date(Date.UTC(2026,0,i+2)).toISOString().slice(0,10),stake:2,net:i===31?null:i%2?-2:2}))
const performanceView=longRun([series],['模拟'],()=>true)
if(!performanceView.includes('2026-02')||!performanceView.includes('2026-01')||!performanceView.includes('3.2%')||!performanceView.includes('待结算 1 组'))throw Error('longRun')
const probe={...seed.rows[0],squad:{sides:[{info:{list:[{name:'example',marginal:.02,type:'伤病',starts:10}]}},{info:{list:[]}}],shift:-.02}}
if(!squadView(probe).includes('本队胜率 -'))throw Error('impact')
probe.squad.sides[1].info=null
if(!squadView(probe).includes('暂不估算'))throw Error('unknown roster')
paint();calendar=true;paint();calendar=false;render()
`,
)
fn({ getElementById: get }, d.dashboard())
