import {createHash} from "node:crypto";
import prisma from "@/lib/prisma";
import {calculateReceivingSummary} from "@/lib/receivingBreakdown";
import {rosterMap} from "./guide.mjs";
import {loadProfitReport} from "./report.mjs";
import {since} from "./totals.mjs";

export async function reviewData(){
 const {data}=await loadProfitReport(prisma,rosterMap,calculateReceivingSummary);
 const seen=new Set((await prisma.$queryRaw`SELECT alertKey FROM grace_alert_reviews`).map(x=>x.alertKey));
 function mark(record,signature){
   record.alertKey=createHash("sha256").update(JSON.stringify(signature)).digest("hex");
   record.cleared=seen.has(record.alertKey);
 }
 for(const b of data.orders)if(b.date>=since&&b.flags.length){
   mark(b,["booking",b.id,b.no,b.code,b.date,b.state,b.bill,b.paid,b.due,b.transferred,
     b.flags.slice().sort(),b.product,b.sewing,b.suits,b.units,b.events.map(e=>[e.receiptId,e.ref,e.value,e.date]).sort()]);
 }
 for(const row of data.issues)if(row[3]>=since){
   const meta={no:row[1]};
   mark(meta,["return",...row]);
   row.push(meta);
 }
 return data;
}
