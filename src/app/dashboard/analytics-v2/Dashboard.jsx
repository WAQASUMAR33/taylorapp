"use client";
import {useEffect,useRef} from "react";
import {useRouter} from "next/navigation";
import {mount} from "./view.mjs";
export default function Dashboard({payload}){
  const root=useRef(null);
  const filters=useRef({});
  const router=useRouter();
  useEffect(()=>{
    const refresh=()=>router.refresh();
    const host=root.current;
    let deferred=false,timer;
    const onVisible=()=>{
      clearTimeout(timer);
      if(document.visibilityState!=="visible")return;
      timer=setTimeout(()=>{
      if(host.querySelector("dialog[open] .ownerList,dialog[open] .caseList"))deferred=true;
      else refresh();
      },350);
    };
    const onClose=()=>{if(deferred){deferred=false;refresh()}};
    host.addEventListener("close",onClose,true);
    const dispose=mount(root.current,JSON.parse(payload),refresh,filters.current);
    document.addEventListener("visibilitychange",onVisible);
    return ()=>{
      document.removeEventListener("visibilitychange",onVisible);
      host.removeEventListener("close",onClose,true);
      clearTimeout(timer);
      dispose();
    };
  },[payload,router]);
  return <div ref={root} className="grv2" lang="en"/>;
}
