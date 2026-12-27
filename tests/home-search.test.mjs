import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const data=JSON.parse(html.match(/<script id="data"[^>]*>([\s\S]*?)<\/script>/)[1]);
const lines=data[0];
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j)};
assert.match(html,/<input[^>]+id="q"[^>]+type="search"/);
assert.match(html,/<input[^>]+id="stationQ"[^>]+type="search"/);
assert.match(html,/\['q','stationQ'\].*addEventListener\(ev,searchHome\)/);
assert.match(html,/#chips\[hidden\]\{display:none!important\}/);

const fields={q:{id:'q',value:''},stationQ:{id:'stationQ',value:''},chips:{hidden:false},lineCount:{textContent:''},list:{innerHTML:''}};
const calls={urb:0,metro:0};
const stationRows=[
 {label:'Estação Tubo Boqueirão',bare:'boqueirao',type:'tubo',hay:'estacao tubo boqueirao'},
 {label:'Terminal Boqueirão',bare:'boqueirao',type:'terminal',hay:'terminal boqueirao'},
 {label:'Estação Tubo Xaxim',bare:'xaxim',type:'tubo',hay:'estacao tubo xaxim'}
];
const context=vm.createContext({
 lines,cat:'',lineLimit:80,stationSearchLimit:30,
 $:id=>fields[id],categoryOf:l=>l.CATEGORIA_SERVICO,categoryName:l=>l.CATEGORIA_SERVICO,categoryDefs:[],
 syncSearchCategory:()=>{},renderFav:()=>{},prepareStationSearchIcons:()=>{},
 stationSearchIndex:()=>{calls.urb++;return {rows:stationRows}},
 stationResultCard:s=>'<station>'+s.label+'</station>',
 card:l=>'<line>'+l.COD+' '+l.NOME+'</line>',
 amepIndex:()=>{calls.metro++;return [{n:'Terminal Boqueirão',links:new Map()},{n:'Rua Boqueirão',links:new Map()},{n:'Terminal Pinheirinho',links:new Map()}]},
 displayStopName:s=>s,nearStopArt:()=>'',amepBestLinks:()=>[],amepClock:()=>({}),esc:s=>s
});
vm.runInContext([
 between('const lineSearchNorm=','let stationSearchLimit=').replace("let lineLimit=80,mapSection='Lines';",""),
 between('function matchingStations(value)','function prepareStationSearchIcons()'),
 between('function matchingAmepStations(q)','setInterval(amepRefresh'),
 between('function searchHome(e)','const PIN_KEY=')
].join('\n'),context);
const type=(id,q)=>{fields[id].value=q;vm.runInContext('searchHome({currentTarget:$('+JSON.stringify(id)+')})',context)};
const result=()=>fields.list.innerHTML;
type('q','Boqueirão');
assert.match(result(),/^<line>503 BOQUEIRÃO<\/line>/);
assert(!result().includes('<station>'));
assert(!result().includes('Estações e terminais'));
assert.deepEqual(calls,{urb:0,metro:0});
assert.equal(fields.chips.hidden,false);
type('q','503');
assert.match(result(),/^<line>503 BOQUEIRÃO<\/line>/);
type('q','A01');
assert.match(result(),/^<line>A01 CURITIBA-CACHOEIRA<\/line>/);
type('stationQ','Boqueirao');
assert.equal(fields.q.value,'');
assert.match(result(),/<station>Estação Tubo Boqueirão<\/station>/);
assert.match(result(),/<station>Terminal Boqueirão<\/station>/);
assert.match(result(),/Estações e terminais · AMEP/);
assert(!result().includes('Rua Boqueirão'));
assert(!result().includes('<line>'));
assert.match(fields.lineCount.textContent,/^3 /);
assert.equal(fields.chips.hidden,true);
// Late events from the cleared field must not erase the active station search.
type('q','');
assert.equal(fields.stationQ.value,'Boqueirao');
assert.match(result(),/<station>/);
type('stationQ','terminal Boqueirão');
assert(!result().includes('Estação Tubo Boqueirão'));
assert.match(result(),/<station>Terminal Boqueirão/);
type('stationQ','zzzzz');
assert.match(result(),/Nenhum terminal ou estação-tubo encontrado/);
assert(!result().includes('<line>'));
type('q','zzzzz');
assert.equal(fields.stationQ.value,'');
assert.match(result(),/Nenhuma linha encontrada/);
assert(!result().includes('<station>'));
type('q','');
assert.match(result(),/<line>/);
assert.equal(fields.chips.hidden,false);
assert(!result().includes('<station>'));
type('stationQ','503');
assert.match(result(),/Nenhum terminal ou estação-tubo encontrado/);
assert(!result().includes('<line>'));
// Confirmed identity: one public record, full source data and compatibility
// for the old AMEP identifier. Never deduplicate arbitrary matching numbers.
const categories=vm.runInNewContext(between('const categoryDefs=','const busGlyph=')+';({categoryDefs,categoryOf,categoryName})',{colors:{TURISMO:'#A7BD16'},METRO_COLOR:'#B0AF9A'});
assert.equal(categories.categoryDefs.filter(c=>c[0]==='TRONCAL').length,0);
assert.equal(categories.categoryOf({CATEGORIA_SERVICO:'TRONCAL'}),'CONVENCIONAL');
assert.equal(categories.categoryName({CATEGORIA_SERVICO:'TRONCAL'}),'Troncal');
assert.equal(categories.categoryOf({CATEGORIA_SERVICO:'CONVENCIONAL'}),'CONVENCIONAL');
assert.equal(categories.categoryName({CATEGORIA_SERVICO:'CONVENCIONAL'}),'Convencional');
assert.equal(categories.categoryOf({CATEGORIA_SERVICO:'METROPOLITANO'}),'METROPOLITANO');
const grouped=lines.filter(l=>categories.categoryOf(l)==='CONVENCIONAL');
assert.equal(grouped.length,lines.filter(l=>['CONVENCIONAL','TRONCAL'].includes(l.CATEGORIA_SERVICO)).length);
assert(grouped.some(l=>l.CATEGORIA_SERVICO==='TRONCAL'));
console.log('Convencional + Troncal:',grouped.length,'linhas, tipos originais preservados');
const byCod=Object.fromEntries(lines.map(l=>[l.COD,l]));
const saved={};
const shareContext=vm.createContext({byCod,fav:new Set(['AMEP-206','206','A01']),ls:{s:(k,v)=>saved[k]=v},esc:String,amepDocs:l=>l.LINKS.map(x=>x[0]).join('|')});
vm.runInContext(between('const SHARED_LINE_ALIASES=','const categoryDefs='),shareContext);
shareContext.input=lines;
const unified=vm.runInContext('unifySharedLines(input)',shareContext);
assert.equal(unified.length,lines.length-1);
assert.equal(unified.filter(l=>(l.AMEP_CODE||l.COD)==='206').length,1);
const primary=unified.find(l=>l.COD==='206');
assert.equal(primary.CATEGORIA_SERVICO,'LINHA DIRETA');
assert.equal(primary.NOME_COR,'PRATA');
assert(!primary.METRO);
assert.equal(primary.SHARED_AMEP.COD,'AMEP-206');
assert.equal(byCod['AMEP-206'].METRO,1);
assert(primary.SHARED_AMEP.LINKS.some(([t])=>t.includes('28/12/2026')));
assert.equal(vm.runInContext("canonicalLineCode('AMEP-206')",shareContext),'206');
assert.equal(vm.runInContext("canonicalLineCode('A01')",shareContext),'A01');
vm.runInContext('migrateSharedFavorites()',shareContext);
assert.deepEqual(JSON.parse(saved['cb-fav']),['206','A01']);
assert.match(vm.runInContext("sharedLineDocs(byCod['206'])",shareContext),/28\/12\/2026/);
context.lines=unified;
type('q','Barreirinha');
assert.equal((result().match(/<line>206 /g)||[]).length,1);
assert(!result().includes('AMEP-206'));
type('q','206');
assert.match(result(),/^<line>206 BARREIRINHA/);
assert(!result().includes('AMEP-206'));
console.log('OK: buscas isoladas; URBS/AMEP; código exato; acentos; mudança entre campos; resultados vazios; categorias.');
