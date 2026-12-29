import {
  AcDSkill,
  AccountTier,
  AgentState,
  AppState,
  CrmContact,
  CustomerTicket,
  Interaction,
  IvrFlow,
  MediaChannel,
  MonitorMode,
  ZigBundleConfig,
} from '../types';
import { createSeedState } from '../data/seed';
import { evaluateIvrFlow, findBestAgentForSkill } from './routing';

export const SIMULATED_SUBJECTS: Record<MediaChannel, string[]> = {
  voice: [
    'Packet loss on redundant uplink',
    'SIP registration timeout inquiry',
    'Static IP route update request',
    'Optical RX power degradation alert',
  ],
  chat: [
    'Invoice breakdown clarification',
    'Add secondary billing contact',
    'Confirm maintenance window start',
  ],
  email: [
    'Annual SLA compliance summary request',
    'Circuit upgrade quote follow-up',
  ],
  sms: [
    'Tech arrival confirmation for site A',
    'Emergency outage ETA check',
  ],
  voicemail: ['After-hours NOC callback request'],
};

const VALID_AGENT_STATES = new Set<AgentState>([
  'available',
  'busy',
  'acw',
  'lunch',
  'training',
  'offline',
]);

const VALID_MONITOR_MODES = new Set<MonitorMode>(['none', 'listen', 'whisper', 'barge']);
const VALID_CHANNELS = new Set<MediaChannel>(['voice', 'chat', 'email', 'sms', 'voicemail']);
const VALID_TIERS = new Set<AccountTier>(['Enterprise', 'Pro', 'Standard']);
const VALID_PRIORITIES = new Set<CustomerTicket['priority']>(['high', 'medium', 'low']);

export const AGENT_STATE_LABELS: Record<AgentState, string> = {
  available: 'Available',
  busy: 'On Interaction',
  acw: 'Wrap-Up (ACW)',
  lunch: 'Lunch',
  training: 'Training',
  offline: 'Offline',
};

export type AppAction =
  | { type: 'agent:set_state'; agentId: string; state: AgentState }
  | { type: 'interaction:simulate'; manual?: boolean; contactId?: string; skillId?: string; ivrPath?: string[]; id?: string }
  | { type: 'interaction:accept'; agentId: string; interactionId: string }
  | { type: 'interaction:toggle_hold'; interactionId: string }
  | { type: 'interaction:toggle_mute'; interactionId: string }
  | { type: 'interaction:dtmf'; interactionId: string; digit: string }
  | { type: 'interaction:message'; interactionId: string; author: string; text: string; messageId?: string }
  | { type: 'interaction:transfer'; agentId: string; interactionId: string; targetType: 'skill' | 'agent'; targetId: string }
  | { type: 'interaction:end'; agentId: string; interactionId: string }
  | { type: 'interaction:dispose'; agentId: string; interactionId: string; dispositionId: string; notes: string }
  | { type: 'interaction:outbound'; agentId: string; contactId: string; channel: 'voice' | 'chat'; id?: string }
  | { type: 'supervisor:monitor'; interactionId: string; mode: MonitorMode; actor?: string }
  | { type: 'supervisor:whisper'; interactionId: string; text: string; actor?: string; messageId?: string }
  | { type: 'supervisor:takeover'; supervisorId: string; interactionId: string; actor?: string }
  | { type: 'supervisor:force_state'; agentId: string; state: AgentState; actor?: string }
  | { type: 'skill:save'; skill: AcDSkill }
  | { type: 'skill:delete'; skillId: string }
  | { type: 'skill:toggle'; skillId: string }
  | { type: 'agent:cycle_proficiency'; agentId: string; skillId: string }
  | { type: 'contact:create'; contact: Omit<CrmContact, 'id' | 'tickets' | 'lastContactedAt'>; id?: string }
  | { type: 'contact:notes'; contactId: string; notes: string }
  | { type: 'contact:tier'; contactId: string; tier: AccountTier }
  | { type: 'ticket:add'; contactId: string; title: string; priority: CustomerTicket['priority']; id?: string }
  | { type: 'ticket:toggle'; contactId: string; ticketId: string }
  | { type: 'ivr:select'; flowId: string }
  | { type: 'ivr:save'; flow: IvrFlow }
  | { type: 'zig:config'; patch: Partial<ZigBundleConfig> }
  | { type: 'simulator:toggle'; running?: boolean }
  | { type: 'state:replace'; state: AppState }
  | { type: 'state:reset' };

