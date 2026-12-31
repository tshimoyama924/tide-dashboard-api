const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {app,HttpRequest}=require('@azure/functions');
test('existing OpenAPI function stays protected and serves actual YAML with ETag',async()=>{
 const old=app.http,registered={};
 try{
  app.http=(name,cfg)=>registered[name]=cfg;
  require('../dist/src/functions/GetOpenApiDocs.js');
  const f=registered.GetOpenApiYaml;
  assert.equal(f.authLevel,'function');assert.equal(registered.GetSwaggerDocs.authLevel,'function');
  const url='https://fixture.invalid/api/v1/openapi.yaml';
  const ctx={log(){}};
  const r=await f.handler(new HttpRequest({url,method:'GET'}),ctx);
  assert.equal(r.status,200);assert.equal(r.body,fs.readFileSync('docs/openapi.v1.yaml','utf8'));assert.ok(r.headers.ETag);
  const r2=await f.handler(new HttpRequest({url,method:'GET',headers:{'if-none-match':r.headers.ETag}}),ctx);
  assert.equal(r2.status,304);
 }finally{app.http=old}
});
