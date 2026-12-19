import {bridge} from './bridge'
import {Data,Plan,templates,number} from './data'
import {indexOfTime} from './analysis'

export const titles=['Sales performance','Acquisition funnel','Budget control','Return analysis','Lead conversion','Profit & loss']
export const extra=['Cost','Signups','Budget','Damaged','Ad spend','Tax']
export const display=(x:number)=>Number.isFinite(x)?x.toLocaleString('en-US',{maximumFractionDigits:2}):'—'
export const signed=(x:number)=>(x>0?'+':'')+display(x)
export const change=(x:number,y:number)=>y>0?(x-y)/y*100:NaN
export const pct=(x:number)=>Number.isFinite(x)?signed(+x.toFixed(1))+'%':'—'
type Stat={name:string,value:number,unit:string,formula:string}
function measures(d:Data,ids:number[],kind:number,p:Plan):Stat[]{
 const stat=(name:string,value:number,unit='',formula=name)=>({name,value,unit,formula})
 if(kind<0){
 const v=ids.map(i=>number(d.rows[i][p.m])).filter(Number.isFinite).sort((a,b)=>a-b)
 const n=v.length,sum=v.reduce((a,b)=>a+b,0)
 const med=(v[Math.floor((n-1)/2)]+v[Math.floor(n/2)])/2
 if(p.agg==='count'||!n)return [stat('Records',ids.length),stat('Unique groups',new Set(ids.map(i=>d.rows[i][p.d])).size),stat('Filled cells',ids.filter(i=>d.rows[i][p.m]?.trim()).length),stat('Numeric rows',n)]
 return [stat(p.agg==='sum'?d.cols[p.m]:'Mean',p.agg==='sum'?sum:sum/n),stat('Median',med),stat('Std. deviation',Math.sqrt(v.reduce((s,x)=>s+(x-sum/n)**2,0)/n),'','Population standard deviation'),stat('Numeric rows',n)]
 }
 const [x,y,z]=[2,3,4].map(j=>ids.reduce((s,i)=>s+number(d.rows[i][j]),0))
 const ratio=(a:number,b:number)=>b>0?a/b:NaN
 const rate=(a:number,b:number)=>ratio(a,b)*100
 const base=stat(d.cols[2],x),second=stat(d.cols[3],y)
 return [
 [base,second,stat('Avg. order',ratio(x,y),'','Revenue / Orders'),stat('Gross margin',rate(x-z,x),'%','(Revenue − Cost) / Revenue')],
 [base,second,stat('Signups',z),stat('Signup rate',rate(z,x),'%','Signups / Visitors')],
 [base,stat('Budget',z),stat('Remaining',z-x,'','Budget − Spend'),stat('Utilization',rate(x,z),'%','Spend / Budget')],
 [base,second,stat('Return rate',rate(y,x),'%','Returns / Units'),stat('Damage share',rate(z,y),'%','Damaged / Returns')],
 [base,second,stat('Conversion',rate(y,x),'%','Conversions / Leads'),stat('Cost per win',ratio(z,y),'','Ad spend / Conversions')],
 [base,second,stat('Net profit',x-y-z,'','Income − Expenses − Tax'),stat('Net margin',rate(x-y-z,x),'%','Net profit / Income')]
 ][kind]
}
export function insights(data:Data,p:Plan){
 const c=data.cols,r=data.rows,all=r.map((_,i)=>i)
 const kind=templates.findIndex((t,i)=>c[0]==='Month'&&c[1]===t[7]&&c[2]===t[2]&&c[3]===t[3]&&c[4]===extra[i]&&p.m===2&&p.agg==='sum'&&r.every(row=>[2,3,4].every(j=>Number.isFinite(number(row[j])))))
 const time=c.findIndex((v,i)=>/^(month|year|date|day|月份|日期|年月|时间|年)$/i.test(v)&&i!==p.m)
 const keys=new Map<string,number[]>()
 if(time>=0)r.forEach((row,i)=>{const k=row[time]?.trim()||'';if(!keys.has(k))keys.set(k,[]);keys.get(k)!.push(i)})
 const periods=[...keys.keys()].map(k=>({k,t:indexOfTime(k),ids:keys.get(k)!})).sort((a,b)=>a.t[1]-b.t[1])
 const step=periods.length>1?periods[1].t[1]-periods[0].t[1]:0
 const chronological=step>0&&periods.every((v,i)=>v.t[0]===periods[0].t[0]&&v.t[1]===periods[0].t[1]+i*step)
 const window=chronological?Math.min(p.window||1,Math.floor(periods.length/2)):0
 const recent=window?periods.slice(-window):[],before=window?periods.slice(-2*window,-window):[]
 const now=window?recent.flatMap(v=>v.ids):all,prev=before.flatMap(v=>v.ids)
 const range=(a:typeof periods)=>a.length>1?a[0].k+' – '+a[a.length-1].k:a[0]?.k||'All rows'
 const current=measures(data,now,kind,p),prior=measures(data,prev,kind,p)
 const choices=c.map((name,i)=>({name,i})).filter(({i})=>i!==time&&i!==p.m&&r.slice(0,120).some(v=>v[i]?.trim()&&!Number.isFinite(number(v[i]))))
 const seg=choices.find(x=>x.i===p.segment)?.i??choices.find(x=>x.i===p.d)?.i??choices[0]?.i??-1
 const valid=(i:number)=>p.agg==='count'||Number.isFinite(number(r[i][p.m]))
 const value=(ids:number[])=>{
 const v=ids.filter(valid)
 if(!v.length)return NaN
 const total=v.reduce((s,i)=>s+(p.agg==='count'?1:number(r[i][p.m])),0)
 return p.agg==='mean'?total/v.length:total
 }
 function split(ids:number[]){
 const out=new Map<string,number[]>()
 ids.forEach(i=>{const key=seg<0?'All':r[i][seg]?.trim()||'(blank)';if(!out.has(key))out.set(key,[]);out.get(key)!.push(i)})
 return out
 }
 const A=split(now),B=split(prev)
 const drivers=[...new Set([...A.keys(),...B.keys()])].map(name=>{
 const left=A.get(name)||[],right=B.get(name)||[]
 const a=value(left),b=value(right)
 return {name,a,b,delta:a-b,ids:left,previous:right}
 }).sort((x,y)=>(Math.abs(y.delta)||0)-(Math.abs(x.delta)||0)||(y.a||0)-(x.a||0))
 const cells=(chronological?periods.slice(-12):[]).map(v=>({label:v.k,values:split(v.ids),ids:v.ids}))
 const segments=drivers.slice(0,6).map(d=>({name:d.name,points:cells.map(v=>{const ids=v.values.get(d.name)||[];return {ids,y:value(ids),x:v.label}})}))
 const series=cells.map(v=>({label:v.label,stats:measures(data,v.ids,kind,p),ids:v.ids}))
 const validRows=all.filter(valid)
 const invalid=all.filter(i=>!valid(i))
 const a=value(now),b=value(prev),delta=a-b,driver=drivers.find(v=>Number.isFinite(v.delta))
 const field=p.agg==='count'?'Row count':(p.agg==='mean'?'Mean ':'')+c[p.m]
 const overview=window&&Number.isFinite(delta)?field+' '+(delta>0?'rose by ':delta<0?'fell by ':'was unchanged at ')+display(delta===0?a:Math.abs(delta))+(b>0&&delta!==0?' ('+pct(change(a,b))+')':'')+' in '+range(recent)+' vs '+range(before)+'.':field+' · '+display(a)+' across '+now.filter(valid).length+' valid rows.'
 const detail=seg>=0&&driver?'Largest '+(p.agg==='mean'?'mean shift':'group shift')+' · '+driver.name+' ('+signed(driver.delta)+').':seg>=0&&drivers.length?'Highest group · '+drivers[0].name+' ('+display(drivers[0].a)+').':''
 const splitChange=window?bridge(kind,current.map(v=>v.value),prior.map(v=>v.value)):null
 const note=kind>=0&&window?current.slice(2).map((s,i)=>s.name+' '+display(prior[i+2].value)+s.unit+' → '+display(s.value)+s.unit).join(' · '):''
 return {splitChange,kind,all,current,prior,drivers,window,now,prev,range:range(recent),before:range(before),segments,series,seg,choices,overview,detail,note,invalid,validRows,field,count:chronological?periods.length:0}
}
export type Report=ReturnType<typeof insights>

