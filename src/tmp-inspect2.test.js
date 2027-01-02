import fs from "node:fs";
import { describe, it } from "vitest";
import AnalysisDocument from "./Documents/AnalysisDocument";
import { buildPositionGraph } from "./Documents/Utils/PositionGraph";
import RepertoireTrainer from "./Documents/RepertoireTrainer";
import { RepertoireController } from "./Workbench/Controllers/RepertoireController";
import { Commands } from "./Workbench/Commands";

function loadMorra() {
  const text = fs.readFileSync("/home/josh/Documents/Node64/Repertoires/Morra.rpgn","utf8");
  const movetext = text.slice(text.indexOf("\n\n")+2);
  const doc = new AnalysisDocument(()=>{});
  doc.loadPgnRecord({headers:{}, movetext});
  return doc;
}

describe("inspect2", () => {
  it("all graph terminal lines and all continuation paths", () => {
    const doc = loadMorra();
    const graph = buildPositionGraph(doc.root);
    const trainer = new RepertoireTrainer(doc.root,{userColor:"w",shuffle:false,autoAdvance:false,transpositions:true});
    trainer.startSession();
    // Verify each trainer line ends at terminal graph node
    let badEnds=[];
    for (const line of trainer.lines){
      const last=line[line.length-1];
      const key = [...line].reduce... 
    }
  });
});
