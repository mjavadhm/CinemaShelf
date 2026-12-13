import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../api/client";

type Run = {
  id: number; position: number; total: number; calls: number; cost: number; status: string;
  current?: {title:string;year:number|null;file:string};
  previous?: {file:string;result:string;reason:string};
  counts?: Record<string,number>;
};
const key=["matching-run"];
const path="/matching/runs";
export function AuditRun(){
  const client=useQueryClient();
  const generation=useRef(0);
  const [active,setActive]=useState(false);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState(false);
  useEffect(()=>()=>{generation.current++},[]);
  const {data:run,isLoading}=useQuery({queryKey:key,queryFn:async()=>(await apiClient.get<Run|null>(path+"/latest")).data,refetchOnWindowFocus:false});
  const unfinished=run && ["running","paused"].includes(run.status);
  async function execute(action:string){
    const token=++generation.current;
    const proceed=action==="start"||action==="resume";
    setActive(proceed);
    setPending(true);
    setError(false);
    try{
      const response=await apiClient.post<Run>(action==="start"?path:path+"/"+run?.id+"/control?action="+action);
      if(generation.current!==token)return;
      setPending(false);
      let current=response.data;
      client.setQueryData(key,current);
      while(proceed && generation.current===token && current.status==="running"){
        current=(await apiClient.post<Run>(path+"/"+current.id+"/step?position="+current.position,null,{timeout:180000})).data;
        if(generation.current!==token)return;
        client.setQueryData(key,current);
        if(current.position%10===0)void client.invalidateQueries({queryKey:["matching"]});
      }
    }catch{if(generation.current===token)setError(true)}
    finally{
      if(generation.current===token){
        setActive(false);setPending(false);
        await Promise.all([client.invalidateQueries({queryKey:key}),client.invalidateQueries({queryKey:["matching"]})]);
      }
    }
  }
  return <article>
    <strong>Check existing matches</strong>
    <p>Checks unlocked files using configured providers. Keep this page open or resume later. No files are reassigned.</p>
    {run&&<>
      <progress value={run.position} max={run.total||1} aria-label="Files checked"/>
      <p>{run.position} / {run.total} · {run.total?Math.floor(run.position*100/run.total):100}% · {run.calls} model requests · estimated ${run.cost.toFixed(4)} · {run.status==="running"&&!active?"ready to resume":run.status}</p>
      {run.current&&<div role="status"><strong>{active?"Checking":"Next"} {run.position+1} of {run.total} · {run.current.title} {run.current.year}</strong><p dir="auto">{run.current.file}</p></div>}
      {run.previous&&<p>Last · {run.previous.file} · {run.previous.result} · {run.previous.reason}</p>}
      {run.counts&&<p>Confirmed {run.counts.verified||0} · Needs review {run.counts.review||0} · Search unavailable {run.counts.unavailable||0} · Skipped {run.counts.skipped||0}</p>}
    </>}
    {error&&<p role="alert">Analysis interrupted. Retry to continue.</p>}
    {!unfinished?<button disabled={pending||active||isLoading} onClick={()=>void execute("start")}>Analyze unlocked files</button>:<>
      <button disabled={pending} onClick={()=>void execute(active?"pause":"resume")}>{active?"Pause":"Resume"}</button>
      <button disabled={pending} onClick={()=>void execute("cancel")}>Cancel</button>
    </>}
  </article>
}
