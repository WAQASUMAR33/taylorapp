export const total=(rows,f)=>rows.reduce((n,r)=>n+f(r),0);
export const shift=(date,n)=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10);
export function summarize(data,branch,from,to){
  const inside=x=>x>=from&&x<=to;
  const match=x=>!branch||x.code===branch;
  const orders=data.orders.filter(match);
  const owner=data.owner.filter(match);
  const unmatched=data.unmatched.filter(r=>match(r)&&inside(r.date));
  const bills=orders.filter(b=>inside(b.date));
  const events=orders.flatMap(b=>b.events.filter(e=>inside(e.date)).map(e=>({...e,b})));
  const valid=events.filter(e=>e.b.profitOK);
  const expenses=data.expenses.filter(x=>match(x)&&inside(x.date));
  const expense=total(expenses,x=>x.value);
  const [p,s,pp,sp]=[0,1,2,3].map(j=>total(valid,x=>x.delta[j]));
  const material=total(valid,x=>x.material);
  const active=orders.filter(b=>b.open).sort((a,b)=>b.age-a.age);
  const old=active.filter(b=>b.age>30);
  const issued=orders.flatMap(b=>(b.issues||[]).filter(x=>inside(x.handover)).map(x=>({...b,...x})));
  const recovered=events.filter(x=>x.recovery>0);
  const gaps=orders.filter(b=>b.delivered&&!b.history);
  const review=orders.filter(b=>b.flags.length);
  const issues=data.issues.filter(x=>!branch||branch===x[0]);
  return {owner,unmatched,orders,bills,events,valid,expenses,expense,p,s,pp,sp,material,active,old,issued,recovered,gaps,review,issues,
    clothSales:total(bills,b=>b.product),tailorSales:total(bills,b=>b.sewing),
    units:total(bills,b=>b.units),styles:new Set(bills.flatMap(b=>b.productIds)).size,
    discounts:total(bills,b=>b.productDiscount+b.sewingDiscount),
    sales:total(bills,b=>b.bill),received:total(events,e=>e.value)+total(unmatched,r=>r.rest),profit:pp+sp-expense,
    udhar:total(orders,b=>b.udhar??0),shop:total(orders,b=>b.shop??0),
    newDebt:total(issued,b=>b.newDebt),recovery:total(recovered,e=>e.recovery),
    incomplete:review.length+issues.length>0,partial:review.length+issues.length>0||unmatched.length>0||orders.some(b=>b.held)};
}
