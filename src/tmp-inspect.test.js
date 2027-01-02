import fs from "node:fs";
import { describe, it } from "vitest";
import AnalysisDocument from "./Documents/AnalysisDocument";
import { buildPositionGraph, positionKey } from "./Documents/Utils/PositionGraph";
import { RepertoireController } from "./Workbench/Controllers/RepertoireController";
import { Commands } from "./Workbench/Commands";
import { Chess } from "chess.js";

function loadMorra() {
  const text = fs.readFileSync("/home/josh/Documents/Node64/Repertoires/Morra.rpgn","utf8");
  const movetext = text.slice(text.indexOf("\n\n")+2);
  const doc = new AnalysisDocument(()=>{});
  doc.loadPgnRecord({headers:{}, movetext});
  return doc;
}
function allNodes(root){ const out=[]; const st=[root]; while(st.length){const n=st.pop(); out.push(n); st.push(...n.children);} return out; }
function pathSan(n){ const p=[]; while(n&&n.parent){p.unshift(n.move.san); n=n.parent;} return p.join(" "); }
function navigate(doc,path){
  doc.goToStart();
  for(const san of path.split(" ").filter(Boolean)){
    const probe=new Chess(doc._getCurrentFen());
    const m=probe.move(san);
    if(!m) return false;
    if(!doc.movePiece(m.from,m.to,m.promotion)) return false;
  }
  return true;
}
describe("all transposition continuations",()=>{
 it("checks every missing outgoing move from every tree node",()=>{
  const doc=loadMorra(); const g=buildPositionGraph(doc.root);
  const nodes=allNodes(doc.root).filter(n=>n.parent);
  const failures=[]; let checks=0;
  for(const n of nodes){
    const key=positionKey(n.move.after);
    const gn=g.nodeByKey.get(key);
    if(!gn) continue;
    const existing=new Set(n.children.map(c=>`${c.move.from}${c.move.to}${(c.move.promotion||'').toLowerCase()}`));
    for(const edge of gn.outgoing){
      const child=nodes.find(x=>x.id===edge.treeNodeIds[0]);
      if(!child) continue;
      const uci=`${child.move.from}${child.move.to}${(child.move.promotion||'').toLowerCase()}`;
      if(existing.has(uci)) continue;
      for(const mode of ["move","typed","click"]){
        const d2=loadMorra();
        if(!navigate(d2,pathSan(n))){ failures.push({mode,node:pathSan(n),reason:"nav"}); continue; }
        const fresh=new RepertoireController({id:"r",title:"r",document:d2});
        checks++;
        if(mode==="move") fresh.dispatch(Commands.MOVE_PIECE,{from:child.move.from,to:child.move.to,promotion:child.move.promotion});
        else if(mode==="typed") fresh.dispatch(Commands.TYPED_MOVE,{move:child.move.san});
        else { fresh.dispatch(Commands.SELECT_SQUARE,{square:child.move.from}); fresh.dispatch(Commands.SQUARE_CLICK,{square:child.move.to}); }
        const expectedKey=positionKey(child.move.after);
        if(positionKey(d2._getCurrentFen())!==expectedKey){
          failures.push({mode,path:pathSan(n),missing:child.move.san,gotSan:d2.currentNode.move?.san,expect:child.move.san});
        }
      }
    }
  }
  console.log("checks",checks,"failures",failures.length,failures.slice(0,20));
 });
});
