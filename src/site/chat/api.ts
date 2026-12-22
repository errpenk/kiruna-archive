import type { ChatSource } from '../components/types';

interface AssistantPayload {
  answer?: string;
  sources?: ChatSource[];
  used_ai?: boolean;
  mode?: string;
  offer_google?: boolean;
  web_search_unavailable?: boolean;
}

// #region requests
function canReachChatApi(){
  return window.location.protocol!=='file:'&&window.location.origin!=='null'&&navigator.onLine!==false;
}

// Cache positive checks only. A timeout during startup should not disable AI for the session.
let liveChatApiAvailable=false;
let chatTimeoutMs=30000;
async function hasLiveChatApi(){
  if(!canReachChatApi()) return false;
  if(liveChatApiAvailable) return true;
  // Server-rendered pages know their provider. A slow health probe must not bypass AI.
  const provider=document.documentElement?.dataset?.chatProvider;
  if(provider){
    chatTimeoutMs=provider==='ollama'?120000:provider==='ark'?90000:30000;
    return true;
  }
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),4000);
  try{
    const response=await fetch(new URL('api/health',document.baseURI).pathname,{signal:controller.signal,cache:'no-store'});
    const health: {aiEnabled?:boolean; hasArkKey?:boolean; hasArkModel?:boolean; provider?:string} | null = response.ok?await response.json():null;
    liveChatApiAvailable=health?.aiEnabled ?? (health?.hasArkKey===true && health?.hasArkModel===true);
    // Ark can run a second search to fill gaps in the first answer.
    if(health?.provider==='ark') chatTimeoutMs=90000;
    if(health?.provider==='ollama') chatTimeoutMs=120000;
    return liveChatApiAvailable;
  }catch(e){return false;}
  finally{clearTimeout(timer);}
}

async function requestAssistantPayload(endpoint: string,body: Record<string,unknown>){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),chatTimeoutMs);
  try{
    const response=await fetch(endpoint,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(body||{}),signal:controller.signal
    });
    const payload: AssistantPayload | null = await response.json().catch(():null=>null);
    return {response,payload};
  }finally{clearTimeout(timer);}
}

function hasAiAnswerPayload(payload: AssistantPayload | null | undefined): payload is AssistantPayload & {answer:string} {
  const answer=String(payload?.answer||'').trim();
  const mode=String(payload?.mode||'');
  if(!answer) return false;
  if(payload?.used_ai!==true) return false;
  return mode!=='archive-only'&&mode!=='archive-fallback'&&mode!=='archive-missing';
}
// #endregion

export { hasLiveChatApi, requestAssistantPayload, hasAiAnswerPayload };
