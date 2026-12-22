import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {createClient} from "@/lib/supabase/server";
import {createAdminClient} from "@/lib/supabase/admin";

export async function POST(request:Request){
 const auth=await createClient();const {data:{user}}=await auth.auth.getUser();if(!user)return NextResponse.json({error:"Sign in required."},{status:401});
 const db=createAdminClient();const {data:admin}=await db.from("admin_users").select("role,active").eq("user_id",user.id).maybeSingle();
 if(!admin?.active||!["founder","super_admin","moderator"].includes(admin.role))return NextResponse.json({error:"Banner administrator access required."},{status:403});
 const form=await request.formData();const file=form.get("file");
 if(!(file instanceof File))return NextResponse.json({error:"Choose an image file."},{status:400});
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024)return NextResponse.json({error:"Use JPG, PNG or WebP up to 5 MB."},{status:400});
 const bucket="pickit-banners";const {data:existing}=await db.storage.getBucket(bucket);
 if(!existing){const {error}=await db.storage.createBucket(bucket,{public:true,fileSizeLimit:5*1024*1024,allowedMimeTypes:["image/jpeg","image/png","image/webp"]});if(error&& !error.message.toLowerCase().includes("already exists"))return NextResponse.json({error:error.message},{status:400});}
 const extension=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";const path=user.id+"/"+randomUUID()+"."+extension;
 const {error}=await db.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});
 if(error)return NextResponse.json({error:error.message},{status:400});
 const {data:{publicUrl}}=db.storage.from(bucket).getPublicUrl(path);
 return NextResponse.json({url:publicUrl});
}
