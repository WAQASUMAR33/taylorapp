import {selectOld,oldList,printOld} from "./oldOrders.mjs";
import {paymentGuide} from "./guide.mjs";
import {correctionBody,saveCorrection} from "./correction.mjs";
import {summarize,shift,total} from './totals.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';');
const quantityFmt=n=>n==null?'—':(n/100).toLocaleString('en-US',{maximumFractionDigits:2});
const rupees=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const fmt=n=>n==null?'—':rupees.format(Math.abs(n)<50?0:n/100);
const rs=n=>n==null?'—':'Rs. '+fmt(n);
const u=s=>'<span lang="ur" dir="rtl">'+s+'</span>';
const pair=(en,ur)=>en+' '+u(ur);
const labels={
 refunds:pair("Return details","واپسی کی تفصیل"),
 owner:pair('Review Receipts','رسیدیں چیک کریں'),
 clothSales:'Product sales',tailorSales:'Stitching sales',units:'Quantity sold',discounts:'Total discount',
 sales:'Sales',received:pair('Received','وصولی'),profit:pair('Net profit','خالص منافع'),
 expense:pair('Expenses','اخراجات'),udhar:pair('Udhar','بقایا ادھار'),shop:pair('At shop','دکان پر باقی'),
 newDebt:pair('New Udhar','نیا ادھار'),recovery:pair('Recovered','ادھار وصول'),
 active:pair('Active Orders','جاری آرڈر'),old:pair('Old orders','پرانے آرڈر'),review:pair('Check bookings','بکنگ چیک کریں'),history:pair('Delivery dates missing','تاریخ نامعلوم'),
 orders:'Bookings',pending:'Pending orders',done:'Delivered',
 p:'Product',s:'Stitching'
};
const table=(cols,rows)=>'<div class="scroll"><table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+
 '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+
 '</tbody></table></div>';
