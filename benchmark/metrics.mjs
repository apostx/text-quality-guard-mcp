function score(cases, results) {
  const validStatus = ["completed","unsupported","error","timeout","uncertain"];
  const require = (condition,message)=>{if(!condition)throw new TypeError(message)};
  require(Array.isArray(cases)&&Array.isArray(results),"Expected arrays");
  const byId=new Map(), predictions=new Map();
  for(const c of cases){
    require(c&&typeof c.id==="string"&&!byId.has(c.id),"Invalid or duplicate case ID");
    require(typeof c.group==="string"&&Array.isArray(c.expected),"Invalid case group or expected findings");
    require(Array.isArray(c.ignore??[]),"Invalid ignore list");
    for(const a of [c.expected,c.ignore??[]])require(a.every(x=>typeof x==="string"&&x.length>0)&&new Set(a).size===a.length,"Invalid or duplicate labels");
    require(!c.expected.some(x=>(c.ignore??[]).includes(x)),"Conflicting expected and ignored label");
    byId.set(c.id,c);
  }
  for(const r of results){
    require(r&&byId.has(r.id)&&!predictions.has(r.id),"Unknown or duplicate result ID");
    require(validStatus.includes(r.status),"Invalid result status");
    require(Array.isArray(r.labels)&&r.labels.every(x=>typeof x==="string"&&x.length>0),"Invalid result labels");
    require(r.status==="completed"||r.labels.length===0,"Non-completed result cannot contain scored labels");
    predictions.set(r.id,r);
  }
  const fresh=()=>({cases:0,completed:0,exact:0,tp:0,fp:0,fn:0,negativeCases:0,negativeCasesWithFalseAlarm:0,uncertain:0,unsupported:0,error:0,timeout:0,missing:0});
  const total=fresh(),groups=new Map(),rows=[];
  for(const c of cases){
    const r=predictions.get(c.id)??{status:"missing",labels:[]};
    const predicted=new Set(r.labels.filter(x=>!(c.ignore??[]).includes(x)));
    const expected=new Set(c.expected);
    const tp=[...predicted].filter(x=>expected.has(x));
    const fp=[...predicted].filter(x=>!expected.has(x));
    const fn=[...expected].filter(x=>!predicted.has(x));
    const exact=r.status==="completed"&&fp.length===0&&fn.length===0;
    const g=groups.get(c.group)??fresh();groups.set(c.group,g);
    for(const counter of [total,g]){
      counter.cases++;counter[r.status]++;
      counter.tp+=tp.length;counter.fp+=fp.length;counter.fn+=fn.length;
      if(exact)counter.exact++;
      if(!expected.size){counter.negativeCases++;if(fp.length)counter.negativeCasesWithFalseAlarm++;}
    }
    rows.push({id:c.id,group:c.group,status:r.status,truePositive:tp,falsePositive:fp,falseNegative:fn,exact});
  }
  const ratio=(n,d)=>d?n/d:null;
  function metrics(m){
    return {...m,precision:ratio(m.tp,m.tp+m.fp),recall:ratio(m.tp,m.tp+m.fn),f1:ratio(2*m.tp,2*m.tp+m.fp+m.fn),coverage:ratio(m.completed,m.cases),exactCaseRate:ratio(m.exact,m.cases),negativeCaseFalseAlarmRate:ratio(m.negativeCasesWithFalseAlarm,m.negativeCases),note:"Failed, missing and abstained cases count against coverage and exact case rate; their expected labels count as missed. Negative case false alarm rate must be interpreted with coverage."};
  }
  return {total:metrics(total),groups:Object.fromEntries([...groups].map(([k,v])=>[k,metrics(v)])),rows};
}
export {score};
