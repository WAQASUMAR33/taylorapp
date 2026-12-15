const e=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const n=v=>v==null?'—':Math.round(v/100).toLocaleString('en-US');
const check=b=>b.shop==null||b.udhar==null||b.flags?.length||b.paid>b.bill;
const state=b=>check(b)?'Check balance':b.due===0?'Paid':'Balance due';
const items=b=>[b.waitSuits?b.waitSuits+(b.waitSuits===1?' suit':' suits'):'',b.waitProducts?b.waitProducts+(b.waitProducts===1?' product line':' product lines'):''].filter(Boolean).join(' · ')||'At shop';
const phone=b=>[b.phone,b.measure?'M# '+b.measure:''].filter(Boolean).join(' · ');
export function selectOld(list,days,query,kind){
 const q=query.trim().toLowerCase();
 return list.filter(b=>b.age>Number(days)&&(!kind||state(b)===kind)&&
 [b.no,b.name,b.measure,b.phone,b.date,b.code,items(b),state(b)].join(' ').toLowerCase().includes(q));
}
export function oldList(list,limit){
 const paid=list.filter(b=>state(b)==='Paid').length,review=list.filter(check).length;
 const cell=(label,value,extra)=>'<div><small>'+label+'</small><strong>'+value+'</strong><small>'+extra+'</small></div>';
 return '<div class="goList"><div class="goTotals" role="status">'+
 [[list.length,'Orders / آرڈر'],[paid,'Paid / ادا شدہ'],[list.length-paid-review,'Balance due / بقایا'],[review,'Check balance / جانچ']].map(([count,label])=>'<div><b>'+count+'</b>'+label+'</div>').join('')+
 '</div><div class="goCaption">Oldest first · Amounts in PKR · M# = Measurement number</div>'+
 (list.length?'':'<p>No orders match these filters. Try a shorter search or a different age.</p>')+
 list.slice(0,limit).map(b=>'<article>'+
 cell(e(b.code)+' · '+e(b.date),e(b.no),'<em>'+e(b.age)+' days</em>')+
 cell('Customer / گاہک','<bdi dir="auto">'+e(b.name)+'</bdi>',e(phone(b))||'—')+
 cell('Still at shop / دکان پر',e(items(b)),b.delivered?'Part delivered':'Awaiting pickup')+
 cell('Bill / بل',n(b.bill),'Paid '+n(b.paid))+
 cell('Booking due / بقایا',n(b.due),'<span class="'+(check(b)?'verify':b.due?'owing':'settled')+'">'+state(b)+'</span>')+
 '<details><summary>Details / تفصیل</summary><div>Udhar '+n(b.udhar)+' · At shop '+n(b.shop)+(check(b)?'<br>Verify in Bookings / بکنگ چیک کریں':'')+'</div></details></article>').join('')+'</div>';
}
export function sheet(list,caption){
 return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Grace | Old orders</title>
 <style>@page{size:A4 landscape;margin:11mm 10mm}
 body{font:10pt/1.4 Arial,"Segoe UI",Tahoma,sans-serif;color:#152e2c;margin:0}
 h1{font-size:17pt;margin:0}p{margin:3px 0 10px}table{width:100%;border-collapse:collapse;table-layout:fixed}
 thead{display:table-header-group}th,td{text-align:left;overflow-wrap:anywhere;padding:5px;border-bottom:1px solid #abc0bc}
 th{border-block:1.5pt solid #153f38;font-size:9pt}tr{break-inside:avoid;page-break-inside:avoid}
 small{display:block;font-size:9pt;color:#394b49}bdi{font-size:11pt}
 .money{text-align:right;font-variant-numeric:tabular-nums}i{display:inline-block;width:4mm;height:4mm;border:1px solid #345}
 footer{margin-top:6mm}button{float:right;padding:10px 20px}@media print{button{display:none}}</style>
 <body><button type="button">Print / پرنٹ</button><h1>Grace Tailors &amp; Cloth House &nbsp; / &nbsp; Old orders · پرانے آرڈر</h1>
 <p>${e(caption)} · ${list.length} orders · PKR &nbsp; | &nbsp; Check against Bookings / بکنگ سے ملائیں</p>
 <table><colgroup>${[4,17,22,16,8,8,10,15].map(w=>'<col style="width:'+w+'%">').join('')}</colgroup>
 <thead><tr><th>#</th><th>Booking · Branch</th><th>Customer · Phone · M#</th><th>At shop</th><th class="money">Bill</th><th class="money">Paid</th><th class="money">Due</th><th>Checked / Notes</th></tr></thead>
 <tbody>${list.map((b,j)=>`<tr><td>${j+1}</td><td><b>${e(b.no)}</b> · ${e(b.code)}<small>${e(b.date)} · ${e(b.age)} days</small></td>
 <td><bdi dir="auto">${e(b.name)}</bdi><small>${e(phone(b))}</small></td><td>${e(items(b))}<small>${b.delivered?'Part delivered':'Awaiting pickup'}</small></td>
 <td class="money">${n(b.bill)}</td><td class="money">${n(b.paid)}</td><td class="money"><b>${n(b.due)}</b>${check(b)?'<small>Verify</small>':''}</td><td><i></i></td></tr>`).join('')}</tbody></table>
 <footer>Checked by _____________________ &nbsp; Date ______________ &nbsp; · &nbsp; Verify = Check the balance in Bookings.</footer></body></html>`;
}
export function printOld(list,caption){
 if(!list.length)return;
 const w=window.open('','_blank');
 if(!w)return window.alert('Allow pop-ups to print the checklist.');
 w.opener=null;
 w.document.open();w.document.write(sheet(list,caption));w.document.close();
 w.document.querySelector('button').onclick=()=>w.print();
 w.document.fonts.ready.then(()=>{if(!w.closed){w.focus();w.print()}});
}
