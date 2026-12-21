/**
 * OpenUltron DAG Workflow Engine
 * Faithful TypeScript port of codeWithNitish01/OpenUltron:
 *   src/ultron/workflow/{types.py, graph.py, builder.py, loader.py, engine.py}
 *
 * Pure, side-effect-free graph validation, topological sorting, parallel stage
 * grouping, safe condition evaluation (no eval), text transforms, and TOML import.
 */

export type WorkflowNodeType = 'agent' | 'tool' | 'condition' | 'parallel' | 'loop' | 'transform';

export interface WorkflowNode {
  id: string;
  nodeType: WorkflowNodeType;
  label: string;
  agent?: string;
  prompt?: string;
  tools?: string[];
  toolName?: string;
  conditionExpr?: string;
  transformExpr?: string;
  maxIterations?: number;
}

export interface WorkflowEdge {
  source: string;
  target: string;
  condition?: string;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  builtIn?: boolean;
}

export interface WorkflowStepResult {
  nodeId: string;
  label: string;
  nodeType: WorkflowNodeType;
  stageIndex: number;
  success: boolean;
  output: string;
  durationMs: number;
}

export interface WorkflowRunResult {
  id: string;
  workflowId: string;
  workflowName: string;
  input: string;
  success: boolean;
  stages: string[][];
  steps: WorkflowStepResult[];
  finalOutput: string;
  totalDurationMs: number;
  modelUsed?: string;
  ranAt: number;
}

export interface WorkflowValidationResult {
  valid: boolean;
  error?: string;
}

const VALID_NODE_TYPES = new Set<WorkflowNodeType>([
  'agent',
  'tool',
  'condition',
  'parallel',
  'loop',
  'transform',
]);

/**
 * Validate graph structure, edge references, unique IDs, and acyclicity.
 */
export function validateWorkflow(wf: Pick<WorkflowDefinition, 'nodes' | 'edges'>): WorkflowValidationResult {
  if (!Array.isArray(wf.nodes) || wf.nodes.length === 0) {
    return { valid: false, error: 'Workflow must contain at least one node.' };
  }

  const seenIds = new Set<string>();
  for (const node of wf.nodes) {
    const id = node.id?.trim();
    if (!id) return { valid: false, error: 'Every node must have a non-empty id.' };
    if (seenIds.has(id)) return { valid: false, error: `Duplicate node id: "${id}".` };
    if (!VALID_NODE_TYPES.has(node.nodeType)) {
      return { valid: false, error: `Invalid node type "${String(node.nodeType)}" on "${id}".` };
    }
    seenIds.add(id);
  }

  for (const edge of wf.edges ?? []) {
    if (!seenIds.has(edge.source)) {
      return { valid: false, error: `Edge source "${edge.source}" does not exist.` };
    }
    if (!seenIds.has(edge.target)) {
      return { valid: false, error: `Edge target "${edge.target}" does not exist.` };
    }
    if (edge.source === edge.target) {
      return { valid: false, error: `Self-loop detected on node "${edge.source}".` };
    }
  }

  try {
    topologicalSort(wf);
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Graph contains a cycle.' };
  }

  return { valid: true };
}

/**
 * Kahn's algorithm topological sort — matches WorkflowGraph.topological_sort().
 */
export function topologicalSort(wf: Pick<WorkflowDefinition, 'nodes' | 'edges'>): string[] {
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const node of wf.nodes) {
    inDegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }

  for (const edge of wf.edges ?? []) {
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
    adjacency.get(edge.source)?.push(edge.target);
  }

  const queue: string[] = [];
  for (const [nid, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(nid);
  }

  const order: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);
    for (const next of adjacency.get(current) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  if (order.length !== wf.nodes.length) {
    throw new Error('Workflow graph contains a cycle; topological sort is impossible.');
  }

  return order;
}

/**
 * Group independent nodes into parallel execution stages.
 * Exact port of WorkflowGraph.execution_stages().
 */
export function executionStages(wf: Pick<WorkflowDefinition, 'nodes' | 'edges'>): string[][] {
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const node of wf.nodes) {
    inDegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }

  for (const edge of wf.edges ?? []) {
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
    adjacency.get(edge.source)?.push(edge.target);
  }

  const stages: string[][] = [];
  let ready = [...inDegree.entries()].filter(([, d]) => d === 0).map(([id]) => id);

  let visited = 0;
  while (ready.length > 0) {
    const sorted = [...ready].sort();
    stages.push(sorted);
    visited += sorted.length;

    const nextReady: string[] = [];
    for (const nid of sorted) {
      for (const next of adjacency.get(nid) ?? []) {
        const nextDeg = (inDegree.get(next) ?? 0) - 1;
        inDegree.set(next, nextDeg);
        if (nextDeg === 0) nextReady.push(next);
      }
    }
    ready = nextReady;
  }

  if (visited !== wf.nodes.length) {
    throw new Error('Workflow graph contains a cycle.');
  }

  return stages;
}

