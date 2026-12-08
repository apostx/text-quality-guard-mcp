// Text Quality Guard: dependency-free validation core.
// Generated from the original engine factory; no external data or code.
function createEngine() {
  const levels = ["newcomer","beginner","intermediate","advanced","expert"];
  const languages = ["A1","A2","B1","B2","C1","C2"];
  const details = ["brief","standard","detailed","comprehensive"];
  const maxText = 24000;
  const fail = m => {throw new TypeError(m)};
  const isRecord = o => o !== null && typeof o === "object" && !Array.isArray(o);
  function strict(o, keys, label) {
    if (!isRecord(o) || Object.keys(o).some(k => !keys.includes(k))) fail("Invalid "+label+" fields");
    return o;
  }
  function str(s,n,label) {
    if (typeof s !== "string" || s.length > n || !s.trim()) fail("Invalid "+label);
    return s.trim();
  }
  const norm = s => s.toLowerCase().trim().replace(/\s+/g," ");
  function profile(input={}) {
    strict(input, ["knowledgeLevel","languageLevel","detailLevel","topic","topicLevels","knownConcepts","unknownConcepts"],"profile");
    const enumVal=(key,allowed,def)=>{const v=input[key]===undefined?def:input[key];if(!allowed.includes(v))fail("Invalid "+key);return v};
    const topic = input.topic===undefined?"":str(input.topic,100,"topic");
    const tl = input.topicLevels===undefined?{}:input.topicLevels;
    if(!isRecord(tl)||Object.keys(tl).length>40)fail("Invalid topicLevels");
    const topicLevels=Object.fromEntries(Object.entries(tl).map(([k,v])=>{if(!levels.includes(v))fail("Invalid topic level");return [norm(str(k,100,"topic key")),v]}));
    const list=k=>{const a=input[k]===undefined?[]:input[k];if(!Array.isArray(a)||a.length>80)fail("Invalid "+k);return [...new Set(a.map(x=>norm(str(x,100,k))))]};
    const knownConcepts=list("knownConcepts"), unknownConcepts=list("unknownConcepts");
    if(knownConcepts.some(k=>unknownConcepts.includes(k)))fail("Conflicting known and unknown concepts");
    const knowledgeLevel=enumVal("knowledgeLevel",levels,"newcomer");
    return {knowledgeLevel, effectiveKnowledgeLevel:Object.hasOwn(topicLevels,norm(topic))?topicLevels[norm(topic)]:knowledgeLevel,languageLevel:enumVal("languageLevel",languages,"B1"),detailLevel:enumVal("detailLevel",details,"standard"),topic,topicLevels,knownConcepts,unknownConcepts};
  }
  const limitText=t=>{if(typeof t!=="string"||!t.trim()||t.length>maxText)fail("Text must contain 1–"+maxText+" UTF-16 code units");return t};
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const wordRE=/[A-Za-z]+(?:['’-][A-Za-z]+)*/g;
  const countWords=s=>(s.match(wordRE)||[]).length;
  function prose(t) {
    // Replace Markdown code and link destinations with spaces, keeping UTF-16 offsets.
    let fence=null, out="";
    for(const line of t.match(/[^\n]*\n|[^\n]+$/g)||[]){
      const f=line.match(/^\s{0,3}(`{3,}|~{3,})/);
      if(fence){out+=line.replace(/[^\r\n]/g," ");if(f&&f[1][0]===fence[0]&&f[1].length>=fence.length)fence=null;}
      else if(f){fence=f[1];out+=line.replace(/[^\r\n]/g," ");}
      else out+=line;
    }
    return out.replace(/`[^`\n]+`|https?:\/\/[^\s)>\]]+|\]\([^\n)]*\)/g,m=>m.replace(/[^\r\n]/g," "));
  }
  function spans(t) {
    const result=[];
    // Split at line breaks and sentence punctuation followed by whitespace, but preserve decimals.
    const re=/[^.!?\n]+(?:[.!?](?=\s|$)|[.!?](?!\s|$)[^.!?\n]*)*/g;
    for(const m of t.matchAll(re)){
      const trim=m[0].trim();
      if(trim){const start=m.index+m[0].indexOf(trim);result.push({start,end:start+trim.length,text:trim});}
    }
    return result;
  }
  // Original seed vocabulary: indicative difficulty, not certified CEFR labels.
  const vocab = [
    ["B1","purchase obtain retain require establish modify resolve demonstrate sufficient identify ensure"],
    ["B2","utilize facilitate subsequent prior approximately indicate implement determine consequence redundant relevant substantial arbitrary prerequisite"],
    ["C1","instantiate exacerbate ascertain elucidate delineate notwithstanding promulgate ameliorate ubiquitous conflate mitigate paradigm"],
    ["C2","incommensurable obfuscatory epistemological ontological hermeneutic"],
  ];
  const vocabulary=new Map(vocab.flatMap(([l,ws])=>ws.split(" ").map(w=>[w,l])));
  // Minimum assumed subject knowledge, not language difficulty. Original illustrative lexicon.
  const glossary={
    "api":1,"database":1,"server":1,"encryption":1,"message queue":1,"load balancer":1,"cache":1,"container":1,"authentication":1,"authorization":1,"replication":2,"sharding":2,"idempotency":2,"idempotent":2,"eventual consistency":2,"asynchronous reconciliation":3,"reconciliation":2,"asynchronous":1,"saga pattern":3,"saga":3,"backpressure":3,"dead-letter queue":2,"circuit breaker":2,"distributed transaction":3,"quorum":3,"vector clock":3,"optimistic locking":2,"dependency injection":2,"inversion of control":3,"polymorphism":2,"closure":2,"middleware":1,"serialization":2,"deserialization":2,"immutability":2,"garbage collection":2,"race condition":2,"event sourcing":3,"materialized view":2,"foreign key":1,"normalization":2,"index":1,"join":1,"reverse proxy":2,"horizontal scaling":2,"throughput":1,"latency":1,"observability":2,"telemetry":1,"zero trust":2,"public key":1,"private key":1,"digital signature":2,"hash function":2,"consensus":2,"linearizability":4,"causal consistency":3,"embedding":2,"tokenization":2,"inference":2,"fine-tuning":2,"attention mechanism":3,"gradient descent":3,"overfitting":2,"retrieval augmented generation":2,"prompt injection":2,"freight forwarder":1,"carrier":1,"shipper":1,"spot rate":1,"purchase auction":2,"selling auction":2,"third-party logistics":2,"last mile":1,"cross-docking":2,"amortization":2,"liquidity":2,"compound interest":1,"inflation":1,"marginal cost":2,"opportunity cost":1,"confidence interval":2,"statistical significance":2,"regression":2,"standard deviation":2,"correlation":1,"causation":1,"homeostasis":2,"osmotic pressure":2,"photosynthesis":1,"mitochondria":1,"enzyme":1,"isotope":2
  };
  const acronymsIgnore=new Set(["I","OK","AM","PM","US","UK","EU","USA","PDF","HTML","URL","HTTP","HTTPS","MB","GB","KB","TB","USD","EUR","CPU","GPU"]);
  const rules={
    "undefined-term":["A subject-specific term may be unfamiliar to this reader.","Define it in plain language before relying on it."],
    "late-definition":["The term appears before its apparent definition.","Introduce the definition before the first use."],
    "definition-dependency":["An explanation relies on another potentially unfamiliar term.","Explain the prerequisite term first or use familiar words."],
    "undefined-acronym":["An acronym has no recognized expansion before its use.","Spell it out and explain its purpose if necessary."],
    "difficult-vocabulary":["The word may exceed the selected language proficiency.","Prefer a common equivalent without changing meaning."],
    "long-sentence":["This sentence exceeds the configured length heuristic.","Split it at a meaningful boundary; keep the logical connection explicit."],
    "dense-sentence":["Several potentially new concepts occur together.","Introduce the concepts separately and connect them explicitly."],
    "dense-paragraph":["This paragraph is long for the selected language level.","Group related ideas into shorter paragraphs."],
    "abstract-phrase":["This phrase may describe an outcome without explaining the mechanism.","State what acts on what, how, and why, using a concrete example when useful."],
    "unclear-reference":["This passage starts with a reference to something not named in the submitted text.","Name the thing being discussed or provide the missing preceding context."],
    "semantic-prerequisite":["The local model suspects that prerequisite knowledge is missing.","Explain the prerequisite or verify that the audience knows it."],
    "semantic-logic":["The local model suspects a missing logical connection.","Explain the connection or cause and effect explicitly."],
    "semantic-abstraction":["The local model suspects an abstract or underspecified explanation.","Identify the concrete actors, operations and outcome."],
    "semantic-language":["The local model suspects unsuitable language complexity.","Use simpler wording while retaining the technical facts."],
    "semantic-detail":["The local model suspects a mismatch with the desired detail level.","Adjust the amount of explanation to the reader's goal."],
    "semantic-meaning":["The local model suspects a change in meaning.","Compare the passage against the source before revising."],
    "missing-quantity":["A quantity from the source is not found verbatim in the revision.","Verify that the quantity is retained or equivalently expressed."],
    "new-quantity":["The revision contains a quantity not found verbatim in the source.","Verify that the new quantity is supported."],
    "changed-modality":["The frequency of negations or obligation/possibility markers differs.","Check that constraints, exceptions and certainty were preserved."]
  };
  function issue(rule,t,start,end,extra={}){
    // Evidence only; no untrusted model instructions or free-form suggestions.
    const [reason,suggestion]=rules[rule];
    return {rule,severity:"warning",certainty:"heuristic",start,end,quote:t.slice(start,end),reason,suggestion,...extra};
  }
  function guidelines(input={}){
    const p=profile(input);
    const knowledge=[
      "Assume no subject-specific knowledge except explicitly known concepts. Start with what the thing is and why it exists; explain prerequisites before using them.",
      "Assume only basic subject vocabulary. Explain mechanisms and new terms with concrete examples.",
      "Assume common concepts and routine workflows. Explain less common mechanisms, tradeoffs and relationships.",
      "Assume practical subject experience. Focus on non-obvious constraints and advanced mechanisms.",
      "Assume deep subject expertise. Focus on precision, exceptions and the requested depth; avoid teaching basics."
    ][levels.indexOf(p.effectiveKnowledgeLevel)];
    const language=[
      "Use very common words and short, simple sentences. Define essential technical words.",
      "Use familiar words and direct sentences, normally one main idea at a time.",
      "Use straightforward English and explicit connections. Prefer common verbs over abstract nouns.",
      "Use clear professional English. Explain uncommon wording and avoid unnecessary complexity.",
      "Use precise professional English, including complex constructions only when useful.",
      "Use natural, precise English without an artificial vocabulary ceiling; avoid ambiguity."
    ][languages.indexOf(p.languageLevel)];
    const detail={brief:"Answer the question directly; include only prerequisites necessary to understand the answer.",standard:"Include the relevant mechanism, context and a concrete example if useful.",detailed:"Explain the mechanism, relationships, reasoning, examples and important limitations.",comprehensive:"Cover relevant mechanisms, prerequisites, alternatives, exceptions and tradeoffs without filler."}[p.detailLevel];
    return {profile:p,instructions:[knowledge,language,detail,"Use consistent terminology. Expand unfamiliar acronyms. Explain new terms using already introduced concepts. Do not equate beginner level with low intelligence or low detail. Preserve facts, quantities, qualifiers and uncertainty. Use the validator as feedback, not proof of understanding."]};
  }
  function validate(text,input={}){
    const t=limitText(text), p=profile(input), s=prose(t), lower=s.toLowerCase(), sentences=spans(s), issues=[];
    const kl=levels.indexOf(p.effectiveKnowledgeLevel), ll=languages.indexOf(p.languageLevel);
    const push=(r,start,end,extra)=>{if(issues.length<200&&end>start)issues.push(issue(r,t,start,Math.min(end,start+500),end-start>500?{...extra,spanEnd:end}:extra))};
    const threshold=[12,16,24,30,38,48][ll];
    const terms=new Map(Object.entries(glossary).filter(([k,v])=>v>kl&&!p.knownConcepts.includes(k)));
    for(const k of p.unknownConcepts)terms.set(k,5);
    // Find every first occurrence and an explicit, nontrivial definition. Literal match; no user regex.
    const entries=[];
    for(const [term] of terms){
      const pattern=new RegExp("(?<![A-Za-z0-9])"+esc(term).replace(/ /g,"\\s+")+"(?![A-Za-z0-9])","gi");
      const matches=[...s.matchAll(pattern)];
      if(!matches.length)continue;
      let definition=null;
      for(const m of matches){
        const tail=s.slice(m.index+m[0].length,m.index+m[0].length+240);
        const d=tail.match(/^\s*(?:\*\*)?\s*(?:(?:is|are)\s+(?:a|an|the|when|where)\s+|means?\s+|refers? to\s+|stands? for\s+|:\s+|,\s+(?:a|an)\s+)([^.!?\n]+)/i);
        if(d && countWords(d[1])>=3 && !norm(d[1]).startsWith(term+" ") && !/^(?:a |an |the )?(?:term|concept|thing|method|technique|process|pattern|mechanism)\s*$/i.test(d[1].trim())){
          definition={start:m.index,end:m.index+m[0].length+d[0].length,bodyStart:m.index+m[0].length+d[0].indexOf(d[1])};break;
        }
      }
      entries.push({term,m:matches[0],definition});
    }
    const firstIssues=[];
    for(const e of entries){
      const start=e.m.index,end=start+e.m[0].length;
      // Suppress shorter, nested matches where a longer unknown phrase starts earlier.
      if(entries.some(o=>o!==e&&o.m.index<=start&&o.m.index+o.m[0].length>=end&&o.m[0].length>e.m[0].length))continue;
      if(!e.definition){push("undefined-term",start,end,{concept:e.term});firstIssues.push(start);}
      else if(e.definition.start>start){push("late-definition",start,end,{concept:e.term,definitionStart:e.definition.start});firstIssues.push(start);}
      if(e.definition){
        for(const dep of entries){
          if(dep===e||dep.m.index<e.definition.bodyStart||dep.m.index>=e.definition.end||dep.definition&&dep.definition.start<e.definition.bodyStart)continue;
          push("definition-dependency",dep.m.index,dep.m.index+dep.m[0].length,{concept:e.term,dependency:dep.term});break;
        }
      }
    }
    const expanded=new Map();
    for(const m of s.matchAll(/\b([A-Za-z][A-Za-z-]*(?:\s+[A-Za-z][A-Za-z-]*){1,9})\s*\(([A-Z][A-Z0-9]{1,9})\)/g)){
      const words=m[1].trim().split(/\s+/), ac=m[2];
      if(words.length>=ac.length&&words.slice(-ac.length).map(x=>x[0].toUpperCase()).join("")===ac)if(!expanded.has(ac))expanded.set(ac,m.index+m[0].lastIndexOf(ac));
    }
    const seenA=new Set();
    for(const m of s.matchAll(/\b[A-Z][A-Z0-9]{1,9}\b/g)){
      const ac=m[0], term=norm(ac);
      if(seenA.has(ac)||acronymsIgnore.has(ac)||p.knownConcepts.includes(term)||(expanded.has(ac)&&expanded.get(ac)<=m.index)||kl>=3&&!p.unknownConcepts.includes(term))continue;
      seenA.add(ac);
      if(entries.some(e=>e.m.index===m.index))continue;
      push("undefined-acronym",m.index,m.index+ac.length,expanded.has(ac)?{expansionStart:expanded.get(ac)}:{});
    }
    const seenWords=new Set();
    for(const m of s.matchAll(wordRE)){
      const w=m[0].toLowerCase(), rank=vocabulary.get(w)||vocabulary.get(w.replace(/s$/,""))||vocabulary.get(w.replace(/(?:ed|ing)$/,""))||vocabulary.get(w.replace(/(?:ed|ing)$/,"e"));
      if(rank&&languages.indexOf(rank)>ll&&!seenWords.has(w)&&!p.knownConcepts.includes(w)){
        seenWords.add(w);push("difficult-vocabulary",m.index,m.index+m[0].length,{indicativeLevel:rank});
      }
    }
    let longest=0;
    for(const sent of sentences){
      const n=countWords(sent.text);longest=Math.max(longest,n);
      if(n>threshold)push("long-sentence",sent.start,sent.end,{words:n,threshold});
      const concepts=firstIssues.filter(i=>i>=sent.start&&i<sent.end).length;
      if(concepts>=[3,4,5,6,8][kl])push("dense-sentence",sent.start,sent.end,{concepts});
    }
    for(const m of s.matchAll(/(?:[^\n]|\n(?!\s*\n))+/g)){
      const n=countWords(m[0]), threshold=[60,80,120,160,220,280][ll];
      if(n>threshold)push("dense-paragraph",m.index,m.index+Math.min(m[0].length,400),{words:n,threshold});
    }
    for(const m of s.matchAll(/\b(?:facilitat(?:e|es|ing) seamless|leverag(?:e|es|ing) (?:synergies|capabilities)|enhanc(?:e|es|ing) operational efficiency|ensur(?:e|es|ing) robust|optimiz(?:e|es|ing) outcomes|holistic approach|streamlin(?:e|es|ing) processes)\b/gi)){
      push("abstract-phrase",m.index,m.index+m[0].length);
    }
    const unclear=s.match(/^\s*(?:[#>*-]+\s*)?(This|That|It|They|These|Those)\s+(?:enables?|ensures?|allows?|provides?|improves?|reduces?|requires?|is|are|can|will)\b/i);
    if(unclear){const i=unclear[0].indexOf(unclear[1]);push("unclear-reference",i,i+unclear[1].length);}
    issues.sort((a,b)=>a.start-b.start||a.rule.localeCompare(b.rule));
    const wc=countWords(s);
    return {status:issues.length?"review":"no-issues-detected",profile:p,issues,metrics:{words:wc,sentences:sentences.length,longestSentenceWords:longest,recognizedConcepts:entries.length},coverage:{ruleBased:"completed",semantic:"not-run",lexicon:"limited original English seed vocabulary",reportCapped:issues.length>=200},limitations:["Heuristics cannot establish actual comprehension, factual correctness, official CEFR level or completeness. Unknown terms outside the lexicon may be missed.","Code and URL destinations are excluded; Markdown and sentence segmentation are approximate. All offsets are zero-based UTF-16 code units in the original input."]};
  }
  function compare(source,revision){
    const a=limitText(source),b=limitText(revision), issues=[];
    const quantities=t=>[...prose(t).matchAll(/(?<![A-Za-z0-9])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s?(?:%|ms|seconds?|minutes?|hours?|days?|GB|MB|KB|EUR|USD|kg|km)\b|\s?%)?/gi)];
    const qa=quantities(a),qb=quantities(b),key=m=>m[0].toLowerCase().replace(/[\s,]/g,"");
    const sa=new Set(qa.map(key)),sb=new Set(qb.map(key)), seen=new Set();
    for(const [ms,other,t,rule,side] of [[qa,sb,a,"missing-quantity","source"],[qb,sa,b,"new-quantity","revision"]]){
      for(const m of ms){const k=rule+key(m);if(!other.has(key(m))&&!seen.has(k)&&issues.length<100){seen.add(k);issues.push(issue(rule,t,m.index,m.index+m[0].length,{side}));}}
    }
    const markers=t=>{const counts={};for(const m of prose(t).matchAll(/\b(?:not|never|no|cannot|must|shall|should|may|might|always|only|unless|except)\b/gi)){const k=m[0].toLowerCase();counts[k]=(counts[k]||0)+1;}return counts};
    const ma=markers(a),mb=markers(b);
    if(Object.keys({...ma,...mb}).some(k=>ma[k]!==mb[k]))issues.push(issue("changed-modality",b,0,Math.min(b.length,200),{side:"revision",sourceMarkers:ma,revisionMarkers:mb}));
    return {status:issues.length?"review":"no-issues-detected",issues,coverage:{ruleBased:"completed",semantic:"not-run"},limitations:["Quantity and modality checks are surface comparisons, not semantic equivalence. Paraphrases and conversions can trigger false positives; omitted or reversed facts can go undetected."]};
  }
  function mergeSemantic(report,raw,text,allowed,side){
    const valid=[],seen=new Set();
    if(!isRecord(raw)||!Array.isArray(raw.issues)||raw.issues.length>30)return false;
    for(const x of raw.issues){
      if(!isRecord(x)||!allowed.includes(x.rule)||typeof x.quote!=="string"||x.quote.trim().length<5||x.quote.length>350)continue;
      const i=text.indexOf(x.quote);
      if(i<0||text.indexOf(x.quote,i+1)>=0)continue;
      const k=x.rule+":"+i;if(seen.has(k))continue;seen.add(k);
      valid.push(issue(x.rule,text,i,i+x.quote.length,{certainty:"model-suggestion",...(side?{side}:{})}));
    }
    if(raw.issues.length && !valid.length)return false;
    report.issues.push(...valid);if(valid.length)report.status="review";
    report.coverage.semantic=valid.length===raw.issues.length?"completed":"partial";
    return true;
  }
  return {profile,guidelines,validate,compare,mergeSemantic,maxText,levels,languages,details,strict};
}
export const {profile,guidelines,validate,compare,mergeSemantic,maxText,levels,languages,details,strict}=createEngine();
