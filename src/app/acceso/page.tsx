import { AccessForm } from "../../shared/ui/access-form";
import { safePostLoginPath } from "../../shared/auth-destination";
import { headers } from "next/headers";
import { getAuth } from "../../shared/server/auth";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{next?:string|string[];estado?:string|string[]}>}){
 const {next,estado}=await searchParams;
 return <AccessForm configured={!!getAuth((await headers()).get("host"))} destination={safePostLoginPath(next)} notice={typeof estado==="string"?estado:undefined}/>;
}
