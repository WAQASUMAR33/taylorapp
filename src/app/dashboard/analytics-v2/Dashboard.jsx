"use client";
import {useEffect,useRef} from "react";
import {useRouter} from "next/navigation";
import {mount} from "./view.mjs";
export default function Dashboard({data}){
  const root=useRef(null);
  const filters=useRef({});
  const router=useRouter();
  useEffect(()=>{
    const refresh=()=>router.refresh();
    const onVisible=()=>{ if(document.visibilityState==="visible") refresh(); };
    const dispose=mount(root.current,data,refresh,filters.current);
    document.addEventListener("visibilitychange",onVisible);
    return ()=>{
      document.removeEventListener("visibilitychange",onVisible);
      dispose();
    };
  },[data,router]);
  return <div ref={root} className="grv2" lang="en"/>;
}
