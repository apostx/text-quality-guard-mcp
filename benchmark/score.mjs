import {readFileSync} from 'node:fs';
import {score} from './metrics.mjs';
try {
 if(process.argv.length!==4)throw new Error('Usage: node benchmark/score.mjs cases.json results.json');
 const [cases,results]=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,'utf8')));
 console.log(JSON.stringify(score(cases,results),null,2));
}catch(e){console.error(e.message);process.exitCode=2;}
