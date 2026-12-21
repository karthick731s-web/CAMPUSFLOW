// Run with: npm test   (uses Node's built-in test runner, no database needed)
const test = require('node:test');
const assert = require('node:assert/strict');
const { matchesConditions, selectWorkflow } = require('../../src/services/conditions');

const c = (field, operator, value, value2 = null) => ({ field, operator, value, value2 });

test('days conditions match correctly for each operator', () => {
  assert.equal(matchesConditions([c('days', 'lte', 3)], { days: 3 }), true);
  assert.equal(matchesConditions([c('days', 'lte', 3)], { days: 4 }), false);
  assert.equal(matchesConditions([c('days', 'gte', 5)], { days: 5 }), true);
  assert.equal(matchesConditions([c('days', 'gt', 5)], { days: 5 }), false);
  assert.equal(matchesConditions([c('days', 'between', 2, 5)], { days: 4 }), true);
  assert.equal(matchesConditions([c('days', 'between', 2, 5)], { days: 6 }), false);
  assert.equal(matchesConditions([c('days', 'eq', 2)], { days: '2' }), true);
});

test('all conditions are AND-ed', () => {
  const conds = [c('days', 'gt', 3), c('days', 'lt', 10)];
  assert.equal(matchesConditions(conds, { days: 5 }), true);
  assert.equal(matchesConditions(conds, { days: 3 }), false);
  assert.equal(matchesConditions(conds, { days: 10 }), false);
});

test('no conditions matches everything; missing field never matches', () => {
  assert.equal(matchesConditions([], { days: 1 }), true);
  assert.equal(matchesConditions([c('days', 'gt', 0)], { days: null }), false);
  assert.equal(matchesConditions([c('days', 'lte', 3)], {}), false);
});

test('selectWorkflow chooses by priority, then specificity', () => {
  const generic = { id: 1, priority: 0, conditions: [] };
  const shortLeave = { id: 2, priority: 0, conditions: [c('days', 'lte', 3)] };
  const longLeave = { id: 3, priority: 0, conditions: [c('days', 'gte', 5)] };
  const urgent = { id: 4, priority: 5, conditions: [] };
  assert.equal(selectWorkflow([generic, shortLeave, longLeave], { days: 2 }).id, 2); // more specific wins
  assert.equal(selectWorkflow([generic, shortLeave, longLeave], { days: 7 }).id, 3);
  assert.equal(selectWorkflow([generic, shortLeave, longLeave], { days: 4 }).id, 1); // fallback
  assert.equal(selectWorkflow([generic, shortLeave, urgent], { days: 2 }).id, 4); // priority wins
  assert.equal(selectWorkflow([shortLeave, longLeave], { days: 4 }), null); // nothing matches
});
