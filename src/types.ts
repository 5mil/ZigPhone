export type NavSection = 'desktop' | 'queues' | 'supervisor' | 'ivr' | 'crm' | 'zig';

export type MediaChannel = 'voice' | 'chat' | 'email' | 'sms' | 'voicemail';

export type AgentState = 'available' | 'busy' | 'acw' | 'lunch' | 'training' | 'offline';

export type AgentRole = 'agent' | 'supervisor';

export type InteractionStatus = 'ivr' | 'queued' | 'ringing' | 'active' | 'hold' | 'acw' | 'closed';

export type MonitorMode = 'none' | 'listen' | 'whisper' | 'barge';

export type AccountTier = 'Enterprise' | 'Pro' | 'Standard';

export interface Agent {
  id: string;
  name: string;
  extension: string;
  role: AgentRole;
  team: string;
  state: AgentState;
  stateChangedAt: number;
  /** skillId -> proficiency 1 (trainee), 2 (standard), 3 (specialist) */
  proficiencies: Record<string, 1 | 2 | 3>;
  activeInteractionId: string | null;
  maxConcurrentDigital: number;
  handledToday: number;
  avgHandleSeconds: number;
}

export interface AcDSkill {
  id: string;
  name: string;
  code: string;
  channel: MediaChannel;
  basePriority: number; // 1 (lowest) - 10 (highest)
  slaTargetSeconds: number;
  ringTimeoutSeconds: number;
  maxSecondsACW: number;
  active: boolean;
  handledToday: number;
  abandonedToday: number;
  metSlaToday: number;
}

export interface InteractionMessage {
  id: string;
  sender: 'customer' | 'agent' | 'system' | 'supervisor';
  author: string;
  text: string;
  timestamp: number;
}

export interface Interaction {
  id: string;
  contactId: string;
  skillId: string;
  channel: MediaChannel;
  direction: 'inbound' | 'outbound';
  subject: string;
  status: InteractionStatus;
  assignedAgentId: string | null;
  monitorMode: MonitorMode;
  muted: boolean;
  dtmfLog: string;
  queuedAt: number;
  answeredAt: number | null;
  endedAt: number | null;
  acwDeadlineAt: number | null;
  messages: InteractionMessage[];
  dispositionId: string | null;
  wrapUpNotes: string;
  ivrPath: string[];
}

export interface CustomerTicket {
  id: string;
  title: string;
  status: 'open' | 'pending' | 'resolved';
  priority: 'high' | 'medium' | 'low';
  createdAt: number;
}

export interface CrmContact {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  accountNumber: string;
  tier: AccountTier;
  region: string;
  notes: string;
  tickets: CustomerTicket[];
  lastContactedAt: number;
}

export interface DispositionCode {
  id: string;
  label: string;
  category: 'Resolved' | 'Escalated' | 'Callback' | 'Billing' | 'Spam';
  requiresNotes: boolean;
}

export type IvrNodeType =
  | 'start'
  | 'schedule'
  | 'greeting'
  | 'menu'
  | 'crm_lookup'
  | 'condition'
  | 'queue'
  | 'voicemail';

export interface IvrEdge {
  id: string;
  label: string; // e.g., "default", "open", "closed", "dtmf:1", "vip"
  targetNodeId: string;
}

export interface IvrNode {
  id: string;
  type: IvrNodeType;
  title: string;
  x: number;
  y: number;
  config: {
    prompt?: string;
    timeoutSeconds?: number;
    hoursLabel?: string;
    skillId?: string;
    conditionField?: 'tier' | 'region' | 'afterHours';
    conditionValue?: string;
    mailbox?: string;
    number?: string;
  };
  edges: IvrEdge[];
}

export interface IvrFlow {
  id: string;
  name: string;
  entryNumber: string;
  active: boolean;
  updatedAt: number;
  nodes: IvrNode[];
}

export interface SupervisorEvent {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  target: string;
  detail: string;
}

export interface ZigBundleConfig {
  projectName: string;
  zigVersion: string;
  gatewayUrl: string;
  sampleRate: 16000 | 48000;
  wasmBackend: 'mach_webgpu' | 'raylib_emscripten';
  androidPackageId: string;
  enableVoice: boolean;
  enableChat: boolean;
  enableEmail: boolean;
  enableSms: boolean;
  accentHex: string;
}

export interface AppState {
  currentAgentId: string;
  agents: Agent[];
  skills: AcDSkill[];
  contacts: CrmContact[];
  interactions: Interaction[];
  dispositions: DispositionCode[];
  ivrFlows: IvrFlow[];
  activeIvrFlowId: string;
  supervisorLog: SupervisorEvent[];
  zigConfig: ZigBundleConfig;
  simulatorRunning: boolean;
}
