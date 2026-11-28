import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { isAdmin } from './lib/auth-policy';
export async function proxy(req:NextRequest){
 let res=NextResponse.next({request:req}); const admin=req.nextUrl.pathname==='/admin'||req.nextUrl.pathname.startsWith('/admin/');
 if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY){return admin?NextResponse.redirect(new URL('/adminlogin',req.url)):res}
 const sb=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{cookies:{getAll:()=>req.cookies.getAll(),setAll(items){items.forEach(({name,value})=>req.cookies.set(name,value));res=NextResponse.next({request:req});items.forEach(({name,value,options})=>res.cookies.set(name,value,{...options,httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production'}))}}});
 const {data:{user}}=await sb.auth.getUser();
 if(admin&&!isAdmin(user)){const redirect=NextResponse.redirect(new URL('/adminlogin',req.url));res.cookies.getAll().forEach(c=>redirect.cookies.set(c));return redirect}
 return res;
}
export const config={matcher:['/admin/:path*','/adminlogin']};