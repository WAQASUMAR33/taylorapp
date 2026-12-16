import {waist, pieces} from "../../../lib/garments.mjs";
import {paymentCheck} from "./review.mjs";
// Monetary arithmetic is in paisa. Date keys are Pakistan business days.
export const day = t => new Date(+new Date(t)+18000000).toISOString().slice(0,10);
const money = v => Math.round(Number(v??0)*100);
const sum = (list,fn) => list.reduce((total,x)=>total+fn(x),0);
const group = (list,key) => {
  const map = new Map();
  for (const x of list) {
    if (!map.has(x[key])) map.set(x[key],[]);
    map.get(x[key]).push(x);
  }
  return map;
};
export function split(paid,product,clothCost,sewingCost,sewing,productPaid=Math.min(paid,product)) {
  const p = productPaid, s = paid-p;
  // Close a below-cost category at a loss once fully settled.
  const earned = (received,price,cost) => received === price
    ? received-cost : Math.max(0,received-cost);
  return [p,s,earned(p,product,clothCost),earned(s,sewing,sewingCost)];
}

// Allocate category net prices by cumulative weight. Rounding the boundaries
// rather than each share preserves the exact category discount in paisa.
function unitLedger(items,isProduct,net,paid,prior,details){
 const lines=[...items.values()].filter(i=>i.p===isProduct);
 const weight=sum(lines,i=>Math.max(0,i.price));
 let seen=0,used=0,gain=0,material=0;
 for(const i of lines){
   seen+=Math.max(0,i.price);
   const end=weight?Math.round(net*(seen/weight)):0;
   const price=end-used;used=end;
   const amount=Math.max(0,Math.min(paid,price));paid-=amount;
   const qty=Math.max(0,Math.round(i.qty*100)/100);
   // Whole units followed by a fractional remainder. No per-unit array.
   const due=q=>qty?Math.round(price*(q/qty)):0;
   let lo=0,hi=Math.floor(qty);
   while(lo<hi){
     const mid=Math.ceil((lo+hi)/2);
     if(due(mid)<=amount)lo=mid;else hi=mid-1;
   }
   const full=amount===0?0:amount===price?qty:lo;
   const upto=Math.min(qty,full+1);
   const base=Math.round(i.cost*full),supplies=Math.round(i.mat*full);
   const labour=Math.round(i.cost*upto)-base,mat=Math.round(i.mat*upto)-supplies;
   const partial=Math.min(amount-due(full),labour+mat);
   const covered=base+supplies+partial;
   const materialPart=supplies+(labour+mat?Math.round(partial*mat/(labour+mat)):0);
   const profit=amount-covered;
   gain+=profit;material+=materialPart;
   const previous=prior.get(i.id)||[0,0,0];
   const change=[amount,covered,materialPart].map((v,n)=>v-previous[n]);
   if(change.some(Boolean))details.push([isProduct,i.name,...change]);
   prior.set(i.id,[amount,covered,materialPart]);
 }
 return [gain,material];
}

