import http from 'node:http';

const maxResponse=128*1024;
const timeoutMs=45000;

// Only a trusted, explicitly enabled loopback service may receive text.
// No proxy, redirects, DNS, shell invocation or automatic model downloads.
export function makeLocalInference(model){
  if(typeof model!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(model)||/cloud|remote/i.test(model))
    throw new TypeError('Choose an explicitly installed local model tag (no cloud tags).');
  let busy=false;
  return async ({system,user,schema,signal})=>{
    if(busy)throw new Error('Local inference busy');
    busy=true;
    try{
      const payload=JSON.stringify({model,stream:false,think:false,keep_alive:0,format:schema,messages:[{role:'system',content:system},{role:'user',content:user}],options:{temperature:0,seed:42,num_ctx:8192,num_predict:1024}});
      const data=await new Promise((resolve,reject)=>{
        if(signal?.aborted){reject(new Error('Cancelled'));return;}
        const controller=new AbortController();
        const abort=()=>controller.abort();
        signal?.addEventListener('abort',abort,{once:true});
        const timer=setTimeout(abort,timeoutMs);
        const finish=(error,value)=>{
          clearTimeout(timer);
          signal?.removeEventListener('abort',abort);
          if(error)reject(error);else resolve(value);
        };
        const req=http.request({hostname:'127.0.0.1',port:11434,path:'/api/chat',method:'POST',agent:false,signal:controller.signal,headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}},res=>{
          if(res.statusCode!==200){res.destroy();finish(new Error('Local model unavailable'));return;}
          let size=0;const chunks=[];
          res.on('data',chunk=>{
            size+=chunk.length;
            if(size>maxResponse){res.destroy();finish(new Error('Model response too large'));return;}
            chunks.push(chunk);
          });
          res.on('error',()=>finish(new Error('Local response failed')));
          res.on('end',()=>{
            try{
              const response=JSON.parse(Buffer.concat(chunks).toString('utf8'));
              if(response.done!==true||typeof response.message?.content!=='string'||response.done_reason==='length')throw new Error('Incomplete response');
              finish(null,JSON.parse(response.message.content));
            }catch{finish(new Error('Invalid model response'));}
          });
        });
        req.on('error',()=>finish(new Error('Local inference failed')));
        req.end(payload);
      });
      return data;
    }finally{busy=false;}
  };
}