/**
 * Return predecessor node IDs for a given node.
 */
export function getPredecessors(wf: Pick<WorkflowDefinition, 'edges'>, nodeId: string): string[] {
  return (wf.edges ?? []).filter((e) => e.target === nodeId).map((e) => e.source);
}

/**
 * Safe condition evaluator (zero eval / Function constructor).
 * Supports:
 *   non_empty
 *   contains:<substring>
 *   not_contains:<substring>
 *   min_len:<number>
 *   max_len:<number>
 */
export function evaluateCondition(expr: string | undefined, input: string): { passed: boolean; reason: string } {
  const clean = (expr ?? '').trim();
  const text = input ?? '';
  if (!clean || clean === 'non_empty') {
    const ok = text.trim().length > 0;
    return { passed: ok, reason: ok ? 'Input is non-empty.' : 'Input was empty.' };
  }

  const lower = clean.toLowerCase();
  if (lower.startsWith('contains:')) {
    const needle = clean.slice('contains:'.length).trim().toLowerCase();
    const ok = text.toLowerCase().includes(needle);
    return { passed: ok, reason: ok ? `Matched "${needle}".` : `Did not contain "${needle}".` };
  }
  if (lower.startsWith('not_contains:')) {
    const needle = clean.slice('not_contains:'.length).trim().toLowerCase();
    const ok = !text.toLowerCase().includes(needle);
    return { passed: ok, reason: ok ? `Confirmed absent: "${needle}".` : `Forbidden text found: "${needle}".` };
  }
  if (lower.startsWith('min_len:')) {
    const n = Number(clean.slice('min_len:'.length).trim());
    const ok = Number.isFinite(n) && text.trim().length >= n;
    return { passed: ok, reason: ok ? `Length ${text.trim().length} >= ${n}.` : `Length ${text.trim().length} < ${n}.` };
  }
  if (lower.startsWith('max_len:')) {
    const n = Number(clean.slice('max_len:'.length).trim());
    const ok = Number.isFinite(n) && text.trim().length <= n;
    return { passed: ok, reason: ok ? `Length ${text.trim().length} <= ${n}.` : `Length ${text.trim().length} > ${n}.` };
  }

  // Fallback substring check for plain phrases
  const ok = text.toLowerCase().includes(lower);
  return { passed: ok, reason: ok ? `Matched "${clean}".` : `Did not match "${clean}".` };
}

/**
 * Deterministic transform node matching OpenUltron transform_expr options.
 */
export function applyTransform(expr: string | undefined, inputs: string[]): string {
  const mode = (expr ?? 'concatenate').trim().toLowerCase();
  const nonEmpty = inputs.map((s) => s.trim()).filter(Boolean);
  const joined = nonEmpty.join('\n\n');

  switch (mode) {
    case 'bullet_list':
      return nonEmpty
        .flatMap((block) => block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))
        .map((line) => (line.startsWith('-') || line.startsWith('•') ? line : `• ${line}`))
        .join('\n');
    case 'uppercase':
      return joined.toUpperCase();
    case 'first_line':
      return joined.split(/\r?\n/)[0] ?? '';
    case 'json_wrap':
      return JSON.stringify({ parts: nonEmpty, count: nonEmpty.length }, null, 2);
    case 'concatenate':
    default:
      return joined;
  }
}