export function build({saved=new Map(),roster=saved,bookings,receipts,allocations,returns,expenses,checks,branches,edits},today) {
  const lines = group(allocations,'receivingId'), credits = group(returns,'bookingId');
  const latestEdit = new Map(edits.map(x=>[x.bookingId,x]));
  const reviewIds=new Set(),manualGroups=new Map();
  const audit=new Map(checks.filter(c=>c.id).map(c=>[c.id,c]));
  const payments=[], deliveries=[], issues=[], owner=[], unmatched=[];
  const live=new Map(bookings.filter(b=>!['CANCELLED','RETURNED'].includes(b.status)||credits.has(b.id)).map(b=>[b.id,b]));
  const branch = id=>branches.find(x=>x.id===id)?.code || ('#'+(id??'?'));
  for (const r of receipts) {
    const amount=money(r.amount);
    if (r.voidedAt || String(r.source).toUpperCase()==='TRANSFER' || amount<=0) continue;
    const parts=lines.get(r.id) || (r.bookingId?[r]:[]);
    const bad=parts.some(x=>money(x.amount)<=0) || sum(parts,x=>money(x.amount))>amount;
    const linked=bad?[]:parts.filter(x=>live.has(x.bookingId));
    const rest=amount-sum(linked,x=>money(x.amount));
    const code=branch(r.branchId),date=day(r.receivingDate),ref=r.receiptNo||'REC-'+r.id;
    const classification=saved.get(r.id),legacy=r.classificationVersion==null&&!r.bookingId;
    const unknown=classification?money(classification.unclassifiedReceivingAmount):legacy?amount:0;
    const mode=paymentCheck(r);
    const reasons=[];
    if(unknown)reasons.push(legacy?'Legacy ledger / پرانا کھاتہ':'Product or stitching / کپڑا یا سلائی');
    if(mode)reasons.push(mode);
    if(rest)reasons.push(bad?'Invalid split / تقسیم چیک کریں':'Missing booking link / بکنگ دیکھیں');
    const info={id:r.id,ref,date,code,amount,unknown,rest,mode:r.paymentMode,
      name:r.customer?.name||'—',measure:r.customer?.measurementNo||'',
      product:classification?money(classification.productAmount):null,
      sewing:classification?money(classification.stitchingAmount):null,
      reason:reasons.join(' · '),canClassify:!!unknown&&[1,2,3].includes(r.classificationVersion)&&[1,2].includes(r.branchId),
      links:linked.map(x=>({id:x.bookingId,no:live.get(x.bookingId).bookingNumber,value:money(x.amount)}))};
    if(reasons.length){owner.push(info);for(const x of linked)reviewIds.add(x.bookingId)}
    if(rest)unmatched.push(info);
    const manual=r.classificationVersion===3&&classification&&!rest&&!unknown;
    if(manual&&linked.length>1)manualGroups.set(r.id,{product:info.product,orders:[]});
    for(const x of linked){
      // Version 1 has individual splits. A manual multi-booking split has no line attribution.
      const piece=money(x.amount);
      const held=unknown===0?0:unknown===amount?piece:
        r.classificationVersion===1?money(x.unclassifiedAmount):
        linked.length===1&&!rest?unknown:piece;
      const recorded=roster.get(r.id);
      const byLine=r.classificationVersion===1&&recorded&&
        sum(parts,a=>money(a.productAmount))===info.product&&sum(parts,a=>money(a.stitchingAmount))===info.sewing;
      const entry=byLine?x:linked.length===1&&!rest?recorded:null;
      const categories=entry&&!held&&entry.productAmount!=null&&entry.stitchingAmount!=null?
        [money(entry.productAmount),money(entry.stitchingAmount)]:null;
      const approvalId=x.pendingPaymentId||Number(/^REC-AP-(\d+)-/.exec(ref)?.[1]);
      // The ledger entry date may have no time. Use submission time for approved
      // payments so cashier delays never turn a checkout into a recovery.
      const logged=+(audit.get(approvalId)?.submittedAt||r.createdAt||r.receivingDate);
      payments.push({logged,approvalId,categories,legacy:r.classificationVersion==null,bookingId:x.bookingId,time:+r.receivingDate,receiptId:r.id,
        manualProduct:manual&&linked.length===1?info.product:null,value:piece,ref,mode:r.paymentMode,held});
    }
  }
  for (const r of returns) if(!r.bookingId) issues.push([branch(r.branchId),r.returnNumber,'Unlinked return / واپسی',day(r.returnDate)]);
  for (const c of checks) {
    const ds=c.payload?.deliveries;
    if (Array.isArray(ds)) for(const d of ds) deliveries.push({...d,itemId:d.deliveredItemId||d.itemId,approvalId:c.id,counter:c.payload.counterReceipts||[],when:day(c.submittedAt),time:+c.submittedAt});
  }
  const byBill=group(payments,'bookingId'), evidence=group(deliveries,'bookingId');
  const orders=[];
  for(const b of bookings) {
    const back=credits.get(b.id)||[], closed=['RETURNED','CANCELLED'].includes(b.status);
    if(closed&&!back.length) continue;
    const code=branch(b.branchId), date=day(b.bookingDate);
    const o={id:b.id,code,date,no:b.bookingNumber,name:b.customer?.name||'—',phone:b.customer?.phone||'',
      measure:b.customer?.measurementNo||'',age:Math.round((Date.parse(today)-Date.parse(date))/86400000),
      state:b.status,transferred:money(b.transferredAmount),events:[],bill:money(b.totalAmount),due:money(b.remainingAmount),suits:0,waistcoats:0,units:0,productIds:[],
      open:false,delivered:false,udhar:null,shop:null,history:false,flags:[]};
    orders.push(o);
    const flag=s=>{if(!o.flags.includes(s))o.flags.push(s)};
    const edit=latestEdit.get(b.id);
    o.edited=!!edit;
    // Confirmed edits can create customer credit. Only allow it if supported by
    // the saved edit, current advance and actual receipts. Never earn on excess.
    let credit=edit && !back.length && money(edit.revisedTotal)===o.bill &&
      money(edit.advanceAmount)===money(b.advanceAmount) && o.due===0
      ? Math.max(0,money(b.advanceAmount)-o.bill):0;
    const paidEvents=byBill.get(b.id)||[];
    const events=paidEvents.concat(back.map(r=>({time:+r.returnDate,value:-money(r.cashRefundAmount),
      ref:r.returnNumber,mode:'Return',ret:r}))).sort((a,b)=>day(a.time).localeCompare(day(b.time))||(a.logged??a.time)-(b.logged??b.time)||(a.receiptId??0)-(b.receiptId??0));
    let product=0,sewing=0,pc=0,sc=0,mc=0,missing=false,invalid=false;
    const active=[], items=new Map();
    if(reviewIds.has(b.id))o.lines=[];
    for(const i of b.items) {
      const qty=Number(i.quantity),left=qty-Number(i.returnedQuantity||0);
      if(qty<=0||left<0) invalid=true;
      const options=i.selectedOptions.map(x=>x.stitchingOption);
      const p=!!i.productId;
      if (p?i.costPrice==null:!options.length||options.some(x=>x?.stitching_cost==null||x?.material_cost==null)) missing=true;
      const cost=p?money(i.costPrice):sum(options,x=>money(x?.stitching_cost));
      const mat=p?0:sum(options,x=>money(x?.material_cost));
      const price=money(i.totalPrice);
      if(o.lines)o.lines.push({
        name:p?(i.product?.name||'Product #'+i.productId):('Stitching · '+(waist(i)?'Waistcoat':'Suit')),
        sku:p?i.product?.sku||'':'',qty,rate:money(i.unitPrice),discount:money(i.discount),
        options:p?[]:i.selectedOptions.map(opt=>[opt.stitchingOption?.name||'Option',money(opt.price)]),
        price,returned:Number(i.returnedQuantity||0)
      });
      items.set(i.id,{id:i.id,name:p?(i.product?.name||'Product #'+i.productId):((waist(i)?'Waistcoat':'Suit')+' · Line '+(items.size+1)),cost,mat,p,price,qty,left});
      if(p){
        if(!closed&&left>0&&!['CANCELLED','RETURNED'].includes(i.itemStatus)){
          o.units+=money(left);o.productIds.push(i.productId);
        }
        product+=price;pc+=Math.round(qty*cost)}
      else{sewing+=price;sc+=Math.round(qty*cost);mc+=Math.round(qty*mat);if(!closed)o[waist(i)?"waistcoats":"suits"]+=pieces(i)}
      if(left>0&&!closed&&['CANCELLED','RETURNED'].includes(i.itemStatus)) invalid=true;
      if(left>0&&!closed&&!['CANCELLED','RETURNED'].includes(i.itemStatus)){
        const out=i.itemStatus==='DELIVERED';
        o.open ||= !out; o.delivered ||= out;
        if(!out&&o.age>30){
          if(p)o.waitProducts=(o.waitProducts||0)+1;
          else o.waitSuits=(o.waitSuits||0)+left;
        }
        active.push({i,out,p});
      }
    }
    const beforeReturns=o.bill+sum(back,r=>money(r.totalAmount));
    const extra=product+sewing-beforeReturns;
    if(o.lines){o.extra=extra;o.returned=beforeReturns-o.bill;}
    if(extra<0||extra>(product>0?product:sewing))invalid=true;
    if(product>0) product-=extra; else sewing-=extra;
    o.productDiscount=sum(b.items,i=>i.productId?money(i.discount):0)+(b.items.some(i=>i.productId)?extra:0);
    o.sewingDiscount=sum(b.items,i=>!i.productId?money(i.discount):0)+(b.items.some(i=>i.productId)?0:extra);
    const previousLines=new Map();
    let rosterConflict=false;
    let paid=0, held=0, prior=[0,0,0,0],lastMat=0;
    for(const e of events){
      let rp=0,rs=0,paidP=0,paidS=0,refund=null;
      if(e.ret){
        if(e.ret.cashRefundAmount==null) invalid=true;
        for(const line of e.ret.items){
          const i=items.get(line.bookingItemId);
          if(!i){invalid=true;continue}
          const q=Number(line.quantity),v=money(line.totalPrice);
          const applied=previousLines.get(i.id)?.[0]||0;
          if(i.p)paidP+=Math.min(v,applied);else paidS+=Math.min(v,applied);
          i.qty-=q;i.price-=v;
          if(i.p){product-=v;pc-=Math.round(q*i.cost);rp+=v}
          else{sewing-=v;sc-=Math.round(q*i.cost);mc-=Math.round(q*i.mat);rs+=v}
        }
        if(rp+rs!==money(e.ret.totalAmount))invalid=true;
      }
      if(e.ret){
        const cash=-e.value;
        const maxRefund=Math.max(0,paid-credit-product-sewing);
        if(cash<0||cash>maxRefund||cash>rp+rs)invalid=true;
        else credit+=maxRefund-cash;
        // Both item values and earlier payment evidence constrain a mixed split.
        // A single amount on a mixed return is never prorated arbitrarily.
        if(e.ret.cashRefundAmount!=null&&!invalid){
          if(!cash)refund=[0,0];
          else if(!held&&!rosterConflict){
            if(!rs)refund=[cash,0];
            else if(!rp)refund=[0,cash];
            else if(cash===rp+rs)refund=[rp,rs];
            else {
              const minP=Math.max(0,cash-paidS),maxP=Math.min(cash,paidP);
              if(minP===maxP)refund=[minP,cash-minP];
            }
          }
        }
      }
      paid+=e.value;
      held+=e.held||0;
      if(e.ret&&held) flag('Return with held payment / واپسی کی جانچ');
      if(paid<0||paid>product+sewing+credit||Math.min(product,sewing,pc,sc,mc)<0)invalid=true;
      const recognized=Math.max(0,Math.min(paid-held,product+sewing));
      const productPaid=Math.min(recognized,Math.max(0,product));
      if(e.manualProduct!=null && e.manualProduct!==productPaid-prior[0])
        flag('Check corrected split / تقسیم چیک کریں');
      const detail=[];
      const [pp]=unitLedger(items,true,product,productPaid,previousLines,detail);
      const [sp,mat]=unitLedger(items,false,sewing,recognized-productPaid,previousLines,detail);
      const next=[productPaid,recognized-productPaid,pp,sp];
      const delta=next.map((n,j)=>n-prior[j]);
      if(!e.ret&&(!e.categories||e.categories[0]!==delta[0]||e.categories[1]!==delta[1]))rosterConflict=true;
      const manualGroup=manualGroups.get(e.receiptId);
      if(manualGroup){manualGroup.product-=delta[0];manualGroup.orders.push(o)}

      o.events.push({...(e.ret?{refund,unknownCash:e.ret.cashRefundAmount==null}:{}),detail,...(o.lines?{roster:e.categories??null,legacy:!!e.legacy}:{}),date:day(e.time),value:e.value,ref:e.ref,receiptId:e.receiptId??null,held:e.held||0,mode:e.mode,delta,material:mat-lastMat,rp,rs});
      prior=next;lastMat=mat;
    }
    if(back.length&&credit>0&&money(b.advanceAmount)!==paid-credit)invalid=true;
    o.paid=paid;o.held=held;o.productCost=pc;o.sewingCost=sc+mc;
    if(items.size===0||[...items.values()].some(i=>Math.abs(i.qty-i.left)>0.00001||i.price<0)||
      product+sewing!==o.bill||o.bill+credit-paid!==o.due||o.due<0||Number(b.transferredAmount))invalid=true;
    if(!closed&&!active.length&&o.bill>0)invalid=true;
    if(invalid)flag('Check balance / حساب چیک کریں');
    if(missing)flag('Missing cost / لاگت نامعلوم');
    o.hasReturn=back.length>0;
    o.credit=invalid?0:credit;
    o.profitOK=!o.flags.length;
    o.product=product;o.sewing=sewing;
    o.pendingP=Math.max(0,product-pc-prior[2]);o.pendingS=Math.max(0,sewing-sc-mc-prior[3]);
    if(!invalid) {
      let delivered=0;
      for(const p of [true,false]){
        const lines=active.filter(x=>x.p===p);
        const total=sum(lines,x=>items.get(x.i.id).price);
        const out=sum(lines,x=>x.out?items.get(x.i.id).price:0);
        delivered+=total?Math.round(out*(p?product:sewing)/total):0;
      }
      o.udhar=Math.max(0,delivered-paid);o.shop=o.due-o.udhar;
      const ds=evidence.get(b.id)||[];
      const handed=active.filter(x=>x.out);
      if(handed.length && !back.length && !credit && (!edit||ds.every(d=>d.time>+edit.createdAt)) &&
         ds.length===handed.length && handed.every(({i})=>ds.some(d=>Number(d.itemId)===i.id&&Number(d.quantity)===Number(i.quantity)))){
        // Replay payments and verified handovers without changing the receipt
        // stream used by collections and profit. Counter payments come first.
        o.history=true;o.issues=[];
        const steps=events.map((e,i)=>{
          const match=ds.find(d=>(d.approvalId && d.approvalId===e.approvalId)||d.counter.includes(e.receiptId));
          return {time:match?.time??e.logged,i};
        });
        for(const [time,batch] of group(ds,'time'))steps.push({time,batch});
        steps.sort((a,b)=>a.time-b.time||Number(!!a.batch)-Number(!!b.batch));
        const outIds=new Set();
        let covered=0,deliveredValue=0;
        for(const step of steps){
          const debt=Math.max(0,deliveredValue-covered);
          if(!step.batch){
            const payment=o.events[step.i];
            payment.recovery=Math.min(debt,payment.value);
            covered+=payment.value;
            continue;
          }
          for(const d of step.batch)outIds.add(Number(d.itemId));
          deliveredValue=0;
          for(const p of [true,false]){
            const lines=active.filter(x=>x.p===p);
            const all=sum(lines,x=>items.get(x.i.id).price);
            const out=sum(lines.filter(x=>outIds.has(x.i.id)),x=>items.get(x.i.id).price);
            if(all)deliveredValue+=Math.round(out*(p?product:sewing)/all);
          }
          const increase=Math.max(0,deliveredValue-covered)-debt;
          if(increase>0)o.issues.push({handover:day(step.time),newDebt:increase});
        }
        o.handover=day(Math.max(...ds.map(d=>d.time)));
        o.newDebt=sum(o.issues,x=>x.newDebt);
      }
    }
    if(o.open&&['COMPLETED','DELIVERED'].includes(b.status)){
      o.open=false;o.udhar=null;o.shop=null;flag('Delivery conflict / ڈیلیوری چیک کریں');
    }
  }
  // The roster stores only a receipt-level manual split for multi-booking receipts.
  for(const g of manualGroups.values())if(g.product!==0)for(const o of g.orders){
    o.flags.push('Check multi-booking split / بکنگ کی تقسیم چیک کریں');
    o.profitOK=false;
  }
  return {today,orders,issues,owner,unmatched,codes:branches.map(b=>branch(b.id)),expenses:expenses.map(e=>({
    code:branch(e.branchId),date:day(e.date),value:money(e.amount),title:e.title}))};
}

