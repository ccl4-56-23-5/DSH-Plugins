import {retentionPlan,promoteRelease} from './release-policy.mjs';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { checkRepository, plugins, root } from './check-repository.mjs';
const hash=data=>createHash('sha256').update(data).digest('hex');
export default async function publish({github,context,core}) {
  assert.equal(context.repo.owner,'ccl4-56-23-5'); assert.equal(context.repo.repo,'DSH-Plugins');
  checkRepository();
  const scope=context.repo, current=plugins();
  const latest=await github.rest.repos.getBranch({...scope,branch:'main'});
  assert.equal(latest.data.commit.sha,context.sha,'Do not publish an obsolete commit');
  const destination=join(root,'.work/publication'); mkdirSync(destination,{recursive:true});
  async function verifyDownloads(release) {
    const assets=await github.paginate(github.rest.repos.listReleaseAssets,{...scope,release_id:release.id,per_page:100});
    assert.equal(assets.length,5);
    for(const asset of assets) {
      const response=await fetch(asset.browser_download_url);
      assert.ok(response.ok,`Release download failed: ${asset.name} ${response.status}`);
      const bytes=Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.length,asset.size);assert.equal('sha256:'+hash(bytes),asset.digest);
    }
  }
  const promoteTag=context.eventName==='workflow_dispatch'?context.payload?.inputs?.promote_tag:'';
  if(promoteTag){await promoteRelease({github,scope,tag:promoteTag,verify:verifyDownloads});core.info('Promoted explicitly selected '+promoteTag);return;}
  for(const plugin of current) {
    let published;
    try { published=(await github.rest.repos.getReleaseByTag({...scope,tag:plugin.tag})).data; } catch(error) { if(error.status!==404)throw error; }
    // Leave an unchanged plugin and its release assets byte-for-byte intact.
    if(published&&!published.draft) {
      const expected=[`${plugin.pkg.name}-${plugin.version}.tgz`,'release-manifest.json'];
      if(expected.every(name=>published.assets.some(a=>a.name===name&&a.digest==='sha256:'+hash(readFileSync(join(plugin.releaseDirectory,name)))))) {
        await verifyDownloads(published);core.info(`Verified unchanged ${plugin.tag}`);continue;
      }
    }
    if(published&&!published.draft&&!published.prerelease)throw Error('Stable assets are immutable. Use a new test version or explicitly promote a test release: '+plugin.tag);
    const isApi=plugin.pkg.name==='dsh-api-switcher', isUsage=plugin.pkg.name==='dsh-usage-statistics-panel', isControl=plugin.pkg.name==='dsh-control-bridge', isRepo=plugin.pkg.name==='dsh-repo-manager', isStory=plugin.pkg.name==='dsh-storydeck', isLanzou=plugin.pkg.name==='dsh-lanzou', isPurge=plugin.pkg.name==='dsh-purge';
    const sourceName=`DSH-Plugins-${isApi?'Api-Switcher':isUsage?'Token-Usage':isControl?'DSH-Control':isRepo?'Repo-Manager':isStory?'StoryDeck':isLanzou?'Lanzou':isPurge?'Purge':'Top-Directive'}-${plugin.version}-Source.zip`;
    const sourcePath=join(destination,sourceName);
    execFileSync('git',['archive','--format=zip',`--prefix=${plugin.pkg.name}-${plugin.version}/`,`--output=${sourcePath}`,`${context.sha}:${plugin.directory}/${plugin.version}`],{cwd:root});
    const names=isApi||isUsage||isControl||isRepo||isStory?[`${plugin.pkg.name}-${plugin.version}-Windows.zip`,`${plugin.pkg.name}-${plugin.version}.tgz`,'release-manifest.json']:[`${plugin.pkg.name}-${plugin.version}.tgz`,'Install-DSH.ps1','release-manifest.json'];
    const assets=names.map(name=>({name,data:readFileSync(join(plugin.releaseDirectory,name))}));
    assets.push({name:sourceName,data:readFileSync(sourcePath)});
    assets.push({name:'SHA256SUMS.txt',data:Buffer.from(assets.map(item=>`${hash(item.data)}  ${item.name}`).join('\n')+'\n')});
    const body=isControl ? 'DSH Control Bridge '+(plugin.pkg.releaseVersion||plugin.version)+' 测试版。适配 DeepSeek Harness Desktop 0.2.3-alpha.2 的宿主鉴权，恢复 Codex 结构化控制连接。安装 TGZ 或 Windows ZIP 后重新启动 DSH。' : isUsage ? '基于HaoyueQin/dsh-usage-statistics-panel0.3.2的MIT定制版。替换现有使用统计并保留历史数据与设置；保留左上角入口和方块热力图，移除缓存命中率折线、百分比轴与图例，新增透明大肥鱼Logo。详见源码README和VALIDATION；Windows ZIP内含安装器、TGZ、manifest与校验文件。' : isApi ? '补齐OpenAI官方模型的上下文容量、输入与输出上限、图片输入和思考档位。GPT-6.2 Astra和Sol支持1,050,000tokens上下文及五档思考。同步时读取并缓存OpenAI公开规格。提供DSH安装TGZ、Windows ZIP、源码和SHA-256。' : '新增最高指令透明logo和插件图标，右下角使用与Api-Switcher一致的大肥鱼角色。提示词保存与会话桥沿用1.1.1；通过宿主、图片路由和打包检查。下载TGZ与Install-DSH.ps1放在同一目录，退出DSH后运行安装器。真实模型的历史验收范围见源码docs/VALIDATION.md。';
    const releaseBody=isRepo
      ? '鲸鲸插件仓库 '+(plugin.pkg.releaseVersion||plugin.version)+' 测试版。补齐蓝奏云和DSH Purge的原版图标、名称与功能说明。已安装的仓库插件在离线或切换更新频道后仍可查看，卡片图标随包提供。'
      : isPurge
      ? 'DSH Purge '+(plugin.pkg.releaseVersion||plugin.version)+' 离线审计安全版（测试版）。基于 mmparko/dsh-purge v1.1.71 保留原版宿主维护补丁、提示词/规则管理与快照回滚功能，彻底移除联网自动更新、远端代码下载器、AES-GCM 混淆层与红队渗透技能，全量明文可审计，并配备透明大肥鱼 Logo。'
      : isLanzou
      ? 'DSH 蓝奏云 '+plugin.pkg.releaseVersion+' 测试版。Windows x64 支持从 DSH 打开蓝奏云官网登录，登录成功后自动连接；可用 DSH 对话工具或 Codex 控制桥列目录、建目录、上传和移动文件。'
      : isStory?'故事中控台 StoryDeck '+plugin.version+' 测试版：统一世界书与万象星图的灰蓝界面、导航、控件和布局；保留画布与草稿，加入轻量过渡，优化大量条目的展开与悬停渲染。':body;
    const releaseName=plugin.directory+(plugin.pkg.releaseVersion||plugin.version);
    let release;
    try { release=(await github.rest.repos.getReleaseByTag({...scope,tag:plugin.tag})).data; }
    catch(error) { if(error.status!==404)throw error; release=(await github.rest.repos.createRelease({...scope,tag_name:plugin.tag,target_commitish:context.sha,name:releaseName,body:releaseBody,draft:true,prerelease:true})).data; }
    let existing=await github.paginate(github.rest.repos.listReleaseAssets,{...scope,release_id:release.id,per_page:100});
    for(const asset of assets) {
      const digest='sha256:'+hash(asset.data), previous=existing.find(item=>item.name===asset.name);
      if(previous&&previous.digest===digest&&previous.size===asset.data.length)continue;
      if(previous)await github.rest.repos.deleteReleaseAsset({...scope,asset_id:previous.id});
      const uploaded=(await github.rest.repos.uploadReleaseAsset({...scope,release_id:release.id,name:asset.name,data:asset.data,headers:{'content-type':asset.name.endsWith('.zip')?'application/zip':'application/octet-stream','content-length':asset.data.length}})).data;
      assert.equal(uploaded.digest,digest); assert.equal(uploaded.size,asset.data.length);
    }
    existing=await github.paginate(github.rest.repos.listReleaseAssets,{...scope,release_id:release.id,per_page:100});
    for(const asset of assets)assert.ok(existing.some(item=>item.name===asset.name&&item.digest==='sha256:'+hash(asset.data)&&item.size===asset.data.length));
    await github.rest.repos.updateRelease({...scope,release_id:release.id,name:releaseName,body:releaseBody,draft:false,prerelease:true,make_latest:'false'});
    await verifyDownloads(release);
    core.info(`Published and verified ${plugin.tag}`);
    await core.summary.addHeading(releaseName).addLink('Release',release.html_url).addRaw('\n').write();
  }
  // Only rotate test releases. Stable replacement requires an explicit promotion.
  const releases=await github.paginate(github.rest.repos.listReleases,{...scope,per_page:100});
  for(const old of retentionPlan(releases)){
    await github.rest.repos.deleteRelease({...scope,release_id:old.id});
    await github.rest.git.deleteRef({...scope,ref:'tags/'+old.tag_name});
    core.info('Removed previous test release '+old.tag_name);
  }
}
