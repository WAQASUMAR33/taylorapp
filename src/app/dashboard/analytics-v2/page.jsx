import {reviewData} from "./reviewData";
import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { checkPermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import Dashboard from "./Dashboard";
import "./analytics-v2.css";

export const dynamic = "force-dynamic";
export const metadata = { title:"Analytics V2 • Grace Tailors" };

// Queue arrivals during a read for one NEW snapshot once it finishes.
let active=null,waiting=null;
function nextReport(){
  if(active){
    if(!waiting){
      const after=()=>{waiting=null;return nextReport()};
      waiting=active.then(after,after);
    }
    return waiting;
  }
  active=Promise.resolve().then(reviewData).finally(()=>{active=null});
  return active;
}
export default async function AnalyticsV2(){
  const session=await getServerSession(authOptions);
  const id=Number(session?.user?.id);
  if(!Number.isSafeInteger(id)||id<=0) notFound();
  const actor=await prisma.user.findUnique({where:{id},select:{role:true,isActive:true,permissions:true}});
  if(!actor?.isActive||!checkPermission(actor,"analytics-v2","view")) notFound();
  const start=Date.now();
  const data=await nextReport();
  console.info("[GraceSpeed] report including queue ms",Date.now()-start);
  const readOnly=actor.role!=="ADMIN";
  const owner=readOnly?data.owner.map(r=>({...r,canClassify:false})):data.owner;
  return <Dashboard payload={JSON.stringify({...data,owner,readOnly})}/>;
}
