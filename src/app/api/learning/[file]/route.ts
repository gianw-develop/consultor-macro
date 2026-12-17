import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { localPreview } from "../../../../shared/server/auth-config";
import { requestAuth, authorizedSession } from "../../../../shared/server/supabase-request";
import files from "../../../../modules/annienexus/published-learning-files.json";
const allowedFiles=new Set(files.map(f=>f.file));
export const dynamic="force-dynamic";
// En Cloudflare el material privado vive en KV (binding PRIVADO); en local o Vercel, en el disco.
async function privateFile(file:string):Promise<ArrayBuffer|Uint8Array|null>{
 try{const {getCloudflareContext}=await import("@opennextjs/cloudflare");const kv=(getCloudflareContext().env as {PRIVADO?:{get(k:string,t:"arrayBuffer"):Promise<ArrayBuffer|null>}}).PRIVADO;if(kv)return await kv.get(`learning/${file}`,"arrayBuffer");}catch{}
 return new Uint8Array(await readFile(path.join(process.cwd(),"private/learning-published",file)));
}
export async function GET(request:Request,{params}:{params:Promise<{file:string}>}){
 const {file}=await params;if(!/^[a-f0-9]{16}\.(jpg|png|md|txt)$/.test(file))return new NextResponse(null,{status:404});
 const auth=requestAuth(request),local=localPreview()&&["127.0.0.1","localhost"].includes(new URL(request.url).hostname);
 try{
 if(!local&&(!auth||!await authorizedSession(auth)))return new NextResponse(null,{status:401,headers:{"Cache-Control":"no-store"}});
 if(!allowedFiles.has(file))return new NextResponse(null,{status:404,headers:{"Cache-Control":"no-store"}});
 const bytes=await privateFile(file);if(!bytes)return new NextResponse(null,{status:404,headers:{"Cache-Control":"no-store"}});
 const type=file.endsWith('.jpg')?'image/jpeg':file.endsWith('.png')?'image/png':'text/plain; charset=utf-8';
 const response=new NextResponse(bytes as BodyInit,{headers:{"Content-Type":type,"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"}});return auth?auth.apply(response):response;
 }catch{return new NextResponse(null,{status:404,headers:{"Cache-Control":"no-store"}});}
}
