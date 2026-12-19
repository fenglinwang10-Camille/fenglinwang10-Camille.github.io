export type Plan={d:number,m:number,chart:'line'|'bar',agg:'sum'|'mean'|'count',seconds?:number,window?:number,segment?:number}
export type Data={cols:string[],rows:string[][],name:string}
export const templates=[
 ['Orbit','Commerce','Revenue','Orders','#0d1226','#6f9bff','#26345e','Channel','Web,Shopee,Lazada,Store'],
 ['Tide','Marketing','Visitors','Clicks','#0a1a22','#5fd1c1','#1d3d44','Source','Organic,Ads,Email,Direct'],
 ['Ember','Finance','Spend','Invoices','#1a100d','#ff6a3d','#4a2418','Team','Design,Sales,Ops,Product'],
 ['Meadow','Commerce','Units','Returns','#0b1712','#3fcf8e','#1b3a2b','Category','Home,Outdoor,Studio,Office'],
 ['Quartz','Marketing','Leads','Conversions','#141030','#f2a65a','#352b5e','Region','APAC,EMEA,US,LatAm'],
 ['Dune','Finance','Income','Expenses','#17130b','#e0a04a','#3e3018','Market','North,South,East,West']
]
export function sample(id:number):Data{
 const [,cat,metric,other,,,,group,list]=templates[id]
 const rows:string[][]=[]
 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').forEach((mo,i)=>{
 const weights=list.split(',').map((_,j)=>Math.round((52+Math.sin(i*1.86+id*2)*16+i*4+Math.cos(i*3.6+id)*7)*(4-j)*(1+id*.4))*(id===0?23:9))
 const adjusted=weights.map((v,j)=>v*(1+.44*Math.sin(i*.9+j*2.3+id*1.4)))
 const total=weights.reduce((a,b)=>a+b),scale=total/adjusted.reduce((a,b)=>a+b)
 const parts=adjusted.map(v=>Math.round(v*scale))
 parts[0]+=total-parts.reduce((a,b)=>a+b)
 list.split(',').forEach((ch,j)=>{
 const x=parts[j]
 const v=.5+.5*Math.sin(i*1.4+j*1.7+id)
 const y=Math.round([x/(21+9*v+j*3),x*(.18+.14*v),x/(45+25*v),x*(.025+.08*v),x*(.045+.09*v),x*(.57+.33*v)][id])
 const z=Math.round([x*(.48+.15*v+.025*j),y*(.24+.18*v),x*(.85+.36*v),y*(.16+.4*v),y*(18+12*v),Math.max(0,x-y)*.17][id])
 rows.push([mo,ch,String(x),String(y),String(z)])
 })})
 return {cols:['Month',group,metric,other,['Cost','Signups','Budget','Damaged','Ad spend','Tax'][id]],rows,name:cat+' · Sample data'}
}
export function number(s:string){
 const v=(s||'').trim()
 if(!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v))return NaN
 return Number(v.replaceAll(',',''))
}
export function aggregate(data:Data,p:Plan){
 const groups=new Map<string,{label:string,total:number,indices:number[]}>()
 let total=0,n=0
 data.rows.forEach((r,i)=>{
 const v=p.agg==='count'?1:number(r[p.m])
 if(!Number.isFinite(v))return
 const label=r[p.d]?.trim()||'(blank)'
 const g=groups.get(label)||{label,total:0,indices:[] as number[]}
 g.total+=v;g.indices.push(i);groups.set(label,g);total+=v;n++
 })
 const calc=(x:number,count:number)=>p.agg==='mean'?x/count:x
 return {n,value:calc(total,n),items:Array.from(groups.values(),g=>({...g,value:calc(g.total,g.indices.length)}))}
}
export function initial(data:Data,id:number):Plan{
 const nums=data.cols.map((_,i)=>data.rows.some(r=>Number.isFinite(number(r[i]))))
 let m=data.cols.findIndex((c,i)=>nums[i]&&/销售额|收入|revenue|amount|sales|金额/i.test(c))
 if(m<0)m=nums.indexOf(true)
 let d=data.cols.findIndex((_,i)=>!nums[i])
 if(d<0)d=0
 return {d,m:Math.max(m,0),chart:id%2?'bar':'line',agg:m<0?'count':'sum'}
}
function csv(text:string){
 let out:string[][]=[],row:string[]=[],v='',quoted=false
 for(let i=0;i<text.length;i++){
 const c=text[i]
 if(c==='"'){if(quoted&&text[i+1]==='"'){i++;v+='"'}else quoted=!quoted}
 else if(!quoted&&',\r\n'.includes(c)){row.push(v);v='';if(c!==','){out.push(row);row=[];if(c==='\r'&&text[i+1]==='\n')i++}}
 else v+=c
 }
 if(quoted)throw Error('CSV contains an unclosed quote.')
 return [...out,[...row,v]]
}
export async function parse(file:File):Promise<Data>{
 if(file.size>5242880)throw Error('Choose a file under 5 MB.')
 let raw:string[][]=[]
 if(/\.csv$/i.test(file.name))raw=csv(await file.text())
 else if(/\.xlsx$/i.test(file.name)){
 const Excel=(window as any).ExcelJS,book=new Excel.Workbook()
 await book.xlsx.load(await file.arrayBuffer())
 book.worksheets[0]?.eachRow((r:any)=>{
 const row:string[]=[]
 r.eachCell((cell:any,i:number)=>{
 const v=cell.type===Excel.ValueType.Formula?cell.result:cell.value
 row[i-1]=v instanceof Date?v.toISOString().slice(0,10):typeof v==='object'?cell.text:String(v??'')
 })
 raw.push(row)
 })
 }else throw Error('Please choose an XLSX or CSV file.')
 return table(raw,file.name)
}
export function table(raw:string[][],name:string):Data{
 raw=raw.filter(r=>r.some(s=>s?.trim()))
 const cols=Array.from(raw.shift()||[],(s,i)=>s?.trim()||'Column '+(i+1))
 if(!raw.length||raw.length>50000||cols.length>150)throw Error('Include headers and 1–50,000 rows, up to 150 columns.')
 if(new Set(cols).size!==cols.length||raw.some(r=>r.length>cols.length))throw Error('Check for duplicate or missing headers.')
 return {name,cols,rows:raw}
}
export const fromCSV=(text:string,name:string)=>table(csv(text.replace(/^\uFEFF/,'').trimEnd()),name)


