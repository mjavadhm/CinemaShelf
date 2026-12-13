import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../api/client";
import { usePlaybackLaunch } from "../hooks/usePlaybackLaunch";
import { useArtworkUrl } from "../hooks/useArtworkUrl";
import "../pages/series.css";

type Personal = { rating:number|null; notes:string|null };
type Episode = Personal & {
  id:number; number:number; season:number; absolute:number|null; title:string;
  still:string; overview:string; air_date:string; runtime:number; score:number;
  availability:string; upcoming:boolean; queued:boolean; watched:boolean; history:string[];
  files:{id:number; name:string; status:string; drive:string; shared:boolean}[];
};
type Season = Personal & {number:number; poster:string; episodes:Episode[]; expected:number|null};
type Inventory = {
  seasons:Season[]; total:number; watched:number; owned:number; next_episode_id:number|null;
  caught_up:boolean; complete_list:boolean; status:string; is_anime:boolean; is_miniseries:boolean; numbering:string;
};
const label=(e:Episode)=> "S"+String(e.season).padStart(2,"0")+"E"+String(e.number).padStart(2,"0");

export function SeriesPanel({workId,onlineMetadata}:{workId:number;onlineMetadata:boolean}){
  const base="/shows/"+workId;
  const client=useQueryClient();
  const artwork=useArtworkUrl();
  const {openMediaFile}=usePlaybackLaunch();
  const query=useQuery({queryKey:["series",workId],queryFn:async()=>(await apiClient.get<Inventory>(base+"/overview")).data});
  const [selected,select]=useState<number>();
  const [filter,setFilter]=useState("all");
  const [date,setDate]=useState("");
  const [undo,setUndo]=useState<number>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const data=query.data;
  if(!data) return <p>{query.isError?"Series unavailable. Check the database migration.":"Loading episodes…"}</p>;
  const all=data.seasons.flatMap(s=>s.episodes);
  const next=all.find(e=>e.id===data.next_episode_id);
  const season=data.seasons.find(s=>s.number===(selected??next?.season))??data.seasons[0];
  const aired=(rows:Episode[])=>rows.filter(e=>!e.upcoming);
  const regular=aired(all).filter(e=>e.season>0);
  const absent=aired(season?.episodes??[]).filter(e=>e.availability==="absent"&&!e.queued);
  async function run(fn:()=>Promise<unknown>){
    setBusy(true);setMessage("");
    try{await fn()}
    catch(err:any){setMessage(err.response?.data?.error?.message || "Action failed. Refresh and check your selection.")}
    finally{await client.invalidateQueries({queryKey:["series",workId]});setBusy(false)}
  }
  function edit(payload:object){
    void run(async()=>{await apiClient.patch(base+"/personal",payload);await client.invalidateQueries({queryKey:["personal-record"]})});
  }
  function personal(row:Personal,target:object){
    return <details><summary>My rating {row.rating??"—"} · Notes</summary>
      <form className="series-actions" key={JSON.stringify(row.notes)+row.rating} onSubmit={event=>{
        event.preventDefault();
        const fields=new FormData(event.currentTarget);
        edit({...target,rating:fields.get("rating")?Number(fields.get("rating")):null,notes:fields.get("notes")||null});
      }}>
        <input aria-label="Rating" name="rating" type="number" min="0" max="10" step=".5" defaultValue={row.rating??""}/>
        <textarea name="notes" placeholder="Personal notes" maxLength={5000} defaultValue={row.notes??""}/>
        <button>Save</button>
      </form></details>
  }
  function watch(rows:Episode[],action="watch"){
    if(!rows.length)return;
    void run(async()=>{
      const body={ids:rows.map(e=>e.id),action,watched_date:date||null};
      const {data:preview}=await apiClient.post(base+"/watch/preview",body);
      if(!preview.count)return setMessage("Already up to date.");
      if(!window.confirm(action+" · "+preview.count+" episode(s) · "+(date||"no diary entry")+"?"))return;
      const result=await apiClient.post(base+"/watch/apply",{...body,token:preview.token});
      setUndo(result.data.change_id);
      await client.invalidateQueries({queryKey:["watch-status"]});
    });
  }
  return <section className="series-panel">
    <h2>Episodes</h2>
    <p>{data.watched} watched · {data.owned} on disk · {data.total} {data.complete_list?"aired":"known regular episodes · incomplete catalog"}</p>
    {data.total>0 && <progress aria-label="Watched" value={data.watched} max={data.total}/>}
    {message && <p role="alert">{message}</p>}
    <fieldset disabled={busy}>
      <div className="series-actions">
        {next?<button onClick={()=>{select(next.season);setFilter("all");requestAnimationFrame(()=>document.getElementById("ep-"+next.id)?.scrollIntoView({block:"center"}))}}>Next · {label(next)} · {next.availability}</button>:data.caught_up?"Caught up":null}
        <select aria-label="Series status" value={data.status} onChange={e=>edit({status:e.target.value})}>
          {["UNWATCHED","WATCHLIST","WATCHING","ON_HOLD","DROPPED","COMPLETED"].map(s=><option key={s}>{s}</option>)}
        </select>
        <button aria-pressed={data.is_anime} onClick={()=>edit({is_anime:!data.is_anime})}>Anime</button>
        <button aria-pressed={data.is_miniseries} onClick={()=>edit({is_miniseries:!data.is_miniseries})}>Miniseries</button>
        <button aria-pressed={data.numbering==="absolute"} onClick={()=>edit({numbering:data.numbering==="absolute"?"season":"absolute"})}>Absolute numbers</button>
      </div>
      {data.seasons.map(s=><button key={s.number} aria-pressed={season===s} onClick={()=>{select(s.number);setFilter("all")}}>{s.number?"Season "+s.number:"Specials"} · {s.episodes.filter(e=>e.watched).length}/{s.expected??s.episodes.length}</button>)}
      {!season && <p>No seasons yet. Refresh metadata or review files in Match Center.</p>}
      {season && <article key={season.number}>
        {season.poster && <img alt="" width={92} src={artwork(season.poster,"w92")}/>}
        {personal(season,{season:season.number})}
        <div className="series-actions">
          <label>Diary date <input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
          <button onClick={()=>watch(aired(season.episodes))}>Mark season</button>
          <button onClick={()=>watch(regular)}>Mark all regular episodes</button>
          {undo && <button onClick={()=>void run(async()=>{await apiClient.post(base+"/watch/"+undo+"/undo");setUndo(undefined)})}>Undo last watch change</button>}
          {onlineMetadata && <button onClick={()=>void run(()=>apiClient.post(base+"/seasons/"+season.number+"/refresh"))}>Fetch episode list</button>}
          <select aria-label="Episode filter" value={filter} onChange={e=>setFilter(e.target.value)}>
            {["all","unwatched","available","offline","missing","absent","upcoming"].map(f=><option key={f}>{f}</option>)}
          </select>
        </div>
        {!!absent.length && <details><summary>Plan downloads · {absent.length} without files</summary>
          <form onSubmit={event=>{
            event.preventDefault();
            const fields=new FormData(event.currentTarget);
            const entries=absent.filter(e=>fields.has("pick"+e.id)).map(e=>({episode_id:e.id,url:fields.get("url"+e.id)||null}));
            if(!entries.length)return setMessage("Select episodes first.");
            void run(async()=>{
              const body={entries,schedule:fields.get("schedule"),mode:fields.get("mode"),quality:fields.get("quality"),preference:fields.get("preference")};
              const preview=(await apiClient.post(base+"/downloads/preview",body)).data;
              const summary=preview.entries.map((r:any)=>[label(absent.find(e=>e.id===r.episode_id)!),r.method,r.quality].join(" ")).join("\n");
              if(window.confirm("Queue "+body.schedule+"?\n"+summary)){
                const result=await apiClient.post(base+"/downloads/apply",{...body,...preview});
                setMessage(result.data.tasks.length+" transfers submitted.");
              }
            })
          }}>
            <p>Enter one direct URL per episode or leave blank to choose from saved episode releases.</p>
            {absent.map(e=><div key={e.id}><label><input name={"pick"+e.id} type="checkbox"/>{label(e)}</label><input name={"url"+e.id} type="url" placeholder="Direct URL"/></div>)}
            <select name="schedule" aria-label="Schedule"><option>night</option><option>now</option></select>
            <select name="mode" aria-label="Mode"><option>auto</option><option>smart</option></select>
            <input name="quality" aria-label="Quality" required defaultValue="1080p"/>
            <input name="preference" placeholder="Quality preferences"/>
            <button>Preview downloads</button>
          </form>
        </details>}
        {season.episodes.filter(e=>filter==="all"||(filter==="unwatched"?!e.watched:filter==="upcoming"?e.upcoming:filter===e.availability&&!e.upcoming)).map(e=>
          <article id={"ep-"+e.id} key={e.id}>
            <strong>{e.watched?"✓ ":""}{data.numbering==="absolute"&&e.absolute?"#"+e.absolute+" · ":""}{label(e)} {e.title}</strong>
            <p>{[e.upcoming?"Upcoming":e.availability,e.queued?"Queued":"",e.air_date,e.runtime&&e.runtime+" min",e.score&&"★ "+e.score].filter(Boolean).join(" · ")}</p>
            {(e.overview||e.still)&&<details><summary>Show synopsis</summary>{e.still&&<img loading="lazy" width={300} src={artwork(e.still,"w300")} alt=""/>}<p>{e.overview}</p></details>}
            {e.files.map(f=><div className="series-actions" key={f.id}><span>{f.name} · {f.drive} · {f.status}{f.shared?" · shared file":""}</span><button disabled={f.status!=="available"} onClick={()=>void run(()=>openMediaFile(f.id))}>Play</button></div>)}
            {!e.upcoming && <div className="series-actions">
              <button onClick={()=>watch([e],e.watched?"unwatch":"watch")}>{e.watched?"Mark unseen":"Mark watched"}</button>
              {e.watched&&<button disabled={!date} onClick={()=>watch([e],"rewatch")}>Rewatch with date</button>}
              {!!e.season&&<button onClick={()=>watch(regular.slice(0,regular.indexOf(e)+1))}>Watched through here</button>}
            </div>}
            {e.history.length>0&&<p>Diary · {e.history.join(", ")}</p>}
            {personal(e,{episode_id:e.id})}
          </article>)}
      </article>}
    </fieldset>
  </section>
}
