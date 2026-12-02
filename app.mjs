import * as pdfjs from "./vendor/pdf.mjs";
import {parsePages,combineClasses,packBlocks,displayCode,SUBJECTS,shortName,groupSubject,STATE_ORDER,PROFILE_ORDER,collator,entryFont,summaryTable} from "./core.mjs";
import {exportWorkbook} from "./workbook.mjs";
pdfjs.GlobalWorkerOptions.workerSrc=new URL("./vendor/pdf.worker.mjs",import.meta.url).href;
const $=s=>document.querySelector(s),entries=[];let model=null,processing=false,exporting=false,currentTab="overview";
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const status=(text,error=false)=>{$("#status").textContent=text;$("#status").classList.toggle("error",error);};
function fileList(){
 const list=$("#file-list");list.replaceChildren();
 entries.forEach((entry,index)=>{
  const row=el("div","file-item"+(entry.error?" error":""));
  row.append(el("span","file-badge","PDF"));
  const info=el("div","file-info");info.append(el("strong","",entry.file.name),el("small","",entry.error || (entry.result?entry.result.className+" · "+entry.result.students.length+" žáků · MZ "+entry.result.year:"Načítám…")));row.append(info);
  const remove=el("button","remove","×");remove.setAttribute("aria-label","Odebrat "+entry.file.name);remove.disabled=processing||exporting;
  remove.onclick=()=>{entries.splice(index,1);refresh();};row.append(remove);list.append(row);
 });
 $("#clear").hidden=!entries.length;$("#clear").disabled=processing||exporting;
}
function refresh(){
 fileList();model=null;
 let error=entries.some(e=>e.error);
 const parsed=entries.filter(e=>e.result).map(e=>e.result);
 if(parsed.length)try{model=combineClasses(parsed);}catch(e){status(e.message,true);error=true;}
 const ready=!!model&&!error&&!processing&&!exporting;
 $("#download").disabled=!ready;$("#print").disabled=!ready;
 $("#file-input").disabled=processing||exporting;
 $("#empty").hidden=!!model;$("#loaded").hidden=!model;$("#metrics").hidden=!model;
 if(model){
  $("#results-title").textContent="Přehled maturit "+model.year;
  const variants=model.students.reduce((n,s)=>n+s.exams.filter(e=>e.variant).length,0);
  $("#metrics").replaceChildren(...[[model.classes.length,"třídy"],[model.students.length,"žáků"],[variants,"variant + / -P"]].map(([value,label])=>{const box=el("div","metric");box.append(el("strong","",value),el("span","",label));return box;}));
  render();
 }else{$("#results-title").textContent="Nejprve přidejte PDF";$("#view").replaceChildren();}
 if(!processing&&!exporting) {
  if(!entries.length)status("Připraveno pro vaše přihlášky.");
  else if(entries.some(e=>e.error))status("Některé PDF nelze zpracovat. Opravte nebo odeberte označený soubor.",true);
  else if(!error&&model)status("Ověřeno: "+model.students.length+" žáků. Excel je připravený ke stažení.");
 }
}
async function addFiles(files){
 if(processing||exporting)return;
 const incoming=[...files];if(!incoming.length)return;
 processing=true;
 for(const file of incoming) {
  const entry={file};entries.push(entry);refresh();status("Načítám "+file.name+"…");
  try{
   if(!/\.pdf$/i.test(file.name))throw Error("Soubor musí mít příponu .pdf.");
   if(file.size>30*1024*1024)throw Error("PDF je větší než 30 MB. Použijte původní export přihlášek.");
   const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true});
   const doc=await task.promise;const pages=[];
   try{
    if(doc.numPages>60)throw Error("PDF má více než 60 stran. Nahrajte rozpis jednotlivé třídy.");
    for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i);pages.push(await page.getTextContent());page.cleanup();}
    entry.result=parsePages(pages,file.name);
   }finally{await task.destroy();}
  }catch(e){entry.error=e.name==="PasswordException"?"PDF je chráněné heslem. Nahrajte nechráněný export.":e.message || "PDF nelze přečíst.";}
 }
 processing=false;$("#file-input").value="";refresh();
}
$("#file-input").addEventListener("change",e=>addFiles(e.target.files));
const drop=$("#dropzone");
for(const event of ["dragover","dragenter"])drop.addEventListener(event,e=>{e.preventDefault();drop.classList.add("drag");});
for(const event of ["dragleave","drop"])drop.addEventListener(event,e=>{e.preventDefault();drop.classList.remove("drag");});
drop.addEventListener("drop",e=>addFiles(e.dataTransfer.files));
window.addEventListener("dragover",e=>e.preventDefault());window.addEventListener("drop",e=>e.preventDefault());
$("#clear").onclick=()=>{entries.splice(0);refresh();};
document.querySelectorAll("[data-tab]").forEach(button=>{
 button.onclick=()=>{currentTab=button.dataset.tab;document.querySelectorAll("[data-tab]").forEach(b=>b.setAttribute("aria-selected",String(b===button)));render();};
 button.onkeydown=e=>{
  if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;e.preventDefault();
  const tabs=[...document.querySelectorAll("[data-tab]")],index=tabs.indexOf(button);
  const next=e.key==="Home"?0:e.key==="End"?tabs.length-1:(index+(e.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;tabs[next].click();tabs[next].focus();
 };
 button.id="tab-"+button.dataset.tab;
});
function render(){
 if(!model)return;const view=$("#view");view.setAttribute("aria-labelledby","tab-"+currentTab);view.replaceChildren();
 if(currentTab==="overview"){view.append(renderPapers(model));return;}
 if(currentTab==="students") {
  dataTable(view,["Třída","Příjmení","Jméno","Státní","Profilové"],model.students.map(s=>[s.className,s.surname,s.given,...["state","profile"].map(section=>s.exams.filter(e=>e.section===section).map(e=>e.code+(e.optional?" (nep.)":"")).join(", "))]));return;
 }
 if(currentTab==="summary"){
  const {headers,rows}=summaryTable(model);
  dataTable(view,headers,rows);return;
 }
 const suffix=currentTab==="works"?"+":"-P";
 const rows=model.students.flatMap(s=>s.exams.filter(e=>e.code.endsWith(suffix)).map(e=>[SUBJECTS[e.base],s.className,s.surname,s.given,e.code,e.optional?"Nepovinná":"Povinná"]));
 rows.sort((a,b)=>collator.compare(a[0],b[0])||collator.compare(a[1],b[1])||collator.compare(a[2],b[2]));
 dataTable(view,["Předmět","Třída","Příjmení","Jméno","Varianta","Povinnost"],rows);
}
function dataTable(parent,headers,rows) {
 if(!rows.length){parent.append(el("div","table-empty","V tomto přehledu nejsou žádní přihlášení žáci."));return;}
 const table=el("table","data-table"),thead=el("thead"),tr=el("tr");
 headers.forEach(h=>{const th=el("th","",h);th.scope="col";tr.append(th);});thead.append(tr);table.append(thead);
 const body=el("tbody");rows.forEach(row=>{const r=el("tr");row.forEach(value=>r.append(el("td",value===0?"zero-count":"",value)));body.append(r);});table.append(body);parent.append(table);
}
function renderPapers(m){
 const lanes=packBlocks(m),perPage=m.classes.length<=2?3:m.classes.length===3?2:1,track=el("div","paper-track");
 for(let start=0;start<lanes.length;start+=perPage){
  const paper=el("article","paper");paper.append(el("h3","","Přehled maturitních zkoušek · "+m.year),el("div","paper-subtitle",m.classes.map(c=>c.className+" ("+c.students.length+" žáků)").join("  ·  ")+"  |  Strana "+(Math.floor(start/perPage)+1)));
  const grid=el("div","lanes");grid.style.gridTemplateColumns="repeat("+perPage+", minmax(0,1fr))";
  lanes.slice(start,start+perPage).forEach(lane=>{
   const column=el("div","lane");lane.blocks.forEach(b=>{
    const block=el("section","exam-block");block.append(el("div","exam-title",(b.section==="state"?"STÁTNÍ · didaktický test":"PROFILOVÉ")+" · "+displayCode(b.base)+(b.continued?" · pokračování":"")));
    const cells=el("div","exam-grid");cells.style.setProperty("--classes",m.classes.length);cells.append(el("div","exam-header",displayCode(b.base)));
    b.groups.forEach((g,k)=>{
     const header=el("div","exam-header",m.classes[k].className+" · ");
     header.append(el("span",g.length===0?"zero-count":"",g.length));
     if(b.section==="profile"){
      const variants=g.filter(e=>e.variant).length;
      header.append(document.createTextNode(" ("),el("span",variants===0?"zero-count":"",variants),document.createTextNode(")"));
     }
     cells.append(header);
    });
    for(let i=0;i<b.length;i++){cells.append(el("div","exam-code",""));b.groups.forEach(g=>{
     const entry=g[b.offset+i],c=el("div","",b.everyone?"všichni":entry?shortName(entry.student):"");
     if(entry&&!b.everyone){const font=entryFont(entry);if(font.bold)c.style.fontWeight="700";if(font.italic)c.style.fontStyle="italic";c.title=entry.student.surname+" "+entry.student.given+" · "+entry.codes.join(", ");}
     cells.append(c);
    });}
    block.append(cells);column.append(block);
   });grid.append(column);
  });paper.append(grid,el("p","paper-footer","Tučně: + · Tučně kurzívou: -P · Kurzíva: nepovinná zkouška · Celkem (z toho varianty)"));track.append(paper);
 }
 return track;
}
$("#download").onclick=async()=>{
 if(!model||processing||exporting)return;exporting=true;refresh();status("Vytvářím Excel…");
 try{
  if(!window.ExcelJS||!window.JSZip)throw Error("Knihovna pro Excel se nenačetla. Obnovte stránku a zkuste to znovu.");
  const buffer=await exportWorkbook(model,window.ExcelJS,window.JSZip),blob=new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const url=URL.createObjectURL(blob),a=el("a");a.href=url;a.download="maturitni-prehledy-"+model.year+".xlsx";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  exporting=false;refresh();status("Excel je vytvořený. Pokud se nestáhl automaticky, zkuste tlačítko znovu.");
 }catch(e){exporting=false;refresh();status("Export se nezdařil: "+e.message,true);}
};
$("#print").onclick=()=>{currentTab="overview";document.querySelector('[data-tab="overview"]').click();window.print();};
refresh();


