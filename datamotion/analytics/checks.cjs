const assert=require('node:assert/strict')
const build=require('esbuild').buildSync({entryPoints:['analysis.ts','data.ts','insights.ts'],outdir:'test',bundle:true,write:false,platform:'node'})
function moduleFrom(name){
 const mod={};new Function('module',build.outputFiles.find(f=>f.path.endsWith(name+'.js')).text)(mod);return mod.exports
}
const {forecast,isolation}=moduleFrom('analysis'),{aggregate,sample,initial}=moduleFrom('data')
const line=Array.from({length:12},(_,i)=>({label:String(2010+i),value:i*2}))
assert.deepEqual(forecast(line,3,'Year').points,[24,26,28])
assert.equal(forecast(line,3,'Year').mae,0)
assert.equal(forecast(line.reverse(),3,'Year'),null)
assert.equal(forecast(line.reverse(),3,'ID'),null)
assert.equal(forecast(line.filter((_,i)=>i!==3),3,'Year'),null)
assert.equal(forecast(line.slice(0,5),3,'Year'),null)
assert.equal(isolation([1,2]).length,0)
assert.ok(isolation(Array(12).fill(5)).every(n=>n<0.62))
const s=isolation([1,2,1,2,1,2,1,2,1,99]);assert.equal(s.indexOf(Math.max(...s)),9)
for(let i=0;i<6;i++){
 const d=sample(i),p=initial(d,i)
 assert.equal(aggregate(d,p).n,48)
 assert.equal(aggregate(d,p).items.length,12)
}
const data={cols:['Month','Sales'],rows:[['Jan','10'],['Jan','20'],['Feb','0'],['Feb',''],['Feb','error']]}
const plan={d:0,m:1,agg:'mean'}
assert.equal(aggregate(data,plan).value,10)
assert.equal(aggregate(data,plan).items[0].value,15)
assert.equal(aggregate(data,{...plan,agg:'count'}).value,5)
console.log('Analytics checks passed')

const {insights}=moduleFrom('insights')
for(let i=0;i<6;i++){
 const d=sample(i)
 for(let window of [1,3,6]){
 const a=insights(d,{...initial(d,i),window})
 assert.equal(a.kind,i)
 assert.equal(a.now.length,4*window)
 assert.equal(a.prev.length,4*window)
 assert.equal(a.drivers.reduce((s,d)=>s+d.delta,0),a.current[0].value-a.prior[0].value)
 assert.ok(Math.abs(a.splitChange.total-a.splitChange.parts.reduce((s,d)=>s+d.amount,0))<1e-6)
 assert.ok(a.series.every(s=>s.stats.every(v=>Number.isFinite(v.value))))
 if(i===0&&window===1)console.log(a.overview,a.detail,a.splitChange)
 }
}
const u=insights(data,plan)
assert.equal(u.invalid.length,2)
assert.equal(u.current[0].value,0)
assert.equal(u.prior[0].value,15)
assert.equal(insights({cols:data.cols,rows:[['Jan','10'],['Feb','21'],['Apr','23']]},plan).window,0)
console.log('All 18 period comparisons reconcile')
