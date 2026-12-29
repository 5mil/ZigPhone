import {
  AcDSkill,
  Agent,
  CrmContact,
  Interaction,
  IvrFlow,
  IvrNode,
} from '../types';

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

export function formatRelativeTime(timestamp: number, now: number): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ago`;
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function findBestAgentForSkill(
  skillId: string,
  agents: Agent[],
  excludeAgentId?: string
): Agent | null {
  const candidates = agents.filter(
    (a) =>
      a.id !== excludeAgentId &&
      a.state === 'available' &&
      !a.activeInteractionId &&
      (a.proficiencies[skillId] ?? 0) > 0
  );
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const profDiff = (b.proficiencies[skillId] ?? 0) - (a.proficiencies[skillId] ?? 0);
    if (profDiff !== 0) return profDiff;
    // Longest idle first
    return a.stateChangedAt - b.stateChangedAt;
  });

  return candidates[0];
}

export interface SkillLiveMetrics {
  waitingCount: number;
  activeCount: number;
  longestWaitSec: number;
  assignedAgents: number;
  availableAgents: number;
  slaPct: number;
  slaBreached: boolean;
}

export function computeSkillMetrics(
  skill: AcDSkill,
  agents: Agent[],
  interactions: Interaction[],
  now: number
): SkillLiveMetrics {
  const waiting = interactions.filter(
    (i) => i.skillId === skill.id && (i.status === 'queued' || i.status === 'ringing')
  );
  const active = interactions.filter(
    (i) => i.skillId === skill.id && (i.status === 'active' || i.status === 'hold' || i.status === 'acw')
  );
  const longestWaitSec = waiting.reduce((max, i) => {
    const wait = Math.max(0, Math.floor((now - i.queuedAt) / 1000));
    return wait > max ? wait : max;
  }, 0);

  const assignedAgents = agents.filter((a) => (a.proficiencies[skill.id] ?? 0) > 0).length;
  const availableAgents = agents.filter(
    (a) => (a.proficiencies[skill.id] ?? 0) > 0 && a.state === 'available'
  ).length;

  const totalHandled = skill.handledToday + skill.abandonedToday;
  const slaPct = totalHandled === 0 ? 100 : Math.round((skill.metSlaToday / totalHandled) * 100);
  const slaBreached = longestWaitSec > skill.slaTargetSeconds;

  return {
    waitingCount: waiting.length,
    activeCount: active.length,
    longestWaitSec,
    assignedAgents,
    availableAgents,
    slaPct,
    slaBreached,
  };
}

export interface WallboardKpis {
  contactsInQueue: number;
  activeContacts: number;
  serviceLevelPct: number;
  availableAgents: number;
  totalAgents: number;
  avgHandleSeconds: number;
  abandonedToday: number;
}

export function computeWallboardKpis(
  skills: AcDSkill[],
  agents: Agent[],
  interactions: Interaction[]
): WallboardKpis {
  const contactsInQueue = interactions.filter(
    (i) => i.status === 'queued' || i.status === 'ringing'
  ).length;
  const activeContacts = interactions.filter(
    (i) => i.status === 'active' || i.status === 'hold' || i.status === 'acw'
  ).length;

  const totalMet = skills.reduce((s, sk) => s + sk.metSlaToday, 0);
  const totalVol = skills.reduce((s, sk) => s + sk.handledToday + sk.abandonedToday, 0);
  const serviceLevelPct = totalVol === 0 ? 100 : Math.round((totalMet / totalVol) * 100);
  const abandonedToday = skills.reduce((s, sk) => s + sk.abandonedToday, 0);

  const availableAgents = agents.filter((a) => a.state === 'available').length;
  const activeHandlers = agents.filter((a) => a.avgHandleSeconds > 0);
  const avgHandleSeconds =
    activeHandlers.length === 0
      ? 0
      : Math.round(
          activeHandlers.reduce((sum, a) => sum + a.avgHandleSeconds, 0) / activeHandlers.length
        );

  return {
    contactsInQueue,
    activeContacts,
    serviceLevelPct,
    availableAgents,
    totalAgents: agents.length,
    avgHandleSeconds,
    abandonedToday,
  };
}

export interface IvrTraceResult {
  visitedNodeIds: string[];
  visitedEdgeIds: string[];
  steps: { nodeId: string; title: string; detail: string }[];
  finalSkillId: string | null;
  terminalNodeId: string | null;
}

export function evaluateIvrFlow(
  flow: IvrFlow,
  input: {
    contact: CrmContact | null;
    afterHours: boolean;
    dtmfDigit: string;
  }
): IvrTraceResult {
  const nodeMap = new Map<string, IvrNode>(flow.nodes.map((n) => [n.id, n]));
  const startNode = flow.nodes.find((n) => n.type === 'start') ?? flow.nodes[0];

  const result: IvrTraceResult = {
    visitedNodeIds: [],
    visitedEdgeIds: [],
    steps: [],
    finalSkillId: null,
    terminalNodeId: null,
  };

  if (!startNode) return result;

  let current: IvrNode | undefined = startNode;
  const guard = new Set<string>();

  while (current && !guard.has(current.id)) {
    guard.add(current.id);
    result.visitedNodeIds.push(current.id);
    result.terminalNodeId = current.id;

    if (current.type === 'queue') {
      result.finalSkillId = current.config.skillId ?? null;
      result.steps.push({
        nodeId: current.id,
        title: current.title,
        detail: `Dispatch to ACD skill ${current.config.skillId ?? 'unassigned'}.`,
      });
      break;
    }

    if (current.type === 'voicemail') {
      result.finalSkillId = current.config.skillId ?? null;
      result.steps.push({
        nodeId: current.id,
        title: current.title,
        detail: `Route caller to mailbox "${current.config.mailbox ?? 'default'}".`,
      });
      break;
    }

    let chosenEdge = current.edges.find((e) => e.label === 'default') ?? current.edges[0];
    let stepDetail = current.config.prompt || 'Proceed to next node.';

    if (current.type === 'schedule') {
      const targetLabel = input.afterHours ? 'closed' : 'open';
      chosenEdge = current.edges.find((e) => e.label === targetLabel) ?? chosenEdge;
      stepDetail = input.afterHours
        ? `Outside ${current.config.hoursLabel ?? 'schedule'} → closed branch.`
        : `Within ${current.config.hoursLabel ?? 'schedule'} → open branch.`;
    } else if (current.type === 'crm_lookup') {
      stepDetail = input.contact
        ? `Matched ${input.contact.name} (${input.contact.accountNumber}, ${input.contact.tier}).`
        : 'No CRM record found for caller ANI.';
    } else if (current.type === 'condition') {
      const field = current.config.conditionField ?? 'tier';
      const val = current.config.conditionValue ?? 'Enterprise';
      let matched = false;
      if (field === 'tier') matched = input.contact?.tier === val;
      if (field === 'region') matched = input.contact?.region === val;
      if (field === 'afterHours') matched = String(input.afterHours) === val;
      chosenEdge = matched
        ? current.edges.find((e) => e.label === 'vip' || e.label === 'true') ?? current.edges[0]
        : current.edges.find((e) => e.label === 'default' || e.label === 'false') ?? current.edges[1];
      stepDetail = matched
        ? `Condition ${field} == ${val} matched → priority path.`
        : `Condition ${field} != ${val} → default path.`;
    } else if (current.type === 'menu') {
      const dtmfLabel = `dtmf:${input.dtmfDigit}`;
      chosenEdge = current.edges.find((e) => e.label === dtmfLabel) ?? current.edges[0];
      stepDetail = `DTMF input "${input.dtmfDigit}" → selected branch "${chosenEdge?.label ?? 'none'}".`;
    } else if (current.type === 'start') {
      stepDetail = `Call entered on ${current.config.number ?? 'SIP trunk'}.`;
    }

    result.steps.push({
      nodeId: current.id,
      title: current.title,
      detail: stepDetail,
    });

    if (!chosenEdge) break;
    result.visitedEdgeIds.push(chosenEdge.id);
    current = nodeMap.get(chosenEdge.targetNodeId);
  }

  return result;
}
