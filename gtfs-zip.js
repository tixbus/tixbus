// Restricted GTFS ZIP reader. Never writes archive paths to disk.
const MAX_ZIP=30*1024*1024, MAX_TOTAL=200*1024*1024;
const text=new TextDecoder('utf-8',{fatal:true});
export function zipEntries(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>MAX_ZIP)throw Error('zip_size');
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let e=-1;
 for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)if(d.getUint32(p,true)===0x06054b50&&p+22+d.getUint16(p+20,true)===bytes.length){e=p;break}
 if(e<0||d.getUint16(e+4,true)||d.getUint16(e+6,true))throw Error('zip_directory');
 const n=d.getUint16(e+10,true),size=d.getUint32(e+12,true),off=d.getUint32(e+16,true);
 if(!n||n>128||n!==d.getUint16(e+8,true)||off+size!==e)throw Error('zip_directory');
 const out=new Map();let p=off,total=0;
 for(let i=0;i<n;i++){
  if(p+46>e||d.getUint32(p,true)!==0x02014b50)throw Error('zip_entry');
  const flag=d.getUint16(p+8,true),method=d.getUint16(p+10,true),crc=d.getUint32(p+16,true),compressed=d.getUint32(p+20,true),raw=d.getUint32(p+24,true),len=d.getUint16(p+28,true),extra=d.getUint16(p+30,true),comment=d.getUint16(p+32,true),local=d.getUint32(p+42,true);
  if(p+46+len+extra+comment>e||(flag&1)||![0,8].includes(method)||local+30>off||raw>100*1024*1024||(total+=raw)>MAX_TOTAL)throw Error('zip_entry');
  const name=text.decode(bytes.subarray(p+46,p+46+len)).replace(/^\.\//,'');p+=46+len+extra+comment;
  if(!/^[A-Za-z0-9_.-]+$/.test(name)||out.has(name)||d.getUint32(local,true)!==0x04034b50||d.getUint16(local+8,true)!==method)throw Error('zip_path');
  const start=local+30+d.getUint16(local+26,true)+d.getUint16(local+28,true);
  if(start+compressed>off||start<local+30)throw Error('zip_bounds');
  out.set(name,{name,method,crc,raw,bytes:bytes.subarray(start,start+compressed)});
 }
 if(p!==e)throw Error('zip_directory');
 for(const name of ['agency.txt','routes.txt','trips.txt','stops.txt','stop_times.txt'])if(!out.get(name)?.raw)throw Error('gtfs_missing');
 if(!out.get('calendar.txt')?.raw&&!out.get('calendar_dates.txt')?.raw)throw Error('gtfs_calendar');
 return out;
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
export function crc32(bytes,seed=0){let c=seed^0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
export function entryStream(e){const stream=new Blob([e.bytes]).stream();return e.method===0?stream:stream.pipeThrough(new DecompressionStream('deflate-raw'))}
export async function readEntry(e,max=12*1024*1024){
 if(!e||e.raw>max)throw Error('entry_size'); const out=new Uint8Array(e.raw),reader=entryStream(e).getReader();let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(n+value.length>e.raw)throw Error('entry_size');out.set(value,n);n+=value.length}}finally{await reader.cancel().catch(()=>{})}
 if(n!==e.raw||crc32(out)!==e.crc)throw Error('entry_crc');return text.decode(out).replace(/^\uFEFF/,'');
}
export function csvRow(line){const out=[];let v='',q=false;for(let i=0;i<line.length;i++){const c=line[i];if(q&&c==='"'){if(line[i+1]==='"'){v+='"';i++}else q=false}else if(!q&&c==='"'&&!v)q=true;else if(!q&&c===','){out.push(v);v=''}else v+=c}if(q)throw Error('csv_quote');out.push(v);return out}
export async function* csvRows(entry){const reader=entryStream(entry).getReader(),dec=new TextDecoder('utf-8',{fatal:true});let pending='',n=0,crc=0;try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>entry.raw)throw Error('entry_size');crc=crc32(value,crc);pending+=dec.decode(value,{stream:true});let i=0,j;while((j=pending.indexOf('\n',i))>=0){const row=pending.slice(i,j).replace(/\r$/,'');i=j+1;if(row)yield csvRow(row)}pending=pending.slice(i);if(pending.length>100000)throw Error('csv_line_size')}pending+=dec.decode();if(pending.trim())yield csvRow(pending.replace(/\r$/,''));if(n!==entry.raw||crc!==entry.crc)throw Error('entry_crc')}finally{await reader.cancel().catch(()=>{})}}
export async function checkEntry(e,requiredCols=[]){
 if(!e)throw Error('gtfs_missing');
 const reader=entryStream(e).getReader();let n=0,crc=0,head='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>e.raw)throw Error('entry_size');crc=crc32(value,crc);if(!head.includes('\n')&&head.length<8192)head+=new TextDecoder().decode(value.subarray(0,8192-head.length))}}finally{await reader.cancel().catch(()=>{})}
 if(n!==e.raw||crc!==e.crc)throw Error('entry_crc');
 const h=csvRow(head.split(/\r?\n/,1)[0].replace(/^\uFEFF/,''));
 if(!requiredCols.every(x=>h.includes(x)))throw Error('gtfs_columns');
}

export async function* csvBatches(entry){const reader=entryStream(entry).getReader(),dec=new TextDecoder('utf-8',{fatal:true});let pending='',n=0,crc=0,batch=[];try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>entry.raw)throw Error('entry_size');crc=crc32(value,crc);pending+=dec.decode(value,{stream:true});let i=0,j;while((j=pending.indexOf('\n',i))>=0){const row=pending.slice(i,j).replace(/\r$/,'');i=j+1;if(row)batch.push(csvRow(row));if(batch.length>=4096){yield batch;batch=[]}}pending=pending.slice(i);if(pending.length>100000)throw Error('csv_line_size')}pending+=dec.decode();if(pending.trim())batch.push(csvRow(pending.replace(/\r$/,'')));if(n!==entry.raw||crc!==entry.crc)throw Error('entry_crc');if(batch.length)yield batch}finally{await reader.cancel().catch(()=>{})}}
