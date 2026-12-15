import {getServerSession} from "next-auth";
import {authOptions} from "@/lib/auth";
import prisma from "@/lib/prisma";
import {checkPermission} from "@/lib/permissions";
import {reviewData} from "../reviewData";

export async function POST(req){
  if(!req.headers.get("content-type")?.startsWith("application/json") ||
     req.headers.get("x-review-action")!=="1")return new Response(null,{status:400});
  const session=await getServerSession(authOptions);
  const id=Number(session?.user?.id);
  const actor=Number.isSafeInteger(id)&&id>0&&await prisma.user.findUnique({
    where:{id},select:{role:true,isActive:true,permissions:true}
  });
  if(!actor?.isActive||actor.role!=="ADMIN"||!checkPermission(actor,"analytics-v2","view"))
    return new Response(null,{status:403});
  const body=await req.json();
  if(!/^[a-f0-9]{64}$/.test(body?.key)||typeof body?.clear!=="boolean")
    return new Response(null,{status:400});
  const data=await reviewData();
  const target=[...data.orders,...data.issues.map(r=>r[4])].find(b=>b?.alertKey===body.key);
  if(!target||target.cleared===body.clear)return new Response(null,{status:409});
  if(body.clear){
    await prisma.$executeRaw`INSERT IGNORE INTO grace_alert_reviews (alertKey,recordRef,actorId)
      VALUES (${body.key},${String(target.no)},${id})`;
  }else{
    await prisma.$executeRaw`DELETE FROM grace_alert_reviews WHERE alertKey=${body.key}`;
  }
  return Response.json({ok:true});
}
