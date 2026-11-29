import { AccessForm } from "../../shared/ui/access-form";
import { authConfiguration } from "../../shared/server/auth-config";
import { safePostLoginPath } from "../../shared/auth-destination";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{next?:string|string[];estado?:string|string[]}>}){
 const {next,estado}=await searchParams;
 const config=authConfiguration();
 return <AccessForm configured={!!config} destination={safePostLoginPath(next)} notice={typeof estado==="string"?estado:undefined} supabaseUrl={config?.url} supabaseKey={config?.key}/>;
}
