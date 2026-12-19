// Decompose a product Q*R as (Q1-Q0)*R0 + Q1*(R1-R0).
// Both terms are accounting identities; no causal inference is implied.
export function bridge(k:number,now:number[],past:number[]){
 if(k<0)return null
 const [q,v]=[k===0?1:0,k===0?0:k===1||k===2||k===5?2:1]
 const delta=(i:number)=>now[i]-past[i]
 let parts:{label:string,amount:number}[]
 if(k===2||k===5){
  parts=k===2?[{label:'Budget',amount:delta(1)},{label:'Spend',amount:-delta(0)}]:
  [{label:'Income',amount:delta(0)},{label:'Expenses',amount:-delta(1)},{label:'Tax',amount:delta(2)-delta(0)+delta(1)}]
 }else{
  if(!past[q]||!now[q])return null
  const impact=delta(q)*past[v]/past[q]
  parts=[{label:['Order volume','Visitor volume','','Units sold','Lead volume'][k],amount:impact},
         {label:['Avg. order','Signup rate','','Return rate','Conversion rate'][k],amount:delta(v)-impact}]
 }
 return {name:['Revenue','Signups','Budget balance','Returns','Conversions','Net profit'][k],parts,total:delta(v),product:k!==2&&k!==5}
}
