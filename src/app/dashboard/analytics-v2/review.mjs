// The same debit checks used in the roster's cash/bank summary.
export function paymentCheck(r) {
  const mode=String(r.paymentMode||'').toUpperCase();
  if(mode==='CASH'||mode==='BANK')return '';
  if(mode!=='BOTH')return 'Check payment method / طریقہ ادائیگی';
  let cash=0,bank=0;
  for(const x of r.ledgerEntries||[]){
    const v=Math.round(Number(x.amount)*100),c=x.customer;
    if(!Number.isSafeInteger(v)||v<=0||x.customerId===r.customerId)return 'Check debit entries / کھاتہ';
    if(c?.name==='Cash Account'&&['CASH-001','CASH-SYS-001'].includes(c.code))cash+=v;
    else if(r.bankId&&c?.code==='BANK-'+r.bankId&&c.name.startsWith('Bank Account -'))bank+=v;
    else return 'Check cash/bank account / کیش یا بینک';
  }
  return cash&&bank&&cash+bank===Math.round(Number(r.amount)*100)?'':'Cash/bank mismatch / کیش یا بینک';
}
