import test from 'node:test';
import assert from 'node:assert/strict';
import { gdeltDate, gdeltVolume, gleifCandidates } from '../lib/parse.mjs';

// Défauts corrigés le 8 et le 9 déc. 2026 (354c628, ec76ee5) : ces tests sont désormais obligatoires.
test('GDELT rejects impossible calendar dates', () => {
  assert.equal(gdeltDate('20260230T120000Z'), null);
});
test('GDELT missing volume is not zero', () => {
  assert.deepEqual(gdeltVolume({timeline:[{data:[{date:'20261207T120000Z',value:null}]}]}), []);
});
test('GLEIF rejects invalid check digits', () => {
  assert.deepEqual(gleifCandidates({data:[{id:'ABCDEFGHIJKLMNOPQRST',attributes:{entity:{legalName:{name:'Example'}}}}]}), []);
});
test('GLEIF malformed alternate names do not abort collection', () => {
  assert.doesNotThrow(() => gleifCandidates({data:[{id:'5493001KJTIIGC8Y1R12',attributes:{entity:{legalName:{name:'Example'},otherNames:{}}}}]}));
});
test('GDELT preserves explicit zero', () => {
  assert.deepEqual(gdeltVolume({timeline:[{data:[{date:'20261207T120000Z',value:0}]}]}), [{date:'2026-12-07T12:00:00Z',value:0}]);
});
