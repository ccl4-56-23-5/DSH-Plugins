import {readFileSync,writeFileSync,readdirSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'..'),pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8')),hash=b=>createHash('sha256').update(b).digest('hex');
const walk=(dir,prefix='')=>readdirSync(dir).sort().flatMap(n=>statSync(join(dir,n)).isDirectory()?walk(join(dir,n),prefix+n+'/'):[prefix+n]);
const names=['package.json',...pkg.files.flatMap(n=>statSync(join(root,n)).isDirectory()?walk(join(root,n),n+'/'):[n])].sort();
const chunks=[],fileHashes={};
for(const n of names){
  const data=readFileSync(join(root,n)),h=Buffer.alloc(512),name='package/'+n;
  if(Buffer.byteLength(name)>=100)throw new Error('Tar path too long: '+name);
  h.write(name);
  const oct=(at,len,v)=>h.write(v.toString(8).padStart(len-1,'0')+'\0',at,len,'ascii');
  oct(100,8,0o644);oct(108,8,0);oct(116,8,0);oct(124,12,data.length);oct(136,12,1791763200);
  h.fill(32,148,156);h[156]=48;h.write('ustar\0',257);h.write('00',263);
  h.write(h.reduce((a,b)=>a+b,0).toString(8).padStart(6,'0')+'\0 ',148,8);
  chunks.push(h,data,Buffer.alloc((512-data.length%512)%512));
  fileHashes[n]=hash(data);
}
chunks.push(Buffer.alloc(1024));
const archive=gzipSync(Buffer.concat(chunks),{level:9}),filename=`${pkg.name}-${pkg.version}.tgz`;
writeFileSync(join(root,filename),archive);
writeFileSync(join(root,'release-manifest.json'),JSON.stringify({
  name:pkg.name,
  version:pkg.version,
  runtimeDependencies:0,
  files:{[filename]:{bytes:archive.length,sha256:hash(archive)}},
  packageFileSHA256:fileHashes
},null,2)+'\n');
writeFileSync(join(root,'SHA256SUMS.txt'),`${hash(archive)}  ${filename}\n`);
console.log(JSON.stringify({filename,bytes:archive.length,sha256:hash(archive),fileCount:names.length}));
