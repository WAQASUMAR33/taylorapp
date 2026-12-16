export const waistOption = name => /^(?:(?:stitching|silai)\s+)?(?:waist[ -]?coat|waskot|wskot|واسکٹ|ویسٹ کوٹ)(?:\s+(?:stitching|silai|سلائی))?$/i.test(String(name||'').trim());
export function waist(item) {
    return String(item?.stitchingType).toUpperCase()==='WAISTCOAT' ||
        (item?.selectedOptions||[]).some(o=>waistOption(o.stitchingOption?.name));
}
export function pieces(i) {
    if(i.productId || ['CANCELLED','RETURNED'].includes(i.itemStatus)) return 0;
    return Math.max(0,Number(i.quantity??1)-Number(i.returnedQuantity||0));
}
export function garmentCounts(bookings) {
    const counts={filteredSuitCount:0,pendingSuitCount:0,coats:0,pendingCoats:0};
    for(const b of bookings) {
        if(['CANCELLED','RETURNED'].includes(b.status)) continue;
        for(const i of b.items||[]) {
            const coat=waist(i), n=pieces(i);
            counts[coat?'coats':'filteredSuitCount']+=n;
            if(i.itemStatus!=='DELIVERED') counts[coat?'pendingCoats':'pendingSuitCount']+=n;
        }
    }
    return counts;
}
const fields=['lambai','teera','gala','chaati','kamar','hip'].map(s=>'wskot_'+s);
export function ticketData(item,customer) {
    if(!waist(item)) return item;
    const source=fields.some(k=>String(item[k]??'').trim())?item:customer;
    return Object.fromEntries(fields.map(k=>[k,source?.[k]??'']));
}
export function heading(item,data) {
    if(!waist(item)) return 'Suit × '+pieces(item);
    return 'Waistcoat / واسکٹ × '+pieces(item)+(fields.every(k=>String(data[k]??'').trim())?'':' — Check missing measurements');
}
