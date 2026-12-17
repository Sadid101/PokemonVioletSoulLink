import { createClient, SupabaseClient } from '@supabase/supabase-js';
let client:SupabaseClient|null=null;
export function getSupabase(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key||url.includes('YOUR_PROJECT')) return null;
 if(!client) client=createClient(url,key,{realtime:{params:{eventsPerSecond:10}}});
 return client;
}
