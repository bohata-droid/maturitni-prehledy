export const SUBJECTS = {
 CJ:"Český jazyk a literatura", AJ:"Anglický jazyk", NJ:"Německý jazyk", FJ:"Francouzský jazyk", RJ:"Ruský jazyk", ŠJ:"Španělský jazyk",
 MA:"Matematika", MX:"Matematika rozšiřující", M:"Matematika", BI:"Biologie", CH:"Chemie", D:"Dějepis", FY:"Fyzika",
 IVT:"Informatika a výpočetní technika", LJ:"Latinský jazyk", ZE:"Zeměpis", ZF:"Základy filozofie", ZSV:"Základy společenských věd",
 HV:"Estetická výchova hudební", VV:"Estetická výchova výtvarná", NN:"Náboženská nauka"
};
export const STATE_ORDER = ["CJ","MA","AJ","NJ","FJ","RJ","ŠJ","MX"];
export const PROFILE_ORDER = ["AJ","BI","D","HV","VV","FJ","FY","CH","IVT","M","NJ","NN","ŠJ","RJ","LJ","ZE","ZF","ZSV"];
export const collator = new Intl.Collator("cs", {numeric:true, sensitivity:"base"});
export const displayCode = code => ({CJ:"ČJ",HV:"EVH",VV:"EVV"}[code] || code);
export const baseCode = code => code.replace(/(?:\+|-P)$/u,"");
export const variant = code => code.endsWith("+") || code.endsWith("-P");
export const shortName = s => s.surname + " " + s.given.split(/\s+/u).filter(Boolean).map(n=>n[0]+".").join(" ");
const clean = s => s.replace(/\u00a0/g," ").replace(/\s+/g," ").trim();
const mid = t => t.x + t.w/2;
function layoutFrom(items) {
 const header = items.find(t=>t.s==="Příjmení");
 if (!header) return null;
 const h = items.filter(t=>Math.abs(t.y-header.y)<2);
 const find = value => h.find(t=>t.s===value);
 const name = find("Jméno"), date = find("Datum nar."), pup=find("PUP"), bil=find("Bil."), kpp=find("KPP");
 if (!name || !date || !pup || !bil || !kpp) throw Error("Nerozpoznané záhlaví tabulky.");
 const above=items.filter(t=>t.y>header.y+10 && t.y<header.y+55);
 const czech=above.find(t=>t.s==="Český"), math=above.find(t=>t.s==="Matematika");
 const tied=above.find(t=>t.s==="Vázané ZK"), profile=above.find(t=>t.s==="Profilové zkoušky");
 const opt=above.find(t=>t.s==="Nepovinné"), optionalProfile=above.find(t=>t.s==="Profilové");
 const fourth=above.find(t=>t.s==="Čtvrtá");
 if (![czech,math,tied,profile,opt,optionalProfile,fourth].every(Boolean)) throw Error("Nerozpoznané sloupce zkoušek.");
 return {
  headerY:header.y, numberMax:header.x-3,
  surnameMin:(mid(header)+mid(h.find(t=>t.s==="ř.č.") || {x:header.x-25,w:0}))/2,
  givenMin:(mid(header)+mid(name))/2, dateMin:(mid(name)+mid(date))/2,
  pupMin:(mid(date)+mid(pup))/2, pupMax:(mid(pup)+mid(bil))/2,
  examMin:(mid(kpp)+mid(czech))/2,
  stateChoice:(mid(czech)+mid(math))/2, stateOptional:(mid(math)+mid(opt))/2,
  profileMin:(mid(opt)+mid(tied))/2,
  profileOptional:(mid(profile)+mid(optionalProfile))/2,
  fourthMin:(mid(optionalProfile)+mid(fourth))/2,
  fourthMax:mid(fourth)+(mid(fourth)-mid(optionalProfile))/2
 };
}
export function parsePages(pages, filename="PDF") {
 const all=pages.flatMap(p=>p.items);
 const texts=all.map(t=>clean(t.str || "")).filter(Boolean);
 const classMatch=texts.join(" ").match(/Třída:\s*([^\s(]+)\s*\(celkem\s+(\d+)\s+žák/u);
 if (!classMatch) throw Error("Chybí označení třídy a celkový počet žáků. Použijte původní PDF s textem.");
 const className=classMatch[1], expected=Number(classMatch[2]);
 const year=texts.join(" ").match(/MZ\s*(\d{4})/u)?.[1] || "";
 const sourceDate=texts.join(" ").match(/stav ke dni\s*([\d.]+)/u)?.[1] || "";
 let layout=null; const students=[];
 for (const [pageIndex,page] of pages.entries()) {
  const items=page.items.filter(t=>clean(t.str || "")).map(t=>({s:clean(t.str),x:t.transform[4],y:t.transform[5],w:t.width || 0}));
  const currentLayout=layoutFrom(items);
  if(currentLayout) layout=currentLayout;
  if(!layout) continue;
  const rowNumbers=items.filter(t=>/^\d+\.$/u.test(t.s) && t.x<layout.numberMax && (!currentLayout || t.y<layout.headerY-3)).sort((a,b)=>b.y-a.y);
  for(let i=0;i<rowNumbers.length;i++) {
   const anchor=rowNumbers[i];
   const upper=i ? (rowNumbers[i-1].y+anchor.y)/2 : anchor.y+9;
   const lower=i+1<rowNumbers.length ? (anchor.y+rowNumbers[i+1].y)/2 : anchor.y-9;
   const row=items.filter(t=>t.y<=upper && t.y>lower).sort((a,b)=>b.y-a.y || a.x-b.x);
   const inBand=(min,max)=>row.filter(t=>mid(t)>=min && mid(t)<max).map(t=>t.s).join(" ");
   const surname=inBand(layout.surnameMin,layout.givenMin);
   const given=inBand(layout.givenMin,layout.dateMin);
   const birth=inBand(layout.dateMin,layout.pupMin);
   if (!surname || !given || !/^\d{2}\.\d{2}\.\d{4}$/u.test(birth)) throw Error("Nelze přečíst žáka č. "+anchor.s+" na straně "+(pageIndex+1)+".");
   const student={id:className+":"+parseInt(anchor.s),className,ordinal:parseInt(anchor.s),surname,given,pup:inBand(layout.pupMin,layout.pupMax),source:filename,page:pageIndex+1,exams:[]};
   for(const t of row.filter(t=>mid(t)>=layout.examMin && mid(t)<layout.fourthMax)) {
    const code=t.s.replace(/\s+/g,"").toUpperCase();
    if(!SUBJECTS[baseCode(code)]) throw Error("Neznámá zkratka zkoušky „"+code+"“ u žáka "+surname+".");
    const x=mid(t), section=x<layout.profileMin ? "state":"profile";
    const optional=section==="state" ? x>=layout.stateOptional : x>=layout.profileOptional && x<layout.fourthMin;
    student.exams.push({code,base:baseCode(code),section,optional,variant:variant(code)});
   }
   if(!student.exams.some(e=>e.section==="state" && e.base==="CJ")) throw Error("Chybí státní čeština u žáka "+surname+".");
   if(!student.exams.some(e=>e.section==="profile" && e.base==="CJ")) throw Error("Chybí profilová čeština u žáka "+surname+".");
   students.push(student);
  }
 }
 if(students.length!==expected) throw Error("PDF uvádí "+expected+" žáků, načteno je "+students.length+". Export byl zastaven.");
 const ordinals=new Set(students.map(s=>s.ordinal));
 if(ordinals.size!==expected || students.some(s=>s.ordinal<1 || s.ordinal>expected)) throw Error("Číslování žáků je neúplné nebo duplicitní.");
 return {className,year,sourceDate,expected,filename,students};
}
export function combineClasses(inputs) {
 if(!inputs.length) throw Error("Nejprve přidejte PDF.");
 const seen=new Set(),years=new Set(inputs.map(c=>c.year).filter(Boolean));
 if(years.size>1) throw Error("PDF jsou z různých maturitních ročníků.");
 for(const c of inputs) {if(seen.has(c.className)) throw Error("Třída "+c.className+" je nahraná vícekrát. Ponechte pouze jeden soubor za třídu."); seen.add(c.className);}
 const classes=[...inputs].sort((a,b)=>collator.compare(a.className,b.className));
 const students=classes.flatMap(c=>[...c.students].sort((a,b)=>collator.compare(a.surname,b.surname)||collator.compare(a.given,b.given)));
 return {classes,students,year:[...years][0] || ""};
}
export function groupSubject(model,section,base) {
 return model.classes.map(c=>c.students.flatMap(s=>{
  const exams=s.exams.filter(e=>e.section===section&&e.base===base);
  if(!exams.length) return [];
  return [{student:s,variant:exams.some(e=>e.variant),optional:exams.every(e=>e.optional),codes:[...new Set(exams.map(e=>e.code))]}];
 }).sort((a,b)=>collator.compare(a.student.surname,b.student.surname)||collator.compare(a.student.given,b.student.given)));
}
export function buildBlocks(model) {
 const blocks=[];
 for(const [section,order] of [["state",STATE_ORDER],["profile",PROFILE_ORDER]]) {
  for(const base of order) {
   const groups=groupSubject(model,section,base);
   if(groups.every(g=>!g.length)) continue;
   const everyone=section==="state"&&base==="CJ"&&groups.every((g,i)=>g.length===model.classes[i].students.length);
   blocks.push({section,base,groups,everyone,height:2+(everyone?1:Math.max(...groups.map(g=>g.length)))});
  }
 }
 return blocks;
}
export function packBlocks(model,capacity=35) {
 const lanes=[];
 for(const block of buildBlocks(model)) {
  const maxLength=block.everyone?1:Math.max(...block.groups.map(g=>g.length));
  for(let offset=0;offset<maxLength;offset+=capacity-2) {
   const length=Math.min(capacity-2,maxLength-offset);
   const piece={...block,offset,length,continued:offset>0,height:2+length};
   let lane=lanes.at(-1);
   if(!lane || lane.used+piece.height+(lane.blocks.length?1:0)>capacity) {lane={blocks:[],used:0};lanes.push(lane);}
   if(lane.blocks.length) lane.used++;
   lane.blocks.push({...piece,row:4+lane.used});lane.used+=piece.height;
  }
 }
 return lanes;
}


export function entryFont(entry) {
 const plus=entry.codes.some(code=>code.endsWith("+"));
 const written=entry.codes.some(code=>code.endsWith("-P"));
 return {bold:plus||written,italic:written||(!plus&&entry.optional)};
}
export function summaryTable(model) {
 const headers=["Část","Předmět",...model.classes.flatMap(c=>[c.className+" celkem",c.className+" +",c.className+" -P"]),"Celkem","Celkem +","Celkem -P"];
 const counts=entries=>[entries.length,entries.filter(e=>e.codes.some(c=>c.endsWith("+"))).length,entries.filter(e=>e.codes.some(c=>c.endsWith("-P"))).length];
 const rows=[];
 for(const [section,order] of [["state",STATE_ORDER],["profile",["CJ",...PROFILE_ORDER]]]) for(const code of order) {
  const groups=groupSubject(model,section,code);if(groups.every(g=>!g.length))continue;
  const byClass=groups.map(counts);
  const totals=[0,1,2].map(i=>byClass.reduce((sum,c)=>sum+c[i],0));
  rows.push([section==="state"?"Státní":"Profilová",SUBJECTS[code],...byClass.flat(),...totals]);
 }
 return {headers,rows};
}

export function overviewCountText(entries,section) {
 const plus=entries.filter(e=>e.codes.some(code=>code.endsWith("+"))).length;
 const written=entries.filter(e=>e.codes.some(code=>code.endsWith("-P"))).length;
 return section==="profile" && (plus>0 || written>0)
  ? entries.length+" ("+plus+" + "+written+")"
  : String(entries.length);
}
