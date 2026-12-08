import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {makeService} from './service.mjs';
import {createDispatcher} from './protocol.mjs';
import {makeLocalInference} from './local-model.mjs';

const args=process.argv.slice(2);
if(args.length && (args.length!==2||args[0]!=='--local-model')){
  console.error('Usage: node src/server.mjs [--local-model installed-tag]');process.exit(2);
}
let infer;
try{if(args.length)infer=makeLocalInference(args[1]);}catch{console.error('Invalid local model configuration');process.exit(2);}
const text=readFileSync(new URL('../skills/text-quality-guard/SKILL.md',import.meta.url),'utf8');
const uri='skill://text-quality-guard/SKILL.md';
const frontmatter={name:'text-quality-guard',description:"Write and review English explanations, analyses and documentation for a reader's actual subject knowledge and language proficiency."};
const skill={text,entry:{uri,frontmatter,resources:[{uri,digest:'sha256:'+createHash('sha256').update(text,'utf8').digest('hex'),size:Buffer.byteLength(text)}]}};
const {dispatch}=createDispatcher(makeService(infer),skill);

const frameLimit=512*1024, activeLimit=4;
const pending=new Map(), tasks=new Set();
let buffered=Buffer.alloc(0), fatal=false, writeChain=Promise.resolve();
function write(value){
  if(!value||fatal)return Promise.resolve();
  const line=JSON.stringify(value)+'\n';
  writeChain=writeChain.then(async()=>{if(!fatal&&!process.stdout.write(line))await once(process.stdout,'drain');});
  return writeChain;
}
function error(id,code,message){return {jsonrpc:'2.0',id,error:{code,message}};}
async function receive(line){
  let msg;
  try{msg=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(line));}
  catch{await write(error(null,-32700,'Parse error'));return;}
  if(msg?.method==='notifications/cancelled'&&msg.jsonrpc==='2.0'&&!Object.hasOwn(msg,'id')){
    pending.get(msg.params?.requestId)?.abort();return;
  }
  const id=msg?.id;
  if(id===undefined){
    const value=await dispatch(msg);
    if(value)await write(value);
    return;
  }
  if(!(typeof id==='string'||typeof id==='number'&&Number.isSafeInteger(id))){await write(error(null,-32600,'Invalid request id'));return;}
  if(pending.has(id)){await write(error(id,-32600,'Duplicate active request id'));return;}
  if(pending.size>=activeLimit){await write(error(id,-32001,'Server busy'));return;}
  const controller=new AbortController();
  pending.set(id,controller);
  const task=(async()=>{
    try{
      const value=await dispatch(msg,controller.signal);
      if(!controller.signal.aborted)await write(value);
    }catch{
      if(!controller.signal.aborted)await write(error(id,-32603,'Internal error'));
    }finally{pending.delete(id);}
  })();
  tasks.add(task);
  task.finally(()=>tasks.delete(task));
}

try{
  for await(const chunk of process.stdin){
    // Frame input before JSON parsing; even an unterminated line is bounded.
    let cursor=0;
    while(cursor<chunk.length){
      const i=chunk.indexOf(10,cursor);
      const end=i===-1?chunk.length:i;
      if(buffered.length+end-cursor>frameLimit)throw new Error('Frame too large');
      buffered=Buffer.concat([buffered,chunk.subarray(cursor,end)]);
      if(i===-1)break;
      const line=buffered;
      buffered=Buffer.alloc(0);
      if(line.length)await receive(line);
      cursor=end+1;
    }
  }
  if(buffered.length)throw new Error('Unterminated frame');
  await Promise.all(tasks);await writeChain;
}catch{
  fatal=true;
  for(const controller of pending.values())controller.abort();
  console.error('Text Quality Guard: invalid or oversized transport input.');
  process.exitCode=1;
}
