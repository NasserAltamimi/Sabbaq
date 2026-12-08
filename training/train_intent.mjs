import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function trainIntent(viewsText, purchasesText) {
 const sessions=new Map(), orders=new Map();
 for(const line of viewsText.trim().split("\n")) {
   const [session,user,item,time,day]=line.split(";");
   if(!sessions.has(session))sessions.set(session,[]);
   sessions.get(session).push({item,time:Number(time),day});
 }
 for(const row of purchasesText.trim().split("\n").slice(1)) {
   const [session,user,time,day,order,item]=row.split(";");
   if(!sessions.has(session))continue;
   const previous=orders.get(session);
   const t=Number(time);
   if(!previous||day<previous.day||day===previous.day&&t<previous.time)orders.set(session,{time:t,day,items:new Set([item])});
   else if(day===previous.day&&t===previous.time)previous.items.add(item);
 }
 const groups=[];
 for(const [session, target] of orders) {
   const views=sessions.get(session).filter(v=>v.day===target.day&&v.time<target.time).sort((a,b)=>a.time-b.time);
   const exposures=new Map();
   for(const [i,v] of views.entries()) {
     const item=exposures.get(v.item)??{first:v.time,last:v.time,index:i,count:0,dwell:0};
     item.last=v.time;item.index=i;item.count++;
     const next=views[i+1];
     if(next)item.dwell=Math.max(item.dwell,Math.min(120,(next.time-v.time)/1000));
     exposures.set(v.item,item);
   }
   if(exposures.size<2)continue;
   const candidates=[...exposures].sort((a,b)=>b[1].index-a[1].index).slice(0,20);
   if(!candidates.some(([id])=>target.items.has(id)))continue;
   const last=views.at(-1).time;
   groups.push({ day:target.day,items:candidates.map(([id,e])=>({
     positive:target.items.has(id),
     features:[Math.log1p(e.count),Math.log1p(views.length-1-e.index),Math.log1p((last-e.last)/1000),
        Math.log1p((e.last-e.first)/1000),Math.log1p(e.dwell)]
   }))});
 }
 groups.sort((a,b)=>a.day.localeCompare(b.day));
 const split=groups[Math.floor(groups.length*0.8)].day;
 const train=groups.filter(g=>g.day<split),test=groups.filter(g=>g.day>=split);
 if(!train.length||!test.length)throw Error("Expected disjoint date splits");
 const weights=[0,0,0,0,0],rate=0.15;
 const dot=(features)=>features.reduce((x,f,i)=>x+f*weights[i],0);
 for(let epoch=0;epoch<220;epoch++){
   const grad=weights.map(w=>-0.012*w);
   for(const group of train){
     const margins=group.items.map(r=>dot(r.features));
     const pivot=Math.max(...margins);
     const exp=margins.map(x=>Math.exp(x-pivot)), norm=exp.reduce((a,b)=>a+b,0);
     const positives=group.items.filter(r=>r.positive).length;
     group.items.forEach((row,i)=>{
       const error=(Number(row.positive)/positives-exp[i]/norm)/train.length;
       row.features.forEach((value,j)=>grad[j]+=error*value);
     });
   }
   weights.forEach((w,i)=>weights[i]=w+rate*grad[i]);
 }
 const measure=scorer=>{
    let first=0,top3=0,mrr=0;
    for(const g of test) {
       const rank=g.items.map((row,i)=>({row,score:scorer(row,i)})).sort((a,b)=>b.score-a.score).findIndex(x=>x.row.positive)+1;
       first+=Number(rank===1);top3+=Number(rank<=3);mrr+=1/rank;
    }
    return {top1:first/test.length,top3:top3/test.length,mrr:mrr/test.length};
 };
 return {weights,source:"https://github.com/RecoHut-Datasets/diginetica",features:["logViews","logEventsSinceView","logSecondsSinceView","logViewSpan","logMaxGapAfterView"],evaluation:{viewsScanned:350000,purchaseRows:purchasesText.trim().split("\n").length-1,trainingSessions:train.length,testSessions:test.length,testFrom:split,lastViewed:measure((_,i)=>-i),mostViewed:measure(r=>r.features[0]),model:measure(r=>dot(r.features))}};
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [viewsFile, purchasesFile, output] = process.argv.slice(2);
  if (!output) throw new Error("Usage: node training/train_intent.mjs train-item-views.csv train-purchases.csv output.json");
  const views = readFileSync(viewsFile, "utf8").split("\n").slice(1, 350001).join("\n");
  const purchases = readFileSync(purchasesFile, "utf8");
  const model = trainIntent(views, purchases);
  writeFileSync(output, JSON.stringify(model, null, 2) + "\n");
}
