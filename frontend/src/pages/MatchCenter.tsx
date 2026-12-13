import { useArtworkUrl } from "../hooks/useArtworkUrl";
import { AuditRun } from "../components/AuditRun";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { apiClient } from "../api/client";
import { ingestWork, searchMetadata } from "../api/endpoints";
import type { WorkType, ExternalSearchResult } from "../types/api";
import "./series.css";

type Target = { tmdb_id?:number; poster?:string; overview?:string; id?: number; title: string; year: number | null; work_type: WorkType };
type Row = Target & {
  downloads:number; file_id: number; work_id: number; path: string; current: string; current_year: number | null;
  season: number | null; episodes: number[]; absolute: number | null; state: string;
  evidence: {confirmed?:boolean;reason?: string; suggestion?: number; confidence?: number};
};
type Check = {reason:string;confirmed:boolean;search:string;queries:{title:string;year:number|null;results:number}[];candidates:{tmdb_id:number;title:string;year:number|null}[]};
type Audit = {files: Row[]; targets: Target[]; undo_id: number | null};
type Images = {ready:number;total:number;missing:{kind:string;item_id:number}[]};
type Preview = {artwork:Images|null;cleanup:Record<string,string>;downloads:number;transfers:number[];token: string; count: number; personal_stays_on: string[]};
export function MatchCenter() {
  const artwork=useArtworkUrl();
  const client = useQueryClient();
  const audit = useQuery({queryKey:["matching"], queryFn:async ()=>(await apiClient.get<Audit>("/matching/proposals")).data});
  const [cleanup,setCleanup]=useState(true);
  const [transfer,setTransfer]=useState(false);
  const [filter,setFilter]=useState("attention");
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState<Row[]>([]);
  const [local,setLocal]=useState(false);
  const [check,setCheck]=useState<Check>();
  const [target,setTarget]=useState<Target>({title:"",year:null,work_type:"SHOW"});
  const [remote,setRemote]=useState<ExternalSearchResult[]>([]);
  const [preview,setPreview]=useState<Preview>();
  const [busy,setBusy]=useState(false);
  const [pendingImages,setImages]=useState<Images>();
  const [message,setMessage]=useState("");
  const [page,setPage]=useState(0);
  const files=audit.data?.files ?? [];
  const old=audit.data?.targets.find(t=>t.id===selected[0]?.work_id);
  const destination=audit.data?.targets.find(t=>t.id===target.id);
  const visible=files.filter(f=>(filter==="all" || (filter==="downloaded" ? f.downloads>0 : filter==="attention" ? !["verified","locked"].includes(f.state) : filter===f.state))
    && [f.path,f.current,f.title].join(" ").toLowerCase().includes(search.toLowerCase()));
  function choose(rows:Row[]) {
    setPreview(undefined);setRemote([]);setTransfer(false);setImages(undefined);setSelected(rows);
    if(rows.length){
      const {title,year,work_type}=rows[0];
      setTarget({title,year,work_type});
    }
    setLocal(false);setCheck(undefined);
  }
  function review(row:Row){
    choose([row]);window.scrollTo(0,0);
    void act(async()=>{
      setMessage("Checking TMDB · "+row.title+" "+(row.year??""));
      const result=(await apiClient.post<Check>("/matching/proposals/"+row.file_id+"/check",null,{timeout:180000})).data;
      setMessage("");setCheck(result);
      setRemote(result.candidates.map(c=>({...c,release_year:c.year,work_type:row.work_type})));
      await audit.refetch();
    });
  }
  async function act(fn:()=>Promise<void>){
    setBusy(true);setMessage("");
    try{await fn()}catch(err:any){setMessage(err.response?.data?.error?.message || "Check the selected files, season and episode numbers.")}
    finally{setBusy(false)}
  }
  async function reload(){
    choose([]); await client.invalidateQueries();setMessage("Catalog updated. Original files have not moved.");
  }
  const plan={title:target.title,work_type:target.work_type,year:target.year,remove_unused:cleanup,transfer_history:target.work_type==="SHOW"&&transfer,target_id:target.id,files:selected.map(row=>({file_id:row.file_id,...(target.work_type==="SHOW"?{season:row.season,episodes:row.episodes,absolute:row.absolute}:{})}))};
  const update=(patch:Partial<Target>)=>{setLocal(false);setTarget({...target,id:undefined,...patch});setPreview(undefined);setRemote([])};
  const edit=(file:Row,patch:Partial<Row>)=>{
    setPreview(undefined);
    setSelected(selected.map(r=>r===file?{...r,...patch}:r));
  };
  return <section className="series-panel match">
    <Link to="/library">← Library</Link>
    <h1>Match Center</h1>
    <p>Review local filenames and current matches. Changes require a preview. No files are moved or renamed.</p>
    {message && <p role="status">{message}</p>}
    {audit.isError && <p role="alert">Could not read the catalog. Check the database migration.</p>}
    <AuditRun/><fieldset disabled={busy}>
      <div className="series-actions">
        <button onClick={()=>void audit.refetch()}>Refresh local inventory</button>
        {audit.data?.undo_id && <button onClick={()=>window.confirm("Undo the last match?") && void act(async()=>{await apiClient.post("/matching/changes/"+audit.data.undo_id+"/undo");await reload()})}>Undo last match</button>}
      </div>
      {pendingImages && pendingImages.missing.length>0 && <article>
        <p>Replacement artwork · {pendingImages.ready} of {pendingImages.total} already cached. Track downloads in Offline artwork.</p>
        <button onClick={()=>void act(async()=>{
          await apiClient.post("/metadata/artwork/queue",{items:pendingImages.missing,concurrency:4});
          await client.invalidateQueries({queryKey:["artwork-queue"]});setImages(undefined);setMessage("Missing images submitted to Offline artwork.");
        })}>Download only missing images ({pendingImages.missing.length})</button>
        <button onClick={()=>setImages(undefined)}>Later</button>
      </article>}
      {selected.length>0 && <article>
        <h2>Review {selected.length} files</h2>
        {check&&<div role="status"><strong>{check.confirmed?"Keep current match":"Current match unchanged"}</strong>
          <p>{check.reason}</p>
          {check.queries.map(q=><p key={q.title+"-"+q.year}>TMDB · {q.title} · {q.year??"all years"} · {q.results} results</p>)}
        </div>}
        <div className="match-comparison">{[old,destination].map((t,index)=><article key={index}>
          {index&&!t&&!local?<p>Current match retained until you choose a replacement.</p>:<>
          <strong>{index?"Replacement":selected.length>1?"First current match":"Current match"}</strong>
          {t?.poster && <img alt="" width={92} src={artwork(t.poster,"w92")}/>}
          <p>{t?.title??target.title} {t?t.year:target.year} · {t?.tmdb_id?"TMDB #"+t.tmdb_id:"Local"}</p>
          <p>{t?.overview}</p></>}
        </article>)}</div>
        <div className="series-actions">
          <select aria-label="Type" value={target.work_type} onChange={e=>update({work_type:e.target.value as WorkType})}><option value="MOVIE">Movie</option><option value="SHOW">Series</option></select>
          <input aria-label="Title" value={target.title} onChange={e=>update({title:e.target.value})}/>
          <input aria-label="Year" type="number" placeholder="Year" value={target.year??""} onChange={e=>update({year:Number(e.target.value)||null})}/>
          <button onClick={()=>void act(async()=>setRemote(await searchMetadata(target.title,target.year??undefined,target.work_type)))}>Search TMDB</button>
        </div>
        <select aria-label="Destination" value={target.id??""} onChange={e=>update(audit.data?.targets.find(t=>t.id===Number(e.target.value))??{})}>
          <option value="">Choose an existing title…</option>
          {audit.data?.targets.filter(t=>t.work_type===target.work_type).map(t=><option key={t.id} value={t.id}>{t.title} · {t.year??"—"} · #{t.id}</option>)}
        </select>
        {!target.id&&<label><input type="checkbox" checked={local} onChange={e=>{setLocal(e.target.checked);setPreview(undefined)}}/>Create a new local title without provider metadata</label>}
        {remote.filter(r=>r.tmdb_id!==old?.tmdb_id||r.work_type!==old?.work_type).map(r=><button key={r.tmdb_id} onClick={()=>void act(async()=>{
          const work=await ingestWork(r.tmdb_id,target.work_type);
          await audit.refetch();update({title:work.title,year:work.release_year??null,id:work.id});
        })}>Import metadata · {r.title} ({r.release_year}) #{r.tmdb_id}</button>)}
        <div className="match-scroll">{selected.map(row=><div key={row.file_id} className="series-actions">
          <span>{row.path} · {row.current} {target.id||local?"→ "+target.title:"· unchanged"}</span>
          {target.work_type==="SHOW" && <>
            <label>Season <input type="number" min={0} value={row.season??""} onChange={e=>edit(row,{season:e.target.value===""?null:Number(e.target.value)})}/></label>
            <label>Episodes <input placeholder="1,2" defaultValue={row.episodes.join(",")} onChange={e=>edit(row,{episodes:e.target.value.split(",").map(Number)})}/></label>
          </>}
          <button onClick={()=>{setPreview(undefined);setSelected(selected.filter(x=>x!==row))}}>Remove</button>
        </div>)}</div>
        {target.work_type==="SHOW" && <label><input type="checkbox" checked={transfer} onChange={e=>{setTransfer(e.target.checked);setPreview(undefined)}}/>Move diary entries and copy rating and notes from single-file movie cards to empty episodes</label>}
        {!!destination?.tmdb_id && <label><input type="checkbox" checked={cleanup} onChange={e=>{setCleanup(e.target.checked);setPreview(undefined)}}/>Remove unused movie metadata when replacing with a matched title</label>}
        {preview ? <div>
          {preview.artwork && <p>Replacement artwork · {preview.artwork.ready}/{preview.artwork.total} on disk · {preview.artwork.missing.length} missing. Downloads are optional.</p>}
          <p>Keep all files, cached images and download history. {preview.downloads} completed downloads will follow their files.</p>
          {Object.keys(preview.cleanup).length>0 && <p role="alert">Remove old metadata · {Object.values(preview.cleanup).join(", ")}</p>}
          <p>Link and lock {preview.count} files to {target.title} {target.id?"#"+target.id:"(new local title)"}. A database backup will be created.</p>
          {preview.personal_stays_on.length>0 && <p role="alert">{preview.transfers.length ? "Transferring history for "+preview.transfers.length+" episodes. Original ratings, notes and lists remain on the old cards." : "Personal data stays on the original titles."} · {preview.personal_stays_on.join(", ")}</p>}
          <button onClick={()=>void act(async()=>{await apiClient.post("/matching/apply",{...plan,token:preview.token});await reload();setImages(preview.artwork??undefined)})}>Confirm & lock</button>
        </div> : <button disabled={!target.id&&!local} onClick={()=>void act(async()=>setPreview((await apiClient.post<Preview>("/matching/preview",plan)).data))}>Preview changes</button>}
        <button onClick={()=>choose([])}>Cancel</button>
      </article>}
      <div className="series-actions">
        <input placeholder="Search title or filename" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/>
        <select value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}>{["attention","all","downloaded","suspicious","review","unmatched","verified","locked"].map(k=><option key={k} value={k}>{k}</option>)}</select>
        <span>{visible.length} files</span>
        <button disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
        <button disabled={(page+1)*30>=visible.length} onClick={()=>setPage(page+1)}>Next</button>
      </div>
      {visible.slice(page*30,page*30+30).map(f=><article key={f.file_id}>
        <strong>{f.path}</strong> · {f.state} {f.downloads>0 && " · downloaded"}
        <p><Link to={"/works/"+f.work_id}>{f.current} {f.current_year}</Link> → {f.title} {f.year} · {f.work_type} {f.season!=null?" S"+f.season+" E"+f.episodes.join(", "):""}</p>
        <p>{f.evidence.reason} {f.evidence.suggestion && " · TMDB #"+f.evidence.suggestion}</p>
        {f.state!=="locked" && <>
          <button onClick={()=>review(f)}>Review</button>
          {f.evidence.suggestion && !f.evidence.confirmed && <button onClick={()=>void act(async()=>{
            const work=await ingestWork(f.evidence.suggestion!,f.work_type);
            await audit.refetch();choose([f]);setTarget({id:work.id,title:work.title,year:work.release_year??null,work_type:f.work_type});window.scrollTo(0,0);
          })}>Load suggested metadata</button>}
          {f.work_type==="SHOW" && <button onClick={()=>{choose(files.filter(x=>x.state!=="locked" && x.work_type===f.work_type && x.title===f.title && x.year===f.year));window.scrollTo(0,0)}}>Group by series</button>}
        </>}
        <button onClick={()=>void act(async()=>{await apiClient.put("/matching/locks/"+f.file_id,null,{params:{locked:f.state!=="locked"}});await reload()})}>{f.state==="locked"?"Unlock":"Keep & lock"}</button>
      </article>)}
    </fieldset>
  </section>;
}
