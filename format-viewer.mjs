import PostalMime from './vendor/postal-mime/postal-mime.js';
import {htmlToText} from './vendor/postal-mime/text-format.js';
export const emailBody = message => message.text?.trim() || (message.html ? htmlToText(message.html).trim() : '');
import {unzipSync, strFromU8} from './vendor/fflate/browser.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
export function parseCSV(text){
  text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],field='',quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=c;}
    else if(c==='"'&&field==='')quoted=true;else if(c===','){row.push(field);field='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);rows.push(row);row=[];field='';}else field+=c;}
  if(quoted)throw Error('Incomplete quoted CSV field.');if(field||row.length)rows.push([...row,field]);return rows;
}
const xml=bytes=>{if(!bytes)throw Error('Missing workbook part');const doc=new DOMParser().parseFromString(strFromU8(bytes),'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('Invalid workbook XML');return doc;};
const all=(node,tag)=>Array.from(node.getElementsByTagNameNS('*',tag));
const first=(node,tag)=>all(node,tag)[0];
const plain=node=>all(node,'t').map(t=>t.textContent).join('');
const colIndex=ref=>{let n=0;for(const c of ref.match(/^[A-Z]+/)?.[0]||'A')n=n*26+c.charCodeAt(0)-64;return n-1;};
export function parseWorkbook(bytes){
  const files=unzipSync(bytes,{filter:f=>f.name.startsWith('xl/')&&f.name.endsWith('.xml')||f.name==='xl/_rels/workbook.xml.rels'});
  const workbook=xml(files['xl/workbook.xml']),rels=xml(files['xl/_rels/workbook.xml.rels']);
  const paths=new Map(all(rels,'Relationship').filter(r=>r.getAttribute('TargetMode')!=='External').map(r=>{const target=r.getAttribute('Target');return [r.getAttribute('Id'),target.startsWith('/')?target.slice(1):'xl/'+target];}));
  const strings=files['xl/sharedStrings.xml']?all(xml(files['xl/sharedStrings.xml']),'si').map(plain):[];
  return all(workbook,'sheet').map(s=>{const id=s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||s.getAttribute('r:id');const path=paths.get(id);if(!path||!files[path])throw Error('Worksheet not found');const rows=all(xml(files[path]),'row').map(r=>{const cells=[];for(const c of all(r,'c')){const idx=colIndex(c.getAttribute('r')||'A'),type=c.getAttribute('t'),v=first(c,'v')?.textContent??'',formula=first(c,'f')?.textContent;cells[idx]=type==='s'?(strings[Number(v)]||''):type==='inlineStr'?plain(c):type==='b'?(v==='1'?'True':'False'):v!==''?v:formula?'='+formula:'';}return cells;});return {name:s.getAttribute('name')||'Sheet',rows};});
}
function table(panel,rows){
  const wrap=el('div',undefined,'sheet-scroll'), t=el('table',undefined,'sheet-table'), body=el('tbody');let page=0;const per=100,total=rows.length,width=Math.min(256,rows.reduce((m,r)=>Math.max(m,r.length),0));
  const toolbar=el('div',undefined,'sheet-toolbar'),prev=el('button','‹ Previous','button subtle'),next=el('button','Next ›','button subtle'),summary=el('span');prev.type=next.type='button';
  const draw=()=>{body.replaceChildren();for(const row of rows.slice(page*per,(page+1)*per)){const tr=el('tr');for(let i=0;i<width;i++)tr.append(el('td',row[i]??''));body.append(tr);}summary.textContent=total?`${page*per+1}–${Math.min(total,(page+1)*per)} of ${total} rows`:'No rows';prev.disabled=page===0;next.disabled=(page+1)*per>=total;wrap.scrollTop=0;};
  prev.onclick=()=>{if(page){page--;draw();}};next.onclick=()=>{if((page+1)*per<total){page++;draw();}};toolbar.append(prev,summary,next);t.append(body);wrap.append(t);panel.append(toolbar,wrap);draw();
}
const address=a=>a?Array.isArray(a)?a.map(address).join(', '):[a.name,a.address].filter(Boolean).join(' · '):'';
export async function renderFormat(panel,bytes,ext){
  try{
    if(ext==='eml'){
      const message=await PostalMime.parse(bytes);if(!panel.isConnected)return;
      panel.append(el('h3',message.subject||'Email'),el('p',`From: ${address(message.from)||'Unknown'}`),el('p',`To: ${address(message.to)||'Unknown'}`),el('p',message.date||''));
      // PostalMime generates text when only HTML is present. Never inject email HTML.
      panel.append(el('pre',emailBody(message)||'No plain-text email body available. Download the original email to read it.','email-body'));
      if(message.attachments?.length)panel.append(el('p',`${message.attachments.length} attachment(s) included in the original email.`));
    }else if(ext==='csv'){table(panel,parseCSV(new TextDecoder().decode(bytes)));}
    else if(ext==='xlsx'){const sheets=parseWorkbook(bytes);if(!sheets.length)throw Error('No worksheets');const select=el('select');select.setAttribute('aria-label','Worksheet');sheets.forEach((s,i)=>select.append(new Option(s.name,String(i))));const content=el('div');const draw=()=>{content.replaceChildren();table(content,sheets[Number(select.value)].rows);};select.onchange=draw;panel.append(select,content);draw();}
    else panel.append(el('p','Preview unavailable for this format. Download the original.','preview-note'));
  }catch(err){panel.replaceChildren(el('p','Unable to display this file. You can still download the verified original.','preview-note'));throw err;}finally{bytes.fill(0);}
}
