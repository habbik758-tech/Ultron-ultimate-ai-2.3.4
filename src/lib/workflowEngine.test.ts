import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTransform,
  DEFAULT_WORKFLOWS,
  evaluateCondition,
  executionStages,
  parseWorkflowToml,
  topologicalSort,
  validateWorkflow,
} from './workflowEngine.ts';

test('all built-in OpenUltron workflows pass validation and produce parallel stages', () => {
  for (const wf of DEFAULT_WORKFLOWS) {
    assert.equal(validateWorkflow(wf).valid, true, `${wf.id} should be valid`);
    const stages = executionStages(wf);
    assert.ok(stages.length >= 2, `${wf.id} should have multiple stages`);
  }
  const researchStages = executionStages(DEFAULT_WORKFLOWS[0]);
  assert.deepEqual(researchStages, [
    ['planner'],
    ['key_points', 'risks_check'],
    ['synthesizer'],
    ['gate'],
  ]);
});

test('validateWorkflow detects cycles, self-loops, duplicate IDs, and missing targets', () => {
  assert.equal(
    validateWorkflow({
      nodes: [
        { id: 'a', nodeType: 'agent', label: 'A' },
        { id: 'b', nodeType: 'agent', label: 'B' },
      ],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'a' },
      ],
    }).valid,
    false
  );

  assert.equal(
    validateWorkflow({
      nodes: [{ id: 'a', nodeType: 'agent', label: 'A' }],
      edges: [{ source: 'a', target: 'a' }],
    }).valid,
    false
  );

  assert.equal(
    validateWorkflow({
      nodes: [
        { id: 'a', nodeType: 'agent', label: 'A' },
        { id: 'a', nodeType: 'agent', label: 'A dup' },
      ],
      edges: [],
    }).valid,
    false
  );

  assert.equal(
    validateWorkflow({
      nodes: [{ id: 'a', nodeType: 'agent', label: 'A' }],
      edges: [{ source: 'a', target: 'missing' }],
    }).valid,
    false
  );
});

test('topologicalSort orders dependencies cleanly', () => {
  const order = topologicalSort({
    nodes: [
      { id: 'c', nodeType: 'agent', label: 'C' },
      { id: 'a', nodeType: 'agent', label: 'A' },
      { id: 'b', nodeType: 'agent', label: 'B' },
    ],
    edges: [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
    ],
  });
  assert.deepEqual(order, ['a', 'b', 'c']);
});

test('evaluateCondition handles safe rules without eval', () => {
  assert.equal(evaluateCondition('non_empty', 'hello').passed, true);
  assert.equal(evaluateCondition('non_empty', '   ').passed, false);
  assert.equal(evaluateCondition('contains:ultron', 'OpenUltron ready').passed, true);
  assert.equal(evaluateCondition('not_contains:error', 'All good').passed, true);
  assert.equal(evaluateCondition('min_len:5', 'abc').passed, false);
  assert.equal(evaluateCondition('max_len:5', 'abcd').passed, true);
});

test('applyTransform formats concatenate, bullet_list, uppercase, and json_wrap', () => {
  assert.equal(applyTransform('concatenate', ['A', 'B']), 'A\n\nB');
  assert.equal(applyTransform('bullet_list', ['one\ntwo']), '• one\n• two');
  assert.equal(applyTransform('uppercase', ['hi']), 'HI');
  assert.equal(JSON.parse(applyTransform('json_wrap', ['x', 'y'])).count, 2);
});

test('parseWorkflowToml imports OpenUltron TOML definitions cleanly', () => {
  const sample = `
[workflow]
name = "Quick Check"
description = "Two-step check"

[[workflow.nodes]]
id = "draft"
type = "agent"
agent = "simple"
prompt = "Summarize topic"

[[workflow.nodes]]
id = "verify"
type = "condition"
condition_expr = "min_len:10"

[[workflow.edges]]
source = "draft"
target = "verify"
`;
  const parsed = parseWorkflowToml(sample);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.workflow?.name, 'Quick Check');
  assert.equal(parsed.workflow?.nodes.length, 2);
  assert.deepEqual(executionStages(parsed.workflow!), [['draft'], ['verify']]);
});
