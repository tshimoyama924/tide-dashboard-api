const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readdirSync,readFileSync}=require('node:fs');
const path=require('node:path');
test('all HTTP triggers require a function key',()=>{
  const root=path.join(__dirname,'../src/functions');
  const files=readdirSync(root).filter(f=>f.endsWith('.ts'));
  let count=0;
  for(const file of files){
    const src=readFileSync(path.join(root,file),'utf8');
    const definitions=src.split(/\bapp\.http\s*\(/).slice(1);
    for(const def of definitions){
      const auth=def.match(/authLevel\s*:\s*["']([^"']+)["']/);
      assert.equal(auth?.[1],'function',file+' must require a function key');
      count++;
    }
  }
  assert.equal(count,7);
});
