import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AcDSkill,
  AccountTier,
  AgentState,
  AppState,
  CrmContact,
  CustomerTicket,
  IvrFlow,
  MonitorMode,
  NavSection,
  ZigBundleConfig,
} from './types';
import { createSeedState } from './data/seed';
import { AGENT_STATE_LABELS, AppAction, applyAppAction } from './lib/stateActions';
import { ConnectionStatus, ZiglineWsClient } from './lib/wsClient';
import { AgentDesktop } from './components/AgentDesktop';
import { AcdQueues } from './components/AcdQueues';
import { SupervisorWallboard } from './components/SupervisorWallboard';
import { IvrStudio } from './components/IvrStudio';
import { CrmDirectory } from './components/CrmDirectory';
import { ZigBundleStudio } from './components/ZigBundleStudio';
import { AGENT_STATE_META } from './components/shared/StatusHelpers';
import {
  Activity,
  Code2,
  Download,
  GitBranch,
  Headphones,
  Layers,
  Menu,
  PhoneIncoming,
  RotateCcw,
  Upload,
  Users,
  X,
} from 'lucide-react';

const STORAGE_KEY = 'zigline_cx_state_v1';

const NAV_ITEMS: { id: NavSection; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'desktop', label: 'Agent Desktop', Icon: Headphones },
  { id: 'queues', label: 'ACD Queues', Icon: Layers },
  { id: 'supervisor', label: 'Supervisor', Icon: Activity },
  { id: 'ivr', label: 'IVR Studio', Icon: GitBranch },
  { id: 'crm', label: 'CRM Directory', Icon: Users },
  { id: 'zig', label: 'Zig Bundle', Icon: Code2 },
];

