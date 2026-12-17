/* api-switcher. Uses DSH's native model-selection seat and session projection. */
window.__ModuleLoader__.load({id:'dsh-api-switcher',factory:require=>{
  const React=require('react'), {createElement:h,useState,useEffect,useId,useRef,useSyncExternalStore}=React, {createPortal}=require('react-dom')
  const quotesBySource=new Map()
  const BASE='/api-switcher/api/', listeners=new Set()
  let cached=null,pending=null,publication=0
  function publish(value){publication++;cached=value.state||value;for(const fn of listeners)fn(cached);return cached}
  async function api(route,body,signal) {
    const headers=body?{'content-type':'application/json'}:{}
    if (route==='credential') headers['x-dsh-api-switcher']='1'
    const response=await fetch(BASE+route,{
      method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,
      cache:'no-store',signal
    })
    const data=await response.json()
    if (!data.ok) throw new Error(data.error?.message||'操作失败，请重试')
    return data.value
  }
  function refresh(){if(!pending){const at=publication;pending=api('state').then(value=>at===publication?publish(value):cached).finally(()=>{pending=null})}return pending}
  function useProviders(){const[state,setState]=useState(cached),[error,setError]=useState('');useEffect(()=>{const accept=value=>{setState(value);setError('')};listeners.add(accept);refresh().catch(e=>setError(e.message));const focus=()=>refresh().catch(()=>{});window.addEventListener('focus',focus);return()=>{listeners.delete(accept);window.removeEventListener('focus',focus)}},[]);const missing=state?.sources.filter(s=>s.website&&!s.logo).map(s=>s.id).join(',')||'';useEffect(()=>{if(!missing)return;const t=setTimeout(()=>refresh().catch(()=>{}),2000);return()=>clearTimeout(t)},[missing]);return[state,error]}
  function scheme(){const html=document.documentElement;if(html.dataset.theme==='dark'||/(?:^|\s)dark(?:\s|$)/.test(html.className))return'dark';if(html.dataset.theme==='light')return'light';const n=getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g)?.map(Number);if(n&&n.length>=3&&(n.length===3||n[3]>0))return(n[0]+n[1]+n[2])/3<100?'dark':'light';return window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}
  function useScheme(){const[v,set]=useState(scheme);useEffect(()=>{const change=()=>set(scheme()),o=new MutationObserver(change);o.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme','style']});const m=window.matchMedia('(prefers-color-scheme: dark)');m.addEventListener('change',change);return()=>{o.disconnect();m.removeEventListener('change',change)}},[]);return v}
  const paths={plus:'M12 5v14M5 12h14',search:'m21 21-4.5-4.5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0',chevron:'m9 5 7 7-7 7',down:'m6 9 6 6 6-6',check:'m5 12 4 4L19 6',close:'m6 6 12 12M6 18 18 6',refresh:'M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 13 1M18 18a8 8 0 0 1-13-1',settings:'M4 7h16M4 17h16M8 4v6M16 14v6',edit:'m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L3 16l-1 5Z',link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',arrow:'M5 12h14m-5-5 5 5-5 5',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',globe:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c-4 5-4 13 0 18M12 3c4 5 4 13 0 18'}
  function Icon({name,size=16}){return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:paths[name]||paths.settings}))}
  function Logo({source,size=36,brand=false}){
    const[failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[source?.logo]);
    const text=source?.name||source?.id||'API',color=['#6479d7','#159ea2','#b57545','#8b64bf'][([...text].reduce((a,c)=>a+c.charCodeAt(0),0))%4],hasImage=(brand||source?.logo)&&!failed;
    return h('span',{className:`ap-logo ${brand?'ap-brand-logo':''} ${hasImage?'':'is-placeholder'}`,style:{width:size,height:size,'--logo-color':color}},hasImage?h('img',{src:brand?BASE+'brand':source.logo,alt:brand?'api-switcher标志':`${text}图标`,onError:()=>setFailed(true)}):h('span',{'aria-hidden':true},text.replace(/[^\p{L}\p{N}]/gu,'').slice(0,2).toUpperCase()))
  }
  function Button({children,icon,primary=false,danger=false,...props}){return h('button',{type:'button',...props,className:`ap-button ${primary?'ap-primary':''} ${danger?'ap-danger':''} ${props.className||''}`},icon&&h(Icon,{name:icon}),children)}
  function Toggle({value,onChange,label,disabled=false}){return h('button',{type:'button',role:'switch','aria-checked':!!value,'aria-label':label,disabled,onClick:()=>onChange(!value),className:`ap-switch ${value?'is-on':''}`},h('span'))}
  function Field({label,help,children}){return h('label',{className:'ap-field'},h('span',{className:'ap-field-label'},label),children,help&&h('span',{className:'ap-help'},help))}
  function CredentialField({provider,credential,value,onChange,disabled}) {
    const id=useId(), helpId=id+'-help', request=useRef(null)
    const [visible,setVisible]=useState(false), [stored,setStored]=useState(''), [loading,setLoading]=useState(false), [error,setError]=useState('')
    useEffect(()=>()=>request.current?.abort(),[])

    async function toggle() {
      if (visible) {
        setVisible(false)
        setStored('')
        return
      }
      if (value) {
        setVisible(true)
        return
      }
      if (!credential?.revealable || request.current) return
      const controller=new AbortController()
      request.current=controller
      setLoading(true)
      setError('')
      try {
        const result=await api('credential',{provider},controller.signal)
        if (!controller.signal.aborted) {
          setStored(result.apiKey)
          setVisible(true)
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message)
      } finally {
        if (!controller.signal.aborted) {
          request.current=null
          setLoading(false)
        }
      }
    }

    function edit(event) {
      request.current?.abort()
      request.current=null
      setLoading(false)
      setError('')
      setStored('')
      onChange(event.target.value)
    }

    const help=credential?.revealable ? '可查看或替换已保存的密钥，留空保留原密钥'
      : credential?.configured ? '此密钥由 DSH 或启动环境提供'
      : '填写供应商提供的 API Key'
    return h('div',{className:'ap-field'},
      h('label',{className:'ap-field-label',htmlFor:id},'API密钥'),
      h('div',{className:'ap-key-field'},
        h('input',{id,type:visible?'text':'password',value:value||stored,onChange:edit,disabled,
          placeholder:credential?.configured?'已保存 · 输入可替换':'粘贴API Key',
          autoComplete:'off',autoCapitalize:'none',spellCheck:false,'aria-describedby':helpId}),
        h('button',{type:'button',onClick:toggle,disabled:disabled||loading||!visible&&!value&&!credential?.revealable},
          h(Icon,{name:'eye'}),visible?'隐藏密钥':loading?'读取中…':'显示密钥')),
      h('span',{id:helpId,className:'ap-help'},help),
      error&&h('span',{className:'ap-error',role:'alert'},error))
  }
  function searchTokens(query){return String(query||'').normalize('NFKC').trim().toLowerCase().split(/\s+/u).filter(Boolean)}
  function matchesModel(source,model,tokens){const text=[source?.name,source?.id,model?.name,model?.id].filter(Boolean).join(' ').normalize('NFKC').toLowerCase(),compact=text.replace(/[\s\-_.:/]+/gu,'');return tokens.every(token=>text.includes(token)||compact.includes(token.replace(/[\s\-_.:/]+/gu,'')))}
  function filterModelGroups(sources,query){const tokens=searchTokens(query),enabled=(sources||[]).filter(s=>s.enabled);const totalCount=enabled.reduce((n,s)=>n+s.models.filter(m=>m.enabled).length,0),groups=enabled.map(s=>({...s,models:s.models.filter(m=>m.enabled&&matchesModel(s,m,tokens))})).filter(s=>s.models.length);return{groups,totalCount,matchCount:groups.reduce((n,s)=>n+s.models.length,0),hasQuery:tokens.length>0}}
  function SearchBox({value,onChange,placeholder,label,inputRef,controls}){const localRef=useRef(null),field=inputRef||localRef;return h('div',{className:'ap-search'},h(Icon,{name:'search'}),h('input',{type:'search',ref:field,value,onChange:e=>onChange(e.target.value),placeholder,'aria-label':label,autoComplete:'off',spellCheck:false,...controls?{role:'combobox','aria-controls':controls,'aria-expanded':true,'aria-autocomplete':'list'}:{}}),value&&h('button',{type:'button',className:'ap-search-clear','aria-label':'清空搜索',title:'清空搜索',onClick:()=>{onChange('');field.current?.focus()}},h(Icon,{name:'close',size:14})))}
  const clone=value=>JSON.parse(JSON.stringify(value))
  function draftOf(source,revision){return{...clone(source),expectedRevision:revision,apiKey:'',models:source.models.map(m=>({...clone(m),enabled:m.enabled!==false}))}}
  function mergeModels(existing, incoming){
    const updates=new Map(incoming.map(m=>[m.id,m])), seen=new Set(existing.map(m=>m.id))
    return [...existing.map(m=>{
      const next=updates.get(m.id);if(!next)return m
      const result={...m}
      if(next.limitEvidence?.maxTokens==='route-limit')result.automaticLimits={...result.automaticLimits,maxTokens:next.maxTokens}
      if(m.inputMode!=='manual'&&next.input)Object.assign(result,{input:next.input,inputEvidence:next.inputEvidence,inputMode:m.inputMode||'auto'})
      if(next.specSource)Object.assign(result,{specSource:next.specSource,inputTokenLimit:next.inputTokenLimit,capacityWarning:undefined,automaticLimits:{contextWindow:next.contextWindow,maxTokens:next.maxTokens}})
      if(next.reasoningCapability&&(!m.reasoningMode||m.reasoningMode==='auto'))result.reasoningCapability=next.reasoningCapability
      for(const field of ['contextWindow','maxTokens']) {
        const mode=m.limitModes?.[field]||(m[field]===undefined?'auto':'manual')
        if(mode==='auto'&&Number.isSafeInteger(next[field])&&next[field]>0) {
          result[field]=next[field];result.discoveryEndpoint=next.discoveryEndpoint||result.discoveryEndpoint;result.limitModes={...result.limitModes,[field]:'auto'};result.limitEvidence={...result.limitEvidence,[field]:next.limitEvidence?.[field]||'discovery'}
        }
      }
      return result
    }),...incoming.filter(m=>!seen.has(m.id)).map(m=>({...m,inputMode:'auto',limitModes:{contextWindow:'auto',maxTokens:'auto'},enabled:false}))]
  }
  const formatTokens=value=>Number.isSafeInteger(value)?value.toLocaleString('en-US'):'待确认'
  function capacityLabel(model){const n=model.contextWindow??model.effectiveLimits?.contextWindow;return n?'上下文 '+formatTokens(n)+(model.capacityWarning?' · 待核对':''):'上下文待确认'}
  function ReasoningDetails({model,mode,onChange}) {
    const descriptionId=useId(),cap=model.reasoningCapability
    const options=mode==='auto'?Object.keys(cap?.efforts||{}):model.reasoningEfforts||[]
    return h('div',{className:'ap-capabilities'},
      h('label',null,'思考控制',h('select',{'aria-label':'思考配置方式','aria-describedby':descriptionId,value:mode,onChange:e=>onChange(e.target.value)},
        h('option',{value:'auto'},'按线路能力自动适配'),h('option',{value:'default'},'使用DSH默认'),mode==='manual'&&h('option',{value:'manual'},'保留手动配置'))),
      h('p',{id:descriptionId},options.length?`可用档位 ${options.join(' / ')}`:cap?.message||'思考档位待确认'),
      model.inputTokenLimit&&h('p',null,`官方最大输入 ${formatTokens(model.inputTokenLimit)}tokens`),
      (model.specSource||cap?.source)&&h('a',{href:model.specSource||cap.source,target:'_blank',rel:'noreferrer'},'查看模型规格'))
  }
  function capabilityLabel(model){return model.inputEvidence==='unknown'||!model.input?'能力待确认':model.input.includes('image')?'文字·图片':'文字'}
  function ModelsEditor({model,onDone,onClose}){
    const[value,setValue]=useState({...model,inputMode:model.inputMode||(model.input?'manual':'auto'),limitModes:{contextWindow:model.limitModes?.contextWindow||(model.contextWindow?'manual':'auto'),maxTokens:model.limitModes?.maxTokens||(model.maxTokens?'manual':'auto')},reasoningEfforts:model.reasoningEfforts}),[error,setError]=useState('');const change=(k,v)=>setValue(s=>({...s,[k]:v,...['contextWindow','maxTokens'].includes(k)?{limitModes:{...s.limitModes,[k]:v===''?'default':'manual'}}:{}}));function save(){if(!value.id?.trim())return setError('请填写完整模型ID');for(const k of['contextWindow','maxTokens'])if(value[k]!==''&&value[k]!==undefined&&value[k]!==null&&(!Number.isSafeInteger(Number(value[k]))||Number(value[k])<1))return setError('上下文和最大输出需填写正整数');if(value.contextWindow&&value.maxTokens&&Number(value.maxTokens)>=Number(value.contextWindow))return setError('最大输出必须小于上下文窗口');onDone({...value,id:value.id.trim(),contextWindow:value.contextWindow?Number(value.contextWindow):null,maxTokens:value.maxTokens?Number(value.maxTokens):null});onClose()}
    return h('div',{className:'ap-inner-overlay'},h('section',{className:'ap-model-editor',role:'dialog','aria-modal':true,'aria-label':'编辑模型'},h('div',{className:'ap-section-title'},h('h3',null,'模型信息'),h(Button,{icon:'close','aria-label':'关闭模型编辑',onClick:onClose})),h(Field,{label:'模型ID'},h('input',{value:value.id||'',onChange:e=>change('id',e.target.value),placeholder:'供应商提供的完整模型ID'})),h(Field,{label:'显示名称'},h('input',{value:value.name||'',onChange:e=>change('name',e.target.value),placeholder:'可选，便于识别'})),h('div',{className:'ap-fields-two'},['contextWindow','maxTokens'].map(field=>h('div',{key:field},h(Field,{label:field==='contextWindow'?'上下文窗口':'最大输出Token',help:'DSH当前生效 '+formatTokens(model.effectiveLimits?.[field])+' · '+(value.limitModes[field]==='manual'?'手动设置':value.limitModes[field]==='default'?'宿主默认':({'route-limit':'线路实测上限',discovery:'供应商目录',catalog:'内置目录'}[model.limitEvidence?.[field]]||model.specSource||'待确认'))},h('select',{'aria-label':field==='contextWindow'?'上下文设置方式':'输出设置方式',value:value.limitModes[field],onChange:e=>{const mode=e.target.value;setValue(s=>({...s,limitModes:{...s.limitModes,[field]:mode},[field]:mode==='default'?null:mode==='auto'?(model.automaticLimits?.[field]??null):s[field]}))}},h('option',{value:'auto'},'自动获取'),h('option',{value:'manual'},'手动设置'),h('option',{value:'default'},'使用DSH默认值'))),h('input',{type:'number',min:1,'aria-label':field==='contextWindow'?'上下文Token数':'输出Token数',disabled:value.limitModes[field]!=='manual',value:value[field]||'',onChange:e=>change(field,e.target.value),placeholder:'未确认'})))),h('div',{className:'ap-capabilities'},h('span',null,'输入能力'),h('label',null,h('input',{type:'checkbox',checked:value.inputMode==='auto',onChange:e=>setValue(s=>({...s,inputMode:e.target.checked?'auto':'manual',...e.target.checked?{}:{input:s.input||['text'],inputEvidence:'manual'}}))}),'自动识别'),h('label',null,h('input',{type:'checkbox',checked:true,disabled:true}),'文字'),h('label',null,h('input',{type:'checkbox',checked:!!value.input?.includes('image'),onChange:e=>setValue(s=>({...s,input:e.target.checked?['text','image']:['text'],inputMode:'manual',inputEvidence:'manual'}))}),'图片')),h(ReasoningDetails,{model,mode:value.reasoningMode||'auto',onChange:mode=>change('reasoningMode',mode)}),h('div',{className:'ap-actions'},h(Button,{onClick:onClose},'取消'),h(Button,{primary:true,onClick:save},'确认模型信息'))))
  }
  function ProviderSettings(){
    const[state,loadError]=useProviders(),theme=useScheme();const[selected,setSelected]=useState(null),[draft,setDraft]=useState(null),[tab,setTab]=useState('connection'),[query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[modelQuery,setModelQuery]=useState(''),[modelFilter,setModelFilter]=useState('all'),[busy,setBusy]=useState(''),[message,setMessage]=useState(null),[dirty,setDirty]=useState(false),[editing,setEditing]=useState(null),[confirm,setConfirm]=useState(null)
    useEffect(()=>{if(state&&!selected)setSelected(state.active?.provider||state.sources[0]?.id)},[!!state,selected]);useEffect(()=>{if(!state||!selected||selected==='new')return;const source=state.sources.find(s=>s.id===selected);if(source){setDraft(draftOf(source,state.revision));setDirty(false);setMessage(null)}},[selected,!!state])
    const update=(k,v)=>{if(busy)return;if(['apiKey','api','baseURL','id'].includes(k))quotesBySource.delete(JSON.stringify([draft.id,draft.baseURL,draft.api]));setDraft(s=>({...s,[k]:v}));setDirty(true)}
    function select(id){if(busy)return;if(dirty){setConfirm({type:'navigate',id});return}setSelected(id);setTab('connection');setModelQuery('');setConfirm(null)}
    function newDraft(){return{expectedRevision:state?.revision,id:'',name:'新供应商',baseURL:'',website:'',api:'openai-completions',apiKey:'',enabled:false,editable:true,models:[]}}
    function add(){if(busy)return;if(dirty){setConfirm({type:'new'});return}setSelected('new');setDraft(newDraft());setTab('connection');setDirty(true);setMessage(null)}
    async function run(name,work){if(busy)return;setBusy(name);setMessage(null);try{return await work()}catch(e){setMessage({kind:'error',text:e.message})}finally{setBusy('')}}
    async function save(){return run('保存配置',async()=>{let next;if(draft.api==='native'||draft.editable===false)next=await api('preferences',{expectedRevision:draft.expectedRevision||state.revision,provider:draft.id,name:draft.name,website:draft.website,enabled:draft.enabled,enabledModels:draft.models.filter(m=>m.enabled).map(m=>m.id)});else next=await api('sources',{expectedRevision:draft.expectedRevision||state.revision,source:{id:draft.id,name:draft.name,baseURL:draft.baseURL,website:draft.website||'',api:draft.api,enabled:draft.enabled,models:draft.models},apiKey:draft.apiKey});publish(next);setDraft(draftOf(next.sources.find(s=>s.id===draft.id),next.revision));setSelected(draft.id);setDirty(false);setMessage({kind:'success',text:'配置已保存，模型菜单已更新'})})}
    function preset(id){const p=state.presets.find(s=>s.id===id);if(!p)return;setDraft(s=>({...s,id:selected==='new'?p.id:s.id,name:p.name,baseURL:p.baseURL,website:p.website||new URL(p.baseURL).origin,api:p.api,models:p.catalog?state.catalogs[p.catalog].models.map(m=>({...clone(m),inputMode:'auto',limitModes:{contextWindow:'auto',maxTokens:'auto'},enabled:m.id===p.defaultModel})):s.models}));setDirty(true)}
    async function sync(){await run('同步模型',async()=>{let models,note;const host=new URL(draft.baseURL).hostname;if(!draft.apiKey&&!draft.credential?.configured&&host==='api.xiaomimimo.com'){models=state.catalogs.mimo.models;note=`已载入小米MiMo公开目录；填写密钥后可同步账户可用模型`}else{const result=await api('discover',{provider:selected==='new'?undefined:draft.id,api:draft.api,baseURL:draft.baseURL,apiKey:draft.apiKey});models=result.models;quotesBySource.set(JSON.stringify([draft.id,draft.baseURL,draft.api]),{listing:new Map(result.listing),prices:new Map(result.quotes),balance:result.balance&&result.balance+" · "+new Date().toLocaleTimeString()});note=result.message||`已同步${models.length}个模型，新模型默认停用，已有模型更新自动能力并保留手动设置`}setDraft(s=>({...s,models:mergeModels(s.models,models)}));setDirty(true);setModelFilter('all');setTab('models');setMessage({kind:'success',text:note})})}
    async function addNative(){await run('添加原生思考来源',async()=>{const next=await api('native',{expectedRevision:state.revision,provider:draft.id});publish(next);setMessage({kind:'success',text:'已添加原生协议来源，共用原有密钥；在模型菜单中选择新的来源即可使用思考档位。'})})}
    async function getLogo(){await run('获取图标',async()=>{publish(await api('logo',{provider:draft.id,refresh:true}));setMessage({kind:'success',text:'已获取并缓存供应商网站图标'})})}
    async function repairLimit(m,limit){
      await run('修正输出上限',async()=>{
        const next=await api('repair',{provider:draft.id,model:m.id,limit,expectedRevision:draft.expectedRevision})
        publish(next)
        setDraft(draftOf(next.sources.find(s=>s.id===draft.id),next.revision))
        setMessage({kind:'success',text:m.id+' 最大输出已保存为'+limit+'，未重发请求。'})
      })
    }
    async function testConnection(){const target=confirm?.model;setConfirm(null);await run('测试连接',async()=>{const model=draft.models.find(m=>target?m.id===target:m.enabled);if(!model)throw new Error('请先启用并保存一个模型');const r=await api('test',{provider:draft.id,model:model.id});await refresh();setMessage({kind:r.success?'success':'error',text:r.success?`${r.message} ${r.latencyMs}ms · ${r.reply}`:r.message})})}
    async function remove(){setConfirm(null);await run('删除供应商',async()=>{publish(await api('delete',{expectedRevision:draft.expectedRevision||state.revision,provider:draft.id}));setSelected(null);setDraft(null);setDirty(false)})}
    const suppliers=(state?.sources||[]).filter(s=>(filter!=='active'||s.enabled)&&(s.name+' '+s.id).toLowerCase().includes(query.toLowerCase())),live=state?.sources.find(s=>s.id===draft?.id),native=draft?.api==='native'||draft?.editable===false,enabledCount=draft?.models.filter(m=>m.enabled).length||0
    const latest=new Map(live?.baseURL===draft?.baseURL&&live?.api===draft?.api&&!draft?.apiKey?live?.models.map(m=>[m.id,m]):[])
    const models=(draft?.models||[]).map((m,index)=>({...m,index,feedback:latest.get(m.id)?.feedback,routeLimit:latest.get(m.id)?.routeLimit})).filter(m=>(modelFilter==='all'||m.enabled)&&matchesModel(null,m,searchTokens(modelQuery))).sort((a,b)=>Number(b.enabled)-Number(a.enabled)||a.id.localeCompare(b.id))
    function touchModel(index,value){if(busy)return;setDraft(s=>({...s,models:s.models.map((m,i)=>i===index?{...m,...value}:m)}));setDirty(true)}
    const editingNew=()=>setEditing({index:-1,model:{id:'',name:'',enabled:true,inputMode:'auto'}})
    function connection(){return h('div',{className:'ap-connection'},selected==='new'&&h(Field,{label:'快速配置模板'},h('select',{defaultValue:'',onChange:e=>preset(e.target.value)},h('option',{value:'',disabled:true},'选择模板，或手动填写'),state.presets.map(p=>h('option',{key:p.id,value:p.id},p.name)))),h('div',{className:'ap-fields-two'},h(Field,{label:'供应商名称'},h('input',{value:draft.name,onChange:e=>update('name',e.target.value),maxLength:100,placeholder:'例如API易'})),h(Field,{label:'供应商ID',help:selected==='new'?'小写字母、数字和短横线':'用于区分同名供应商'},h('input',{value:draft.id,onChange:e=>update('id',e.target.value),disabled:selected!=='new',placeholder:'例如apiyi'}))),native?h('div',{className:'ap-native-note'},h(Icon,{name:'link'}),h('div',null,h('strong',null,'DSH原生连接'),h('p',null,draft.id==='deepseek-account'?'此来源使用DSH账号登录；账号认证由DSH管理。这里可修改显示名称、图标和启用的模型。':'此来源由DSH原生适配器管理。这里可调整显示与启用状态，API接入可通过“添加供应商”配置。'))):h(React.Fragment,null,h(Field,{label:'API协议'},h('select',{value:draft.api,onChange:e=>{const v=e.target.value;update('api',v);if(/apiyi\.com/.test(draft.baseURL))update('baseURL',v==='anthropic-messages'?'https://api.apiyi.com':'https://api.apiyi.com/v1')}},state.protocols.map(p=>h('option',{key:p.id,value:p.id},p.name)))),h(Field,{label:'API地址',help:/apiyi\.com/.test(draft.baseURL)?(draft.api==='anthropic-messages'?'Claude原生协议使用根域名，自动拼接/v1/messages':'OpenAI兼容协议使用/v1，发送时自动拼接请求路径'):'填写供应商的基础地址，例如https://example.com/v1'},h('input',{value:draft.baseURL,onChange:e=>update('baseURL',e.target.value),placeholder:'https://api.apiyi.com/v1',spellCheck:false})),h(CredentialField,{key:[selected,draft.expectedRevision,draft.api,draft.baseURL].join('|'),provider:draft.id,credential:selected===draft.id?draft.credential:undefined,value:draft.apiKey||'',onChange:value=>update('apiKey',value),disabled:!!busy})),native&&draft.baseURL&&h(Field,{label:'API地址'},h('input',{value:draft.baseURL,readOnly:true})),h(Field,{label:'供应商网站',help:'保存后自动从网站获取logo；留空则根据API地址识别'},h('div',{className:'ap-url-field'},h('input',{value:draft.website||'',onChange:e=>update('website',e.target.value),placeholder:'https://api.apiyi.com',spellCheck:false}),h(Button,{icon:'refresh',onClick:getLogo,disabled:selected==='new'||dirty||!!busy,title:dirty?'先保存网站地址':'重新获取供应商图标'},'获取图标'))),/apiyi\.com/.test(draft.baseURL)&&h('div',{className:'ap-doc-card'},h(Icon,{name:'globe',size:20}),h('div',null,h('strong',null,'API易官方接入'),h('p',null,'已预配兼容协议、请求地址和公开对话模型目录。')),h('a',{href:'https://docs.apiyi.com/getting-started',target:'_blank',rel:'noreferrer'},'查看文档',h(Icon,{name:'arrow'}))),h('div',{className:'ap-secondary-actions'},draft.models.some(m=>m.reasoningCapability?.status==='protocol-required')&&h(Button,{icon:'plus',onClick:addNative,disabled:dirty||!!busy||selected==='new'},'添加原生思考来源'),h(Button,{icon:'refresh',onClick:sync,disabled:native||!!busy},'同步模型'),h(Button,{icon:'link',onClick:()=>setConfirm({type:'test'}),disabled:selected==='new'||dirty||!!busy||!draft.credential?.configured},'测试连接'),draft.managed&&h(Button,{danger:true,icon:'trash',onClick:()=>setConfirm({type:'delete'}),disabled:!!busy||state.active?.provider===draft.id},'删除供应商')))}
    function statusLine(m,info){
      const f=m.feedback, listing=info?.listing.get(m.id)
      const output=m.maxTokens??m.effectiveLimits?.maxTokens
      const parts=[listing==='账户目录'?listing:listing?'':m.available?'DSH已登记':'',f?f.label+' · '+new Date(f.at).toLocaleTimeString():'未验证调用']
      if(m.routeLimit)parts.push('线路输出上限 '+formatTokens(m.routeLimit))
      else if(output)parts.push('输出 '+formatTokens(output))
      return h('small',{className:f&&!f.ok?'ap-error':'',style:{whiteSpace:'normal',overflowWrap:'anywhere'}},parts.filter(Boolean).join(' · '))
    }
    function modelActions(m){
      const cap=Math.min(m.feedback?.ceiling??Infinity,m.routeLimit??Infinity)
      const fix=Number.isFinite(cap)&&(m.maxTokens??m.effectiveLimits?.maxTokens??Infinity)>cap&&(!m.contextWindow||cap<m.contextWindow)
      return h(React.Fragment,null,
        fix&&h(Button,{disabled:dirty||!!busy,title:'仅下调并保存此模型最大输出为'+cap,onClick:()=>repairLimit(m,cap)},'修正为'+cap),
        h(Button,{icon:'link',disabled:dirty||!!busy||selected==='new',title:'单独测试 '+m.id,'aria-label':'测试模型'+m.id,onClick:()=>setConfirm({type:'test',model:m.id})}))
    }
    function modelList(){const info=quotesBySource.get(JSON.stringify([draft.id,draft.baseURL,draft.api]));return h('div',{className:'ap-models'},h('div',{className:'ap-model-toolbar'},h(SearchBox,{label:'搜索模型',value:modelQuery,onChange:setModelQuery,placeholder:'搜索模型名称或ID，支持多个关键词'}),h(Button,{icon:'refresh',onClick:sync,disabled:native||!!busy,title:'同步模型、参考价和可查询的余额'},'同步'),h(Button,{icon:'plus',onClick:editingNew,disabled:native||!!busy},'添加')),h('div',{className:'ap-model-summary'},info?.balance&&h('small',{role:'status'},info.balance),h('div',{className:'ap-segment'},['all','enabled'].map(v=>h('button',{key:v,type:'button',className:modelFilter===v?'selected':'',onClick:()=>setModelFilter(v)},v==='all'?`全部${draft.models.length}`:`已启用${enabledCount}`))),h('div',{className:'ap-text-actions'},h('button',{type:'button',onClick:()=>{setDraft(s=>({...s,models:s.models.map(m=>({...m,enabled:true}))}));setDirty(true)}},'全部启用'),h('button',{type:'button',onClick:()=>{setDraft(s=>({...s,models:s.models.map(m=>({...m,enabled:false}))}));setDirty(true)}},'全部停用'))),h('p',{className:'ap-model-hint',role:'status'},searchTokens(modelQuery).length?`找到${models.length}个模型 · 多个关键词用空格分隔`:'勾选需要的模型并保存，它们将出现在输入框旁的模型菜单中。'),h('div',{className:'ap-model-list'},models.map(m=>h('div',{className:`ap-model-row ${m.enabled?'is-enabled':''}`,key:m.id},h('label',{className:'ap-model-choice'},h('input',{type:'checkbox',checked:!!m.enabled,'aria-label':`启用模型${m.id}`,onChange:e=>touchModel(m.index,{enabled:e.target.checked})}),h('span',{className:'ap-model-name'},h('strong',null,m.name||m.id),h('small',null,m.id),info?.prices.get(m.id)&&h('small',{title:info.prices.get(m.id),style:{whiteSpace:'normal'}},info.prices.get(m.id)),h('small',{title:m.capacityWarning||'DSH上下文窗口'},capacityLabel(m)),statusLine(m,info))),h('span',{className:'ap-model-cap'},capabilityLabel(m)),!native&&modelActions(m),!native&&h(Button,{icon:'edit','aria-label':`编辑模型${m.id}`,onClick:()=>setEditing({index:m.index,model:m})}),!native&&h(Button,{icon:'close','aria-label':`移除模型${m.id}`,onClick:()=>{setDraft(s=>({...s,models:s.models.filter((_,i)=>i!==m.index)}));setDirty(true)}}))),models.length===0&&h('div',{className:'ap-empty'},'没有匹配的模型',!native&&h(Button,{icon:'plus',onClick:editingNew},'手动添加模型'))))}
    return h('div',{className:'ap-root ap-settings','data-theme':theme,'data-api-port':'settings'},h('header',{className:'ap-brand-header'},h(Logo,{brand:true,size:42}),h('div',null,h('h2',null,'api-switcher'),h('p',null,'管理API，快速找到你需要的模型')),h('span',{className:'ap-version'},state?.version||'加载中')),loadError&&!state?h('div',{className:'ap-empty'},h('p',{className:'ap-error'},loadError),h(Button,{onClick:refresh,icon:'refresh'},'重新读取')):!state?h('div',{className:'ap-empty'},'正在读取供应商…'):h(React.Fragment,null,h('div',{className:'ap-layout'},h('aside',{className:'ap-rail'},h('div',{className:'ap-rail-title'},h('strong',null,'供应商'),h('span',null,`${state.sources.filter(s=>s.enabled).length}/${state.sources.length}`)),h('div',{className:'ap-search'},h(Icon,{name:'search'}),h('input',{'aria-label':'搜索供应商',placeholder:'搜索供应商',value:query,onChange:e=>setQuery(e.target.value)})),h('div',{className:'ap-segment'},['all','active'].map(v=>h('button',{key:v,type:'button',className:filter===v?'selected':'',onClick:()=>setFilter(v)},v==='all'?'全部':'已启用'))),h('div',{className:'ap-provider-list'},suppliers.map(s=>h('button',{key:s.id,type:'button',className:`ap-provider ${selected===s.id?'selected':''}`,'aria-pressed':selected===s.id,onClick:()=>select(s.id)},h(Logo,{source:s,size:32}),h('span',{className:'ap-provider-label'},h('strong',null,s.name),h('small',null,`${s.models.filter(m=>m.enabled).length}个启用模型`)),h('span',{className:`ap-dot ${s.enabled?'is-on':''}`,title:s.enabled?'已启用':'已停用'}))),suppliers.length===0&&h('div',{className:'ap-empty-small'},'没有匹配的供应商')),h(Button,{className:'ap-add',icon:'plus',onClick:add,disabled:!!busy},'添加供应商'),h('p',{className:'ap-rail-note'},'只显示你启用的供应商与模型')),h('main',{className:'ap-main'},draft?h(React.Fragment,null,h('div',{className:'ap-provider-head'},h(Logo,{source:live||draft,size:48}),h('div',{className:'ap-head-info'},h('h3',null,draft.name||'新供应商'),h('div',{className:'ap-tags'},h('span',{className:`ap-tag ${draft.credential?.configured?'ap-ready':''}`},draft.credential?.configured?'凭据已就绪':'待填写密钥'),state.active?.provider===draft.id&&h('span',{className:'ap-tag ap-current'},'当前默认'),native&&h('span',{className:'ap-tag'},'DSH原生'))),h('div',{className:'ap-provider-toggle'},h('span',null,draft.enabled?'已启用':'已停用'),h(Toggle,{value:draft.enabled,label:'启用当前供应商',onChange:v=>update('enabled',v),disabled:!!busy}))),h('nav',{className:'ap-tabs'},['connection','models'].map(v=>h('button',{key:v,type:'button',className:tab===v?'selected':'',onClick:()=>setTab(v)},v==='connection'?'连接设置':h(React.Fragment,null,'模型管理',h('span',null,`${enabledCount}/${draft.models.length}`))))),h('div',{className:'ap-scroll'},message&&h('div',{className:`ap-message ap-${message.kind}`,role:message.kind==='error'?'alert':'status'},message.kind==='success'&&h(Icon,{name:'check'}),message.text),tab==='connection'?connection():modelList())):h('div',{className:'ap-empty'},'选择一个供应商来开始配置'))),h('footer',{className:'ap-footer'},h('span',{className:dirty?'ap-unsaved':'ap-help'},busy||(dirty?'有未保存的修改':'配置保存在本机')),h('div',{className:'ap-actions'},h(Button,{icon:'refresh',onClick:()=>run('刷新配置',async()=>{const next=await refresh();if(selected!=='new'&&draft)setDraft(draftOf(next.sources.find(s=>s.id===draft.id),next.revision));setDirty(false)}),disabled:dirty||!!busy},'刷新'),h(Button,{primary:true,icon:'check',onClick:save,disabled:!draft||!!busy||!dirty},'保存配置')))),editing&&h(ModelsEditor,{model:editing.model,onClose:()=>setEditing(null),onDone:value=>{if(draft.models.some((m,i)=>m.id===value.id&&i!==editing.index)){setMessage({kind:'error',text:'模型ID已存在，请编辑原来的模型'});return}setDraft(s=>({...s,models:editing.index<0?[...s.models,value]:s.models.map((m,i)=>i===editing.index?value:m)}));setDirty(true)}}),confirm&&h('div',{className:'ap-inner-overlay'},h('section',{className:'ap-confirm',role:'dialog','aria-modal':true,'aria-label':'确认操作'},h('h3',null,confirm.type==='test'?'发送连接测试？':confirm.type==='delete'?'删除此供应商？':'有未保存的修改'),h('p',null,confirm.type==='test'?'将向'+(confirm.model||draft.models.find(m=>m.enabled)?.id||'已启用模型')+'发送一次真实测试请求，可能产生费用。':confirm.type==='delete'?'将移除此供应商配置；已保存的共享密钥仍保留。':'切换前可以保存配置，或放弃本次修改。'),h('div',{className:'ap-actions'},h(Button,{onClick:()=>setConfirm(null)},'取消'),h(Button,{primary:true,onClick:confirm.type==='test'?testConnection:confirm.type==='delete'?remove:()=>{setDirty(false);if(confirm.type==='new'){setSelected('new');setDraft(newDraft());setDirty(true)}else setSelected(confirm.id);setTab('connection');setConfirm(null)}},confirm.type==='test'?'确认测试':confirm.type==='delete'?'确认删除':'放弃修改并继续')))))
  }
  function SettingsModal({onClose}){const ref=useRef(null);useEffect(()=>{const key=e=>{if(e.key==='Escape'){e.preventDefault();onClose()}};document.addEventListener('keydown',key);ref.current?.focus();return()=>document.removeEventListener('keydown',key)},[]);return createPortal(h('div',{className:'ap-modal-backdrop',onMouseDown:e=>{if(e.target===e.currentTarget)onClose()}},h('section',{className:'ap-modal',role:'dialog','aria-modal':true,'aria-label':'api-switcher供应商设置',tabIndex:-1,ref},h('button',{type:'button',className:'ap-modal-close','aria-label':'关闭供应商设置',onClick:onClose},h(Icon,{name:'close',size:18})),h(ProviderSettings))),document.body)}
  function ModelSeat({sessionId,locked,available,directory,load}){
    const[state,loadError]=useProviders(),native=useSyncExternalStore(fn=>directory.subscribe(fn),()=>directory.getSnapshot()),theme=useScheme();const[open,setOpen]=useState(false),[query,setQuery]=useState(''),[collapsed,setCollapsed]=useState(new Set()),[settings,setSettings]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[position,setPosition]=useState({});const root=useRef(null),trigger=useRef(null),search=useRef(null),list=useRef(null),listId=useRef('api-switcher-models-'+Math.random().toString(36).slice(2))
    useEffect(()=>{load()},[sessionId]);useEffect(()=>{if(!open)return;const close=e=>{if(!root.current?.contains(e.target))setOpen(false)},key=e=>{if(e.key==='Escape'){e.preventDefault();setOpen(false);trigger.current?.focus()}},reposition=()=>{const r=trigger.current?.getBoundingClientRect();if(r)setPosition({left:Math.max(10,Math.min(window.innerWidth-390,r.right-380)),bottom:window.innerHeight-r.top+8,maxHeight:Math.max(180,r.top-14)})};document.addEventListener('pointerdown',close);document.addEventListener('keydown',key);reposition();window.addEventListener('resize',reposition);requestAnimationFrame(()=>search.current?.focus());return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',key);window.removeEventListener('resize',reposition)}},[open])
    const current=native.current||state?.active||{},source=state?.sources.find(s=>s.id===current.provider),model=source?.models.find(m=>m.id===current.model),nativeModel=native.groups.find(s=>s.id===current.provider)?.models.find(m=>m.id===current.model),efforts=nativeModel?.reasoning?.efforts||model?.reasoningEfforts?.map(id=>({id}))||[],effort=current.reasoningEffort||nativeModel?.reasoning?.defaultEffort||model?.reasoningCapability?.defaultEffort;const{groups,totalCount,matchCount,hasQuery}=filterModelGroups(state?.sources,query);useEffect(()=>{if(list.current)list.current.scrollTop=0},[query,open])
    async function choose(provider,model,reasoningEffort){if(busy||locked||!available)return;setBusy(true);setError('');try{const snapshot=await refresh(),value=await api('activate',{expectedRevision:snapshot.revision,provider,model,sessionId,...reasoningEffort===undefined?{}:{reasoningEffort}});publish(value);load();setOpen(false);trigger.current?.focus()}catch(e){setError(e.message)}finally{setBusy(false)}}
    function keyboard(e){if(e.isComposing||!['ArrowDown','ArrowUp','Home','End'].includes(e.key)||(e.target.tagName==='INPUT'&&['Home','End'].includes(e.key)))return;const rows=[...root.current.querySelectorAll('[role="option"]:not(:disabled)')];if(!rows.length)return;e.preventDefault();const index=rows.indexOf(document.activeElement);rows[e.key==='Home'?0:e.key==='End'?rows.length-1:index<0?(e.key==='ArrowDown'?0:rows.length-1):(index+(e.key==='ArrowDown'?1:rows.length-1)+rows.length)%rows.length].focus()}
    return h('div',{className:'ap-root ap-seat','data-theme':theme,'data-api-port':'model-seat',ref:root},h('button',{type:'button',className:'ap-model-trigger',ref:trigger,disabled:!!locked||!available||busy,'aria-label':`选择模型，当前${model?.name||current.model||'未选择'}，供应商${source?.name||''}`,'aria-haspopup':'listbox','aria-expanded':open,onClick:()=>{setQuery('');setError('');setOpen(!open);refresh().catch(e=>setError(e.message));load()}},h(Logo,{source,size:20}),h('span',{className:'ap-trigger-name'},model?.name||current.model||'选择模型'),effort&&h('span',{className:'ap-trigger-effort'},model?.reasoningCapability?.kind==='toggle'?(effort==='off'?'思考关':'思考开'):effort),h(Icon,{name:'down',size:13})),open&&h('div',{className:'ap-picker',style:position,onKeyDown:keyboard},h('div',{className:'ap-picker-title'},h('strong',null,'选择模型'),h('span',{role:'status','aria-live':'polite'},hasQuery?`匹配${matchCount}/${totalCount}个模型`:`${totalCount}个启用模型`)),h(SearchBox,{inputRef:search,value:query,onChange:setQuery,placeholder:'搜索模型、ID或供应商',label:'搜索可用模型',controls:listId.current}),h('p',{className:'ap-search-hint'},'支持多个关键词，用空格分隔'),(error||loadError)&&h('div',{className:'ap-message ap-error',role:'alert'},error||loadError),h('div',{className:'ap-picker-list',ref:list,id:listId.current,role:'listbox','aria-label':'按供应商分组的模型'},groups.map(s=>h('div',{key:s.id,role:'group','aria-label':s.name,className:'ap-picker-group'},h('button',{type:'button',className:'ap-group-title','aria-expanded':hasQuery?true:!collapsed.has(s.id),disabled:hasQuery,onClick:()=>{const next=new Set(collapsed);next.has(s.id)?next.delete(s.id):next.add(s.id);setCollapsed(next)}},h(Logo,{source:s,size:26}),h('strong',null,s.name),h('span',null,s.models.length),h(Icon,{name:!hasQuery&&collapsed.has(s.id)?'chevron':'down',size:13})),(hasQuery||!collapsed.has(s.id))&&s.models.map(m=>h('button',{key:m.id,type:'button',role:'option','aria-selected':current.provider===s.id&&current.model===m.id,className:`ap-picker-model ${current.provider===s.id&&current.model===m.id?'selected':''}`,disabled:busy||m.available===false,title:s.credential.configured?m.id:'请先在供应商设置中填写密钥',onClick:()=>{const info=native.groups.find(g=>g.id===s.id)?.models.find(x=>x.id===m.id);choose(s.id,m.id,info?.reasoning?.defaultEffort)}},h('span',null,h('strong',null,m.name||m.id),h('small',null,s.credential.configured?m.id:'待填写密钥')),current.provider===s.id&&current.model===m.id&&h(Icon,{name:'check'}))))),groups.length===0&&h('div',{className:'ap-empty'},hasQuery?'没有匹配的模型':'请先启用供应商和模型',hasQuery&&h(Button,{icon:'close',onClick:()=>{setQuery('');search.current?.focus()}},'清空搜索'))),h('div',{className:'ap-picker-footer'},efforts.length===0&&model?.reasoningCapability&&h('small',{title:model.reasoningCapability.message},model.reasoningCapability.status==='protocol-required'?'当前协议未确认思考控制':'思考能力未确认'),efforts.length>0&&h('label',null,'推理等级',h('select',{'aria-label':'推理等级',value:effort||'',disabled:busy,onChange:e=>choose(current.provider,current.model,e.target.value)},h('option',{value:'',disabled:true},'请选择'),efforts.map(e=>h('option',{key:e.id,value:e.id},model?.reasoningCapability?.kind==='toggle'?(e.id==='off'?'关闭思考':'开启思考'):(e.name||e.id))))),h('button',{type:'button',className:'ap-manage',onClick:()=>{setOpen(false);setSettings(true)}},h(Icon,{name:'settings'}),'管理供应商'))),settings&&h(SettingsModal,{onClose:()=>{setSettings(false);trigger.current?.focus()}}))
  }
  return{name:'api-switcher-ui',inject:['slots'],ProviderSettings,ModelSeat,SettingsModal,ModelsEditor,mergeModels,capabilityLabel,modelSearch:{searchTokens,matchesModel,filterModelGroups},apply(ctx){
    if(!document.getElementById('api-port-styles')){const style=document.createElement('link');style.id='api-port-styles';style.rel='stylesheet';style.href=BASE+'styles';document.head.appendChild(style)}
    ctx.slots.inject('plugins.bundle.config',()=>ctx.slots.register({name:'plugins.bundle.config',key:'dsh-api-switcher'},ProviderSettings))
    // The native model directory lives in its plugin scope. Reuse the native
    // seat's public injected face instead of resolving that private service.
    ctx.slots.inject('conversation.input.model',()=>{
      let nativeEntry,dispose
      const update=()=>{
        const entry=ctx.slots.entries('conversation.input.model').find(e=>(e.options.priority??0)===0&&typeof e.inject==='function')
        if(entry===nativeEntry)return
        nativeEntry=entry;dispose?.();dispose=undefined
        if(entry)dispose=ctx.slots.register({name:'conversation.input.model',priority:-10,inject:(sessionId,...args)=>({...entry.inject(sessionId,...args),sessionId})},ModelSeat)
      }
      const stop=ctx.slots.subscribe('conversation.input.model',update);update()
      return()=>{stop();dispose?.()}
    })
  }}
}})
