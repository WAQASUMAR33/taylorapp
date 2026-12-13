// Feed the roster's own calculator the same repeatable-read snapshot as the bill.
// Only bookingAllocationMap is used. No date or branch filter on earlier receipts.
export async function rosterMap(calculate,bookings,receipts,allocations){
 const grouped=new Map();
 for(const r of receipts)if(r.bookingId && r.classificationVersion==null && !r.voidedAt){
   if(!grouped.has(r.bookingId))grouped.set(r.bookingId,[]);
   grouped.get(r.bookingId).push(r);
 }
 const {bookingAllocationMap}=await calculate({
   receiving:{findMany:async()=>receipts.filter(r=>!r.voidedAt)},
   booking:{findMany:async()=>bookings.filter(b=>grouped.has(b.id)).map(b=>({
     id:b.id,items:b.items.filter(i=>i.productId!=null),
     receivings:grouped.get(b.id).sort((a,b)=>a.receivingDate-b.receivingDate||a.id-b.id)
   }))},
   ledgerpaymentallocation:{findMany:async({where})=>{
     const ids=new Set(where.receivingId.in);return allocations.filter(a=>ids.has(a.receivingId));
   }},
   sale_return:{findMany:async()=>[]}
 },{});
 return bookingAllocationMap;
}

export function paymentGuide(b,r){
 const before=[0,0],after=[0,0];
 let seen=false,calculated=false;
 if(!b||b.hasReturn||b.credit||b.transferred||b.flags.some(f=>!f.startsWith('Missing cost')&&!f.startsWith('Delivery conflict')&&!f.startsWith('Check corrected split')))return {};
 for(const e of b.events){
   if(e.receiptId===r.id){
     if(seen)return {};
     seen=true;continue;
   }
   if(!e.roster||e.roster[0]+e.roster[1]!==e.value||e.roster.some(v=>!Number.isSafeInteger(v)||v<0))
     return {check:e.receiptId,date:e.date};
   const target=seen?after:before;
   target[0]+=e.roster[0];target[1]+=e.roster[1];
   calculated ||= e.legacy;
 }
 if(!seen)return {};
 const left=[b.product-before[0],b.sewing-before[1]];
 if(Math.min(...left)<0)return {};
 const guide={before,after,left,calculated};
 if(r.links.length!==1||r.rest||r.product+r.sewing+r.unknown!==r.amount||r.amount!==r.links[0].value)return guide;
 const p=left[0]-after[0]-r.product,s=left[1]-after[1]-r.sewing;
 if(Math.min(p,s)<0||p+s<r.unknown||p+s-r.unknown!==b.due)return guide;
 const fabric=Math.min(r.unknown,p);
 guide.suggest=[fabric,r.unknown-fabric];
 return guide;
}
