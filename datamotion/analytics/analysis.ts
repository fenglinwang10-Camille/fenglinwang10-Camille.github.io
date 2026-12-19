import {aggregate} from './data'
export type Group=ReturnType<typeof aggregate>['items'][number]
export const num=(x:number)=>Number.isFinite(x)?x.toLocaleString('en-US',{maximumFractionDigits:3}):'—'
// Isolation forest with a single feature: the selected aggregated measure.
// Partition the whole scoring set alongside each training sample.
export function isolation(values:number[]){
 const n=values.length, size=Math.min(128,n), rounds=80
 if(n<8)return []
 const cost=[0,0]
 for(let i=2;i<=size;i++)cost[i]=cost[i-1]+2/i
 let seed=2026
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const scores=new Float64Array(n),indices=values.map((_,i)=>i)
 function tree(train:number[],test:number[],depth:number){
  const lo=Math.min(...train),hi=Math.max(...train)
  if(depth>=Math.ceil(Math.log2(size))||lo===hi){
   for(const i of test)scores[i]+=depth+cost[train.length]
   return
  }
  const cut=lo+(hi-lo)*rand(),left:number[]=[],right:number[]=[]
  for(const i of test)(values[i]<=cut?left:right).push(i)
  tree(train.filter(v=>v<=cut),left,depth+1)
  tree(train.filter(v=>v>cut),right,depth+1)
 }
 for(let k=0;k<rounds;k++){
  const pool=indices.slice()
  for(let i=0;i<size;i++){
   const j=i+Math.floor(rand()*(n-i));[pool[i],pool[j]]=[pool[j],pool[i]]
  }
  tree(pool.slice(0,size).map(i=>values[i]),indices,0)
 }
 return Array.from(scores,s=>2**(-s/rounds/cost[size]))
}
const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
export function indexOfTime(s:string){
 if(/^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(tember)?|oct(ober)?|nov(ember)?|dec(ember)?)$/i.test(s))return ['month',months.indexOf(s.slice(0,3).toLowerCase())] as const
 if(/^(0?[1-9]|1[0-2])月$/.test(s))return ['month',parseInt(s)-1] as const
 if(/^\d{4}$/.test(s))return ['year',+s] as const
 if(/^\d{4}[-/](0?[1-9]|1[0-2])$/.test(s))return ['month',+s.slice(0,4)*12+Number(s.slice(5))] as const
 if(/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s))return ['date',Date.parse(s)/86400000] as const
 return ['',NaN] as const
}
function linear(y:number[],n:number){
 const mid=(n-1)/2
 let sum=0,cross=0
 for(let i=0;i<n;i++){sum+=y[i];cross+=y[i]*(i-mid)}
 const slope=12*cross/(n*(n*n-1))
 return (i:number)=>sum/n+slope*(i-mid)
}
export function forecast(groups:Group[],horizon:number,field:string){
 const n=groups.length
 if(n<6)return null
 const t=groups.map(g=>indexOfTime(g.label)),step=t[1][1]-t[0][1]
 if(t[0][0]==='year'&&!/year|date|年|时间/i.test(field))return null
 if(!(step>0)||t.some(([k,x],i)=>k!==t[0][0]||x!==t[0][1]+step*i))return null
 const y=groups.map(g=>g.value),fit=linear(y,n)
 const start=Math.max(4,n-6)
 let loss=0,base=0
 for(let i=start;i<n;i++){loss+=Math.abs(linear(y,i)(i)-y[i]);base+=Math.abs(y[i-1]-y[i])}
 const method=loss<=base?'Linear trend':'Last value'
 return {points:Array.from({length:horizon},(_,i)=>loss<=base?fit(n+i):y[n-1]),method,mae:Math.min(loss,base)/(n-start),count:n-start,unit:t[0][0],step}
}
export function evaluate(items:Group[],h:number,field:string){
 const scores=isolation(items.map(g=>g.value))
 const flags=scores.map((score,i)=>({score,i})).filter(x=>x.score>=.62).sort((a,b)=>b.score-a.score)
 const series=forecast(items,h,field)
 const ranked=items.slice().sort((a,b)=>b.value-a.value)
 return {flags,scores,series,ranked}
}

