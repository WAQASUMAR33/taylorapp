// All amounts on screen are in paisa. Only a deliberate submit can write.
export function correctionBody(r,product,stitching,reason){
  if(!r?.canClassify||!Number.isSafeInteger(r.id)||r.id<1||!r.unknown)
    throw Error('Refresh this receipt / رسید دوبارہ کھولیں');
  const amounts=[product,stitching].map(value=>{
    if(!/^\d+(\.\d{1,2})?$/.test(String(value).trim()))throw Error('Enter valid amounts / درست رقم لکھیں');
    const v=Math.round(Number(value)*100);
    if(!Number.isSafeInteger(v))throw Error('Invalid amount');
    return v;
  });
  if(amounts[0]+amounts[1]!==r.unknown)
    throw Error('Allocate the remaining amount exactly / پوری بقایا رقم تقسیم کریں');
  if(!reason.trim()||reason.length>2000)throw Error('Enter a reason / وجہ لکھیں');
  return {addProduct:amounts[0]/100,addStitching:amounts[1]/100,reason:reason.trim(),expectedUnclassified:r.unknown/100};
}
export async function saveCorrection(id,body){
  const response=await fetch('/api/receiving-transactions/'+id+'/classify',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  const result=await response.json();
  if(!response.ok||!result.success)throw Error(result.error||'Refresh and check the receipt / رسید چیک کریں');
  try {
    const channel=new BroadcastChannel('grace-receipt-change');
    channel.postMessage({id});channel.close();
  }catch { /* The roster also refreshes on focus. */ }
  return result.classification;
}
