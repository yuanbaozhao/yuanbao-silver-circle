(function(){
  "use strict";
  const input=document.getElementById("query"), status=document.getElementById("search-status");
  const list=document.getElementById("search-results"), more=document.getElementById("search-more");
  const query=(new URLSearchParams(window.location.search).get("q")||"").trim();
  input.value=query;
  if (!query) return;
  const normalized=value=>String(value||"").normalize("NFKC").toLocaleLowerCase("zh-CN");
  const terms=normalized(query).split(/\s+/).filter(Boolean);
  const validPath=path=>typeof path==="string" && (/^\/(?:[a-zA-Z0-9_\/-]+\.html)?$/.test(path)) && !path.includes("//");
  const getJson=async url=>{
    const response=await fetch(url,{credentials:"same-origin"});
    if(!response.ok) throw new Error("Index unavailable");
    const items=await response.json();
    if(!Array.isArray(items)) throw new Error("Invalid index");
    return items;
  };
  const score=item=>{
    const title=normalized(item.title), summary=normalized(item.summary), headings=normalized(item.headings), text=normalized(item.text);
    let score=0;
    for(const term of terms){
      const s=(title.includes(term)?10:0)+(headings.includes(term)?5:0)+(summary.includes(term)?4:0)+(text.includes(term)?1:0);
      if(!s) return 0;
      score+=s;
    }
    return score;
  };
  const snippet=item=>{
    let text=String(item.summary||item.text||"");
    if(!terms.some(term=>normalized(text).includes(term)) && item.text){
      const full=String(item.text);
      const positions=terms.map(term=>normalized(full).indexOf(term)).filter(pos=>pos>=0);
      if(positions.length){
        const start=Math.max(0,Math.min(...positions)-30);
        text=(start?"…":"")+full.slice(start,start+150)+(full.length>start+150?"…":"");
      }
    }
    return text.slice(0,210)+(text.length>210?"…":"");
  };
  function draw(results,limit){
    list.replaceChildren();
    const frag=document.createDocumentFragment();
    for(const item of results.slice(0,limit)){
      const li=document.createElement("li"), h3=document.createElement("h3"), a=document.createElement("a");
      a.href=item.path; a.textContent=item.title; h3.append(a); li.append(h3);
      const p=document.createElement("p"); p.textContent=snippet(item); li.append(p);
      if(item.date){const date=document.createElement("small");date.textContent=item.date;li.append(date);}
      frag.append(li);
    }
    list.append(frag); more.hidden=limit>=results.length;
  }
  status.textContent="正在查找资料…";
  Promise.allSettled([getJson("assets/search-index.json"),getJson("news-data.json")]).then(([index,news])=>{
    if(index.status!=="fulfilled" && news.status!=="fulfilled"){
      status.textContent="暂时无法加载索引，请稍后重试，或从首页浏览各栏目。";return;
    }
    const merged=new Map((index.status==="fulfilled"?index.value:[]).filter(item=>validPath(item.path)).map(item=>[item.path,item]));
    // New weekly issues remain searchable as soon as the public news data is updated.
    if(news.status==="fulfilled") for(const item of news.value){
      const path="/news/"+String(item.filename||"");
      if(validPath(path) && !merged.has(path)) merged.set(path,{path,title:item.title||("银发资讯第"+item.issue+"期"),summary:item.summary||"",date:item.date||"",text:(item.tags||[]).join(" ")});
    }
    const results=Array.from(merged.values()).map(item=>({item,score:score(item)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||String(b.item.date||"").localeCompare(String(a.item.date||""))).map(x=>x.item);
    status.textContent=results.length?"找到 "+results.length+" 条相关资料":"没有找到相关资料，试试更短的关键词或同义词。";
    if(index.status!=="fulfilled") status.textContent+="（资料索引暂不可用，仅显示资讯匹配结果。）";
    let limit=20;draw(results,limit);
    more.addEventListener("click",()=>{limit+=20;draw(results,limit);});
  }).catch(()=>{status.textContent="搜索暂时不可用，请刷新页面重试。";});
})();
