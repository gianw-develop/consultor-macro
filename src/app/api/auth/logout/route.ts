import { NextResponse } from "next/server";
import { sameOrigin } from "../../../../shared/server/auth-config";
import { getAuth } from "../../../../shared/server/auth";
export async function POST(request:Request){
 if(!sameOrigin(request))return NextResponse.json({error:"Origen no permitido."},{status:403});
 const auth=getAuth(request.headers.get("host"));if(!auth)return NextResponse.json({error:"Acceso no configurado."},{status:503});
 try{const res=await auth.api.signOut({headers:request.headers,asResponse:true});const out=NextResponse.json({ok:true});for(const c of res.headers.getSetCookie())out.headers.append("Set-Cookie",c);return out;}
 catch{return NextResponse.json({error:"No se pudo cerrar la sesión. Inténtalo otra vez."},{status:503});}
}