function clampText(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.slice(0, maxLen) : '';
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/**
 * Pure, idempotent, input-validated state reducer shared by both the Express/WebSocket
 * server (authoritative source of truth) and browser optimistic/offline fallback.
 */
export function applyAppAction(prev: AppState, action: AppAction, now = Date.now()): AppState {
  switch (action.type) {
    case 'agent:set_state': {
      if (!VALID_AGENT_STATES.has(action.state)) return prev;
      return {
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === action.agentId ? { ...a, state: action.state, stateChangedAt: now } : a
        ),
      };
    }

    case 'interaction:simulate': {
      if (prev.contacts.length === 0 || prev.skills.length === 0) return prev;
      if (action.id && prev.interactions.some((i) => i.id === action.id)) return prev;

      const queuedCount = prev.interactions.filter((i) => i.status === 'queued').length;
      if (!action.manual && !action.skillId && queuedCount >= 8) return prev;

      const contact =
        prev.contacts.find((c) => c.id === action.contactId) ??
        prev.contacts[Math.floor(Math.random() * prev.contacts.length)];

      const activeFlow =
        prev.ivrFlows.find((f) => f.id === prev.activeIvrFlowId) ?? prev.ivrFlows[0];
      const trace =
        !action.skillId && activeFlow
          ? evaluateIvrFlow(activeFlow, {
              contact,
              afterHours: false,
              dtmfDigit: String(1 + Math.floor(Math.random() * 3)),
            })
          : null;

      const activeSkills = prev.skills.filter((s) => s.active);
      const skill =
        prev.skills.find((s) => s.id === (action.skillId ?? trace?.finalSkillId) && s.active) ??
        prev.skills.find((s) => s.id === action.skillId) ??
        activeSkills[Math.floor(Math.random() * activeSkills.length)] ??
        prev.skills[0];

      const subjects = SIMULATED_SUBJECTS[skill.channel];
      const subject = action.skillId
        ? `IVR-routed contact (${skill.code})`
        : subjects[Math.floor(Math.random() * subjects.length)];

      const id = action.id ?? `int-${Math.floor(2000 + Math.random() * 7999)}`;
      if (prev.interactions.some((i) => i.id === id)) return prev;

      const ivrPath = action.ivrPath ?? trace?.visitedNodeIds ?? [];
      const interaction: Interaction = {
        id,
        contactId: contact.id,
        skillId: skill.id,
        channel: skill.channel,
        direction: 'inbound',
        subject,
        status: 'queued',
        assignedAgentId: null,
        monitorMode: 'none',
        muted: false,
        dtmfLog: '',
        queuedAt: now,
        answeredAt: null,
        endedAt: null,
        acwDeadlineAt: null,
        dispositionId: null,
        wrapUpNotes: '',
        ivrPath,
        messages: [
          {
            id: `m-${now}-${id}`,
            sender: 'system',
            author: action.skillId ? 'IVR Studio Trace' : 'IVR Router',
            text: `Matched ${contact.name} (${contact.tier}). Routed to ${skill.name}.`,
            timestamp: now,
          },
          {
            id: `m-${now}-${id}-2`,
            sender: 'customer',
            author: contact.name,
            text: `Hi team, reaching out regarding: ${subject.toLowerCase()}.`,
            timestamp: now + 10,
          },
        ],
      };

      const bestOther =
        !action.manual && !action.skillId && Math.random() > 0.45
          ? findBestAgentForSkill(skill.id, prev.agents, prev.currentAgentId)
          : null;

      let nextAgents = prev.agents;
      if (bestOther) {
        interaction.status = 'active';
        interaction.assignedAgentId = bestOther.id;
        interaction.answeredAt = now;
        nextAgents = prev.agents.map((a) =>
          a.id === bestOther.id
            ? { ...a, state: 'busy', stateChangedAt: now, activeInteractionId: id }
            : a
        );
      }

      return {
        ...prev,
        agents: nextAgents,
        interactions: [interaction, ...prev.interactions].slice(0, 60),
      };
    }

    case 'interaction:accept': {
      const target = prev.interactions.find((i) => i.id === action.interactionId);
      if (!target || target.status === 'closed') return prev;
      const skill = prev.skills.find((s) => s.id === target.skillId);
      const waitSec = Math.floor((now - target.queuedAt) / 1000);
      const metSla = skill ? waitSec <= skill.slaTargetSeconds : true;

      return {
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === action.agentId
            ? {
                ...a,
                state: 'busy',
                stateChangedAt: now,
                activeInteractionId: action.interactionId,
              }
            : a
        ),
        interactions: prev.interactions.map((i) =>
          i.id === action.interactionId
            ? {
                ...i,
                status: 'active',
                assignedAgentId: action.agentId,
                answeredAt: i.answeredAt ?? now,
              }
            : i
        ),
        skills: prev.skills.map((s) =>
          s.id === target.skillId && target.status === 'queued'
            ? { ...s, metSlaToday: s.metSlaToday + (metSla ? 1 : 0) }
            : s
        ),
      };
    }

    case 'interaction:toggle_hold': {
      return {
        ...prev,
        interactions: prev.interactions.map((i) =>
          i.id === action.interactionId && (i.status === 'active' || i.status === 'hold')
            ? { ...i, status: i.status === 'hold' ? 'active' : 'hold' }
            : i
        ),
      };
    }

    case 'interaction:toggle_mute': {
      return {
        ...prev,
        interactions: prev.interactions.map((i) =>
          i.id === action.interactionId ? { ...i, muted: !i.muted } : i
        ),
      };
    }

    case 'interaction:dtmf': {
      if (!/^[0-9*#]$/.test(action.digit)) return prev;
      return {
        ...prev,
        interactions: prev.interactions.map((i) =>
          i.id === action.interactionId
            ? {
                ...i,
                dtmfLog: i.dtmfLog
                  ? `${i.dtmfLog},${action.digit}`.slice(-48)
                  : action.digit,
              }
            : i
        ),
      };
    }

    case 'interaction:message': {
      const text = clampText(action.text, 2000).trim();
      if (!text) return prev;
      const msgId = action.messageId ?? `m-${now}-${Math.random().toString(36).slice(2, 6)}`;
      return {
        ...prev,
        interactions: prev.interactions.map((i) => {
          if (i.id !== action.interactionId) return i;
          if (i.messages.some((m) => m.id === msgId)) return i;
          return {
            ...i,
            messages: [
              ...i.messages,
              {
                id: msgId,
                sender: 'agent',
                author: clampText(action.author, 80) || 'Agent',
                text,
                timestamp: now,
              },
            ],
          };
        }),
      };
    }

    case 'interaction:transfer': {
      const targetSkill =
        action.targetType === 'skill'
          ? prev.skills.find((s) => s.id === action.targetId)
          : undefined;
      const targetAgent =
        action.targetType === 'agent'
          ? prev.agents.find((a) => a.id === action.targetId)
          : undefined;
      if (!targetSkill && !targetAgent) return prev;

      return {
        ...prev,
        agents: prev.agents.map((a) => {
          if (a.id === action.agentId) {
            return { ...a, state: 'available', stateChangedAt: now, activeInteractionId: null };
          }
          if (targetAgent && a.id === targetAgent.id) {
            return {
              ...a,
              state: 'busy',
              stateChangedAt: now,
              activeInteractionId: action.interactionId,
            };
          }
          return a;
        }),
        interactions: prev.interactions.map((i) =>
          i.id === action.interactionId
            ? {
                ...i,
                status: targetAgent ? 'active' : 'queued',
                skillId: targetSkill ? targetSkill.id : i.skillId,
                assignedAgentId: targetAgent ? targetAgent.id : null,
                messages: [
                  ...i.messages,
                  {
                    id: `m-${now}-tr`,
                    sender: 'system',
                    author: 'Router',
                    text: `Transferred to ${targetSkill?.name ?? targetAgent?.name ?? action.targetId}.`,
                    timestamp: now,
                  },
                ],
              }
            : i
        ),
      };
    }

    case 'interaction:end': {
      const inter = prev.interactions.find((i) => i.id === action.interactionId);
      if (!inter) return prev;
      const skill = prev.skills.find((s) => s.id === inter.skillId);
      const maxAcwMs = (skill?.maxSecondsACW ?? 45) * 1000;
      return {
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === action.agentId ? { ...a, state: 'acw', stateChangedAt: now } : a
        ),
        interactions: prev.interactions.map((i) =>
          i.id === action.interactionId
            ? {
                ...i,
                status: 'acw',
                endedAt: now,
                acwDeadlineAt: now + maxAcwMs,
                monitorMode: 'none',
              }
            : i
        ),
      };
    }

    case 'interaction:dispose': {
      const inter = prev.interactions.find((i) => i.id === action.interactionId);
      if (!inter) return prev;
      const dispo = prev.dispositions.find((d) => d.id === action.dispositionId);
      if (!dispo) return prev;
      const notes = clampText(action.notes, 2000).trim();
      if (dispo.requiresNotes && !notes) return prev;

      const handleSec = inter.answeredAt
        ? Math.max(10, Math.floor(((inter.endedAt ?? now) - inter.answeredAt) / 1000))
        : 180;

      return {
        ...prev,
        agents: prev.agents.map((a) => {
          if (a.id !== action.agentId) return a;
          const totalHandled = a.handledToday + 1;
          const newAht = Math.round(
            (a.avgHandleSeconds * a.handledToday + handleSec) / totalHandled
          );
          return {
            ...a,
            state: 'available',
            stateChangedAt: now,
            activeInteractionId: null,
            handledToday: totalHandled,
            avgHandleSeconds: newAht,
          };
        }),
        skills: prev.skills.map((s) =>
          s.id === inter.skillId && inter.status !== 'closed'
            ? { ...s, handledToday: s.handledToday + 1 }
            : s
        ),
        interactions: prev.interactions.map((i) =>
          i.id === action.interactionId
            ? {
                ...i,
                status: 'closed',
                dispositionId: dispo.id,
                wrapUpNotes: notes,
                acwDeadlineAt: null,
              }
            : i
        ),
      };
    }

    case 'interaction:outbound': {
      const contact = prev.contacts.find((c) => c.id === action.contactId);
      const skill = prev.skills.find((s) => s.channel === action.channel) ?? prev.skills[0];
      if (!contact || !skill) return prev;
      const id = action.id ?? `int-${Math.floor(3000 + Math.random() * 6999)}`;
      if (prev.interactions.some((i) => i.id === id)) return prev;

      const interaction: Interaction = {
        id,
        contactId: contact.id,
        skillId: skill.id,
        channel: action.channel,
        direction: 'outbound',
        subject: `Outbound ${action.channel} to ${contact.company}`,
        status: 'active',
        assignedAgentId: action.agentId,
        monitorMode: 'none',
        muted: false,
        dtmfLog: '',
        queuedAt: now,
        answeredAt: now,
        endedAt: null,
        acwDeadlineAt: null,
        dispositionId: null,
        wrapUpNotes: '',
        ivrPath: [],
        messages: [
          {
            id: `m-${now}-out`,
            sender: 'system',
            author: 'Dialer',
            text: `Outbound ${action.channel} initiated to ${contact.name} (${contact.phone}).`,
            timestamp: now,
          },
        ],
      };

      return {
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === action.agentId
            ? { ...a, state: 'busy', stateChangedAt: now, activeInteractionId: id }
            : a
        ),
        interactions: [interaction, ...prev.interactions].slice(0, 60),
      };
    }

    case 'supervisor:monitor': {
      if (!VALID_MONITOR_MODES.has(action.mode)) return prev;
      const inter = prev.interactions.find((i) => i.id === action.interactionId);
      if (!inter) return prev;
      const targetAgent = prev.agents.find((a) => a.id === inter.assignedAgentId);
      const actor = clampText(action.actor, 80) || 'Marcus Vance';
      return {
        ...prev,
        interactions: prev.interactions.map((i) =>
          i.id === action.interactionId ? { ...i, monitorMode: action.mode } : i
        ),
        supervisorLog: [
          {
            id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: now,
            actor,
            action: action.mode === 'none' ? 'Monitor Stopped' : `Monitor: ${action.mode}`,
            target: `${targetAgent?.name ?? 'Agent'} (${action.interactionId})`,
            detail:
              action.mode === 'none'
                ? 'Supervisor detached from live interaction.'
                : `Switched monitoring channel to ${action.mode}.`,
          },
          ...prev.supervisorLog,
        ].slice(0, 40),
      };
    }

    case 'supervisor:whisper': {
      const text = clampText(action.text, 1000).trim();
      if (!text) return prev;
      const msgId = action.messageId ?? `m-${now}-w`;
      const actor = clampText(action.actor, 80) || 'Marcus Vance';
      return {
        ...prev,
        interactions: prev.interactions.map((i) => {
          if (i.id !== action.interactionId) return i;
          if (i.messages.some((m) => m.id === msgId)) return i;
          return {
            ...i,
            messages: [
              ...i.messages,
              { id: msgId, sender: 'supervisor', author: actor, text, timestamp: now },
            ],
          };
        }),
      };
    }

    case 'supervisor:takeover': {
      const inter = prev.interactions.find((i) => i.id === action.interactionId);
      if (!inter) return prev;
      const actor = clampText(action.actor, 80) || 'Marcus Vance';
      return {
        ...prev,
        agents: prev.agents.map((a) => {
          if (a.id === inter.assignedAgentId) {
            return { ...a, state: 'available', stateChangedAt: now, activeInteractionId: null };
          }
          if (a.id === action.supervisorId) {
            return {
              ...a,
              state: 'busy',
              stateChangedAt: now,
              activeInteractionId: action.interactionId,
            };
          }
          return a;
        }),
        interactions: prev.interactions.map((i) =>
          i.id === action.interactionId
            ? { ...i, assignedAgentId: action.supervisorId, monitorMode: 'none' }
            : i
        ),
        supervisorLog: [
          {
            id: `log-${now}-to`,
            timestamp: now,
            actor,
            action: 'Interaction Takeover',
            target: action.interactionId,
            detail: 'Reassigned active interaction to supervisor desktop.',
          },
          ...prev.supervisorLog,
        ].slice(0, 40),
      };
    }

    case 'supervisor:force_state': {
      if (!VALID_AGENT_STATES.has(action.state)) return prev;
      const agent = prev.agents.find((a) => a.id === action.agentId);
      if (!agent) return prev;
      const actor = clampText(action.actor, 80) || 'Marcus Vance';
      return {
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === action.agentId ? { ...a, state: action.state, stateChangedAt: now } : a
        ),
        supervisorLog: [
          {
            id: `log-${now}-fs`,
            timestamp: now,
            actor,
            action: 'State Forced',
            target: agent.name,
            detail: `Changed to ${AGENT_STATE_LABELS[action.state]}.`,
          },
          ...prev.supervisorLog,
        ].slice(0, 40),
      };
    }

    case 'skill:save': {
      const s = action.skill;
      if (!s || !VALID_CHANNELS.has(s.channel)) return prev;
      const name = clampText(s.name, 80).trim();
      const code = clampText(s.code, 32).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      if (!name || !code) return prev;

      const sanitized: AcDSkill = {
        id: clampText(s.id, 64) || `sk-${s.channel}-${now.toString(36)}`,
        name,
        code,
        channel: s.channel,
        basePriority: clampNum(s.basePriority, 1, 10, 5),
        slaTargetSeconds: clampNum(s.slaTargetSeconds, 5, 3600, 30),
        ringTimeoutSeconds: clampNum(s.ringTimeoutSeconds, 5, 300, 20),
        maxSecondsACW: clampNum(s.maxSecondsACW, 0, 600, 45),
        active: Boolean(s.active),
        handledToday: clampNum(s.handledToday, 0, 1_000_000, 0),
        abandonedToday: clampNum(s.abandonedToday, 0, 1_000_000, 0),
        metSlaToday: clampNum(s.metSlaToday, 0, 1_000_000, 0),
      };
      const exists = prev.skills.some((x) => x.id === sanitized.id);
      return {
        ...prev,
        skills: exists
          ? prev.skills.map((x) => (x.id === sanitized.id ? sanitized : x))
          : [...prev.skills, sanitized],
      };
    }

    case 'skill:delete':
      return { ...prev, skills: prev.skills.filter((s) => s.id !== action.skillId) };

    case 'skill:toggle':
      return {
        ...prev,
        skills: prev.skills.map((s) =>
          s.id === action.skillId ? { ...s, active: !s.active } : s
        ),
      };

    case 'agent:cycle_proficiency':
      return {
        ...prev,
        agents: prev.agents.map((a) => {
          if (a.id !== action.agentId) return a;
          const nextProfs = { ...a.proficiencies };
          const cur = nextProfs[action.skillId];
          if (!cur) nextProfs[action.skillId] = 1;
          else if (cur === 1) nextProfs[action.skillId] = 2;
          else if (cur === 2) nextProfs[action.skillId] = 3;
          else delete nextProfs[action.skillId];
          return { ...a, proficiencies: nextProfs };
        }),
      };

    case 'contact:create': {
      const c = action.contact;
      const name = clampText(c.name, 100).trim();
      const company = clampText(c.company, 120).trim();
      if (!name || !company) return prev;
      const id = action.id ?? `cnt-${now.toString(36)}`;
      if (prev.contacts.some((x) => x.id === id)) return prev;
      const contact: CrmContact = {
        id,
        name,
        company,
        phone: clampText(c.phone, 40),
        email: clampText(c.email, 120),
        accountNumber:
          clampText(c.accountNumber, 32).trim() ||
          `AC-${Math.floor(100000 + Math.random() * 900000)}`,
        tier: VALID_TIERS.has(c.tier) ? c.tier : 'Pro',
        region: clampText(c.region, 40) || 'US-West',
        notes: clampText(c.notes, 2000),
        tickets: [],
        lastContactedAt: now,
      };
      return { ...prev, contacts: [contact, ...prev.contacts] };
    }

    case 'contact:notes':
      return {
        ...prev,
        contacts: prev.contacts.map((c) =>
          c.id === action.contactId ? { ...c, notes: clampText(action.notes, 4000) } : c
        ),
      };

    case 'contact:tier':
      if (!VALID_TIERS.has(action.tier)) return prev;
      return {
        ...prev,
        contacts: prev.contacts.map((c) =>
          c.id === action.contactId ? { ...c, tier: action.tier } : c
        ),
      };

    case 'ticket:add': {
      const title = clampText(action.title, 200).trim();
      if (!title || !VALID_PRIORITIES.has(action.priority)) return prev;
      const id = action.id ?? `TK-${Math.floor(9100 + Math.random() * 899)}`;
      return {
        ...prev,
        contacts: prev.contacts.map((c) => {
          if (c.id !== action.contactId) return c;
          if (c.tickets.some((t) => t.id === id)) return c;
          return {
            ...c,
            tickets: [
              { id, title, status: 'open', priority: action.priority, createdAt: now },
              ...c.tickets,
            ],
          };
        }),
      };
    }

    case 'ticket:toggle':
      return {
        ...prev,
        contacts: prev.contacts.map((c) =>
          c.id === action.contactId
            ? {
                ...c,
                tickets: c.tickets.map((t) =>
                  t.id === action.ticketId
                    ? { ...t, status: t.status === 'resolved' ? 'open' : 'resolved' }
                    : t
                ),
              }
            : c
        ),
      };

    case 'ivr:select':
      return prev.ivrFlows.some((f) => f.id === action.flowId)
        ? { ...prev, activeIvrFlowId: action.flowId }
        : prev;

    case 'ivr:save': {
      const flow = action.flow;
      if (!flow || !flow.id || !Array.isArray(flow.nodes)) return prev;
      const exists = prev.ivrFlows.some((f) => f.id === flow.id);
      return {
        ...prev,
        ivrFlows: exists
          ? prev.ivrFlows.map((f) => (f.id === flow.id ? flow : f))
          : [...prev.ivrFlows, flow],
        activeIvrFlowId: exists ? prev.activeIvrFlowId : flow.id,
      };
    }

    case 'zig:config': {
      const p = action.patch;
      return {
        ...prev,
        zigConfig: {
          ...prev.zigConfig,
          projectName: p.projectName !== undefined ? clampText(p.projectName, 48) : prev.zigConfig.projectName,
          zigVersion: p.zigVersion !== undefined ? clampText(p.zigVersion, 24) : prev.zigConfig.zigVersion,
          gatewayUrl: p.gatewayUrl !== undefined ? clampText(p.gatewayUrl, 200) : prev.zigConfig.gatewayUrl,
          androidPackageId:
            p.androidPackageId !== undefined
              ? clampText(p.androidPackageId, 120)
              : prev.zigConfig.androidPackageId,
          sampleRate: p.sampleRate === 16000 || p.sampleRate === 48000 ? p.sampleRate : prev.zigConfig.sampleRate,
          wasmBackend:
            p.wasmBackend === 'mach_webgpu' || p.wasmBackend === 'raylib_emscripten'
              ? p.wasmBackend
              : prev.zigConfig.wasmBackend,
          enableVoice: p.enableVoice !== undefined ? Boolean(p.enableVoice) : prev.zigConfig.enableVoice,
          enableChat: p.enableChat !== undefined ? Boolean(p.enableChat) : prev.zigConfig.enableChat,
          enableEmail: p.enableEmail !== undefined ? Boolean(p.enableEmail) : prev.zigConfig.enableEmail,
          enableSms: p.enableSms !== undefined ? Boolean(p.enableSms) : prev.zigConfig.enableSms,
        },
      };
    }

    case 'simulator:toggle':
      return {
        ...prev,
        simulatorRunning:
          typeof action.running === 'boolean' ? action.running : !prev.simulatorRunning,
      };

    case 'state:replace': {
      const next = action.state;
      if (!next || !Array.isArray(next.agents) || !Array.isArray(next.skills) || !Array.isArray(next.ivrFlows)) {
        return prev;
      }
      return next;
    }

    case 'state:reset':
      return createSeedState();

    default:
      return prev;
  }
}