// Load the same complete receipt history for both reports before filtering.
export async function loadProfitReport(prisma,rosterMap,calculateReceivingSummary){
  const [bookings,receipts,allocations,returns,expenses,checks,branches,edits,items,choices,rates]=await prisma.$transaction([
    prisma.booking.findMany({where:{isConfirmed:true},orderBy:{bookingDate:"desc"},select:{
      id:true,bookingNumber:true,bookingDate:true,branchId:true,status:true,totalAmount:true,
      advanceAmount:true,transferredAmount:true,remainingAmount:true,customer:{select:{name:true,phone:true,measurementNo:true}}
    }}),
    prisma.receiving.findMany({where:{voidedAt:null,voidRecord:null,customer:{name:{not:"Cash Account"}}},select:{
      id:true,branchId:true,bookingId:true,source:true,customerId:true,bankId:true,
      customer:{select:{name:true,measurementNo:true}},
      classificationVersion:true,productReceivingAmount:true,stitchingReceivingAmount:true,unclassifiedReceivingAmount:true,
      ledgerEntries:{where:{type:"DEBIT",receiving:{is:{paymentMode:"BOTH"}}},select:{amount:true,customerId:true,customer:{select:{code:true,name:true}}}},
      receiptNo:true,createdAt:true,receivingDate:true,amount:true,paymentMode:true}}),
    prisma.ledgerpaymentallocation.findMany({select:{receivingId:true,pendingPaymentId:true,bookingId:true,amount:true,productAmount:true,stitchingAmount:true,unclassifiedAmount:true}}),
    prisma.sale_return.findMany({select:{bookingId:true,returnNumber:true,branchId:true,returnDate:true,
      cashRefundAmount:true,totalAmount:true,items:{select:{bookingItemId:true,quantity:true,totalPrice:true}}}}),
    prisma.expense.findMany({select:{title:true,date:true,amount:true,branchId:true}}),
    prisma.pendingpayment.findMany({where:{status:"APPROVED",source:{in:["CHECKOUT","BOOKING_PAY","DELIVERY","LEDGER"]}},
      select:{id:true,source:true,submittedAt:true,payload:true}}),
    prisma.branch.findMany({select:{id:true,code:true},orderBy:{id:"asc"}}),
    prisma.bookingedithistory.findMany({select:{bookingId:true,createdAt:true,revisedTotal:true,advanceAmount:true},orderBy:[{createdAt:"asc"},{id:"asc"}]}),
    prisma.booking_item.findMany({where:{booking:{isConfirmed:true}},orderBy:{id:"asc"},select:{
      bookingId:true,id:true,itemStatus:true,productId:true,unitPrice:true,stitchingType:true,
      product:{select:{name:true,sku:true}},totalPrice:true,discount:true,costPrice:true,
      quantity:true,returnedQuantity:true}}),
    prisma.booking_item_stitching_option.findMany({where:{bookingItem:{booking:{isConfirmed:true}}},
      orderBy:{id:"asc"},select:{bookingItemId:true,stitchingOptionId:true,price:true}}),
    prisma.stitching_option.findMany({select:{id:true,name:true,stitching_cost:true,material_cost:true}})
  ],{isolationLevel:"RepeatableRead"});
  const rateIndex=new Map(rates.map(rate=>[rate.id,rate]));
  const billIndex=new Map(), itemIndex=new Map();
  for(const bill of bookings){bill.items=[];billIndex.set(bill.id,bill)}
  for(const line of items){
    line.selectedOptions=[];
    itemIndex.set(line.id,line);
    billIndex.get(line.bookingId).items.push(line);
  }
  for(const choice of choices){
    itemIndex.get(choice.bookingItemId).selectedOptions.push({
      price:choice.price, stitchingOption:rateIndex.get(choice.stitchingOptionId)??null
    });
  }
  const roster=await rosterMap(calculateReceivingSummary,bookings,receipts,allocations);
  const saved=new Map(receipts.filter(r=>[1,2,3].includes(r.classificationVersion)&&roster.has(r.id)).map(r=>[r.id,roster.get(r.id)]));
  const data=build({roster,saved,bookings,receipts,allocations,returns,expenses,checks,branches,edits},day(new Date()));
  return {data,branches};
}
