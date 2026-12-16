const safe=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const present=x=>x!=null&&x!=='';
const val=x=>present(x)?safe(x):'—';
const sub=(label,x)=>present(x)?'<small>'+label+safe(x)+'</small>':'';
const metric={newDebt:'New Udhar',received:'Net received',sales:'Bill',udhar:'Udhar',shop:'At shop',recovery:'Recovered / ادھار وصول',expense:'Rs.',p:'Profit',s:'Profit',discounts:'Total discount',clothSales:'Product sales',tailorSales:'Stitching sales',units:'Quantity',refunds:'Cash refunded'};
export function renderReport(key,cols,rows,limit){
 const order=cols[0]==='Booking'&&cols[2]==='Phone';
 const target=metric[key],money=cols.indexOf(target);
 const nums=money<0?[]:rows.map(r=>Number(String(r[money]??'—').replaceAll(',','')||'NaN'));
 const amount=nums.length&&nums.every(Number.isFinite)?nums.reduce((a,b)=>a+b,0).toLocaleString('en-US',{maximumFractionDigits:2}):null;
 const info='<div class="rrInfo"><strong>'+rows.length.toLocaleString('en-US')+' '+(rows.length===1?'record':'records')+'</strong><span>Amounts in PKR</span>'+(amount!==null?'<b>'+safe(target)+' &nbsp; '+amount+'</b>':'')+'</div>';
 if(!rows.length)return info+'<div class="rrEmpty">No matching records. Try another search or date range.</div>';
 const columns=[];
 const add=(title,cell,style='')=>columns.push({title,cell,style});
 const skip=new Set();
 const booking=(r,i)=>'<strong>'+val(r[i])+'</strong>';
 if(order){
  add('Booking',r=>booking(r,0)+sub('',[r[4],r[5]].filter(Boolean).join(' · '))+sub('Age in days · ',r[6]));
  add('Customer',r=>'<bdi>'+val(r[1])+'</bdi>'+sub('',r[2])+sub('M. No. ',r[3]));
  add('Status',r=>'<span class="rrBadge '+(r[7]==='Delivered'?'rrDone':'')+'">'+val(r[7])+'</span>'+sub('',r[12]));
  if(key==='newDebt')add('Handover',r=>val(r[13]));
  for(const [i,label] of [[8,'Bill'],[9,'Paid'],[10,'Current Udhar'],[11,'At shop'],...(key==='newDebt'?[[14,'New Udhar']]:key==='sales'?[[13,'Remaining']]:[])])
    add(label,r=>val(r[i]),'rrNum'+(i===money?' rrKey':''));
 }else{
  const branch=cols.indexOf('Branch'),date=cols.indexOf('Date'),book=cols.indexOf('Booking'),customer=cols.indexOf('Customer');
  if(date>=0&&branch>=0)skip.add(branch);
  if(book>=0&&customer>=0)skip.add(customer);
  if(key==='received')skip.add(cols.indexOf('Note'));
  cols.forEach((h,i)=>{
   if(skip.has(i))return;
   if(i===date&&branch>=0)add('Date / Branch',r=>val(r[i])+sub('',r[branch]));
   else if(i===book&&customer>=0)add('Booking / Customer',r=>booking(r,i)+sub('',r[customer])+(key==='received'?sub('',r[12])+sub('M. No. ',r[13]):''));
   else if(key==='received'&&h==='Receipt')add(h,r=>val(r[11])+sub('',r[i])+sub('',r[10]));
   else add(h,r=>val(r[i]),/^(Date|Branch|Customer|Receipt|Item|Mode|Note|Return|Status|Expense \/|Booking)$/.test(h)||h.startsWith('Expense /')?'':'rrNum'+(i===money?' rrKey':''));
  });
 }
 const hint=key==='newDebt'?'<p class="rrHint">New Udhar is the amount owed at handover after same-day payments. Current Udhar reflects later payments too.</p>':'';
 return info+hint+'<div class="rrWrap"><table class="rrTable"><thead><tr>'+columns.map(c=>'<th scope="col" class="'+c.style+'">'+safe(c.title)+'</th>').join('')+'</tr></thead><tbody>'+rows.slice(0,limit).map(r=>'<tr>'+columns.map(c=>'<td class="'+c.style+'" data-field="'+safe(c.title)+'"><div>'+c.cell(r)+'</div></td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
export function reportHeader(d,key,branch,from,to,today){
 d.classList.add('rrPanel');
 d.querySelectorAll('.rrPrint,.rrScope').forEach(el=>el.remove());
 const all=['active','udhar','shop','old','owner','history'].includes(key);
 const scope=(branch||'All branches')+'   /   '+(all?'All dates · As of '+today:from+'  –  '+to);
 d.querySelector('h3').insertAdjacentHTML('beforeend','<small class="rrScope">'+safe(scope)+'</small>');
 if(key!=='old'||!d.querySelector('.goPrint'))d.querySelector('[data-go="close"]').insertAdjacentHTML('beforebegin','<button type="button" class="rrPrint" data-go="printList">Print / پرنٹ</button>');
}
export function printReport(d,content,query){
 const w=window.open('','_blank');
 if(!w){window.alert('Allow pop-ups for this site to print the report.');return}
 const title=d.querySelector('h3').cloneNode(true);
 title.querySelector('.rrScope')?.remove();
 const body=document.createElement('main');
 body.innerHTML=content;
 body.querySelectorAll('button,form,script,input,select,textarea').forEach(el=>el.remove());
 body.querySelectorAll('details').forEach(el=>el.open=true);
 const doc=w.document;
 doc.open();
 doc.write('<!doctype html><html><head><meta charset="utf-8"><title>'+safe(title.textContent)+'</title><style>@page{size:A4 landscape;margin:10mm}body{font:10pt/1.4 Arial,sans-serif;color:#112e32}h1{margin:4px 0;font-size:17pt}header{border-bottom:2px solid #16645c;padding-bottom:8px}table{border-collapse:collapse;width:100%;font-size:9pt}th,td{border-bottom:1px solid #bbc9ca;padding:5px;text-align:left;vertical-align:top;overflow-wrap:anywhere}thead{display:table-header-group}th{border-block:1px solid #345}tr,article,summary{break-inside:avoid}small{display:block;color:#345;font-size:8pt}bdi{font-size:11pt}.rrNum{text-align:right;white-space:nowrap}.rrKey{font-weight:bold}.rrInfo{display:flex;gap:20px;margin:10px 0}.rrInfo b{margin-left:auto}.rrHint{font-size:9pt}details{border-bottom:1px solid #999;padding:8px}summary{font-weight:bold}span{margin-right:6px}</style></head><body><header>GRACE TAILORS &amp; CLOTH HOUSE<h1>'+safe(title.textContent)+'</h1>'+safe(d.querySelector('.rrScope')?.textContent)+(query?' · Search: '+safe(query):'')+'</header>'+body.innerHTML+'</body></html>');
 doc.close();
 w.focus();
 doc.fonts.ready.then(()=>w.print());
}
