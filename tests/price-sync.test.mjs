import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import { officialPriceItems } from '../app/prices/officialPriceData.ts';
const repo=new URL('../',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1').replace(/\/$/,'');
const require=createRequire(repo+'/package.json');
const ts=require('typescript');
const source=fs.readFileSync(repo+'/app/api/prices/priceStore.ts','utf8');
const code=ts.transpileModule(source.slice(source.indexOf('export async function importManagedPriceItems')), {compilerOptions:{target:99,module:99}}).outputText.replace('export async function','async function');
let state, fail=false, calls=0;
const env = { DB: {
  prepare(sql) {
    return { sql, bind: (...args) => ({ sql, args }) };
  },
  async batch(statements) {
    calls++;
    const next = structuredClone(state);
    for (const statement of statements) {
      if (statement.sql.startsWith('UPDATE')) {
        next.forEach(item => { item.isActive = false; });
        continue;
      }
      const [id, code, name, category, , amount, , , , , active] = statement.args;
      const item = { id, code, name, category, amount, isActive: Boolean(active) };
      const index = next.findIndex(entry => entry.id === id);
      if (index < 0) next.push(item);
      else next[index] = item;
    }
    if (fail) throw Error('database failure');
    state = next;
  },
} };
const run = new Function(
  'env', 'ensurePriceItemsTable', 'listManagedPriceItems', 'getImportMatchKey', 'catalogItems',
  code + '; return importManagedPriceItems;',
)(env, async () => {}, async () => structuredClone(state),
  (name, category) => `${category}::${name.trim().toLowerCase()}`, officialPriceItems);
const seed=()=>{state=[{id:'a',name:'A',category:'ultrasound',amount:100,isActive:true},{id:'b',name:'B',category:'ct',amount:200,isActive:true}];calls=0;fail=false;};
const row=(name,id)=>({id,name,category:'ultrasound',categoryLabel:'УЗД',amount:300,turnaround:'Уточнюйте',citoAvailable:false,citoSurcharge:0,aliases:[],isActive:true,sortOrder:0});
seed();assert.deepEqual(await run([row('Renamed','a'),row('New')]),{created:1,updated:1,hidden:1});assert.equal(state.find(x=>x.id==='b').isActive,false);assert.equal(calls,1);
seed();await run([row('A')]);assert.equal(state.filter(x=>x.isActive).length,1);assert.equal(state[0].id,'a');
seed();await assert.rejects(run([]));assert.equal(calls,0);
seed();await assert.rejects(run([row('A','a'),row('A')]));assert.equal(calls,0);
seed();fail=true;await assert.rejects(run([row('A','a')]));assert.equal(state[1].isActive,true);assert.equal(state[0].amount,100);
seed();
const nextRadio = 'official-256-011';
const nextPapilloma = 'official-256-021';
state.push({ ...row('Радіохвильове видалення', nextRadio), category: 'medical', code: '1296' });
const tariffs = officialPriceItems.filter(item => [nextRadio, nextPapilloma].includes(item.id));
await run([...state.slice(0, 2), ...tariffs]);
assert.deepEqual(state.filter(item => item.category === 'medical').map(item => [item.id, item.code, item.amount]), [
  [nextRadio, '4062', 300],
  [nextPapilloma, '1296', 150],
]);
assert.ok(state.every(item => item.isActive));
console.log('6 price synchronization scenarios passed');