function unquoteTomlValue(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Lightweight parser for OpenUltron's [[workflow.nodes]] / [[workflow.edges]] TOML format
 * (mirrors src/ultron/workflow/loader.py).
 */
export function parseWorkflowToml(toml: string): { workflow?: WorkflowDefinition; error?: string } {
  const lines = toml.split(/\r?\n/);
  let name = 'Imported workflow';
  let description = 'Imported from OpenUltron TOML definition.';
  const nodes: WorkflowNode[] = [];
  const edges: WorkflowEdge[] = [];

  type Section = 'none' | 'workflow' | 'node' | 'edge';
  let section: Section = 'none';
  let currentNode: Partial<WorkflowNode> | null = null;
  let currentEdge: Partial<WorkflowEdge> | null = null;

  const flush = () => {
    if (section === 'node' && currentNode?.id) {
      nodes.push({
        id: currentNode.id,
        nodeType: currentNode.nodeType && VALID_NODE_TYPES.has(currentNode.nodeType)
          ? currentNode.nodeType
          : 'agent',
        label: currentNode.label || currentNode.id,
        agent: currentNode.agent || 'simple',
        prompt: currentNode.prompt || '',
        tools: currentNode.tools,
        toolName: currentNode.toolName,
        conditionExpr: currentNode.conditionExpr,
        transformExpr: currentNode.transformExpr,
        maxIterations: currentNode.maxIterations,
      });
    } else if (section === 'edge' && currentEdge?.source && currentEdge?.target) {
      edges.push({
        source: currentEdge.source,
        target: currentEdge.target,
        condition: currentEdge.condition || '',
      });
    }
    currentNode = null;
    currentEdge = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line === '[workflow]') {
      flush();
      section = 'workflow';
      continue;
    }
    if (line === '[[workflow.nodes]]') {
      flush();
      section = 'node';
      currentNode = {};
      continue;
    }
    if (line === '[[workflow.edges]]') {
      flush();
      section = 'edge';
      currentEdge = {};
      continue;
    }

    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const rawVal = line.slice(eqIdx + 1).trim();
    const val = unquoteTomlValue(rawVal);

    if (section === 'workflow') {
      if (key === 'name' && val) name = val;
      if (key === 'description' && val) description = val;
    } else if (section === 'node' && currentNode) {
      if (key === 'id') currentNode.id = val;
      else if (key === 'type') currentNode.nodeType = val as WorkflowNodeType;
      else if (key === 'label') currentNode.label = val;
      else if (key === 'agent') currentNode.agent = val;
      else if (key === 'prompt') currentNode.prompt = val;
      else if (key === 'tool_name') currentNode.toolName = val;
      else if (key === 'condition_expr' || key === 'condition') currentNode.conditionExpr = val;
      else if (key === 'transform_expr' || key === 'transform') currentNode.transformExpr = val;
      else if (key === 'max_iterations') currentNode.maxIterations = Math.max(1, Math.min(3, Number(val) || 1));
      else if (key === 'tools' && rawVal.startsWith('[') && rawVal.endsWith(']')) {
        currentNode.tools = rawVal
          .slice(1, -1)
          .split(',')
          .map((t) => unquoteTomlValue(t))
          .filter(Boolean);
      }
    } else if (section === 'edge' && currentEdge) {
      if (key === 'source') currentEdge.source = val;
      else if (key === 'target') currentEdge.target = val;
      else if (key === 'condition') currentEdge.condition = val;
    }
  }
  flush();

  const wf: WorkflowDefinition = {
    id: `wf_custom_${Date.now()}`,
    name,
    description,
    nodes,
    edges,
    builtIn: false,
  };

  const check = validateWorkflow(wf);
  if (!check.valid) return { error: check.error };
  return { workflow: wf };
}

