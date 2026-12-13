import {calculateReceivingSummary} from "@/lib/receivingBreakdown";
import {rosterMap} from "./guide.mjs";
import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { checkPermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { loadProfitReport } from "./report.mjs";
import Dashboard from "./Dashboard";
import "./analytics-v2.css";

export const dynamic = "force-dynamic";
export const metadata = { title:"Analytics V2 • Grace Tailors" };

export default async function AnalyticsV2(){
  const session=await getServerSession(authOptions);
  const id=Number(session?.user?.id);
  if(!Number.isSafeInteger(id)||id<=0) notFound();
  const actor=await prisma.user.findUnique({where:{id},select:{role:true,isActive:true,permissions:true}});
  if(!actor?.isActive||!checkPermission(actor,"analytics-v2","view")) notFound();
  const {data}=await loadProfitReport(prisma,rosterMap,calculateReceivingSummary);
  data.readOnly=actor.role!=="ADMIN";
  if(data.readOnly) for(const receipt of data.owner) receipt.canClassify=false;
  return <Dashboard data={data}/>;
}
