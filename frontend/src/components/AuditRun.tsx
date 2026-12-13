import { useRef, useState } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../api/client";

type Run={id:number;position:number;total:number;calls:number;cost:number;status:string};
const key=["matching-run"];
const path="/matching/runs";
export function AuditRun(){
  const client=useQueryClient();
  const running=useRef(false);
  const [active,setActive]=useState(false);
  const [error,setError]=useState(false);
  const {data:run,isLoading}=useQuery({queryKey:key,queryFn:async()=>(await apiClient.get<Run|null>(path+"/latest")).data,refetchOnWindowFocus:false});
  const unfinished=run && ["running","paused"].includes(run.status);
  async function execute(action:string){
    const proceed=action==="start"||action==="resume";
    running.current=proceed;
    setActive(proceed);
    setError(false);
    try{
      const response=await apiClient.post<Run>(action==="start"?path:path+"/"+run?.id+"/control?action="+action);
      let current=response.data;
      client.setQueryData(key,current);
      while(proceed && running.current && current.status==="running"){
        current=(await apiClient.post<Run>(path+"/"+current.id+"/step?position="+current.position)).data;
        if(running.current)client.setQueryData(key,current);
      }
    }catch{setError(true)}
    finally{
      running.current=false;setActive(false);
      await client.invalidateQueries({queryKey:key});
      await client.invalidateQueries({queryKey:["matching"]});
    }
  }
  return <article>
    <strong>Check existing matches</strong>
    <p>Uses your configured metadata and AI providers. No files are reassigned. Keep this page open or resume later.</p>
    {run&&<p role="status">{run.position} / {run.total} · {run.total?Math.floor(run.position*100/run.total):100}% · {run.calls} model requests · estimated ${run.cost.toFixed(4)} · {run.status==="running"&&!active?"ready to resume":run.status}</p>}
    {error&&<p role="alert">Analysis interrupted. Retry to continue.</p>}
    {!unfinished?<button disabled={active||isLoading} onClick={()=>void execute("start")}>Analyze unlocked files</button>:<>
      <button onClick={()=>void execute(active?"pause":"resume")}>{active?"Pause":"Resume"}</button>
      <button onClick={()=>void execute("cancel")}>Cancel</button>
    </>}
  </article>
}
