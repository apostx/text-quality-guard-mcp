import {makeService} from './service.mjs';
import {makeLocalInference} from './local-model.mjs';

const [tool='validate_text',...options]=process.argv.slice(2);
if(options.length&&(options.length!==2||options[0]!=='--local-model')){
  console.error('Usage: node src/cli.mjs [validate_text|get_guidelines|compare_texts] [--local-model installed-tag]');
  process.exit(2);
}
try{
  const chunks=[];let size=0;
  for await(const chunk of process.stdin){size+=chunk.length;if(size>512*1024)throw new TypeError('Input too large');chunks.push(chunk);}
  const args=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  const report=await makeService(options.length?makeLocalInference(options[1]):undefined).call(tool,args);
  console.log(JSON.stringify(report,null,2));
  if(report.status==='review')process.exitCode=1;
  else if(report.coverage?.semantic&&!['not-run','completed'].includes(report.coverage.semantic))process.exitCode=2;
}catch{console.error('Invalid input or configuration. Supply a JSON argument object on stdin.');process.exitCode=2;}