export function mount(root,data,refresh,filters={},simulate){
 const today=data.today,first=today.slice(0,8)+'01',last=shift(first,-1);
 const presets=[
  ['Today',today,today],['Yesterday',shift(today,-1),shift(today,-1)],
  ['This month',first,today],['Last month',last.slice(0,8)+'01',last]];
 let from=filters.from??first,to=filters.to??today,branch=filters.branch??'',chart=filters.chart??0,stats,rows=[],cols=[],limit=100;
 const notes=b=>[...b.flags,b.held?'Payment awaiting classification '+rs(b.held):'',b.edited?'Edited / ترمیم شدہ':'',b.credit?'Credit / جمع '+rs(b.credit):''].filter(Boolean).join(', ');
 const button=(id,content,cls='')=>'<button type="button" class="'+cls+'" data-go="'+id+'">'+content+'</button>';
 const compare=(a,b)=>!b?'':(a===b?'0%':(a>b?'↑ ':'↓ ')+Math.abs((a-b)*100/b).toFixed(1)+'%');
 const parts=(name,v)=>'<div class="part"><span>'+name+'</span><b>'+fmt(v)+'</b></div>';
 const profitTitle=()=>branch?esc(branch)+' · '+labels.profit:pair('Combined net profit','کل خالص منافع');
 const net=a=>a.events.length&&!a.valid.length?null:a.profit;
 const breakdown=a=>fmt(net(a))+(a.partial?' *':'');
 let filterCodes=[],byBranch=[],investigating=false;
 function draw(){
  stats=summarize(data,branch,from,to);
  const z=stats, days=(Date.parse(to)-Date.parse(from))/86400000+1;
  const prev=summarize(data,branch,shift(from,-days),shift(from,-1));
  const card=k=>{
    const limited=['newDebt','recovery'].includes(k)&&z.gaps.length;
    const unknown=(limited&&!z.orders.some(b=>b.history))||(k==='profit'&&z.events.length&&!z.valid.length);
    const note=k==='profit'&&z.partial?'Partial · نامکمل':limited?'Verified only · '+u('صرف تصدیق شدہ'):['shop','udhar'].includes(k)?today:
     (prev[k]?compare(z[k],prev[k])+' vs prior '+days+'d':'Prior '+days+'d · Rs. 0');
    return button(k,'<span>'+(k==='profit'?profitTitle():labels[k])+'</span><strong>'+(unknown?'—':rs(z[k]))+'</strong><small>'+note+'</small>',k);
  };
  const signed=v=>v==null?'—':(v<=-50?'− ':'')+rs(Math.abs(v));
  const row=(label,v,tone='')=>'<div class="amountLine '+tone+'"><span>'+label+'</span><b>'+signed(v)+'</b></div>';
  const returns=z.events.filter(e=>!e.receiptId);
  const pending=returns.filter(e=>!e.refund||!e.b.profitOK);
  const dept=k=>{
    const p=k==='p',earned=p?z.pp:z.sp,received=p?z.p:z.s,j=p?0:1;
    const title=p?'Product':'Stitching';
    const payments=total(z.valid.filter(e=>e.receiptId),e=>e.delta[j]);
    const refunds=total(z.valid,e=>e.refund?.[j]||0);
    const adjusted=received-payments+refunds;
    const profit=net(z)==null?null:earned-(p?z.expense:0);
    const margin=received>0&&profit!=null?100*profit/received:null;
    const icon=p?'M3 7h18l-1 14H4z M8 10V6a4 4 0 0 1 8 0v4':'M5 9a3 3 0 1 0 0-6 3 3 0 1 0 0 6 M5 21a3 3 0 1 0 0-6 3 3 0 1 0 0 6 M7 8l13 12M7 16L20 4';
    return '<section class="ledgerCard '+(p?'amber':'cyan')+'"><h3><svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="'+icon+'"/></svg>'+title+' Profit '+u(p?'کپڑے کا منافع':'سلائی کا منافع')+'</h3>'+
      row(pair('Payments received','وصول شدہ رقم'),payments)+
      row(pair('Cash refunded','واپس کی گئی رقم'),-refunds,'deduct')+
      (adjusted?row(pair('Other return effects','حساب میں تبدیلی'),adjusted,'costLine'):'')+
      row(pair('Net receipts','خالص وصولی'),received,'subtotal')+
      (p?row(pair('Product cost','کپڑے کی لاگت'),earned-received,'costLine')+row(pair('Expenses','اخراجات'),-z.expense,'deduct'):
      row(pair('Material cost','سامان کی لاگت'),-z.material,'costLine')+row(pair('Labour cost','مزدوری'),earned+z.material-received,'deduct'))+
      button(k,labels.profit+'<b>'+signed(profit)+' ›</b>','net'+(profit<0?' lossText':''))+
      '<div class="meter">'+pair('Profit margin on net receipts','منافع کی شرح')+' <b>'+(margin==null?'—':margin.toFixed(1)+'%')+'</b><div><i style="width:'+Math.max(0,Math.min(100,margin||0))+'%"></i></div></div></section>';
  };
  const branchName=c=>c==='GR'?'Dinga · GR':c==='GC'?'Kharian · GC':esc(c);
  const shopProfit=()=>'<section class="overall"><h3>'+(branch?branchName(branch)+' · Net Profit':'Overall Shop Profit')+' '+u('کل خالص منافع')+'</h3><div class="equation">'+
    button('s','Stitching profit<b>'+signed(net(z)==null?null:z.sp)+'</b>')+'<span>+</span>'+
    button('p','Product profit after expenses<b>'+signed(net(z)==null?null:z.pp-z.expense)+'</b>')+'<span>=</span>'+
    button('profit','Net profit<b>'+signed(net(z))+' ›</b>','totalLink')+'</div></section>';
  const returnCard=()=>button('refunds','<span>'+pair('Sale Returns','فروخت کی واپسی')+'</span><strong>'+rs(total(returns,e=>e.rp+e.rs))+'</strong>'+
    '<small>Cash refunded · '+rs(total(returns,e=>-e.value))+'</small><small>'+(pending.length?pending.length+' to review · ':'')+'Return details ›</small>','saleReturns');
  const codes=[...new Set([...data.codes,...data.owner.map(r=>r.code),...data.orders.map(b=>b.code),...data.expenses.map(e=>e.code)])];
  filterCodes=codes;
  const all=branch?summarize(data,'',from,to):z;
  const comparisons=codes.map(c=>[c,c===branch?z:summarize(data,c,from,to)]);
  byBranch=branch?[]:comparisons;
  const headers=['Branch','Orders','Suits','Net receipts','Product profit','Stitching profit','Expenses','Net profit','Filter'];
  const comparison='<section class="branchCompare"><h3>Branch profit '+u('برانچ کے حساب سے منافع')+'</h3>'+
    '<p>All branches · '+from+' – '+to+' · Rs. · Product and stitching profits are shown before branch expenses.</p>'+
    '<div class="brLine brHead">'+headers.map(h=>'<span>'+h+'</span>').join('')+'</div>'+
    [...comparisons,['',all]].map(([c,a],i)=>{
      const active=c===branch,ok=net(a)!=null;
      const fields=[c?branchName(c):'All branches',a.bills.length,total(a.bills,b=>b.suits),fmt(a.received),fmt(ok?a.pp:null),fmt(ok?a.sp:null),fmt(a.expense),breakdown(a),
        active?'<strong>Selected ✓</strong>':button('focusBranch'+i,c?'Filter branch':'Show all')];
      return '<div class="brLine'+(!c?' brSum':'')+(active?' brActive':'')+'">'+fields.map((v,j)=>'<span data-label="'+headers[j]+'">'+v+'</span>').join('')+'</div>';
    }).join('')+(all.partial||comparisons.some(([,v])=>v.partial)?'<small>* Partial profit · Some payments need review.</small>':'')+'</section>';
  root.innerHTML='<header><div><small>GRACE TAILORS &nbsp; / &nbsp; '+(data.demo?'DEMO · فرضی اعداد':'ANALYTICS V2')+'</small><h2>'+
    'Shop overview'+'</h2></div><div><select aria-label="Branch / برانچ" id="branch"><option value="">All branches · تمام برانچیں</option>'+
    codes.map(c=>'<option '+(branch===c?'selected':'')+'>'+esc(c)+'</option>').join('')+'</select> '+(refresh?button('refresh','↻ Refresh'):'')+button('pdf','Print / PDF')+'</div></header>'+
    '<div class="filters">'+presets.map(([n,a,b],i)=>button('range'+i,n,from===a&&to===b?'on':'')).join('')+
    '<form><input aria-label="From date" name="from" type="date" required value="'+from+'" max="'+today+'"> – <input aria-label="To date" name="to" type="date" required value="'+to+'" max="'+today+'"> '+button('apply','Apply')+'</form></div>'+
    '<div class="caption">'+from+' — '+to+' · PKT &nbsp; / &nbsp; '+esc(branch||'All branches')+' '+esc(filters.notice||'')+'</div>'+
    salesPanel(z)+'<div class="cards moneyCards">'+['received','profit','expense'].map(card).join('')+returnCard()+'</div>'+
    '<div class="cards">'+['newDebt','recovery','udhar','shop'].map(card).join('')+'</div>'+
    '<div class="notices">'+
    (z.owner.length?button('owner','⚑ '+labels.owner+' · '+z.owner.length+' receipts · '+rs(total(z.owner,r=>r.unknown))+' unclassified / غیر واضح · From Dec 2026 ›','warn ownerFlag'):'')+
    (z.incomplete?button('review','⚠ '+(z.review.length+z.issues.length)+' records need review · '+labels.review+' · From Dec 2026 ›','warn'):'')+
    (!data.readOnly&&z.cleared.length+z.clearedIssues.length?button('clearedAlerts','Reviewed / جانچ مکمل · '+(z.cleared.length+z.clearedIssues.length)):'')+
    '</div>'+
    (z.alertGaps.length?button('history',z.alertGaps.length+' orders lack complete delivery dates. Udhar movements are partial / ادھار کی تاریخ نامکمل ›','hint'):'')+
    '<div class="orderRow">'+button('active','<b>'+z.active.length+'</b> '+labels.active+' <small>All dates · تمام تاریخیں</small><strong>›</strong>','activeOrders')+
    button('old','<b>'+z.old.length+'</b> '+labels.old+' <small>Over 30 days at shop · ۳۰ دن سے زیادہ</small><strong>'+(z.old.some(b=>b.shop==null)?'Check / جانچ':rs(total(z.old,b=>b.shop)))+' ›</strong>','old')+'</div>'+
    '<div class="activity">'+button('orders',labels.orders+' <b>'+z.bills.length+'</b>')+
    '<span>'+'Suits'+' <b>'+total(z.bills,b=>b.suits)+'</b></span>'+
    button('done',labels.done+' <b>'+z.bills.filter(b=>b.delivered&&!b.open).length+'</b>')+
    button('pending',labels.pending+' <b>'+z.bills.filter(b=>b.open).length+'</b>')+'</div>'+
    comparison+'<h3 class="paidTitle">Profit on payments received '+u('وصولی پر منافع')+'</h3>'+
    '<small>Profit starts from net receipts. Only payments allocated to eligible items are shown. Select net profit for item details.</small>'+
    (z.partial?'<p class="hint">Partial totals · Review unresolved amounts above.</p>':'')+
    '<div class="twocol">'+dept('s')+dept('p')+'</div>'+shopProfit()+
    '<section class="trend"><div class="line"><h3>'+'Trends'+'</h3><select aria-label="Trend" id="chart">'+
    ['Sales / Received · فروخت اور وصولی','Profit · منافع','Product / Stitching · کپڑا اور سلائی','Udhar / Recovery · تصدیق شدہ ادھار'].map((x,i)=>'<option value="'+i+'" '+(chart===i?'selected':'')+'>'+x+'</option>').join('')+'</select></div><div class="plot"></div></section>'+
    '<details><summary>'+pair('How totals work','حساب کی تفصیل')+'</summary><p>Sales use revised bills on their booking dates. Edits recalculate prior receipt profit using the latest items and costs. A confirmed excess stays in receipts as customer credit, outside profit. Activity shows their current status. Collections use receipt dates, less cash refunds, assigned to the selling branch. Unlinked money is shown once at the receiving branch without profit or debt reduction. The receipt list uses the receiving branch across all dates. Unresolved product or stitching amounts are withheld from cost recovery and profit until classified. After review, reconciled bookings follow the product-first rule. Cash/bank checks are separate. Earlier payments count toward costs. Product clears first, then stitching. Expenses reduce product profit only. Stitching uses current option rates. Within each category, payments follow booking line order, one unit at a time. The current unit covers its own labour and materials proportionally before earning profit. Amounts are calculated allocations. Conflicting owner splits require review.</p>'+
    '<p>Udhar and shop balances are current across all dates. Payments cover delivered value first for Udhar. Active orders count each confirmed booking with items still at the shop once, including paid and partial orders across all dates. Old orders are the subset over 30 days. New Udhar starts when delivered goods exceed payments received. Later payments count as recovery, even on the same day. Advances and payments at that handover cover the bill first. Missing history is excluded. A dash means unavailable.</p>'+
    '<p lang="ur" dir="rtl">ترمیم کے بعد نیا بل شمار ہوگا۔ سامان دینے کے بعد اسی دن ملنے والی بقایا رقم بھی ادھار وصولی ہے۔ پہلے کپڑے کی لاگت اور منافع، پھر سلائی۔ صرف دیے گئے سامان کی بقایا رقم ادھار ہے۔ دکان پر موجود آرڈر الگ ہیں۔ جاری آرڈر میں دکان پر موجود تمام آرڈر شامل ہیں، چاہے رقم پوری مل چکی ہو۔ پرانے آرڈر انہی میں سے ہیں۔</p></details>'+
    '<dialog aria-labelledby="gv-title"><div class="line"><h3 id="gv-title"></h3>'+(data.demo?button('review','Check bookings / بکنگ چیک کریں')+button('owner','Review receipts / رسیدیں دیکھیں'):'')+''+button('close','Close ×')+'</div><div class="netSummary"></div><div class="tools"><input type="search" aria-label="Search" placeholder="Search / تلاش"><select aria-label="Minimum age"><option value="30">Over 30 days</option><option value="60">Over 60 days</option><option value="90">Over 90 days</option></select></div><div class="results"></div></dialog>';
  plot();
 }
 function salesPanel(z){
  const icons=['M3 4h9l9 9-8 8-10-10z M8 8h.1','M5 9a3 3 0 1 0 0-6 3 3 0 1 0 0 6 M5 21a3 3 0 1 0 0-6 3 3 0 1 0 0 6 M7 8l13 12M7 16L20 4','M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M8 4.5l9 5','M5 19L19 5M7 9a2 2 0 1 0 0-4 2 2 0 1 0 0 4M17 19a2 2 0 1 0 0-4 2 2 0 1 0 0 4'];
  const box=(key,i,value,sub)=>button(key,'<span><svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[i]+'"/></svg>'+labels[key]+'<em>↗</em></span><strong>'+value+'</strong><small>'+sub+'</small>',key);
  return '<section class="booked"><div class="line"><h3>Sales overview</h3>'+button('sales','Total sales &nbsp; <b>'+rs(z.sales)+'</b> ›','salesTotal')+'</div>'+
   '<p>Paid and unpaid bookings · After discounts and returns</p><div class="cards">'+
   box('clothSales',0,rs(z.clothSales),z.bills.filter(b=>b.units>0).length+' product bookings')+
   box('tailorSales',1,rs(z.tailorSales),fmt(total(z.bills,b=>b.suits)*100)+' suits')+
   box('units',2,quantityFmt(z.units),z.styles+' distinct products · Net of returns')+
   box('discounts',3,rs(z.discounts),'Already deducted from sales')+'</div>'+
   (z.sales!==z.clothSales+z.tailorSales?'<small>Sales split needs review. Check the flagged bookings.</small>':'')+'</section>';
 }
 function plot(){
  const n=Math.min(14,1+(Date.parse(to)-Date.parse(from))/86400000),days=(Date.parse(to)-Date.parse(from))/86400000+1;
  const bins=Array.from({length:n},(_,i)=>{
    const a=shift(from,Math.floor(i*days/n)),b=shift(from,Math.floor((i+1)*days/n)-1);
    const z=summarize(data,branch,a,b);
    return [a,b,[[z.sales,z.received],[z.profit],[z.pp-z.expense,z.sp],[z.newDebt,z.recovery]][chart]];
  });
  const max=Math.max(1,...bins.flatMap(x=>x[2].map(Math.abs)));
  if(chart===3&&stats.gaps.length&&!stats.orders.some(x=>x.history)){
    root.querySelector('.plot').innerHTML=pair('Delivery history unavailable','ڈیلیوری کی تفصیل دستیاب نہیں');return;
  }
  const names=[[labels.sales,labels.received],[labels.profit],[labels.p,labels.s],[labels.newDebt,labels.recovery]][chart];
  const date=x=>new Date(x+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC',...(from.slice(0,4)!==to.slice(0,4)?{year:'2-digit'}:{})});
  const heading='<div class="series"><span>PKR · روپے</span>'+names.map((s,i)=>'<strong class="tone'+i+'">'+s+'</strong>').join('')+'</div>';
  const note=chart===3&&stats.gaps.length?'Verified deliveries only / صرف تصدیق شدہ ڈیلیوری':(chart===1||chart===2)&&stats.partial?'Partial totals / نامکمل حساب':'';
  root.querySelector('.plot').innerHTML='<div class="lines" style="--count:'+names.length+'">'+heading+
    bins.map(([a,b,values])=>'<div class="series"><span>'+date(a)+(a===b?'':' – '+date(b))+'</span>'+
      values.map((v,i)=>'<div class="metric tone'+i+(v<0?' loss':'')+'"><div aria-hidden="true"><i style="width:'+Math.abs(v)*100/max+'%"></i></div><b>'+fmt(v)+'</b></div>').join('')+'</div>').join('')+'</div>'+
    (note?'<small>'+note+'</small>':'')+
    (bins.every(x=>x[2].every(v=>v===0))?'<p>'+pair('No amounts in this period','اس مدت میں کوئی رقم نہیں')+'</p>':'');
 }
 const rosterNo=id=>'TR-'+String(id).padStart(4,'0');
 const bi=(en,ur)=>'<span class="explain"><span>'+esc(en)+'</span>'+u(esc(ur))+'</span>';
 const person=(name,measure,code,date,no)=>'<span class="person"><bdi dir="auto">'+esc(name)+'</bdi>'+
   (measure?'<span class="measure">No. '+esc(measure)+' '+u('ناپ')+'</span>':'')+
   '<small><bdi dir="ltr">'+esc(no)+'</bdi> · '+esc(code)+' · <bdi dir="ltr">'+esc(date)+'</bdi></small></span>';
 const eligible=r=>!data.readOnly&&r.canClassify&&r.links.length>0&&!r.rest;
 function receiptReason(r){
   if(data.readOnly)return bi('View only. Ask an admin to review this receipt.','رسید کی جانچ کے لیے ایڈمن سے رابطہ کریں۔');
   if(r.rest)return bi('Check which booking this payment belongs to.','چیک کریں کہ یہ رقم کس بکنگ کی ہے۔');
   if(eligible(r))return bi('Choose fabric, stitching or both.','بتائیں رقم کپڑے کی ہے، سلائی کی یا دونوں کی۔');
   if(r.unknown)return bi('Check the original ledger entry. This receipt cannot be split here.','کھاتے میں اصل وصولی دیکھیں۔ اس رسید کی تقسیم یہاں تبدیل نہیں ہو سکتی۔');
   return bi('Check the cash and bank amounts in the roster.','رسید میں نقد اور بینک کی رقم چیک کریں۔');
 }
 function explainBooking(b){
  const list=[];
  for(const flag of b.flags){
   if(flag.startsWith('Check balance')){
    const difference=b.paid-b.bill;
    if(difference>0)list.push(bi('Payments exceed the bill by '+rs(difference)+'. Check receipts and customer credit.',
      'وصولی بل سے '+fmt(difference)+' روپے زیادہ ہے۔ رسیدیں اور جمع رقم چیک کریں۔'));
    else if(b.transferred)list.push(bi('Check the amount transferred to another account.','دوسرے کھاتے میں منتقل کی گئی رقم چیک کریں۔'));
    else if(b.bill-b.paid!==b.due)list.push(bi('After payments, '+rs(b.bill-b.paid)+' remains. The booking shows '+rs(b.due)+' due.',
      'بل سے وصولی نکال کر '+fmt(b.bill-b.paid)+' روپے بچتے ہیں۔ بکنگ میں '+fmt(b.due)+' روپے باقی ہیں۔'));
    else list.push(bi('Check the bill against items, discounts, receipts and returns.','بل کی رقم سامان، رعایت، رسیدوں اور واپسی سے ملائیں۔'));
   }else if(flag.startsWith('Missing cost')){
    list.push(bi('Cost missing. Check the purchase price or stitching and material rates.','لاگت درج نہیں۔ خرید کی قیمت یا سلائی اور سامان کے ریٹ چیک کریں۔'));
   }else if(flag.startsWith('Delivery conflict')){
    list.push(bi('The booking is closed but some items are still marked at the shop.','بکنگ مکمل ہے مگر کچھ سامان ابھی دکان پر دکھایا گیا ہے۔'));
   }else if(flag.startsWith('Return with')){
    list.push(bi('Check the returned items and the unclassified payment together.','واپس کیے گئے سامان اور وصولی کی تقسیم چیک کریں۔'));
   }else if(flag.startsWith('Check multi')){
    list.push(bi('One receipt covers several bookings. Check each share.','ایک رسید میں کئی بکنگ ہیں۔ ہر بکنگ کا حصہ چیک کریں۔'));
   }else list.push(bi('Saved split conflicts with products first. Check the roster. Profit is excluded.','درست کی گئی وصولی کو کپڑے اور سلائی کے بل سے ملائیں۔'));
  }
  return list.join('');
 }
 function alertControl(b){
   if(data.readOnly||!b?.alertKey)return '';
   return button('alert-'+b.alertKey,b.cleared?'Reopen / دوبارہ کھولیں':'Clear alert / جانچ مکمل','on');
 }
 function bookingReview(b){
   const stage=b.open&&b.delivered?pair('Part delivered','کچھ سامان دیا گیا'):b.open?pair('At shop','دکان پر'):b.delivered?'Delivered':esc(b.state);
   const history=b.events.map(e=>parts(esc(e.date+' · '+(e.receiptId?rosterNo(e.receiptId):e.ref)+' · '+e.mode),e.value)).join('');
   return '<details class="case"><summary>'+person(b.name,b.measure,b.code,b.date,b.no)+
    '<span class="moneyPair"><span>Bill '+u('بل')+' <b>'+rs(b.bill)+'</b></span><span>Paid '+u('وصول')+' <b>'+rs(b.paid)+'</b></span></span>'+
    '<span>'+explainBooking(b)+'</span><span class="go">'+pair('Details','تفصیل')+'</span></summary>'+
    '<div class="caseBody"><div>'+stage+' · '+esc(b.phone||'')+parts(pair('Booking balance','بکنگ میں باقی'),b.due)+
    parts(labels.udhar,b.udhar)+parts(labels.shop,b.shop)+'</div><div><b>'+pair('Payment history','وصولی کی تفصیل')+'</b>'+
    (history||bi('No linked receipts found.','اس بکنگ سے کوئی رسید منسلک نہیں ملی۔'))+'</div>'+alertControl(b)+'</div></details>';
 }
 function checkList(q){
   const problems=(reportKey==="clearedAlerts"?stats.cleared:stats.review).filter(b=>[b.no,b.name,b.measure,b.phone,b.code,b.date,b.bill/100,b.paid/100,...b.flags,...b.events.map(e=>e.receiptId?rosterNo(e.receiptId):e.ref)].join(' ').toLowerCase().includes(q));
   const other=(reportKey==='clearedAlerts'?stats.clearedIssues:stats.issues).filter(row=>row.slice(0,4).join(' ').toLowerCase().includes(q));
   const n=problems.length+other.length;
   return '<div class="context">'+n+' records / ریکارڈ · '+pair('From 1 Dec 2026','یکم دسمبر ۲۰۲۶ سے')+'</div>'+
    bi('Open a booking to see payments. A dash (—) means the amount is unknown.','رسیدیں دیکھنے کے لیے قطار کھولیں۔ جہاں ڈیش ہے وہاں رقم معلوم نہیں۔')+
    '<div class="caseList">'+problems.slice(0,limit).map(bookingReview).join('')+
    other.slice(0,Math.max(0,limit-problems.length)).map(([code,no,,date,meta])=>'<section>'+person('Return / واپسی','',code,date,no)+bi('Find the original booking for this return.','اس واپسی کی اصل بکنگ تلاش کریں۔')+alertControl(meta)+'</section>').join('')+'</div>'+
    (n>limit?button('more','Show more / مزید دیکھیں'):'');
 }

 let reviewing=false,reportKey='';
 function cleanReport(matches){
   const cash=reportKey==='received';
   const headers=cash?['Date','Branch','Receipt','Customer','Booking','Mode','Net received','Fabric profit','Stitching profit']:['Booking','Customer','Date','Status','Bill','Paid','Remaining'];
   const cells=(values,head=false)=>values.map((v,i)=>'<span data-label="'+headers[i]+'">'+(head?'':i===0?'▸ ':'')+esc(v)+'</span>').join('');
   return '<div class="wideReport '+(cash?'cashRows':'saleRows')+'"><div class="reportHead">'+cells(headers,true)+'</div>'+
    matches.slice(0,limit).map(r=>{
      const values=cash?[r[0],r[1],r[11],r[3],r[2],r[5],r[6],r[7],r[8]]:[r[0],r[1],r[5],r[7].split(' / ')[0],r[8],r[9],r[13]];
      const more=cash?[['Full reference',r[4]],['Phone',r[12]],['Measurement',r[13]],['Review',r[10]]]:
        [['Branch',r[4]],['Phone',r[2]],['Measurement',r[3]],['Age (days)',r[6]],['Udhar',r[10]],['At shop',r[11]],['Review',r[12]]];
      return '<details><summary>'+cells(values)+'</summary><div class="extraInfo">'+more.filter(x=>x[1]!==''&&x[1]!=null).map(([l,v])=>'<span><small>'+l+'</small><bdi>'+esc(v)+'</bdi></span>').join('')+'</div></details>';
    }).join('')+'</div>';
 }
 let oldMatches=[];
 function show(k){
  reportKey=k;
  const z=stats,d=root.querySelector('dialog');
  investigating=k==='owner';reviewing=k==='review'||k==='clearedAlerts';
  d.querySelector('input').placeholder=investigating||k==='received'?'Search receipt, customer or booking':'Search customer, phone or booking';
  d.querySelector('.tools').hidden=false;
  d.querySelector('h3').innerHTML=k==='clearedAlerts'?pair('Reviewed','جانچ مکمل'):k==='profit'?profitTitle():labels[k];
  d.querySelector('.netSummary').innerHTML=k==='profit'?
    '<small>'+from+' — '+to+' · Rs.</small>'+
    table(['Branch / برانچ',labels.p,labels.s,labels.expense,labels.profit],
      [...byBranch,[branch||'Total / کل',z]].map(([code,a])=>[code,fmt(net(a)==null?null:a.pp),fmt(net(a)==null?null:a.sp),fmt(a.expense),breakdown(a)]))+
    (z.partial?'<small>* Partial / نامکمل</small>':''):'';

  d.classList.toggle('goPanel',k==='old');
  d.querySelectorAll('.goFilter,.goPrint').forEach(el=>el.remove());
  if(k==='old'){
    d.querySelector('input').placeholder='Search booking, name, phone or measurement #';
    d.querySelector('.tools').insertAdjacentHTML('beforeend','<select class="goFilter" aria-label="Balance status"><option value="">All balances</option><option>Paid</option><option>Balance due</option><option>Check balance</option></select>'+button('oldPrint','Print list / پرنٹ','goPrint'));
  }
  d.querySelector('select').hidden=k!=='old';
  d.querySelector('select').value='30';d.querySelector('input').value='';limit=100;
  cols=['Booking','Customer','Phone','Measure #','Branch','Date','Days','Status','Bill','Paid','Udhar','At shop','Note'];
  const list={active:z.active,old:z.old,shop:z.orders.filter(b=>b.shop>0),udhar:z.orders.filter(b=>b.udhar>0),history:z.alertGaps,
    review:[],newDebt:z.issued,done:z.bills.filter(b=>b.delivered&&!b.open),pending:z.bills.filter(b=>b.open)}[k]||z.bills;
  if(k==='newDebt')cols.push('Handover','New Udhar');
  rows=list.map(b=>[b.no,b.name,b.phone,b.measure,b.code,b.date,b.age,(b.open&&b.delivered?'Part delivered':b.open?'At shop':b.delivered?'Delivered':b.state),fmt(b.bill),fmt(b.paid),fmt(b.udhar),fmt(b.shop),notes(b),...(k==='newDebt'?[b.handover,fmt(b.newDebt)]:k==='sales'?[fmt(b.due)]:[])]);
  if(['received','profit','recovery','p','s'].includes(k)){
    cols=['Date','Branch','Booking','Customer','Receipt','Mode','Net received','Product profit','Stitching profit','Expense','Note'];
    rows=(k==='recovery'?z.recovered:k==='received'?z.events:z.valid).map(e=>[e.date,e.b.code,e.b.no,e.b.name,e.ref,e.mode,fmt(e.value),
      e.b.profitOK?fmt(e.delta[2]):'—',e.b.profitOK?fmt(e.delta[3]):'—','',notes(e.b),...(k==='received'?[e.receiptId?rosterNo(e.receiptId):'Return',e.b.phone,e.b.measure]:[])]);
    if(['p','profit'].includes(k))for(const e of z.expenses)rows.push([e.date,e.code,'','','',e.title,'','','',fmt(e.value),'']);
  }
  if(k==='p'||k==='s'){
    const product=k==='p';
    cols=['Date','Booking','Customer','Receipt','Item','Received',...(product?['Cost']:['Labour','Material']),'Profit'];
    rows=z.valid.flatMap(e=>e.detail.filter(x=>x[0]===product).map(([,name,amt,cost,mat])=>[
      e.date,e.b.no,e.b.name,e.receiptId?rosterNo(e.receiptId):e.ref,name,fmt(amt),
      ...(product?[fmt(cost)]:[fmt(cost-mat),fmt(mat)]),fmt(amt-cost)]));
    if(product)for(const e of z.expenses)rows.push([e.date,e.code,'','Expense',e.title,'','',fmt(-e.value)]);
    d.querySelector('.netSummary').innerHTML='<b>Net profit · '+rs(product?z.pp-z.expense:z.sp)+'</b><p>Each row shows one booking line per receipt. Products first, then stitching. Units on the same line are grouped.</p>';
  }
  if(k==='recovery'){
    cols=['Date','Branch','Booking','Customer','Receipt','Mode','Recovered / ادھار وصول'];
    rows=z.recovered.map(e=>[e.date,e.b.code,e.b.no,e.b.name,rosterNo(e.receiptId),e.mode,fmt(e.recovery)]);
    d.querySelector('.netSummary').innerHTML=bi('Payments after handover, including later the same day.','سامان دینے کے بعد وصول رقم، چاہے اسی دن ملی ہو۔');
  }
  if(k==='received')for(const r of z.unmatched)rows.push([r.date,r.code,'—',r.name,r.ref,r.mode,fmt(r.rest),'—','—','',r.reason,rosterNo(r.id),'',r.measure]);
  if(k==='refunds'){
    cols=['Date','Booking','Customer','Return','Product returned','Stitching returned','Cash refunded','Product refund','Stitching refund','Status'];
    const linked=z.events.filter(e=>!e.receiptId);
    const productReturns=total(linked,e=>e.rp),stitchingReturns=total(linked,e=>e.rs);
    rows=linked.map(e=>{
      const split=e.b.profitOK?e.refund:null;
      return [e.date,e.b.no,e.b.name,e.ref,fmt(e.rp),fmt(e.rs),e.unknownCash?'—':fmt(-e.value),fmt(split?.[0]),fmt(split?.[1]),!split?'Review booking and roster':e.value===0?'No cash refunded':'Allocated'];
    });
    const tile=(en,ur,value)=>'<div>'+pair(en,ur)+'<strong>'+rs(value)+'</strong></div>';
    d.querySelector('.netSummary').innerHTML='<small>'+esc(branch||'All branches')+' · '+from+' — '+to+'</small>'+
      '<div class="returnSplit">'+tile('Product returns','کپڑے کی واپسی',productReturns)+
      tile('Stitching returns','سلائی کی واپسی',stitchingReturns)+
      tile('Total returns','کل واپسی',productReturns+stitchingReturns)+'</div>'+
      '<small>These totals include linked returns even when no cash was refunded. Search filters the rows below. A dash means the refund split needs checking.</small>';
    d.querySelector('input').placeholder='Search booking, customer, return or review';
  }
  if(k==='expense'){cols=['Date','Branch','Expense / خرچ','Rs.'];rows=z.expenses.map(e=>[e.date,e.code,e.title,fmt(e.value)])}
  if(['clothSales','tailorSales','units','discounts'].includes(k)){
    const disc=k==='discounts';
    cols=['Date','Branch','Booking','Customer',...(disc?['Product discount','Stitching discount','Total discount']:k==='tailorSales'?['Suits','Stitching sales']:['Quantity','Product sales'])];
    rows=z.bills.filter(b=>disc?b.productDiscount||b.sewingDiscount:k==='tailorSales'?b.suits||b.sewing:b.units||b.product)
      .map(b=>[b.date,b.code,b.no,b.name,...(disc?[fmt(b.productDiscount),fmt(b.sewingDiscount),fmt(b.productDiscount+b.sewingDiscount)]:k==='tailorSales'?[b.suits,fmt(b.sewing)]:[quantityFmt(b.units),fmt(b.product)])]);
    d.querySelector('.netSummary').innerHTML='<b>'+labels[k]+' · '+(k==='units'?quantityFmt(z.units):rs(z[k]))+'</b> &nbsp; '+from+' — '+to;
    d.querySelector('input').placeholder='Search customer or booking';
  }
  results();if(!d.open)d.showModal();d.scrollTop=0;
 }
 function rosterPanel(g){
   if(!g.before){
     const ref=g.check?rosterNo(g.check):'';
     return '<div class="allocation">'+bi(ref?'Check '+ref+' first. Its split is unclear.':'Check the roster and booking before splitting this payment.',
       ref?'پہلے رسید '+ref+' دیکھیں۔ رقم کی تقسیم واضح نہیں۔':'پہلے رسیدوں کا ریکارڈ اور بکنگ چیک کریں۔')+
       (ref&&!data.demo&&!data.readOnly?'<a target="_blank" rel="noopener noreferrer" href="/dashboard/receiving-transactions?reviewId='+encodeURIComponent(g.check)+'&reviewDay='+encodeURIComponent(g.date)+'">Open '+ref+' / رسید دیکھیں</a>':'')+'</div>';
   }
   const row=(name,a)=>'<div><span>'+name+'</span><b>'+fmt(a[0])+'</b><b>'+fmt(a[1])+'</b></div>';
   return '<div class="allocation"><strong>'+pair('Transaction Roster · Rs.','وصولی کا ریکارڈ')+'</strong>'+
    '<div><span></span><b>'+pair('Fabric','کپڑا')+'</b><b>'+labels.s+'</b></div>'+
    row(pair('Earlier payments','پہلے وصول'),g.before)+row(pair('Due before this receipt','اس رسید سے پہلے باقی'),g.left)+
    (g.after.some(Boolean)?row(pair('Later payments','بعد میں وصول'),g.after):'')+
    (g.calculated?bi('Includes a split calculated by the roster for an older receipt.','پرانی رسید کی تقسیم ریکارڈ کے حساب سے نکالی گئی ہے۔'):bi('Based on saved receipt amounts.','رسیدوں میں درج رقم کے مطابق۔'))+'</div>';
 }
 function investigate(r,linkedOrders,expand){
  const guide=r.links.length===1?paymentGuide(linkedOrders.get(r.links[0].id),r):{};
  const pick=guide.suggest;
  const hint=pick?'<div class="proposal"><strong>'+pair('Suggested split','تجویز کردہ تقسیم')+'</strong>'+
   parts(pair('Fabric','کپڑا'),pick[0])+parts(labels.s,pick[1])+
   bi('Fabric first, after allowing for recorded payments.','درج شدہ وصولیاں نکال کر سامان دینے کے بعد اسی دن ملنے والی بقایا رقم بھی ادھار وصولی ہے۔ پہلے کپڑے کی رقم پوری کریں۔')+
   button('suggest','Use these amounts / یہ رقم بھریں')+'</div>':
   bi('No automatic split. Check the booking and payment history.','خودکار تقسیم ممکن نہیں۔ بکنگ اور وصولیاں چیک کریں۔');
  const link='/dashboard/receiving-transactions?reviewId='+encodeURIComponent(r.id)+'&reviewDay='+encodeURIComponent(r.date);
  const details=r.links.map(x=>{
   const b=linkedOrders.get(x.id);
   if(!b)return '';
   const index=b.events.findIndex(e=>e.receiptId===r.id);
   const earlier=total(b.events.slice(0,index),e=>e.value);
   const later=total(b.events.slice(index+1),e=>e.value);
   const lines=b.lines.map(i=>'<div class="billItem"><div><b>'+esc(i.name.replace(/^Stitching · SUIT$/i,'Suit stitching / سوٹ کی سلائی'))+'</b> '+esc(i.sku)+
    '<br><small>'+esc(i.qty)+' × '+rs(i.rate)+(i.discount?' − '+rs(i.discount)+' discount':'')+
    (i.returned?' · Returned '+esc(i.returned):'')+'</small>'+
    (i.options.length?'<br><small>'+i.options.map(([name,v])=>esc(name)+' '+fmt(v)).join(' · ')+'</small>':'')+
    '</div><b>'+fmt(i.price)+'</b></div>').join('');
   return '<article class="paper"><div class="billItem"><b>'+esc(b.no)+'</b><small>'+esc(b.date)+'</small></div>'+
    '<div><bdi dir="auto">'+esc(b.name)+'</bdi> · '+u('ناپ نمبر')+' '+esc(b.measure)+' '+esc(b.phone)+(b.edited?' · Edited / ترمیم شدہ':'')+'</div>'+
    '<div class="billItem"><small>Item / تفصیل</small><small>Rs. / رقم</small></div>'+lines+
    (b.extra?parts('Bill discount / رعایت',-b.extra):'')+(b.returned?parts('Returns / واپسی',-b.returned):'')+
    parts('Bill total / کل بل',b.bill)+parts('Earlier payments / پہلے وصول شدہ رقم',earlier)+rosterPanel(paymentGuide(b,r))+
    '<div class="highlight">'+parts('This receipt / اس رسید کی رقم',x.value)+'</div>'+
    (later?parts('Later payments / بعد کی وصولی',later):'')+
    parts('Still due / بقایا رقم',b.due)+(b.credit?parts('Credit / جمع',b.credit):'')+
    '<details><summary>Payment history / وصولی کی تفصیل</summary>'+
    b.events.map(e=>parts(esc(e.date+' · '+(e.receiptId?rosterNo(e.receiptId):e.ref)+' · '+e.mode),e.value)+
     (e.roster?'<small>'+pair('Fabric','کپڑا')+' '+rs(e.roster[0])+' · '+labels.s+' '+rs(e.roster[1])+'</small>':'')).join('')+
    parts('Product cost / کپڑے کی لاگت',b.productCost)+parts('Stitching cost / سلائی کی لاگت',b.sewingCost)+
    '<small>'+esc(b.flags.join(' · '))+'</small></details></article>';
  }).join('');
  const canSave=eligible(r);
  const form=canSave?'<form data-receipt="'+r.id+'" class="classify"><h3>Correct payment / رقم کی تقسیم درست کریں</h3><b>'+rs(r.unknown)+' · '+pair('still to split','کی تقسیم باقی ہے')+'</b>'+
   (r.product||r.sewing?'<p>'+pair('Already recorded','پہلے درج رقم')+'<br>'+pair('Fabric','کپڑا')+' '+rs(r.product)+' · '+'Stitching'+' '+rs(r.sewing)+'</p>':'')+
   hint+bi('Choose Fabric or Stitching for the full amount. Choose Both to enter two amounts.','کپڑا یا سلائی منتخب کریں۔ اگر رقم دونوں کی ہے تو دونوں حصے لکھیں۔')+
   '<div class="choices">'+button('cloth','Fabric / کپڑا')+button('tailor','Stitching / سلائی')+button('divide','Both / دونوں')+'</div>'+
   '<div class="amounts"><label>Fabric / کپڑا<input name="cloth" inputmode="decimal" required placeholder="0"></label>'+
   '<label>Stitching / سلائی<input name="sewing" inputmode="decimal" required placeholder="0"></label></div>'+
   '<label>Why are you changing this? / تبدیلی کی وجہ<input name="reason" maxlength="2000" required placeholder="Example: Fabric was already paid / کپڑے کی رقم پہلے مل گئی تھی" '+(data.demo?'value="Checked the booking receipt"':'')+'></label>'+
   '<div role="status" aria-live="polite"></div><button class="on" type="submit">'+(data.demo?'Save correction (demo) / محفوظ کریں':'Save to roster / ریکارڈ میں محفوظ کریں')+'</button>'+
   (data.demo?'<small>Demo only · مشق</small>':'')+'</form>':
   '<div class="readOnly">'+receiptReason(r)+(data.readOnly?'':bi('Open the Transaction Roster to check this receipt.','تفصیل کے لیے رسیدوں کا ریکارڈ کھولیں۔'))+'</div>';
  const head=person(r.name,r.measure,r.code,r.date,rosterNo(r.id))+
   '<span class="sumBox"><b>'+rs(r.amount)+'</b><small>'+esc(r.mode)+' · '+pair('Received','وصولی')+'</small></span>'+
   '<span>'+(r.unknown?'<b class="rest">Unassigned · '+rs(r.unknown)+' '+u('کی تقسیم باقی ہے')+'</b>':'')+receiptReason(r)+'</span>'+
   '<span class="go">'+(canSave?pair('Correct','درست کریں'):pair('View','دیکھیں'))+'</span>';
  const contents='<div class="reviewGrid"><div class="editBox">'+form+
   (data.demo||data.readOnly?'':'<a target="_blank" rel="noopener noreferrer" href="'+link+'">Open Transaction Roster / رسیدوں کا ریکارڈ ↗</a>')+
   '</div><div class="billBox"><h3>Booking receipt / بکنگ کی رسید</h3>'+
   (details||'<p>No booking linked / بکنگ نہیں ملی</p>')+
   '<small>Receipt reference / رسید نمبر <bdi dir="ltr">'+esc(r.ref)+'</bdi></small></div></div>';
  if(expand)return '<div class="ticket"><div class="receiptHead">'+head+'</div>'+contents+'</div>';
  return '<details data-ticket="'+r.id+'" class="ticket"><summary>'+head+'</summary>'+contents+'</details>';
 }
 let saving=false;
 async function classify(form){
  if(data.readOnly)return;
  if(saving)return;
  const r=stats.owner.find(x=>x.id===Number(form.dataset.receipt));
  const f=form.elements,status=form.querySelector('[role=status]'),submit=form.querySelector('[type=submit]');
  try{
   const body=correctionBody(r,f.cloth.value,f.sewing.value,f.reason.value);
   const linked=new Set(r.links.map(x=>x.id));
   const bills=data.orders.filter(b=>linked.has(b.id));
   if(!bills.some(b=>b.hasReturn||b.credit)&&(
     r.product+Math.round(body.addProduct*100)>total(bills,b=>b.product)||
     r.sewing+Math.round(body.addStitching*100)>total(bills,b=>b.sewing)))
     throw Error('Split exceeds the booked items / رقم بل سے زیادہ ہے');
   if(!data.demo&&!window.confirm(r.ref+' · '+r.name+'\nProduct / کپڑا '+rs(r.product+Math.round(body.addProduct*100))+
      '\nStitching / سلائی '+rs(r.sewing+Math.round(body.addStitching*100))+'\nSave this split to the roster? / محفوظ کریں؟'))return;
   saving=true;submit.disabled=true;status.textContent='Saving…';
   if(data.demo){
    const update=simulate(r.id,body);
    data=update;
    root.querySelector('dialog').close();
    draw();
    root.querySelector('.caption').textContent+=' · Demo saved / مشق مکمل · '+r.ref+' · Product '+rs(r.product+Math.round(body.addProduct*100))+' · Stitching '+rs(r.sewing+Math.round(body.addStitching*100));
   }else{
    await saveCorrection(r.id,body);
    filters.notice='Saved to roster / محفوظ ہو گیا · '+r.ref;
    status.textContent=filters.notice;
    filters.savedReceipt=r.id;
    refresh();
   }
  }catch(error){status.textContent=error.message||'Refresh and check the roster';submit.disabled=false}
  finally{saving=false}
 }
 function results(){
  if(reportKey==='old'){
    const panel=root.querySelector('dialog');
    oldMatches=selectOld(stats.old,panel.querySelector('select').value,panel.querySelector('input').value,panel.querySelector('.goFilter').value);
    panel.querySelector('.results').innerHTML=oldList(oldMatches,limit)+(oldMatches.length>limit?button('more','Show more / مزید'):'');
    panel.querySelector('.goPrint').disabled=!oldMatches.length;
    return;
  }
  const d=root.querySelector('dialog'),q=d.querySelector('input').value.toLowerCase().trim(),age=d.querySelector('select');
  if(reviewing){d.querySelector('.results').innerHTML=checkList(q);return}
  if(investigating){
    const linkedOrders=new Map(data.orders.map(b=>[b.id,b]));
    const found=stats.owner.filter(r=>[rosterNo(r.id),r.ref,r.id,r.name,r.measure,r.code,r.date,r.reason,r.mode,fmt(r.amount),r.amount/100,...r.links.flatMap(x=>{const b=linkedOrders.get(x.id);return [x.no,b?.phone,b?.measure,b?.name]})].join(' ').toLowerCase().includes(q)).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
    d.querySelector('.results').innerHTML=(!found.length?'<p role="status">'+(q?'No matches. Clear the search to see all receipts.':'All receipts reviewed / تمام رسیدیں چیک ہو گئیں')+'</p>':'')+(found.length===1?'':'<div class="context">'+found.length+' receipts · From Dec 2026 / دسمبر ۲۰۲۶ سے</div>')+'<div class="ownerList">'+found.slice(0,limit).map(r=>investigate(r,linkedOrders,found.length===1)).join('')+'</div>'+(found.length>limit?button('more','Show more'):'');
    return;
  }
  const matching=rows.filter(r=>(age.hidden||r[6]>Number(age.value))&&r.join(' ').toLowerCase().includes(q));
  d.querySelector('.results').innerHTML='<p>'+matching.length+' records / PKR'+(['received','sales'].includes(reportKey)?' · Select a row for details':'')+'</p>'+(['received','sales'].includes(reportKey)?cleanReport(matching):table(cols,matching.slice(0,limit)))+(matching.length>limit?button('more','Show more'):'');
 }
 async function changeAlert(el,key){
   if(saving||data.readOnly)return;
   const clear=reportKey!=='clearedAlerts';
   if(!window.confirm(clear?'Mark this alert reviewed? Only the warning will be hidden. You can reopen it under Reviewed.':'Reopen this alert?'))return;
   el.disabled=true;
   saving=true;
   try{
     const response=await fetch('/dashboard/analytics-v2/alerts',{
       method:'POST',headers:{'Content-Type':'application/json','X-Review-Action':'1'},
       body:JSON.stringify({key,clear})
     });
     if(!response.ok||response.redirected||!(await response.json()).ok)throw Error();
     refresh();
   }catch{
     el.disabled=false;
     window.alert('Could not update this alert. Refresh and verify the booking.');
   }finally{saving=false}
 }
 function handle(e){
  const k=e.target.closest('[data-go]')?.dataset.go;
  if(saving&&e.type==='submit'){e.preventDefault();return}
  if(e.type==='submit'&&e.target.matches('.classify')){e.preventDefault();return classify(e.target)}
  if(e.type==='click'&&['cloth','tailor','divide','suggest'].includes(k)){
   const form=e.target.closest('form'),f=form.elements;
   const r=stats.owner.find(x=>x.id===Number(form.dataset.receipt));
   if(k==='suggest'){
    const pick=paymentGuide(data.orders.find(b=>b.id===r.links[0].id),r).suggest;
    if(!pick)return;
    f.cloth.value=pick[0]/100;f.sewing.value=pick[1]/100;
   }else{
   f.cloth.value=k==='cloth'?r.unknown/100:k==='divide'?'':0;
   f.sewing.value=k==='tailor'?r.unknown/100:k==='divide'?'':0;
   }
   for(const choice of form.querySelectorAll('[data-go]'))choice.setAttribute('aria-pressed',String(choice.dataset.go===k));
   if(k==='divide')f.cloth.focus();
   form.querySelector('[role=status]').textContent='';
   return;
  }
  if(e.type==='input'&&e.target.closest('.classify')){
   if(e.target.name!=='reason')for(const choice of e.target.form.querySelectorAll('[data-go]'))choice.setAttribute('aria-pressed','false');
   return;
  }
  if(e.type==='input'&&e.target.type==='search'){limit=100;results();return}
  if(e.type==='change'){
    if(e.target.matches('.goFilter')){limit=100;results();return}
    if(e.target.id==='branch'){branch=e.target.value;draw()}
    else if(e.target.id==='chart'){chart=Number(e.target.value);plot()}
    else if(e.target.matches('select[aria-label="Minimum age"]')){limit=100;results()}
    return;
  }
  if(e.type==='submit'||(e.type==='click'&&k==='apply')){
    e.preventDefault();const f=root.querySelector('form');
    if(!f.reportValidity())return;
    if(f.from.value>f.to.value)return window.alert('Check dates / تاریخ چیک کریں');
    from=f.from.value;to=f.to.value;draw();return;
  }
  if(e.type!=='click'||!k)return;
  if(k==='oldPrint'&&reportKey==='old'){
    const d=root.querySelector('dialog');
    return printOld(oldMatches,[today,branch||'All branches','Over '+d.querySelector('select').value+' days',d.querySelector('.goFilter').value||'All balances',d.querySelector('input').value.trim()].filter(Boolean).join(' · '));
  }
  if(k.startsWith('alert-'))return changeAlert(e.target.closest('[data-go]'),k.slice(6));
  if(k.startsWith('focusBranch')){branch=filterCodes[Number(k.slice(11))]||'';draw();root.querySelector('.branchCompare')?.scrollIntoView?.({block:'nearest'});return}
  if(k.startsWith('range')){[,from,to]=presets[Number(k.slice(-1))];draw()}
  else if(k==='refresh'&&refresh)refresh();
  else if(k==='pdf')window.print();
  else if(k==='close')root.querySelector('dialog').close();
  else if(k==='more'){limit+=100;results()}
  else show(k);
 }
 const types=['click','input','change','submit'];
 draw();types.forEach(t=>root.addEventListener(t,handle));
 if(data.demo&&data.owner.length)show('owner');
 const keep=filters.oldQueue;
 delete filters.oldQueue;
 if(keep){
   show('old');
   const d=root.querySelector('dialog');
   d.querySelector('input').value=keep.search;
   d.querySelector('select').value=keep.days;
   d.querySelector('.goFilter').value=keep.kind;
   limit=keep.limit;results();d.scrollTop=keep.scroll;
 }
 const prior=filters.receiptReview;
 delete filters.receiptReview;
 const saved=filters.savedReceipt;
 delete filters.savedReceipt;
 if(prior&&!data.demo){
   show(prior.key||'owner');
   const dialog=root.querySelector('dialog');
   dialog.querySelector('input').value=prior.query;
   limit=prior.limit;
   results();
   for(const ticket of dialog.querySelectorAll('details[data-ticket]')){
     if(prior.expanded.includes(ticket.dataset.ticket))ticket.open=true;
   }
   if(saved){
     const note=document.createElement('small');
     note.setAttribute('role','status');
     note.textContent=filters.notice;
     dialog.querySelector('.line').append(note);
   }
   dialog.scrollTop=prior.scroll;
 }
 return ()=>{
   const dialog=root.querySelector('dialog');
   if((investigating||reviewing)&&dialog?.open&&!data.demo){
     filters.receiptReview={key:reportKey,
       query:dialog.querySelector('input').value,limit,scroll:dialog.scrollTop,
       expanded:Array.from(dialog.querySelectorAll('details[data-ticket][open]'),
         ticket=>ticket.dataset.ticket).filter(id=>id!==String(filters.savedReceipt))
     };
   }
   if(reportKey==='old'&&dialog?.open)filters.oldQueue={search:dialog.querySelector('input').value,days:dialog.querySelector('select').value,kind:dialog.querySelector('.goFilter').value,limit,scroll:dialog.scrollTop};
   Object.assign(filters,{from,to,branch,chart});types.forEach(t=>root.removeEventListener(t,handle));root.replaceChildren()};
}
