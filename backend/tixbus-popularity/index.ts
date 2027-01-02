import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const origin = "https://tixbus.github.io";
const key = "sb_publishable_wqmQz-S7l1clrYjlBtRTsw_uoQQg7M4";
const headers = { "Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"apikey,content-type","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Content-Type":"application/json","Vary":"Origin" };
const reply=(data:unknown,status=200,cache="no-store")=>new Response(JSON.stringify(data),{status,headers:{...headers,"Cache-Control":cache}});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.headers.get("Origin")!==origin || req.headers.get("apikey")!==key)return reply({error:"not authorized"},403);
 if(req.method!=="GET"&&req.method!=="POST")return reply({error:"method"},405);
 const secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),base=Deno.env.get("SUPABASE_URL");
 if(!secret||!base)return reply({error:"unavailable"},503);
 const rpc=async(name:string,body:object)=>fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{"apikey":secret,"Authorization":"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify(body)});
 try{
  if(req.method==="GET"){
   const r=await rpc("tixbus_line_popularity",{});if(!r.ok)return reply({error:"unavailable"},503);
   return reply({rows:await r.json(),day:new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())},200,"public, max-age=900");
  }
  if(Number(req.headers.get("content-length")||0)>512)return reply({error:"invalid"},400);
  const raw=await req.text();if(raw.length>512)return reply({error:"invalid"},400);
  const {code,token}=JSON.parse(raw);
  if(typeof code!=="string"||! /^(AMEP-)?[A-Z0-9]{3}$/.test(code)||typeof token!=="string"||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token))return reply({error:"invalid"},400);
  const r=await rpc("tixbus_record_line_consultation",{p_code:code,p_token:token});
  if(!r.ok)return reply({error:"unavailable"},503);
  return reply({ok:true});
 }catch{return reply({error:"unavailable"},503)}
});