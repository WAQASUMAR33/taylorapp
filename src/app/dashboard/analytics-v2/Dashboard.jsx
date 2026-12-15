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
    const host=root.current;
    let deferred=false;
    const onVisible=()=>{
      if(document.visibilityState!=="visible")return;
      if(host.querySelector("dialog[open] .ownerList,dialog[open] .caseList"))deferred=true;
      else refresh();
    };
    const onClose=()=>{if(deferred){deferred=false;refresh()}};
    host.addEventListener("close",onClose,true);
    const dispose=mount(root.current,data,refresh,filters.current);
    document.addEventListener("visibilitychange",onVisible);
    return ()=>{
      document.removeEventListener("visibilitychange",onVisible);
      host.removeEventListener("close",onClose,true);
      dispose();
    };
  },[data,router]);
  return <div ref={root} className="grv2" lang="en"/>;
}
