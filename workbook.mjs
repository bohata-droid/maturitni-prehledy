import { SUBJECTS, STATE_ORDER, PROFILE_ORDER, displayCode, shortName, groupSubject, packBlocks, collator, entryFont, summaryTable, overviewCountText } from "./core.mjs";
const INK="173B39", TEAL="DDECE7", GRAY="E7E9E9", LINE="CCD5D3";
const font={name:"Calibri",size:10,color:{argb:"FF203633"}};
function baseSheet(workbook,name) {
 const ws=workbook.addWorksheet(name);
 ws.properties.defaultRowHeight=14;
 ws.views=[{showGridLines:false}];
 ws.pageSetup={paperSize:9,orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0,margins:{left:.25,right:.25,top:.25,bottom:.25,header:.1,footer:.1}};
 ws.headerFooter.oddFooter="&L"+name+"&RStrana &P / &N";
 return ws;
}
function cell(ws,r,c,value,style={}) {
 const target=ws.getCell(r,c);target.value=value;
 target.font={...font,...style.font,...(value===0?{color:{argb:"FFC8C8C8"}}:{})};target.alignment={vertical:"middle",...style.alignment};
 if(style.fill)target.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF"+style.fill}};
 if(style.border)target.border=style.border;
 return target;
}
function heading(ws,r,c,end,text) {
 if(end>c)ws.mergeCells(r,c,r,end);
 cell(ws,r,c,text,{fill:TEAL,font:{bold:true},alignment:{wrapText:true}});
}
function title(ws,text,subtitle,end) {
 ws.mergeCells(1,1,1,end);cell(ws,1,1,text,{font:{size:14,bold:true,color:{argb:"FF"+INK}}});ws.getRow(1).height=23;
 ws.mergeCells(2,1,2,end);cell(ws,2,1,subtitle,{font:{size:9,color:{argb:"FF526863"}}});ws.getRow(2).height=18;
 ws.getRow(3).height=6;
}
export function createWorkbook(model, ExcelJS) {
 const wb=new ExcelJS.Workbook();wb.creator="Maturitní přehledy";wb.title="Maturitní přehledy "+model.year;
 wb.calcProperties={fullCalcOnLoad:true};
 const lanes=packBlocks(model), n=model.classes.length, span=n+2;
 const lanesPerPage=n<=2?3:n===3?2:1;
 const pages=Math.ceil(lanes.length/lanesPerPage);
 const ws=baseSheet(wb,"přehled zkoušek");
 ws.pageSetup.fitToWidth=0;ws.pageSetup.fitToHeight=1;
 const sourceDates=[...new Set(model.classes.map(c=>c.sourceDate).filter(Boolean))].join(", ");
 const subtitle="MZ "+model.year+" · "+model.classes.map(c=>c.className+" ("+c.students.length+")").join("  ·  ")+" · stav PDF "+sourceDates;
 for(let p=0;p<pages;p++) {
  const first=p*lanesPerPage*span+1,last=(p+1)*lanesPerPage*span-1;
  ws.mergeCells(1,first,1,last);cell(ws,1,first,"Přehled maturitních zkoušek · "+model.year,{font:{size:14,bold:true}});
  ws.mergeCells(2,first,2,last);cell(ws,2,first,subtitle,{font:{size:9}});
  ws.mergeCells(40,first,40,last);
  cell(ws,40,first,"Tučně: +; tučně kurzívou: -P; kurzíva: nepovinná; celkem (práce + písemné).",{font:{size:9}});
 }
 ws.getRow(1).height=23;ws.getRow(2).height=18;ws.getRow(3).height=6;ws.getRow(39).height=6;ws.getRow(40).height=16;
 for(let i=0;i<pages*lanesPerPage;i++) {
  const start=i*span+1, occupied=i<lanes.length;
  ws.getColumn(start).width=occupied?5:2;
  for(let k=1;k<=n;k++)ws.getColumn(start+k).width=occupied?20:2;
  ws.getColumn(start+n+1).width=2;
 }
 lanes.forEach((lane,i)=>{
  const c=i*span+1;
  lane.blocks.forEach(block=>{
   const r=block.row;
   heading(ws,r,c,c+n,(block.section==="state"?"STÁTNÍ · didaktický test":"PROFILOVÉ")+" · "+displayCode(block.base)+(block.continued?" · pokračování":""));
   cell(ws,r+1,c,displayCode(block.base),{fill:GRAY,font:{bold:true}});
   model.classes.forEach((cl,k)=>{
    const count=overviewCountText(block.groups[k],block.section);
    const countLabel=cl.className+" · "+count;
    const value=/\b0\b/u.test(String(count))?{richText:[
     {text:cl.className+" · ",font:{...font,bold:true}},
     ...String(count).split(/(\b0\b)/u).filter(Boolean).map(text=>({text,font:{...font,bold:true,...(text==="0"?{color:{argb:"FFC8C8C8"}}:{})}}))
    ]}:countLabel;
    cell(ws,r+1,c+k+1,value,{fill:GRAY,font:{bold:true}});
    if(block.everyone)cell(ws,r+2,c+k+1,"všichni");
    else block.groups[k].slice(block.offset,block.offset+block.length).forEach((entry,j)=>{
     cell(ws,r+2+j,c+k+1,shortName(entry.student),{font:entryFont(entry),alignment:{shrinkToFit:true}});
    });
   });
  });
 });
 ws.pageSetup.printArea="A1:"+ws.getColumn(pages*lanesPerPage*span-1).letter+"40";
 ws.views=[{showGridLines:false,zoomScale:85}];
 const breaks=[];for(let p=1;p<pages;p++)breaks.push(p*lanesPerPage*span);
 // Column breaks are added to the saved XML because ExcelJS does not serialize them.
 const details=baseSheet(wb,"žáci a zkoušky");
 const headers=["Třída","Příjmení","Jméno","Státní povinné","Státní nepovinné","Profilové povinné","Profilové nepovinné","Maturitní práce (+)","Rozšířené písemné (-P)","PUP","Zdroj PDF","Strana"];
 title(details,"Žáci a přihlášené zkoušky",subtitle,headers.length);
 const rows=model.students.map(s=>[
  s.className,s.surname,s.given,
  s.exams.filter(e=>e.section==="state"&&!e.optional).map(e=>e.code).join(", "),
  s.exams.filter(e=>e.section==="state"&&e.optional).map(e=>e.code).join(", "),
  s.exams.filter(e=>e.section==="profile"&&!e.optional).map(e=>e.code).join(", "),
  s.exams.filter(e=>e.section==="profile"&&e.optional).map(e=>e.code).join(", "),
  s.exams.filter(e=>e.code.endsWith("+")).map(e=>e.code).join(", "),
  s.exams.filter(e=>e.code.endsWith("-P")).map(e=>e.code).join(", "),s.pup,s.source,s.page
 ]);
 table(details,headers,rows,[10,20,23,22,22,32,24,24,27,13,22,9]);
 const summary=baseSheet(wb,"souhrn počtů");
 const {headers:sh,rows:sr}=summaryTable(model);
 title(summary,"Souhrn počtů přihlášených","Celkem = počet žáků včetně nepovinných; + = maturitní práce; -P = rozšířená písemná zkouška.",sh.length);
 table(summary,sh,sr,[13,37,...sh.slice(2).map(()=>16)]);
 for(let c=3;c<=11;c++) {
  for(let r=4;r<=summary.rowCount;r++) {
   const target=summary.getCell(r,c);
   target.alignment={...target.alignment,horizontal:"center"};
  }
 }
 for(const [suffix,name,caption] of [["+","maturitní práce","Maturitní práce"],["-P","rozšířené písemné","Rozšířené písemné zkoušky"]]) {
  const sheet=baseSheet(wb,name);title(sheet,caption,subtitle,7);
  const items=model.students.flatMap(s=>s.exams.filter(e=>e.code.endsWith(suffix)).map(e=>[SUBJECTS[e.base],s.className,s.surname,s.given,e.code,e.optional?"Nepovinná":"Povinná",s.source]));
  items.sort((a,b)=>collator.compare(a[0],b[0])||collator.compare(a[1],b[1])||collator.compare(a[2],b[2]));
  table(sheet,["Předmět","Třída","Příjmení","Jméno","Varianta","Povinnost","Zdroj PDF"],items,[38,10,22,24,12,16,23]);
 }
 return {workbook:wb,columnBreaks:breaks,lanes,pages};
}
function table(ws,headers,rows,widths) {
 headers.forEach((h,i)=>cell(ws,4,i+1,h,{fill:TEAL,font:{bold:true},alignment:{wrapText:true}}));ws.getRow(4).height=30;
 widths.forEach((w,i)=>ws.getColumn(i+1).width=w);
 rows.forEach((values,j)=>{
  values.forEach((value,i)=>cell(ws,j+5,i+1,value,{alignment:{wrapText:true},fill:j%2?"F3F6F5":undefined}));
  const lines=Math.max(...values.map((v,i)=>Math.ceil(String(v).length/Math.max(1,widths[i]-2))),1);
  ws.getRow(j+5).height=Math.max(16,lines*14);
 });
 if(!rows.length) {ws.mergeCells(5,1,5,headers.length);cell(ws,5,1,"Žádní přihlášení žáci.");}
 ws.autoFilter={from:{row:4,column:1},to:{row:Math.max(4,rows.length+4),column:headers.length}};
 ws.views=[{state:"frozen",ySplit:4,showGridLines:false}];ws.pageSetup.printTitlesRow="1:4";
 ws.pageSetup.printArea="A1:"+ws.getColumn(headers.length).letter+Math.max(5,rows.length+4);
}
export async function exportWorkbook(model,ExcelJS,JSZip) {
 const result=createWorkbook(model,ExcelJS);
 const buffer=await result.workbook.xlsx.writeBuffer();
 const zip=await JSZip.loadAsync(buffer);
 if(result.columnBreaks.length) {
  const path="xl/worksheets/sheet1.xml";let xml=await zip.file(path).async("string");
  const breaks='<colBreaks count="'+result.columnBreaks.length+'" manualBreakCount="'+result.columnBreaks.length+'">'+result.columnBreaks.map(id=>'<brk id="'+id+'" min="0" max="1048575" man="1"/>').join("")+'</colBreaks>';
  // colBreaks follows rowBreaks and precedes drawings/extensions in OOXML.
  const next=/<(?:customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b/u;
  const match=xml.match(next);
  xml=match?xml.slice(0,match.index)+breaks+xml.slice(match.index):xml.replace("</worksheet>",breaks+"</worksheet>");
  zip.file(path,xml);
 }
 return zip.generateAsync({type:"uint8array",compression:"DEFLATE"});
}


