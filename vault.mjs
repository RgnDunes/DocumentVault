import * as openpgp from './vendor/openpgp.min.mjs';

export const REPO = 'RgnDunes/Documents';
export const CATEGORIES = [
  ['all', 'All documents', '▦'], ['identity', 'Identity', '◈'],
  ['vehicles', 'Vehicles', '◉'], ['employment', 'Employment', '▤'],
  ['education', 'Education', '◇'], ['tax', 'Tax records', '◫'],
  ['investments', 'Investments', '↗'], ['banking', 'Banking', '▥'],
];
const categories = new Map(CATEGORIES.map(([key, label]) => [key, label]));
export const categoryLabel = key => categories.get(key) || key;
export const fileName = path => path.split('/').at(-1);
export const fileExt = path => fileName(path).split('.').at(-1).toLowerCase();
export const prettify = s => s.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).replace(/\b(Pdf|Pan|Aadhaar|Esop|Puc|Rc|Fy|Ay|Uan|Itr)\b/g, s => s === 'Aadhaar' ? s : s.toUpperCase());
export const documentTitle = path => prettify(fileName(path).replace(/\.[^.]+$/, ''));
export const documentFolder = path => path.split('/').slice(0,-1).map(prettify).join(' / ');
export const years = path => [...new Set(path.match(/(?:19|20)\d{2}/g) || [])];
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
  return inventory.documents.map(d => {
    if (!validPath(d.path) || seen.has(d.path) || !/^[a-f0-9]{64}$/i.test(d.sha256) || !Number.isSafeInteger(d.bytes) || d.bytes < 0) throw new Error('Invalid document entry in inventory.');
    seen.add(d.path);
    return {path:d.path, category:d.path.split('/')[0], bytes:d.bytes, sha256:d.sha256.toLowerCase(), encrypted:!d.path.startsWith('vehicles/'), pages:Number.isSafeInteger(d.pages) && d.pages > 0 ? d.pages : null};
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
export function selectDocuments(docs, category, query, year, sort) {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return docs.filter(d => {
    const searchable = `${d.path} ${documentTitle(d.path)} ${categoryLabel(d.category)}`.toLowerCase();
    return (category === 'all' || d.category === category) && (!year || years(d.path).includes(year)) && tokens.every(t => searchable.includes(t));
  }).sort((a,b) => {
    if (sort === 'size') return b.bytes-a.bytes || a.path.localeCompare(b.path);
    if (sort === 'name') return documentTitle(a.path).localeCompare(documentTitle(b.path)) || a.path.localeCompare(b.path);
    const date = d => d.path.match(/(?:19|20)\d{2}[-/]\d{2}(?:[-/]\d{2})?/)?.[0].replaceAll('/','-') || years(d.path).sort().at(-1) || '';
    return date(b).localeCompare(date(a)) || a.path.localeCompare(b.path);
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