export const DEFAULT_WORKFLOWS: WorkflowDefinition[] = [
  {
    id: 'wf_research_pipeline',
    name: 'Deep Research Pipeline',
    description: 'Parallel angle analysis + fact checklist merged into a clean cited brief.',
    builtIn: true,
    nodes: [
      {
        id: 'planner',
        nodeType: 'agent',
        label: 'Scope & Outline',
        agent: 'orchestrator',
        prompt: 'Break the topic into 3 focused research questions in concise bullets.',
      },
      {
        id: 'key_points',
        nodeType: 'agent',
        label: 'Key Findings',
        agent: 'simple',
        prompt: 'List the 4 most important practical insights and facts based on the outline.',
      },
      {
        id: 'risks_check',
        nodeType: 'agent',
        label: 'Risks & Gaps',
        agent: 'simple',
        prompt: 'Identify 3 caveats, common myths, or open questions to verify.',
      },
      {
        id: 'synthesizer',
        nodeType: 'agent',
        label: 'Synthesize Brief',
        agent: 'orchestrator',
        prompt: 'Combine the parallel findings and risks into a crisp executive summary (max 140 words).',
      },
      {
        id: 'gate',
        nodeType: 'condition',
        label: 'Quality Gate',
        conditionExpr: 'min_len:40',
      },
    ],
    edges: [
      { source: 'planner', target: 'key_points' },
      { source: 'planner', target: 'risks_check' },
      { source: 'key_points', target: 'synthesizer' },
      { source: 'risks_check', target: 'synthesizer' },
      { source: 'synthesizer', target: 'gate' },
    ],
  },
  {
    id: 'wf_morning_digest',
    name: 'Morning Digest Flow',
    description: 'Parallel read of local reminders + memory vault into an Ultron morning briefing.',
    builtIn: true,
    nodes: [
      {
        id: 'reminders_read',
        nodeType: 'tool',
        label: 'Read Reminders',
        toolName: 'reminders_read',
      },
      {
        id: 'memory_read',
        nodeType: 'tool',
        label: 'Read Memory Vault',
        toolName: 'memory_read',
      },
      {
        id: 'time_check',
        nodeType: 'tool',
        label: 'Clock Context',
        toolName: 'current_time',
      },
      {
        id: 'brief_writer',
        nodeType: 'agent',
        label: 'Ultron Briefing',
        agent: 'orchestrator',
        prompt: 'Write a crisp, high-energy morning briefing tailored to the user request and local context.',
      },
    ],
    edges: [
      { source: 'reminders_read', target: 'brief_writer' },
      { source: 'memory_read', target: 'brief_writer' },
      { source: 'time_check', target: 'brief_writer' },
    ],
  },
  {
    id: 'wf_code_review',
    name: 'Code Review Pipeline',
    description: 'Parallel bug audit and security review merged into an actionable checklist.',
    builtIn: true,
    nodes: [
      {
        id: 'bug_scan',
        nodeType: 'agent',
        label: 'Bug & Logic Audit',
        agent: 'native_react',
        prompt: 'Review the pasted code or idea for edge cases, bugs, and maintainability issues. Be concise.',
      },
      {
        id: 'security_scan',
        nodeType: 'agent',
        label: 'Security Check',
        agent: 'native_react',
        prompt: 'Check the pasted code or idea for security risks (injection, auth, secrets, validation). Be concise.',
      },
      {
        id: 'merge',
        nodeType: 'transform',
        label: 'Merge Reports',
        transformExpr: 'concatenate',
      },
      {
        id: 'verdict',
        nodeType: 'agent',
        label: 'Final Action Plan',
        agent: 'orchestrator',
        prompt: 'Turn both reviews into a prioritized top-3 fix checklist.',
      },
    ],
    edges: [
      { source: 'bug_scan', target: 'merge' },
      { source: 'security_scan', target: 'merge' },
      { source: 'merge', target: 'verdict' },
    ],
  },
  {
    id: 'wf_content_hinglish',
    name: 'Hinglish Voice Script',
    description: 'Draft an answer, polish it for natural spoken Hinglish, and verify length.',
    builtIn: true,
    nodes: [
      {
        id: 'draft',
        nodeType: 'agent',
        label: 'Core Draft',
        agent: 'simple',
        prompt: 'Write a clear, punchy answer to the user topic.',
      },
      {
        id: 'polish',
        nodeType: 'agent',
        label: 'Ultron Spoken Polish',
        agent: 'simple',
        prompt: 'Rewrite this draft into natural, confident spoken Hinglish suitable for Ultron voice (under 65 words).',
      },
      {
        id: 'check',
        nodeType: 'condition',
        label: 'Voice Length Gate',
        conditionExpr: 'max_len:600',
      },
    ],
    edges: [
      { source: 'draft', target: 'polish' },
      { source: 'polish', target: 'check' },
    ],
  },
];

export const GITHUB_CI_WORKFLOWS: Array<{ file: string; purpose: string }> = [
  { file: 'ci.yml', purpose: 'Python lint, type-check & test suite' },
  { file: 'frontend.yml', purpose: 'React + TypeScript build & unit tests' },
  { file: 'desktop.yml', purpose: 'Tauri cross-platform macOS/Windows/Linux bundles' },
  { file: 'security-sast.yml', purpose: 'Static analysis & security scanning' },
  { file: 'docker-validation.yml', purpose: 'Container build verification' },
  { file: 'installer-integration.yml', purpose: 'End-to-end installer smoke tests' },
  { file: 'bash-tests.yml', purpose: 'Shell script tests' },
  { file: 'docs.yml', purpose: 'MkDocs documentation deploy' },
  { file: 'pypi-publish.yml', purpose: 'Python package release' },
  { file: 'autotag.yml', purpose: 'Automated semantic version tagging' },
  { file: 'claude-issues.yml', purpose: 'Issue triage automation' },
  { file: 'claude-review.yml', purpose: 'Automated PR review' },
  { file: 'take-assign.yml', purpose: 'Contributor self-assignment bot' },
  { file: 'track-clones.yml', purpose: 'Repository clone metrics tracker' },
];
