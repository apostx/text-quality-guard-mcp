import * as api from '../src/core.mjs';
function runCases(api) {
 const cases=[
 ["unknown terms","The service uses a saga to ensure eventual consistency.",{},["undefined-term"]],
 ["definition before use","A message queue is a place where messages wait until another program reads them. The message queue stores messages.",{},[]],
 ["definition after use","The cache speeds up reads. A cache is a place where frequently used data is kept.",{},["late-definition"]],
 ["expert","Idempotency and quorum constrain replication.",{knowledgeLevel:"expert"},[]],
 ["known","A cache reduces latency.",{knownConcepts:["cache","latency"]},[]],
 ["explicit unknown","The blue widget stores a file.",{knowledgeLevel:"expert",unknownConcepts:["blue widget"]},["undefined-term"]],
 ["topic override","Idempotency prevents duplicate effects.",{topic:"Data",topicLevels:{data:"expert"}},[]],
 ["nested jargon","A cache is a type of replication mechanism.",{},["undefined-term","definition-dependency"]],
 ["acronym","Use the XYZ when a request fails.",{},["undefined-acronym"]],
 ["expanded acronym","Business Continuity Plan (BCP) is a plan for keeping a company working. Follow the BCP.",{},[]],
 ["language","We must ascertain the underlying cause.",{languageLevel:"B1",knowledgeLevel:"expert"},["difficult-vocabulary"]],
 ["language high","We must ascertain the underlying cause.",{languageLevel:"C2",knowledgeLevel:"expert"},[]],
 ["abstract","We facilitate seamless integration.",{},["abstract-phrase"]],
 ["reference","This enables faster processing.",{},["unclear-reference"]],
 ["plain","A shop sends a message to another shop. The second shop reads it later.",{},[]],
 ["markdown","Read the example.\n```js\nconst API = 42; // idempotency\n```\nUse it as a guide.",{},[]],
 ["inline code","Set `XYZ` to 2.",{},[]],
 ["density","A saga requires idempotency, replication, quorum and a vector clock.",{},["undefined-term","dense-sentence"]],
 ["sentence","A worker reads a message from another program and then checks each field before saving the result in a file which is later read by a different worker.",{languageLevel:"A2",knowledgeLevel:"expert"},["long-sentence"]],
 ["custom nonregex","Use a+b carefully.",{unknownConcepts:["a+b"]},["undefined-term"]],
 ["unknown outside glossary","The flow uses a flurbex to stabilize outputs.",{},["undefined-term"]], // deliberately unhandled
 ["implicit missing mechanism","The service makes the data correct by applying the correct procedure.",{},["semantic-abstraction"]], // deliberately unhandled
 ["clean expert","The quorum tolerates one failure.",{knowledgeLevel:"expert"},[]],
 ["decimal","The value is 3.14. It is stored as a number.",{},[]],
 ["late acronym","Use the BCP. A Business Continuity Plan (BCP) keeps a company working.",{},["undefined-acronym"]],
 ["inflected vocabulary","This facilitates the work.",{knowledgeLevel:"expert",languageLevel:"B1"},["difficult-vocabulary"]]
 ];
 const rows=cases.map(([name,t,p,expected])=>{
   const r=api.validate(t,p);const found=[...new Set(r.issues.map(x=>x.rule))];
   const missing=expected.filter(x=>!found.includes(x)),unexpected=found.filter(x=>!expected.includes(x));
   if(r.issues.some(x=>x.quote!==t.slice(x.start,x.end)))throw Error("Invalid evidence "+name);
   return {name,expected,found,missing,unexpected};
 });
 const checks=[];
 const check=(name,fn)=>{try{if(!fn())throw Error("assertion failed");checks.push({name,passed:true})}catch(e){checks.push({name,passed:false,error:e.message})}};
 check("invalid profile rejected",()=>{try{api.profile({languageLevel:"Z9"});return false}catch{return true}});
 check("unknown keys rejected",()=>{try{api.profile(JSON.parse('{"__proto__":{"bad":true}}'));return false}catch{return true}});
 check("conflicting knowledge rejected",()=>{try{api.profile({knownConcepts:["API"],unknownConcepts:["api"]});return false}catch{return true}});
 check("oversized input rejected",()=>{try{api.validate("x".repeat(api.maxText+1));return false}catch{return true}});
 check("quantity preservation",()=>api.compare("Wait 30 ms.","Wait 50 ms.").issues.length===2);
 check("modality preservation",()=>api.compare("You must not retry.","You may retry.").issues.some(x=>x.rule==="changed-modality"));
 check("same meaning surface",()=>api.compare("Wait 30 ms.","Wait for 30 ms.").issues.length===0);
 check("semantic evidence must exist",()=>!api.mergeSemantic(api.validate("A message waits."),{issues:[{rule:"semantic-logic",quote:"fabricated evidence"}]},"A message waits.",["semantic-logic"]));
 check("semantic accepted evidence",()=>{const t="A message waits.";const r=api.validate(t);return api.mergeSemantic(r,{issues:[{rule:"semantic-logic",quote:t}]},t,["semantic-logic"])&&r.issues.some(x=>x.certainty==="model-suggestion")});
 check("guidelines independent levels",()=>api.guidelines({knowledgeLevel:"expert",languageLevel:"A2",detailLevel:"detailed"}).instructions.length===4);
 check("large bounded scan",()=>api.validate("A plain sentence. ".repeat(1200)).metrics.words===3600);
 check("no file path option",()=>{try{api.strict({path:"/etc/passwd"},["text","profile"],"arguments");return false}catch{return true}});
 const tp=rows.reduce((n,r)=>n+r.expected.length-r.missing.length,0),fn=rows.reduce((n,r)=>n+r.missing.length,0),fp=rows.reduce((n,r)=>n+r.unexpected.length,0);
 return {cases:rows.length,ruleCategoryPrecision:tp/(tp+fp),ruleCategoryRecall:tp/(tp+fn),tp,fp,fn,checks,rows};
}
const report=runCases(api);
console.log(JSON.stringify(report,null,2));
if(report.checks.some(c=>!c.passed)||report.ruleCategoryRecall<0.7||report.ruleCategoryPrecision<0.7)process.exitCode=1;
