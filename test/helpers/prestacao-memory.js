const {randomUUID}=require('node:crypto');
const igual=(a,b)=>a===b||(a!=null&&b!=null&&String(a)===String(b));
function match(doc,f){return Object.entries(f).every(([key,v])=>{
 if(key==='$or')return v.some(q=>match(doc,q));
 if(key==='$and')return v.every(q=>match(doc,q));
 const actual=doc[key];
 if(v&&typeof v==='object'&&!Array.isArray(v)&&!(v instanceof Date)&&!(v instanceof String))return Object.entries(v).every(([op,n])=>{
  if(op==='$exists')return (actual!==undefined)===n;
  if(op==='$in')return n.some(x=>igual(actual,x));
  if(op==='$gte')return actual>=n;if(op==='$lte')return actual<=n;if(op==='$lt')return actual<n;
  throw Error('Unsupported filter '+op);
 });
 return igual(actual,v);
});}
function memoria(initial={}){
 let db={Invoice:{},Comissao:{},Cambista:{},Lote:{},...structuredClone(initial)},queue=Promise.resolve(),sequence=0,fail='';
 const serial=async fn=>{const prev=queue;let release;queue=new Promise(r=>release=r);await prev;try{return await fn();}finally{release();}};
 const operacao=(fn,session)=>session?Promise.resolve(fn(session.db)):serial(()=>fn(db));
 function apply(doc,u){for(const[k,v]of Object.entries(u.$set||{}))doc[k]=structuredClone(v);for(const[k,v]of Object.entries(u.$inc||{}))doc[k]=(doc[k]||0)+v;for(const k of Object.keys(u.$unset||{}))delete doc[k];doc.updatedAt=new Date();}
 function unique(name,state,doc){if(name!=='Invoice')return;for(const d of Object.values(state[name]))if(!igual(d._id,doc._id)&&((doc.openKey!==undefined&&d.openKey===doc.openKey)||(doc.pagamento_id!==undefined&&d.pagamento_id===doc.pagamento_id)))throw Object.assign(Error('duplicate'),{code:11000});}
 function model(name){
  function query(filter,one){let sort,limit;
   const run=state=>{let rows=Object.values(state[name]).filter(d=>match(d,filter));if(sort){const [k,direction]=Object.entries(sort)[0];rows.sort((a,b)=>a[k]>b[k]?direction:a[k]<b[k]?-direction:0);}if(limit)rows=rows.slice(0,limit);return structuredClone(one?rows[0]||null:rows);};
   return {sort(v){sort=v;return this;},limit(v){limit=v;return this;},select(){return this;},session(s){return operacao(run,s);},then(ok,bad){return operacao(run).then(ok,bad);}};
  }
  return {
   init:async()=>{},find:f=>query(f||{},false),findOne:f=>query(f,true),findById:id=>query({_id:id},true),
   create:(docs,options={})=>operacao(state=>{
    if(fail===name+'.create')throw Error('write failed');
    return docs.map(d=>{d=structuredClone(d);d._id=d._id||randomUUID();if(state[name][String(d._id)])throw Object.assign(Error('duplicate'),{code:11000});unique(name,state,d);d.createdAt=d.createdAt||new Date();d.updatedAt=new Date();state[name][String(d._id)]=d;return structuredClone(d);});
   },options.session),
   findOneAndUpdate:(f,u,options={})=>operacao(state=>{
    const d=Object.values(state[name]).find(d=>match(d,f));if(!d)return null;const next=structuredClone(d);apply(next,u);unique(name,state,next);Object.keys(d).forEach(k=>delete d[k]);Object.assign(d,next);return structuredClone(d);
   },options.session),
   updateOne:(f,u,options={})=>operacao(state=>{
    if(fail===name+'.update')throw Error('write failed');
    const d=Object.values(state[name]).find(d=>match(d,f));if(!d)return{matchedCount:0,modifiedCount:0};const next=structuredClone(d);apply(next,u);unique(name,state,next);Object.keys(d).forEach(k=>delete d[k]);Object.assign(d,next);return{matchedCount:1,modifiedCount:1};
   },options.session),
   updateMany:(f,u,options={})=>operacao(state=>{
    if(fail===name+'.update')throw Error('write failed');const rows=Object.values(state[name]).filter(d=>match(d,f));rows.forEach(d=>apply(d,u));return{matchedCount:rows.length,modifiedCount:rows.length};
   },options.session)
  };
 }
 const mongoose={Types:{ObjectId:class {constructor(){return new String((++sequence).toString(16).padStart(24,'0'));}}},connection:{transaction:cb=>serial(async()=>{const session={db:structuredClone(db)};const r=await cb(session);if(fail==='commit')throw Error('commit failed');db=session.db;return r;})}};
 return {mongoose,Invoice:model('Invoice'),Comissao:model('Comissao'),Cambista:model('Cambista'),Lote:model('Lote'),get db(){return db;},setFailure:f=>fail=f};
}
module.exports={memoria,match};
