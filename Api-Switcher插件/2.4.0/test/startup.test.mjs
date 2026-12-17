import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { apply } from '../lib/index.js'

test('startup failure reports 503 instead of pretending migration succeeded and retries after recovery', async()=>{
  const dir=fileURLToPath(new URL('.work/',import.meta.url));mkdirSync(dir,{recursive:true})
  let broken=true,route
  const ctx={settings:{writable:false,describe:()=>{if(broken)throw Error('fixture unavailable');return[]}},llm:{listConfigurableProviders:()=>[],listProviders:()=>[]},agentDefaultModel:{currentSelection:()=>({})},inject:(_deps,fn)=>fn(ctx),effect:fn=>fn(),webServer:{register:r=>{route=r}},get:()=>undefined}
  apply(ctx,{stateFile:mkdtempSync(dir+'startup-')+'/state.json'})
  const request={headers:{host:'127.0.0.1'},method:'GET',url:'/api-switcher/api/state'}
  const response=()=>({statusCode:0,setHeader(){},end(body){this.body=JSON.parse(body)}})
  const failed=response();await route.handler(request,failed);assert.equal(failed.statusCode,503);assert.equal(failed.body.error.code,'INITIALIZATION_FAILED')
  broken=false;const recovered=response();await route.handler(request,recovered);assert.equal(recovered.statusCode,200);assert.equal(recovered.body.value.version,'2.4.0+16')
})

test('agent request waterfall uses initialized defaults while preserving explicit off and all other request fields',async()=>{
 const dir=fileURLToPath(new URL('.work/',import.meta.url));mkdirSync(dir,{recursive:true});const file=mkdtempSync(dir+'reasoning-hook-')+'/state.json';
 writeFileSync(file,JSON.stringify({version:2,initialized:true,managed:['mimo'],favorites:[],providers:{mimo:{modelReasoningModes:{'mimo-v2.6-flash':'auto'}}}}));
 let hook;const profile={api:'openai-completions',baseURL:'https://api.xiaomimimo.com/v1',models:[{id:'mimo-v2.6-flash',reasoningEfforts:{off:null,high:'high'}}]};
 const ctx={settings:{writable:false,describe:()=>[{ns:'llm-pi-ai',revision:0,value:{providers:{mimo:profile}}}]},llm:{listConfigurableProviders:()=>[],listProviders:()=>[]},agentDefaultModel:{currentSelection:()=>({})},inject:()=>{},get:()=>undefined,on:(event,fn)=>{if(event==='agent/request')hook=fn}};
 apply(ctx,{stateFile:file});const original={provider:'mimo',model:'mimo-v2.6-flash',maxTokens:999};
 assert.deepEqual(await hook({},async()=>original),{...original,reasoningEffort:'high'});assert.equal(original.reasoningEffort,undefined);
 assert.deepEqual(await hook({},async()=>({...original,reasoningEffort:'off'})),{...original,reasoningEffort:'off'});
});

test('host hooks cap a live proposal and pass through retry policy while recording a redacted diagnosis', async()=>{
  const dir=fileURLToPath(new URL('.work/',import.meta.url)), hooks={}
  const file=mkdtempSync(dir+'feedback-')+'/state.json'
  const model='minimax/minimax-m4', provider='openrouter'
  const profile={baseURL:'https://openrouter.ai/api/v1',api:'openai-completions',models:[{id:model,maxTokens:524288,contextWindow:1000000}]}
  const ctx={settings:{writable:false,describe:()=>[{ns:'llm-pi-ai',revision:0,value:{providers:{openrouter:profile}}}]},
    llm:{listConfigurableProviders:()=>[],listProviders:()=>[],listModels:async()=>profile.models},
    agentDefaultModel:{currentSelection:()=>({provider,model})},get:()=>undefined,on:(event,fn)=>{hooks[event]=fn},
    inject:(_deps,fn)=>fn(ctx),effect:fn=>fn(),webServer:{register:r=>{ctx.route=r}}}
  apply(ctx,{stateFile:file})
  const event={agent:{},turn:1,step:1,provider}
  assert.equal((await hooks['agent/request'](event,async()=>({model,provider}))).maxTokens,262144)
  const action={kind:'retry'}
  assert.equal(await hooks['agent/request-error']({...event,failure:{message:'zdr-violation-by-account sensitive-data'}},async()=>action),action)
  async function read(){
    let body
    await ctx.route.handler({headers:{host:'127.0.0.1'},method:'GET',url:'/api-switcher/api/state'},{setHeader(){},end(v){body=JSON.parse(v)}})
    return body.value.sources[0].models[0].feedback
  }
  assert.match((await read()).label,/零数据保留/)
  assert.ok(!JSON.stringify(await read()).includes('sensitive-data'))
  hooks['session/event']({}, {type:'assistant/message',data:{message:{source:{provider,model}}}})
  assert.equal((await read()).ok,true)
})
