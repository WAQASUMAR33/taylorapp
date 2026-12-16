"use client";
import {useState,useEffect,useRef} from "react";
import {Button,Dialog,DialogTitle,DialogContent,DialogActions,IconButton} from "@mui/material";
import {Camera} from "lucide-react";

export function matchesCode(products,code){
 const key=String(code??"").trim().toLowerCase();
 return key?(products||[]).filter(p=>[p.sku,p.barcode].some(v=>String(v??"").trim().toLowerCase()===key)):[];
}
export default function ProductCamera({products,onPick,stock,action="Select product",compact=false,disabled=false}){
 const [mode,setMode]=useState("off"),[code,setCode]=useState(""),[error,setError]=useState("");
 const video=useRef(null),session=useRef(null),busy=useRef(false);
 function stop(){
  const s=session.current;
  session.current=null;
  if(!s)return;
  clearTimeout(s.timer);
  clearTimeout(s.timeout);
  s.stream?.getTracks().forEach(t=>t.stop());
  if(video.current)video.current.srcObject=null;
 }
 function close(){stop();setMode("off")}
 useEffect(()=>{
  const hide=()=>{if(document.hidden&&session.current){stop();setMode("off")}};
  document.addEventListener("visibilitychange",hide);
  return ()=>{document.removeEventListener("visibilitychange",hide);stop()};
 },[]);
 async function start(){
  stop();busy.current=false;setCode("");setError("");setMode("scan");
  const s={};session.current=s;
  function fail(message){
   if(session.current!==s)return;
   stop();setError(message);setMode("error");
  }
  if(!navigator.mediaDevices?.getUserMedia)return fail("Open staging over HTTPS in Safari or Chrome, or use manual search.");
  s.timeout=setTimeout(()=>fail("No clear label found. Try again in brighter light or use manual search."),45000);
  try{
   const decoder=import("./graceCode128.mjs").then(m=>m.frame,()=>null);
   const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}}});
   if(session.current!==s){stream.getTracks().forEach(t=>t.stop());return}
   s.stream=stream;
   const frame=await decoder;
   if(session.current!==s)return;
   if(!frame)return fail("Scanner could not load. Check your connection and retry.");
   const canvas=document.createElement("canvas");
   let last="",hits=0;
   function tick(){
    if(session.current!==s)return;
    try{
     const el=video.current;
     if(el&&!el.srcObject){
      el.srcObject=stream;
      el.play().catch(()=>fail("Camera preview unavailable. Close other camera apps and retry."));
     }
     if(el?.readyState>=2){
      const value=frame(el,canvas);
      if(value){
       hits=value===last?hits+1:1;last=value;
       if(hits>=2){stop();setCode(value);setMode("review");return}
      }else hits=0;
     }
     s.timer=setTimeout(tick,140);
    }catch{fail("Couldn't read the camera. Try again or type the product code.")}
   }
   tick();
  }catch(e){fail(e.name==="NotAllowedError"?"Allow camera access in this site's browser settings and try again.":"Camera unavailable. Check permissions or use manual search.")}
 }
 const found=matchesCode(products,code),p=found.length===1?found[0]:null;
 const available=p&&stock?stock(p):null;
 const valid=products===undefined||!!p;
 return <>
  {compact?<IconButton type="button" disabled={disabled} aria-label="Scan product" onClick={start}><Camera size={20}/></IconButton>:
  <Button type="button" disabled={disabled} variant="outlined" startIcon={<Camera size={18}/>} onClick={start} sx={{minHeight:44,textTransform:"none",whiteSpace:"nowrap",borderRadius:2}}>Scan product</Button>}
  <Dialog open={mode!=="off"} onClose={close} maxWidth="xs" fullWidth aria-label="Product camera" onKeyDown={e=>e.stopPropagation()}>
   <DialogTitle>{mode==="review"?"Check product":"Scan product · بارکوڈ اسکین کریں"}</DialogTitle>
   <DialogContent>
   {mode==="scan"&&<>
    <div style={{position:"relative",background:"#112b28",borderRadius:12,overflow:"hidden"}}>
     <video ref={video} muted playsInline autoPlay style={{display:"block",width:"100%",height:"min(44dvh,340px)",objectFit:"contain"}}/>
     <div style={{position:"absolute",left:"4%",right:"4%",top:"50%",borderTop:"2px solid #34e3ac"}}/>
    </div>
    <p>Hold one label horizontally across the green line. Keep both ends visible.</p>
    <small>CODE128 · Camera images stay on this device.</small>
   </>}
   {error&&<p role="alert">{error}</p>}
   {mode==="review"&&<div style={{overflowWrap:"anywhere"}}><code>{code}</code>
    {p&&<><h3>{p.name}</h3><p>SKU {p.sku} {p.unitPrice!=null&&" · Rs. "+Number(p.unitPrice).toLocaleString("en-PK")}</p></>}
    {available!==null&&<p>Available stock · {available}</p>}
    {!valid&&<p role="alert">{found.length?"Multiple matches. Select the product manually.":"No product matches this label. Try again or use manual search."}</p>}
    {action==="Add 1"&&available<1&&<p>Insufficient branch stock.</p>}
   </div>}
   </DialogContent>
   <DialogActions>
    <Button type="button" onClick={close}>Cancel</Button>
    {mode!=="scan"&&<Button type="button" onClick={start}>Retry</Button>}
    {mode==="review"&&valid&&<Button variant="contained" type="button" disabled={disabled||(action==="Add 1"&&!(available>=1))} onClick={()=>{
     if(busy.current)return;
     busy.current=true;close();onPick(p,code);
    }}>{action}</Button>}
   </DialogActions>
  </Dialog>
 </>;
}