function loadInitialState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed.agents?.length || !parsed.skills?.length) return createSeedState();
    return parsed;
  } catch {
    return createSeedState();
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(loadInitialState);
  const [activeNav, setActiveNav] = useState<NavSection>('desktop');
  const [selectedInteractionId, setSelectedInteractionId] = useState<string | null>('int-1001');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<ConnectionStatus>('connecting');
  const [connectedClients, setConnectedClients] = useState<number>(1);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<ZiglineWsClient | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Connect to live server-authoritative WebSocket gateway (/ws)
  useEffect(() => {
    const client = new ZiglineWsClient({
      onState: (serverState, count) => {
        setState((prev) => ({
          ...serverState,
          // Keep local operator identity per tab
          currentAgentId: prev.currentAgentId || serverState.currentAgentId,
        }));
        setConnectedClients(count);
      },
      onPresence: (count) => {
        setConnectedClients(count);
      },
      onStatus: (status) => {
        setWsStatus(status);
      },
    });
    wsRef.current = client;
    client.connect();
    return () => {
      client.disconnect();
      wsRef.current = null;
    };
  }, []);

  // Cache locally for offline resilience
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Dispatch optimistic local update + broadcast via WebSocket gateway
  const dispatch = useCallback((action: AppAction) => {
    setState((prev) => applyAppAction(prev, action, Date.now()));
    wsRef.current?.sendAction(action);
  }, []);

  // Live 1-second clock tick for wait clocks, active call durations, and ACW countdowns
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Only run client-side fallback simulator when disconnected from the gateway server
  useEffect(() => {
    if (wsStatus === 'connected' || !state.simulatorRunning) return;
    const id = window.setInterval(() => {
      dispatch({ type: 'interaction:simulate', manual: false });
    }, 18_000);
    return () => window.clearInterval(id);
  }, [wsStatus, state.simulatorRunning, dispatch]);

  const currentAgent =
    state.agents.find((a) => a.id === state.currentAgentId) ?? state.agents[0];

  const handleSetCurrentAgentState = (nextState: AgentState) => {
    dispatch({ type: 'agent:set_state', agentId: currentAgent.id, state: nextState });
    notify(`Agent state changed to ${AGENT_STATE_LABELS[nextState]}.`);
  };

  const handleInjectSimulatedInbound = () => {
    const id = `int-${Math.floor(2000 + Math.random() * 7999)}`;
    dispatch({ type: 'interaction:simulate', manual: true, id });
    notify(`Inbound contact queued (${id}).`);
  };

  const handleAcceptInteraction = (interactionId: string) => {
    dispatch({ type: 'interaction:accept', agentId: currentAgent.id, interactionId });
    setSelectedInteractionId(interactionId);
    setActiveNav('desktop');
    notify(`Connected to ${interactionId}.`);
  };

  const handleToggleHold = (interactionId: string) => {
    dispatch({ type: 'interaction:toggle_hold', interactionId });
  };

  const handleToggleMute = (interactionId: string) => {
    dispatch({ type: 'interaction:toggle_mute', interactionId });
  };

  const handleSendDtmf = (interactionId: string, digit: string) => {
    dispatch({ type: 'interaction:dtmf', interactionId, digit });
  };

  const handleSendMessage = (interactionId: string, text: string) => {
    dispatch({
      type: 'interaction:message',
      interactionId,
      author: currentAgent.name,
      text,
      messageId: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
  };

  const handleTransferInteraction = (
    interactionId: string,
    targetType: 'skill' | 'agent',
    targetId: string
  ) => {
    dispatch({
      type: 'interaction:transfer',
      agentId: currentAgent.id,
      interactionId,
      targetType,
      targetId,
    });
    notify(`Interaction ${interactionId} transferred.`);
  };

  const handleEndInteraction = (interactionId: string) => {
    dispatch({ type: 'interaction:end', agentId: currentAgent.id, interactionId });
    notify('Call ended. Select a disposition to complete wrap-up.');
  };

  const handleSubmitDisposition = (
    interactionId: string,
    dispositionId: string,
    notes: string
  ) => {
    dispatch({
      type: 'interaction:dispose',
      agentId: currentAgent.id,
      interactionId,
      dispositionId,
      notes,
    });
    notify('Wrap-up saved. You are back in Available state.');
  };

  const handleUpdateContactNotes = (contactId: string, notes: string) => {
    dispatch({ type: 'contact:notes', contactId, notes });
  };

  const handleUpdateContactTier = (contactId: string, tier: AccountTier) => {
    dispatch({ type: 'contact:tier', contactId, tier });
  };

  const handleAddTicket = (
    contactId: string,
    title: string,
    priority: CustomerTicket['priority']
  ) => {
    const id = `TK-${Math.floor(9100 + Math.random() * 899)}`;
    dispatch({ type: 'ticket:add', contactId, title, priority, id });
    notify(`Created ticket ${id}.`);
  };

  const handleToggleTicketStatus = (contactId: string, ticketId: string) => {
    dispatch({ type: 'ticket:toggle', contactId, ticketId });
  };

  const handleCreateContact = (
    contactData: Omit<CrmContact, 'id' | 'tickets' | 'lastContactedAt'>
  ) => {
    const id = `cnt-${Date.now().toString(36)}`;
    dispatch({ type: 'contact:create', contact: contactData, id });
    notify(`Added ${contactData.name} to CRM.`);
  };

  const handlePlaceOutbound = (contactId: string, channel: 'voice' | 'chat') => {
    const id = `int-${Math.floor(3000 + Math.random() * 6999)}`;
    dispatch({ type: 'interaction:outbound', agentId: currentAgent.id, contactId, channel, id });
    setSelectedInteractionId(id);
    setActiveNav('desktop');
    notify(`Started outbound ${channel} session.`);
  };

  const handleSaveSkill = (skill: AcDSkill) => {
    dispatch({ type: 'skill:save', skill });
    notify(`Saved skill ${skill.code} (synced across gateway & Zig bundle).`);
  };

  const handleDeleteSkill = (skillId: string) => {
    dispatch({ type: 'skill:delete', skillId });
    notify('Skill removed.');
  };

  const handleToggleSkillActive = (skillId: string) => {
    dispatch({ type: 'skill:toggle', skillId });
  };

  const handleCycleProficiency = (agentId: string, skillId: string) => {
    dispatch({ type: 'agent:cycle_proficiency', agentId, skillId });
  };

  const handleSetMonitorMode = (interactionId: string, mode: MonitorMode) => {
    dispatch({ type: 'supervisor:monitor', interactionId, mode, actor: 'Marcus Vance' });
    notify(mode === 'none' ? 'Monitoring ended.' : `Supervisor ${mode} mode active.`);
  };

  const handleSendWhisperNote = (interactionId: string, text: string) => {
    dispatch({
      type: 'supervisor:whisper',
      interactionId,
      text,
      actor: 'Marcus Vance',
      messageId: `m-${Date.now()}-w`,
    });
    notify('Whisper coaching note delivered.');
  };

  const handleTakeOverInteraction = (interactionId: string) => {
    dispatch({
      type: 'supervisor:takeover',
      supervisorId: currentAgent.id,
      interactionId,
      actor: 'Marcus Vance',
    });
    setSelectedInteractionId(interactionId);
    setActiveNav('desktop');
    notify(`Took over ${interactionId}.`);
  };

  const handleForceAgentState = (agentId: string, nextState: AgentState) => {
    dispatch({ type: 'supervisor:force_state', agentId, state: nextState, actor: 'Marcus Vance' });
    notify(`Updated agent state to ${AGENT_STATE_META[nextState].label}.`);
  };

  const handleCreateFlow = () => {
    const id = `flow-${Date.now().toString(36)}`;
    const newFlow: IvrFlow = {
      id,
      name: `Custom Flow ${state.ivrFlows.length + 1}`,
      entryNumber: '+1 (800) 555-0140',
      active: false,
      updatedAt: Date.now(),
      nodes: [
        {
          id: `${id}-start`,
          type: 'start',
          title: 'SIP Entry',
          x: 60,
          y: 180,
          config: { number: '+1 (800) 555-0140' },
          edges: [{ id: `${id}-e1`, label: 'default', targetNodeId: `${id}-q` }],
        },
        {
          id: `${id}-q`,
          type: 'queue',
          title: 'Default Queue',
          x: 380,
          y: 180,
          config: { skillId: state.skills[0]?.id },
          edges: [],
        },
      ],
    };
    dispatch({ type: 'ivr:save', flow: newFlow });
    notify(`Created IVR flow "${newFlow.name}".`);
  };

  const handleUpdateFlow = (flow: IvrFlow) => {
    dispatch({ type: 'ivr:save', flow });
  };

  const handleDispatchFromIvr = (
    contactId: string,
    skillId: string,
    ivrPath: string[]
  ) => {
    const id = `int-${Math.floor(4000 + Math.random() * 5999)}`;
    dispatch({
      type: 'interaction:simulate',
      manual: true,
      contactId,
      skillId,
      ivrPath,
      id,
    });
    setSelectedInteractionId(id);
    setActiveNav('desktop');
    notify(`Dispatched traced call (${id}) to ACD queue.`);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zigline_config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Exported zigline_config.json.');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppState;
        if (parsed.agents && parsed.skills && parsed.ivrFlows) {
          dispatch({ type: 'state:replace', state: parsed });
          notify('Imported configuration successfully.');
        } else {
          notify('Invalid configuration JSON structure.');
        }
      } catch {
        notify('Failed to parse JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleReset = () => {
    dispatch({ type: 'state:reset' });
    setSelectedInteractionId('int-1001');
    notify('Reset console and gateway to default sample data.');
  };

  const handleUpdateZigConfig = (patch: Partial<ZigBundleConfig>) => {
    dispatch({ type: 'zig:config', patch });
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeNav) ?? NAV_ITEMS[0];
  const queuedTotal = state.interactions.filter((i) => i.status === 'queued').length;

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#0B0F17] text-[#F1F5F9]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[236px] shrink-0 flex-col border-r border-[#1F2937] bg-[#0B0F17]">
        <div className="h-14 px-5 flex items-center border-b border-[#1F2937]">
          <span className="font-display text-lg font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0">
            Zigline
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveNav(id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#111827] text-[#F1F5F9] border border-[#263244]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#111827]/60 border border-transparent'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 ${active ? 'text-[#F59E0B]' : 'text-[#64748B]'}`}
                  />
                  {label}
                </span>
                {id === 'desktop' && queuedTotal > 0 && (
                  <span className="font-mono tabular-nums text-xs text-[#FBBF24]">
                    {queuedTotal}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#1F2937] space-y-1">
          <div className="px-3 py-1.5 text-xs flex items-center justify-between text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  wsStatus === 'connected'
                    ? 'bg-[#22C55E]'
                    : wsStatus === 'connecting'
                    ? 'bg-[#F59E0B]'
                    : 'bg-[#64748B]'
                }`}
                aria-hidden="true"
              />
              {wsStatus === 'connected'
                ? 'Gateway live'
                : wsStatus === 'connecting'
                ? 'Connecting'
                : 'Local mode'}
            </span>
            {wsStatus === 'connected' && (
              <span className="font-mono tabular-nums text-[#64748B]">
                {connectedClients}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleExportJson}
            className="w-full flex items-center gap-2 px-3 py-1.5 rounded text-xs text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#111827]"
          >
            <Download className="w-3.5 h-3.5" />
            Export Config JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center gap-2 px-3 py-1.5 rounded text-xs text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#111827]"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Config JSON
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="w-full flex items-center gap-2 px-3 py-1.5 rounded text-xs text-[#94A3B8] hover:text-[#FCA5A5] hover:bg-[#111827]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-[#0B0F17] border-r border-[#1F2937] flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#1F2937]">
              <span className="font-display text-lg font-bold text-[#F1F5F9]">Zigline</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="text-[#94A3B8] p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveNav(id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium ${
                    activeNav === id
                      ? 'bg-[#111827] text-[#F1F5F9] border border-[#263244]'
                      : 'text-[#94A3B8]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </nav>
          </div>
          <div
            className="flex-1 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top Header */}
        <header className="h-14 shrink-0 px-4 lg:px-6 border-b border-[#1F2937] bg-[#111827] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 text-[#CBD5E1] rounded hover:bg-[#161F30]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-sm sm:text-base font-semibold text-[#F1F5F9] whitespace-nowrap shrink-0">
              {activeNavMeta.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <select
              aria-label="Your agent state"
              value={currentAgent.state}
              onChange={(e) => handleSetCurrentAgentState(e.target.value as AgentState)}
              className={`px-2.5 py-1.5 rounded-md bg-[#0B0F17] border border-[#263244] text-xs font-medium ${
                AGENT_STATE_META[currentAgent.state].colorClass
              }`}
            >
              <option value="available">Available</option>
              <option value="lunch">Lunch</option>
              <option value="training">Training</option>
              <option value="offline">Offline</option>
              {currentAgent.state === 'busy' && <option value="busy">On Interaction</option>}
              {currentAgent.state === 'acw' && <option value="acw">Wrap-Up (ACW)</option>}
            </select>

            <button
              type="button"
              onClick={() => dispatch({ type: 'simulator:toggle' })}
              className={`hidden sm:inline-flex items-center px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                state.simulatorRunning
                  ? 'bg-[#22C55E]/10 border-[#22C55E]/40 text-[#4ADE80]'
                  : 'bg-[#0B0F17] border-[#263244] text-[#94A3B8]'
              }`}
            >
              {state.simulatorRunning ? 'Auto Traffic: On' : 'Auto Traffic: Off'}
            </button>

            <button
              type="button"
              onClick={handleInjectSimulatedInbound}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <PhoneIncoming className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Simulate Call</span>
              <span className="sm:hidden">Simulate</span>
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 min-h-0 overflow-hidden">
          {activeNav === 'desktop' && (
            <AgentDesktop
              now={now}
              currentAgent={currentAgent}
              agents={state.agents}
              skills={state.skills}
              contacts={state.contacts}
              interactions={state.interactions}
              dispositions={state.dispositions}
              selectedInteractionId={selectedInteractionId}
              onSelectInteraction={setSelectedInteractionId}
              onAcceptInteraction={handleAcceptInteraction}
              onToggleHold={handleToggleHold}
              onToggleMute={handleToggleMute}
              onSendDtmf={handleSendDtmf}
              onSendMessage={handleSendMessage}
              onTransferInteraction={handleTransferInteraction}
              onEndInteraction={handleEndInteraction}
              onSubmitDisposition={handleSubmitDisposition}
              onUpdateContactNotes={handleUpdateContactNotes}
              onAddTicket={handleAddTicket}
              onToggleTicketStatus={handleToggleTicketStatus}
              onSimulateInbound={handleInjectSimulatedInbound}
            />
          )}

          {activeNav === 'queues' && (
            <AcdQueues
              now={now}
              skills={state.skills}
              agents={state.agents}
              interactions={state.interactions}
              onSaveSkill={handleSaveSkill}
              onDeleteSkill={handleDeleteSkill}
              onToggleSkillActive={handleToggleSkillActive}
              onCycleProficiency={handleCycleProficiency}
            />
          )}

          {activeNav === 'supervisor' && (
            <SupervisorWallboard
              now={now}
              agents={state.agents}
              skills={state.skills}
              contacts={state.contacts}
              interactions={state.interactions}
              supervisorLog={state.supervisorLog}
              onSetMonitorMode={handleSetMonitorMode}
              onSendWhisperNote={handleSendWhisperNote}
              onTakeOverInteraction={handleTakeOverInteraction}
              onForceAgentState={handleForceAgentState}
            />
          )}

          {activeNav === 'ivr' && (
            <IvrStudio
              flows={state.ivrFlows}
              activeFlowId={state.activeIvrFlowId}
              skills={state.skills}
              contacts={state.contacts}
              onSelectFlow={(flowId) => dispatch({ type: 'ivr:select', flowId })}
              onCreateFlow={handleCreateFlow}
              onUpdateFlow={handleUpdateFlow}
              onDispatchFromIvr={handleDispatchFromIvr}
            />
          )}

          {activeNav === 'crm' && (
            <CrmDirectory
              now={now}
              contacts={state.contacts}
              interactions={state.interactions}
              onCreateContact={handleCreateContact}
              onUpdateContactNotes={handleUpdateContactNotes}
              onUpdateContactTier={handleUpdateContactTier}
              onAddTicket={handleAddTicket}
              onToggleTicketStatus={handleToggleTicketStatus}
              onPlaceOutbound={handlePlaceOutbound}
            />
          )}

          {activeNav === 'zig' && (
            <ZigBundleStudio
              state={state}
              onUpdateZigConfig={handleUpdateZigConfig}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Transient Confirmation Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-md bg-[#161F30] border border-[#263244] text-xs font-medium text-[#F1F5F9]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
