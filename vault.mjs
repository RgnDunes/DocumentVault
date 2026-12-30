import * as openpgp from './vendor/openpgp.min.mjs';

export const REPO = 'RgnDunes/Documents';
export const CATEGORIES = [
  ['all', 'All documents', '▦'], ['identity', 'Identity', '◈'],
  ['vehicles', 'Vehicles', '◉'], ['employment', 'Employment', '▤'],
  ['education', 'Education', '◇'], ['tax', 'Tax records', '◫'],
  ['investments', 'Investments', '↗'],
];
const categories = new Map(CATEGORIES.map(([key, label]) => [key, label]));
export const categoryLabel = key => categories.get(key) || key;
export const fileName = path => path.split('/').at(-1);
export const fileExt = path => fileName(path).split('.').at(-1).toLowerCase();
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const acronyms = new Set(['PAN','ESOP','ESOPS','PUC','RC','FY','AY','UAN','ITR','AIS','TIS','RSU','NDA','IP','CIPRAA','PDF','CSV','XLSX','EML','PNG','ICICI','CB350','BS','KYC']);
export const prettify = s => s.replace(/[-_]/g,' ').replace(/\b\w+/g,w=>acronyms.has(w.toUpperCase())?w.toUpperCase():w[0].toUpperCase()+w.slice(1).toLowerCase()).replace(/\b(Razorpay|Rippling|Digilocker|Groww)\b/g,w=>w==='Digilocker'?'DigiLocker':w);
const stem = path => fileName(path).replace(/\.[^.]+$/, '');
const pathOf = doc => typeof doc === 'string' ? doc : doc.path;
const fiscal = path => path.match(/(FY|AY)[-_]?(20\d{2})[-_](20\d{2})/i);
const datePrefix = path => stem(path).match(/^(20\d{2})-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?-(.+)$/);
const vehicleName = path => prettify(path.split('/')[1] || 'Vehicle');
export function documentTitle(doc) {
  const path=pathOf(doc);if(typeof doc==='object'&&doc.displayTitle)return doc.displayTitle;
  const base=stem(path), date=datePrefix(path), period=fiscal(path), parts=path.split('/');
  const periodLabel=period?`${period[1].toUpperCase()} ${period[2]}–${period[3]}`:'';
  const dateLabel=date?(date[3]?`${Number(date[3])} ${MONTHS[Number(date[2])-1]} ${date[1]}`:`${MONTHS[Number(date[2])-1]} ${date[1]}`):'';
  if(parts[0]==='vehicles'){
    const car=vehicleName(path);
    if(parts[2]==='insurance')return `${car} Insurance ${base.includes('policy')?'Policy':'Certificate'}${date?` · ${date[1]}`:''}${base.includes('digilocker')?' (DigiLocker)':''}`;
    if(parts[2]==='registration')return `${car} Registration Certificate${base.includes('digilocker')?' (DigiLocker)':''}`;
    if(parts[2]==='puc')return `${car} PUC Certificate${date?` · ${dateLabel}`:''}`;
    return `${car} ${prettify(date?date[4]:base)}${date?` · ${dateLabel}`:''}`;
  }
  if(parts[0]==='employment'&&parts.includes('payslips')&&date){
    if(date[4]==='payslip')return `${dateLabel} Payslip`;
    if(date[4].startsWith('flexi-choice'))return `${dateLabel} Flexi Choice${date[4].endsWith('-Nov')?' (November)':''}`;
  }
  if(parts.includes('form-16')&&period)return `Form 16 · ${periodLabel}`;
  if(parts[0]==='tax'&&period)return `${prettify(base)} · ${periodLabel}`;
  if(/^FY20\d{2}-tax-sheet$/i.test(base))return `Tax Statement · FY ${base.match(/20\d{2}/)[0]}`;
  if(date)return `${prettify(date[4])} · ${dateLabel}`;
  return prettify(base).replace(/\bForm 26as\b/i,'Form 26AS').replace(/\bClass (10|12) Marksheet\b/,'Class $1 Marksheet');
}
export const documentFolder = path => path.split('/').slice(0,-1).map(prettify).join(' / ');
export const years = doc => [...new Set(`${pathOf(doc)} ${typeof doc==='object'?doc.displayTitle||'':''}`.match(/(?:19|20)\d{2}/g) || [])];
export function downloadName(doc){return `${documentTitle(doc).replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/\s*·\s*/g,' - ')}${doc.category==='employment'&&doc.path.includes('/payslips/')?` - ${prettify(doc.path.split('/')[1])}`:''}.${fileExt(doc.path)}`;}
const TYPE_LABELS = {payslips:'Payslips', 'form-16':'Form 16', 'tax-statements':'Tax statements', 'flexi-choice':'Flexi Choice', letters:'Employment letters', offers:'Other offers', 'provident-fund':'Provident fund', resume:'Resume', aadhaar:'Aadhaar', pan:'PAN', licence:'Driving licence', insurance:'Insurance', registration:'Registration / RC', puc:'PUC', purchase:'Purchase', accessories:'Accessories', school:'School', university:'University', 'income-tax-returns':'Income tax returns', 'annual-information':'AIS / TIS', 'tax-credit':'Form 26AS', esops:'ESOPs / RSUs', stocks:'Stocks / Demat', other:'Other'};
const TYPE_ORDER = Object.keys(TYPE_LABELS);
export function documentType(doc) {
  const path=pathOf(doc),parts=path.split('/'),base=stem(path);
  switch(parts[0]){
    case 'employment': if(parts.includes('payslips'))return base.includes('flexi-choice')?'flexi-choice':'payslips';if(parts.includes('form-16'))return 'form-16';if(parts.includes('tax-statements'))return 'tax-statements';if(parts.includes('letters'))return 'letters';if(parts[1]==='other-offers')return 'offers';if(parts[1]==='provident-fund')return 'provident-fund';if(parts[1]==='resume')return 'resume';break;
    case 'identity':if(base.startsWith('aadhaar'))return 'aadhaar';if(base.startsWith('pan'))return 'pan';if(base.startsWith('driving-licence'))return 'licence';break;
    case 'vehicles':return TYPE_LABELS[parts[2]]?parts[2]:'other';
    case 'education':case 'tax':case 'investments': return TYPE_LABELS[parts[1]]?parts[1]:'other';
  }return 'other';
}
export const typeLabel = key => TYPE_LABELS[key]||'All types';
export function typeGroups(docs){const counts=new Map();for(const doc of docs){const type=documentType(doc);counts.set(type,(counts.get(type)||0)+1);}return TYPE_ORDER.filter(k=>counts.has(k)).map(k=>({key:k,label:typeLabel(k),count:counts.get(k)}));}
export function employer(doc){const parts=doc.path.split('/');return doc.category==='employment'?parts[1]==='razorpay'||parts[1]==='rippling'?parts[1]:parts[1]==='other-offers'?'other-offers':parts[1]:'';}
export function documentDate(doc){const date=datePrefix(doc.path);if(date)return `${date[1]}-${date[2]}-${date[3]||'00'}`;const period=fiscal(doc.path);if(period)return `${period[3]}-00-00`;const y=stem(doc.path).match(/(?:19|20)\d{2}/)?.[0]||years(doc.path).sort().at(-1);return y?`${y}-00-00`:'';}
export function sizeLabel(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
export function validPath(path) {
  return typeof path === 'string' && !/[\\\x00-\x1f]/.test(path) && path.split('/').length > 1 && path.split('/').every(p => p && p !== '.' && p !== '..') && categories.has(path.split('/')[0]) && !path.startsWith('all/');
}
export function parseInventory(bytes) {
  const inventory = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
  if (!Array.isArray(inventory.documents)) throw new Error('Invalid archive inventory.');
  const seen = new Set();
  return inventory.documents.filter(d=>typeof d.path!=='string'||!d.path.startsWith('banking/')).map(d => {
    if (!validPath(d.path) || seen.has(d.path) || !/^[a-f0-9]{64}$/i.test(d.sha256) || !Number.isSafeInteger(d.bytes) || d.bytes < 0) throw new Error('Invalid document entry in inventory.');
    seen.add(d.path);
    return {path:d.path, category:d.path.split('/')[0], bytes:d.bytes, sha256:d.sha256.toLowerCase(), encrypted:!d.path.startsWith('vehicles/'), pdfPassword:typeof inventory.preview_passwords?.[d.path]==='string'?inventory.preview_passwords[d.path]:undefined, pages:Number.isSafeInteger(d.pages) && d.pages > 0 ? d.pages : null, displayTitle:typeof d.display_title==='string'&&d.display_title.length<=150&&!/[\x00-\x1f]/.test(d.display_title)?d.display_title:null};
  });
}
export async function decryptBytes(bytes, passphrase) {
  const message = await openpgp.readMessage({binaryMessage:bytes});
  const {data} = await openpgp.decrypt({message, passwords:[passphrase], format:'binary'});
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}
export async function verifyBytes(bytes, doc) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(hash, b => b.toString(16).padStart(2,'0')).join('');
  if (bytes.byteLength !== doc.bytes || hex !== doc.sha256) throw new Error('Integrity check failed. Refresh the archive and try again.');
  return bytes;
}
export async function fetchArchive(path, token, signal, fetcher = fetch) {
  if (path !== 'archive/inventory.json.gpg' && (!path.startsWith('archive/') || !validPath(path.slice(8)))) throw new Error('Invalid archive path.');
  const endpoint = `https://api.github.com/repos/${REPO}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=main`;
  const response = await fetcher(endpoint, {headers:{Authorization:`Bearer ${token}`, Accept:'application/vnd.github.raw+json', 'X-GitHub-Api-Version':'2022-11-28'}, cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', signal});
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('GitHub denied access. Check your token and its repository permissions.');
    if (response.status === 404) throw new Error('Archive file not found. Check that your token has Contents: Read-only access to Documents.');
    throw new Error(`GitHub request failed (${response.status}). Try again.`);
  }
  return new Uint8Array(await response.arrayBuffer());
}
export async function loadInventory(token, passphrase, signal, fetcher = fetch) {
  const bytes = await fetchArchive('archive/inventory.json.gpg',token,signal,fetcher);
  let content;
  try { content = await decryptBytes(bytes,passphrase); } catch { throw new Error('Unable to unlock inventory. Check your archive passphrase.'); }
  try { return parseInventory(content); } finally { content.fill(0); }
}
export async function loadDocument(doc, token, passphrase, signal, fetcher = fetch) {
  const raw = await fetchArchive(`archive/${doc.path}${doc.encrypted ? '.gpg' : ''}`,token,signal,fetcher);
  let bytes;
  try { bytes = doc.encrypted ? await decryptBytes(raw,passphrase) : raw; } catch { throw new Error('Unable to decrypt this document.'); }
  try { return await verifyBytes(bytes,doc); } catch(e) { bytes.fill(0); throw e; }
}
export function selectDocuments(docs, category, query, year, sort, type='all', company='all') {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return docs.filter(d => {
    const searchable = `${d.path} ${documentTitle(d)} ${categoryLabel(d.category)} ${typeLabel(documentType(d))}`.toLowerCase();
    return (category === 'all' || d.category === category) && (type==='all'||documentType(d)===type) && (company==='all'||employer(d)===company) && (!year || years(d).includes(year)) && tokens.every(t => searchable.includes(t));
  }).sort((a,b) => {
    if (sort === 'size') return b.bytes-a.bytes || a.path.localeCompare(b.path);
    if (sort === 'name') return documentTitle(a).localeCompare(documentTitle(b)) || a.path.localeCompare(b.path);
    return documentDate(b).localeCompare(documentDate(a)) || a.path.localeCompare(b.path);
  });
}
export function previewMime(path) {
  return ({pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'})[fileExt(path)] || '';
}

// A remembered token is encrypted locally, never stored as plaintext.
const TOKEN_CONTEXT = new TextEncoder().encode('DocumentVault / RgnDunes/Documents / remembered-token-v1');
const TOKEN_ITERATIONS = 600000;
const encode64 = bytes => btoa(String.fromCharCode(...bytes));
const decode64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
async function tokenKey(passphrase, salt) {
  const encoded = new TextEncoder().encode(passphrase);
  try {
    const material = await crypto.subtle.importKey('raw', encoded, 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:TOKEN_ITERATIONS},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  } finally { encoded.fill(0); }
}
export async function sealToken(token, passphrase) {
  if (!token || !passphrase) throw new Error('Token and passphrase are required.');
  const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await tokenKey(passphrase,salt), plaintext=new TextEncoder().encode(token);
  try {
    const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:TOKEN_CONTEXT},key,plaintext));
    return JSON.stringify({version:1,salt:encode64(salt),iv:encode64(iv),ciphertext:encode64(encrypted)});
  } finally { plaintext.fill(0); }
}
export async function unsealToken(stored, passphrase) {
  try {
    if (typeof stored !== 'string' || stored.length > 10000) throw new Error('Invalid record');
    const record=JSON.parse(stored);
    if (record.version !== 1) throw new Error('Invalid version');
    const salt=decode64(record.salt),iv=decode64(record.iv),ciphertext=decode64(record.ciphertext);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 17) throw new Error('Invalid record');
    const key=await tokenKey(passphrase,salt);
    const plaintext=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:TOKEN_CONTEXT},key,ciphertext));
    try { return new TextDecoder('utf-8',{fatal:true}).decode(plaintext); } finally { plaintext.fill(0); }
  } catch { throw new Error('Unable to unlock remembered token. Check your passphrase or choose Use another token.'); }
}
