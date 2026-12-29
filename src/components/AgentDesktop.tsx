import React, { useMemo, useState } from 'react';
import {
  AcDSkill,
  Agent,
  CrmContact,
  CustomerTicket,
  DispositionCode,
  Interaction,
  MediaChannel,
} from '../types';
import { formatDuration, formatRelativeTime } from '../lib/routing';
import {
  ChannelIcon,
  CHANNEL_META,
  INTERACTION_STATUS_LABEL,
  Monogram,
} from './shared/StatusHelpers';
import {
  ArrowRightLeft,
  Check,
  Grid,
  Mic,
  MicOff,
  Pause,
  PhoneCall,
  PhoneOff,
  Play,
  Plus,
  Send,
  ShieldAlert,
} from 'lucide-react';

interface AgentDesktopProps {
  now: number;
  currentAgent: Agent;
  agents: Agent[];
  skills: AcDSkill[];
  contacts: CrmContact[];
  interactions: Interaction[];
  dispositions: DispositionCode[];
  selectedInteractionId: string | null;
  onSelectInteraction: (id: string | null) => void;
  onAcceptInteraction: (id: string) => void;
  onToggleHold: (id: string) => void;
  onToggleMute: (id: string) => void;
  onSendDtmf: (id: string, digit: string) => void;
  onSendMessage: (id: string, text: string) => void;
  onTransferInteraction: (id: string, targetType: 'skill' | 'agent', targetId: string) => void;
  onEndInteraction: (id: string) => void;
  onSubmitDisposition: (id: string, dispositionId: string, notes: string) => void;
  onUpdateContactNotes: (contactId: string, notes: string) => void;
  onAddTicket: (contactId: string, title: string, priority: CustomerTicket['priority']) => void;
  onToggleTicketStatus: (contactId: string, ticketId: string) => void;
  onSimulateInbound: () => void;
}

const DTMF_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

const CANNED_REPLIES = [
  'Thank you for holding. I am reviewing your circuit metrics now.',
  'Could you confirm the site address and router interface ID?',
  'I have escalated this to our Tier 3 NOC team with priority tracking.',
  'A credit adjustment has been submitted and will reflect on your next cycle.',
];

export function AgentDesktop({
  now,
  currentAgent,
  agents,
  skills,
  contacts,
  interactions,
  dispositions,
  selectedInteractionId,
  onSelectInteraction,
  onAcceptInteraction,
  onToggleHold,
  onToggleMute,
  onSendDtmf,
  onSendMessage,
  onTransferInteraction,
  onEndInteraction,
  onSubmitDisposition,
  onUpdateContactNotes,
  onAddTicket,
  onToggleTicketStatus,
  onSimulateInbound,
}: AgentDesktopProps) {
  const [channelFilter, setChannelFilter] = useState<'all' | MediaChannel>('all');
  const [draftReply, setDraftReply] = useState('');
  const [showDtmf, setShowDtmf] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [selectedDispoId, setSelectedDispoId] = useState('');
  const [wrapUpNotes, setWrapUpNotes] = useState('');
  const [wrapUpError, setWrapUpError] = useState('');
  const [newTicketTitle, setNewTicketTitle] = useState('');
  const [newTicketPriority, setNewTicketPriority] = useState<CustomerTicket['priority']>('medium');
  const [showNewTicket, setShowNewTicket] = useState(false);
  const [previewHistoryId, setPreviewHistoryId] = useState<string | null>(null);

  const skillMap = useMemo(() => new Map(skills.map((s) => [s.id, s])), [skills]);
  const contactMap = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);

  const filteredInteractions = useMemo(() => {
    return interactions.filter((i) => channelFilter === 'all' || i.channel === channelFilter);
  }, [interactions, channelFilter]);

  const assignedList = filteredInteractions.filter(
    (i) =>
      i.assignedAgentId === currentAgent.id &&
      (i.status === 'ringing' || i.status === 'active' || i.status === 'hold' || i.status === 'acw')
  );

  const queuedList = filteredInteractions
    .filter((i) => i.status === 'queued')
    .sort((a, b) => {
      const prioDiff =
        (skillMap.get(b.skillId)?.basePriority ?? 0) -
        (skillMap.get(a.skillId)?.basePriority ?? 0);
      if (prioDiff !== 0) return prioDiff;
      return a.queuedAt - b.queuedAt;
    });

  const closedList = filteredInteractions
    .filter((i) => i.status === 'closed')
    .sort((a, b) => (b.endedAt ?? b.queuedAt) - (a.endedAt ?? a.queuedAt))
    .slice(0, 6);

  const activeInteraction =
    interactions.find((i) => i.id === selectedInteractionId) ??
    assignedList[0] ??
    queuedList[0] ??
    null;

  const activeSkill = activeInteraction ? skillMap.get(activeInteraction.skillId) : undefined;
  const activeContact = activeInteraction ? contactMap.get(activeInteraction.contactId) : undefined;

  const contactHistory = useMemo(() => {
    if (!activeContact) return [];
    return interactions
      .filter((i) => i.contactId === activeContact.id && i.id !== activeInteraction?.id)
      .sort((a, b) => b.queuedAt - a.queuedAt);
  }, [activeContact, activeInteraction, interactions]);

  const activeElapsedSec = activeInteraction
    ? activeInteraction.status === 'active' || activeInteraction.status === 'hold'
      ? Math.max(0, Math.floor((now - (activeInteraction.answeredAt ?? activeInteraction.queuedAt)) / 1000))
      : activeInteraction.status === 'queued' || activeInteraction.status === 'ringing'
      ? Math.max(0, Math.floor((now - activeInteraction.queuedAt) / 1000))
      : 0
    : 0;

  const acwRemainingSec =
    activeInteraction?.status === 'acw' && activeInteraction.acwDeadlineAt
      ? Math.max(0, Math.ceil((activeInteraction.acwDeadlineAt - now) / 1000))
      : 0;

  const handleReplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInteraction || !draftReply.trim()) return;
    onSendMessage(activeInteraction.id, draftReply.trim());
    setDraftReply('');
  };

  const handleWrapUpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInteraction) return;
    const dispo = dispositions.find((d) => d.id === selectedDispoId);
    if (!dispo) {
      setWrapUpError('Select a disposition code before completing wrap-up.');
      return;
    }
    const notesText = (wrapUpNotes || activeInteraction.wrapUpNotes).trim();
    if (dispo.requiresNotes && !notesText) {
      setWrapUpError(`"${dispo.label}" requires wrap-up notes.`);
      return;
    }
    setWrapUpError('');
    onSubmitDisposition(activeInteraction.id, dispo.id, notesText);
    setSelectedDispoId('');
    setWrapUpNotes('');
  };

  const handleCreateTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContact || !newTicketTitle.trim()) return;
    onAddTicket(activeContact.id, newTicketTitle.trim(), newTicketPriority);
    setNewTicketTitle('');
    setShowNewTicket(false);
  };

  const otherAgents = agents.filter((a) => a.id !== currentAgent.id && a.state === 'available');

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[310px_minmax(0,1fr)_330px] h-full min-h-0">
      {/* Left Pane: Omnichannel Queue & Inbox */}
      <section className="flex flex-col border-b xl:border-b-0 xl:border-r border-[#1F2937] bg-[#0B0F17] min-h-0">
        <div className="p-3 border-b border-[#1F2937]">
          <div className="flex items-center gap-1 bg-[#111827] border border-[#1F2937] rounded-md p-1 overflow-x-auto">
            {(['all', 'voice', 'chat', 'email', 'sms'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  channelFilter === ch
                    ? 'bg-[#1F2937] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {ch === 'all' ? 'All' : CHANNEL_META[ch].label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#1F2937]">
          {/* Assigned */}
          <div className="p-3">
            <div className="flex items-center justify-between text-xs text-[#94A3B8] mb-2">
              <span className="font-medium text-[#CBD5E1]">Assigned</span>
              <span className="font-mono tabular-nums">{assignedList.length}</span>
            </div>
            {assignedList.length === 0 ? (
              <p className="text-xs text-[#64748B] py-2">No active interaction assigned.</p>
            ) : (
              <div className="space-y-1.5">
                {assignedList.map((item) => {
                  const contact = contactMap.get(item.contactId);
                  const skill = skillMap.get(item.skillId);
                  const selected = activeInteraction?.id === item.id;
                  const meta = INTERACTION_STATUS_LABEL[item.status];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectInteraction(item.id);
                        setShowDtmf(false);
                        setShowTransfer(false);
                      }}
                      className={`w-full text-left p-2.5 rounded-md border transition-colors ${
                        selected
                          ? 'bg-[#161F30] border-[#F59E0B]/60'
                          : 'bg-[#111827] border-[#1F2937] hover:border-[#334155]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-medium text-[#F1F5F9] truncate">
                          {contact?.name ?? 'Unknown Caller'}
                        </span>
                        <span className={`text-xs font-medium shrink-0 ${meta.colorClass}`}>
                          {meta.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-[#94A3B8]">
                        <ChannelIcon channel={item.channel} className="w-3 h-3 shrink-0" />
                        <span className="truncate">{skill?.code ?? item.skillId}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {formatDuration(
                            Math.floor((now - (item.answeredAt ?? item.queuedAt)) / 1000)
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Waiting in Queue */}
          <div className="p-3">
            <div className="flex items-center justify-between text-xs text-[#94A3B8] mb-2">
              <span className="font-medium text-[#CBD5E1]">Waiting in Queue</span>
              <span className="font-mono tabular-nums">{queuedList.length}</span>
            </div>
            {queuedList.length === 0 ? (
              <div className="py-3 text-xs text-[#64748B]">
                Queue is clear.
                <button
                  type="button"
                  onClick={onSimulateInbound}
                  className="block mt-2 text-[#F59E0B] hover:text-[#FBBF24] font-medium"
                >
                  Inject inbound contact
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {queuedList.map((item) => {
                  const contact = contactMap.get(item.contactId);
                  const skill = skillMap.get(item.skillId);
                  const waitSec = Math.floor((now - item.queuedAt) / 1000);
                  const breached = skill ? waitSec > skill.slaTargetSeconds : false;
                  const selected = activeInteraction?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-md border transition-colors ${
                        selected
                          ? 'bg-[#161F30] border-[#F59E0B]/60'
                          : 'bg-[#111827] border-[#1F2937] hover:border-[#334155]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectInteraction(item.id)}
                        className="w-full text-left"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-medium text-[#F1F5F9] truncate">
                            {contact?.name ?? 'Unknown Caller'}
                          </span>
                          <span
                            className={`text-xs font-mono tabular-nums shrink-0 ${
                              breached ? 'text-[#EF4444]' : 'text-[#FBBF24]'
                            }`}
                          >
                            {formatDuration(waitSec)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-[#94A3B8]">
                          <ChannelIcon channel={item.channel} className="w-3 h-3 shrink-0" />
                          <span className="truncate">{skill?.code ?? item.skillId}</span>
                          <span aria-hidden="true">·</span>
                          <span>P{skill?.basePriority ?? 1}</span>
                        </div>
                      </button>
                      <div className="mt-2 pt-2 border-t border-[#1F2937] flex items-center justify-between gap-2">
                        <span className="text-xs text-[#64748B] truncate">{item.subject}</span>
                        <button
                          type="button"
                          onClick={() => onAcceptInteraction(item.id)}
                          className="px-2.5 py-1 text-xs font-medium bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] rounded transition-colors whitespace-nowrap shrink-0"
                        >
                          Accept
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recently Closed */}
          <div className="p-3">
            <div className="flex items-center justify-between text-xs text-[#94A3B8] mb-2">
              <span className="font-medium text-[#CBD5E1]">Recently Closed</span>
              <span className="font-mono tabular-nums">{closedList.length}</span>
            </div>
            <div className="space-y-1">
              {closedList.map((item) => {
                const contact = contactMap.get(item.contactId);
                const selected = activeInteraction?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectInteraction(item.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-md border transition-colors ${
                      selected
                        ? 'bg-[#161F30] border-[#334155]'
                        : 'border-transparent hover:bg-[#111827]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#CBD5E1] truncate">{contact?.name ?? 'Unknown'}</span>
                      <span className="font-mono tabular-nums text-[#64748B] shrink-0">
                        {formatRelativeTime(item.endedAt ?? item.queuedAt, now)}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] truncate mt-0.5">{item.subject}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Center Pane: Active Interaction & Softphone */}
      <section className="flex flex-col bg-[#0E131E] min-h-0 border-b xl:border-b-0 xl:border-r border-[#1F2937]">
        {!activeInteraction ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
              Ready for next interaction
            </h2>
            <p className="text-sm text-[#94A3B8] mt-1 max-w-md">
              Accept a waiting contact from the queue or inject a simulated inbound call, chat, email, or SMS.
            </p>
            <div className="flex items-center gap-3 mt-5">
              {queuedList[0] && (
                <button
                  type="button"
                  onClick={() => onAcceptInteraction(queuedList[0].id)}
                  className="px-4 py-2 text-sm font-medium rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] transition-colors whitespace-nowrap shrink-0"
                >
                  Accept Next Waiting
                </button>
              )}
              <button
                type="button"
                onClick={onSimulateInbound}
                className="px-4 py-2 text-sm font-medium rounded-md bg-[#111827] hover:bg-[#161F30] text-[#F1F5F9] border border-[#263244] transition-colors whitespace-nowrap shrink-0"
              >
                Simulate Inbound Contact
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Active Contact Header */}
            <div className="px-5 py-3.5 border-b border-[#1F2937] bg-[#111827] flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-display text-base font-semibold text-[#F1F5F9] truncate">
                    {activeContact?.name ?? 'Unknown Caller'}
                  </h2>
                  <span
                    className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                      INTERACTION_STATUS_LABEL[activeInteraction.status].colorClass
                    }`}
                  >
                    {INTERACTION_STATUS_LABEL[activeInteraction.status].label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#94A3B8] mt-1">
                  <span>{CHANNEL_META[activeInteraction.channel].label}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeSkill?.name ?? activeInteraction.skillId}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{activeInteraction.id}</span>
                  {activeInteraction.dtmfLog && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">DTMF {activeInteraction.dtmfLog}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="font-mono tabular-nums text-lg font-medium text-[#F1F5F9] leading-none">
                  {activeInteraction.status === 'acw'
                    ? formatDuration(acwRemainingSec)
                    : formatDuration(activeElapsedSec)}
                </div>
                <div className="text-xs text-[#94A3B8] mt-1">
                  {activeInteraction.status === 'acw'
                    ? 'ACW remaining'
                    : activeInteraction.status === 'queued'
                    ? 'Wait duration'
                    : 'Handle duration'}
                </div>
              </div>
            </div>

            {/* Supervisor monitor alert if active */}
            {activeInteraction.monitorMode !== 'none' && (
              <div className="px-5 py-2 bg-[#161F30] border-b border-[#263244] flex items-center gap-2 text-xs text-[#FBBF24]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  Supervisor mode active:{' '}
                  <strong className="font-semibold capitalize">{activeInteraction.monitorMode}</strong>
                  {activeInteraction.monitorMode === 'listen' && ' (silent monitoring)'}
                  {activeInteraction.monitorMode === 'whisper' && ' (coaching audio visible to agent only)'}
                  {activeInteraction.monitorMode === 'barge' && ' (three-way conference joined)'}
                </span>
              </div>
            )}

            {/* Softphone Controls Bar */}
            <div className="px-5 py-2.5 border-b border-[#1F2937] bg-[#0B0F17] flex flex-wrap items-center justify-between gap-2 relative">
              <div className="flex flex-wrap items-center gap-2">
                {(activeInteraction.status === 'queued' || activeInteraction.status === 'ringing') && (
                  <button
                    type="button"
                    onClick={() => onAcceptInteraction(activeInteraction.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#22C55E] hover:bg-[#16A34A] text-[#052E16] transition-colors whitespace-nowrap shrink-0"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    Accept Contact
                  </button>
                )}

                {(activeInteraction.status === 'active' || activeInteraction.status === 'hold') && (
                  <>
                    <button
                      type="button"
                      onClick={() => onToggleMute(activeInteraction.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        activeInteraction.muted
                          ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#FCA5A5]'
                          : 'bg-[#111827] border-[#263244] text-[#F1F5F9] hover:bg-[#161F30]'
                      }`}
                    >
                      {activeInteraction.muted ? (
                        <MicOff className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-3.5 h-3.5" />
                      )}
                      {activeInteraction.muted ? 'Unmute' : 'Mute'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleHold(activeInteraction.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        activeInteraction.status === 'hold'
                          ? 'bg-[#38BDF8]/15 border-[#38BDF8]/50 text-[#7DD3FC]'
                          : 'bg-[#111827] border-[#263244] text-[#F1F5F9] hover:bg-[#161F30]'
                      }`}
                    >
                      {activeInteraction.status === 'hold' ? (
                        <Play className="w-3.5 h-3.5" />
                      ) : (
                        <Pause className="w-3.5 h-3.5" />
                      )}
                      {activeInteraction.status === 'hold' ? 'Resume' : 'Hold'}
                    </button>

                    {activeInteraction.channel === 'voice' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowDtmf((v) => !v);
                          setShowTransfer(false);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                          showDtmf
                            ? 'bg-[#161F30] border-[#F59E0B]/60 text-[#FBBF24]'
                            : 'bg-[#111827] border-[#263244] text-[#F1F5F9] hover:bg-[#161F30]'
                        }`}
                      >
                        <Grid className="w-3.5 h-3.5" />
                        Keypad
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowTransfer((v) => !v);
                        setShowDtmf(false);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        showTransfer
                          ? 'bg-[#161F30] border-[#F59E0B]/60 text-[#FBBF24]'
                          : 'bg-[#111827] border-[#263244] text-[#F1F5F9] hover:bg-[#161F30]'
                      }`}
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      Transfer
                    </button>
                  </>
                )}
              </div>

              {(activeInteraction.status === 'active' || activeInteraction.status === 'hold') && (
                <button
                  type="button"
                  onClick={() => onEndInteraction(activeInteraction.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#EF4444] hover:bg-[#DC2626] text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  End &amp; Wrap Up
                </button>
              )}

              {/* DTMF Keypad Popover */}
              {showDtmf && activeInteraction.channel === 'voice' && (
                <div className="absolute left-5 top-12 z-20 w-56 p-3 rounded-md bg-[#111827] border border-[#263244]">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-[#CBD5E1]">DTMF Keypad</span>
                    <button
                      type="button"
                      onClick={() => setShowDtmf(false)}
                      className="text-xs text-[#94A3B8] hover:text-[#F1F5F9]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="mb-2 px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#1F2937] font-mono text-xs text-[#FBBF24] min-h-[28px] tabular-nums">
                    {activeInteraction.dtmfLog || '—'}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {DTMF_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => onSendDtmf(activeInteraction.id, key)}
                        className="py-2 rounded bg-[#161F30] hover:bg-[#1F2937] border border-[#263244] font-mono text-sm font-medium text-[#F1F5F9] transition-colors"
                      >
                        {key}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Transfer Popover */}
              {showTransfer && (
                <div className="absolute left-28 top-12 z-20 w-64 p-3 rounded-md bg-[#111827] border border-[#263244]">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-[#CBD5E1]">Transfer Target</span>
                    <button
                      type="button"
                      onClick={() => setShowTransfer(false)}
                      className="text-xs text-[#94A3B8] hover:text-[#F1F5F9]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    <div>
                      <div className="text-xs text-[#64748B] mb-1">ACD Queues</div>
                      {skills
                        .filter((s) => s.active && s.id !== activeInteraction.skillId)
                        .map((skill) => (
                          <button
                            key={skill.id}
                            type="button"
                            onClick={() => {
                              onTransferInteraction(activeInteraction.id, 'skill', skill.id);
                              setShowTransfer(false);
                            }}
                            className="w-full text-left px-2 py-1.5 text-xs rounded text-[#E2E8F0] hover:bg-[#161F30] flex items-center justify-between"
                          >
                            <span className="truncate">{skill.name}</span>
                            <span className="font-mono text-[#94A3B8] shrink-0 ml-2">
                              {skill.code}
                            </span>
                          </button>
                        ))}
                    </div>
                    <div className="pt-2 border-t border-[#1F2937]">
                      <div className="text-xs text-[#64748B] mb-1">Available Agents</div>
                      {otherAgents.length === 0 ? (
                        <p className="text-xs text-[#64748B] px-2 py-1">No agents available.</p>
                      ) : (
                        otherAgents.map((agent) => (
                          <button
                            key={agent.id}
                            type="button"
                            onClick={() => {
                              onTransferInteraction(activeInteraction.id, 'agent', agent.id);
                              setShowTransfer(false);
                            }}
                            className="w-full text-left px-2 py-1.5 text-xs rounded text-[#E2E8F0] hover:bg-[#161F30] flex items-center justify-between"
                          >
                            <span>{agent.name}</span>
                            <span className="font-mono text-[#94A3B8]">ext {agent.extension}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Subtle Voice Audio Level Strip */}
            {activeInteraction.channel === 'voice' &&
              (activeInteraction.status === 'active' || activeInteraction.status === 'hold') && (
                <div className="px-5 py-2 border-b border-[#1F2937] bg-[#0B0F17] flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs text-[#94A3B8] shrink-0">
                      {activeInteraction.status === 'hold'
                        ? 'Audio paused (hold)'
                        : activeInteraction.muted
                        ? 'Microphone muted'
                        : 'Live audio path · 48 kHz Opus'}
                    </span>
                  </div>
                  <div className="flex items-end gap-1 h-3.5" aria-hidden="true">
                    {[0.35, 0.75, 0.55, 0.9, 0.45, 0.7, 0.3, 0.8, 0.6, 0.4].map((scale, i) => (
                      <span
                        key={i}
                        style={{
                          transform:
                            activeInteraction.status === 'hold' || activeInteraction.muted
                              ? 'scaleY(0.2)'
                              : `scaleY(${scale})`,
                        }}
                        className={`w-1 h-full origin-bottom rounded-xs transition-transform ${
                          activeInteraction.status === 'hold'
                            ? 'bg-[#38BDF8]/60'
                            : activeInteraction.muted
                            ? 'bg-[#EF4444]/60'
                            : 'bg-[#22C55E]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}

            {/* Transcript / Messages */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              <div className="pb-2 border-b border-[#1F2937] text-xs text-[#94A3B8]">
                Subject: <span className="text-[#E2E8F0]">{activeInteraction.subject}</span>
              </div>
              {activeInteraction.messages.map((msg) => {
                if (msg.sender === 'system') {
                  return (
                    <div
                      key={msg.id}
                      className="text-xs text-[#94A3B8] bg-[#111827] border border-[#1F2937] rounded-md px-3 py-2"
                    >
                      <span className="font-medium text-[#CBD5E1]">{msg.author}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{msg.text}</span>
                    </div>
                  );
                }
                if (msg.sender === 'supervisor') {
                  return (
                    <div
                      key={msg.id}
                      className="text-xs text-[#FDE68A] bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-md px-3 py-2"
                    >
                      <span className="font-medium">{msg.author} (Supervisor)</span>
                      <span aria-hidden="true"> · </span>
                      <span>{msg.text}</span>
                    </div>
                  );
                }
                const isAgent = msg.sender === 'agent';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isAgent ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-2 text-xs text-[#64748B] mb-1">
                      <span className="font-medium text-[#94A3B8]">{msg.author}</span>
                      <span className="font-mono tabular-nums">
                        {formatRelativeTime(msg.timestamp, now)}
                      </span>
                    </div>
                    <div
                      className={`max-w-[82%] px-3.5 py-2.5 rounded-md text-sm leading-relaxed border ${
                        isAgent
                          ? 'bg-[#161F30] border-[#263244] text-[#F1F5F9]'
                          : 'bg-[#111827] border-[#1F2937] text-[#E2E8F0]'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Pane: Reply Composer OR ACW Disposition Form OR Closed Summary */}
            <div className="border-t border-[#1F2937] bg-[#111827] p-4">
              {activeInteraction.status === 'acw' ? (
                <form onSubmit={handleWrapUpSubmit} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#FBBF24]">
                      After-Contact Work (ACW)
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                      Target {activeSkill?.maxSecondsACW ?? 45}s · Remaining {formatDuration(acwRemainingSec)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[#94A3B8] mb-1">
                        Disposition Code
                      </label>
                      <select
                        value={selectedDispoId}
                        onChange={(e) => {
                          setSelectedDispoId(e.target.value);
                          setWrapUpError('');
                        }}
                        className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-sm text-[#F1F5F9]"
                      >
                        <option value="">Select disposition...</option>
                        {dispositions.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label} ({d.category}){d.requiresNotes ? ' *' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#94A3B8] mb-1">
                        Wrap-Up Notes
                      </label>
                      <input
                        type="text"
                        value={wrapUpNotes || activeInteraction.wrapUpNotes}
                        onChange={(e) => {
                          setWrapUpNotes(e.target.value);
                          setWrapUpError('');
                        }}
                        placeholder="Summarize outcome, ticket ID, or follow-up"
                        className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-sm text-[#F1F5F9] placeholder-[#64748B]"
                      />
                    </div>
                  </div>
                  {wrapUpError && (
                    <p className="text-xs text-[#FCA5A5]">{wrapUpError}</p>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Complete Wrap-Up
                    </button>
                  </div>
                </form>
              ) : activeInteraction.status === 'closed' ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
                  <div>
                    <span className="font-medium text-[#CBD5E1]">Closed</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {dispositions.find((d) => d.id === activeInteraction.dispositionId)?.label ??
                        'Disposition recorded'}
                    </span>
                    {activeInteraction.wrapUpNotes && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-[#E2E8F0]">{activeInteraction.wrapUpNotes}</span>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleReplySubmit} className="space-y-2">
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <span className="text-xs text-[#64748B] shrink-0">Quick:</span>
                    {CANNED_REPLIES.slice(0, 2).map((reply, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setDraftReply(reply)}
                        className="text-xs text-[#94A3B8] hover:text-[#F1F5F9] px-2 py-1 rounded bg-[#0B0F17] border border-[#1F2937] truncate max-w-[260px] shrink-0"
                      >
                        {reply}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={draftReply}
                      onChange={(e) => setDraftReply(e.target.value)}
                      disabled={activeInteraction.status === 'queued'}
                      placeholder={
                        activeInteraction.status === 'queued'
                          ? 'Accept contact to send messages or call notes...'
                          : activeInteraction.channel === 'voice'
                          ? 'Log live call transcript note...'
                          : `Reply via ${CHANNEL_META[activeInteraction.channel].label}...`
                      }
                      className="flex-1 min-w-0 px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-sm text-[#F1F5F9] placeholder-[#64748B] disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={activeInteraction.status === 'queued' || !draftReply.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 text-[#0B0F17] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </div>
                </form>
              )}
            </div>
          </>
        )}
      </section>

      {/* Right Pane: Customer CRM Screen Pop */}
      <aside className="flex flex-col bg-[#0B0F17] min-h-0 overflow-y-auto">
        {!activeContact ? (
          <div className="p-5 text-xs text-[#64748B]">
            Customer CRM details will appear here when an interaction is selected.
          </div>
        ) : (
          <div className="divide-y divide-[#1F2937]">
            <div className="p-4">
              <div className="flex items-start gap-3">
                <Monogram name={activeContact.name} className="w-9 h-9 text-xs" />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[#F1F5F9] truncate">
                    {activeContact.name}
                  </h3>
                  <p className="text-xs text-[#94A3B8] truncate">{activeContact.company}</p>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#64748B] mt-1">
                    <span className="font-mono tabular-nums">{activeContact.accountNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        activeContact.tier === 'Enterprise'
                          ? 'text-[#FBBF24] font-medium'
                          : 'text-[#CBD5E1]'
                      }
                    >
                      {activeContact.tier}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeContact.region}</span>
                  </div>
                </div>
              </div>

              <dl className="mt-4 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">Phone</dt>
                  <dd className="font-mono tabular-nums text-[#E2E8F0]">{activeContact.phone}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">Email</dt>
                  <dd className="text-[#E2E8F0] truncate">{activeContact.email}</dd>
                </div>
              </dl>
            </div>

            {/* Editable Account Notes */}
            <div className="p-4">
              <label className="block text-xs font-medium text-[#CBD5E1] mb-2">
                Account Notes
              </label>
              <textarea
                rows={3}
                value={activeContact.notes}
                onChange={(e) => onUpdateContactNotes(activeContact.id, e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#111827] border border-[#1F2937] text-xs leading-relaxed text-[#E2E8F0] resize-none focus:border-[#F59E0B]/60"
              />
            </div>

            {/* Open Tickets */}
            <div className="p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-[#CBD5E1]">
                  Tickets ({activeContact.tickets.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowNewTicket((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs text-[#F59E0B] hover:text-[#FBBF24] font-medium"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New
                </button>
              </div>

              {showNewTicket && (
                <form onSubmit={handleCreateTicket} className="mb-3 space-y-2 p-2.5 rounded-md bg-[#111827] border border-[#1F2937]">
                  <input
                    type="text"
                    value={newTicketTitle}
                    onChange={(e) => setNewTicketTitle(e.target.value)}
                    placeholder="Issue summary..."
                    className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-xs text-[#F1F5F9]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={newTicketPriority}
                      onChange={(e) =>
                        setNewTicketPriority(e.target.value as CustomerTicket['priority'])
                      }
                      className="px-2 py-1 rounded bg-[#0B0F17] border border-[#263244] text-xs text-[#E2E8F0]"
                    >
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded bg-[#F59E0B] text-[#0B0F17] text-xs font-semibold"
                    >
                      Add
                    </button>
                  </div>
                </form>
              )}

              {activeContact.tickets.length === 0 ? (
                <p className="text-xs text-[#64748B]">No tickets recorded.</p>
              ) : (
                <div className="space-y-2">
                  {activeContact.tickets.map((t) => (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-md bg-[#111827] border border-[#1F2937]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-[#E2E8F0]">{t.title}</span>
                      </div>
                      <div className="flex items-center justify-between mt-1.5 text-xs text-[#94A3B8]">
                        <span>
                          <span className="font-mono">{t.id}</span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={
                              t.priority === 'high' ? 'text-[#FCA5A5]' : 'text-[#94A3B8]'
                            }
                          >
                            {t.priority}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => onToggleTicketStatus(activeContact.id, t.id)}
                          className={`font-medium ${
                            t.status === 'resolved'
                              ? 'text-[#4ADE80] hover:text-[#94A3B8]'
                              : 'text-[#FBBF24] hover:text-[#4ADE80]'
                          }`}
                        >
                          {t.status === 'resolved' ? 'Resolved' : 'Mark Resolved'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Prior Interactions */}
            <div className="p-4">
              <h4 className="text-xs font-medium text-[#CBD5E1] mb-2">
                Prior Interactions ({contactHistory.length})
              </h4>
              {contactHistory.length === 0 ? (
                <p className="text-xs text-[#64748B]">No previous interactions.</p>
              ) : (
                <div className="space-y-2">
                  {contactHistory.map((h) => (
                    <div
                      key={h.id}
                      className="p-2.5 rounded-md bg-[#111827] border border-[#1F2937]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewHistoryId((prev) => (prev === h.id ? null : h.id))
                        }
                        className="w-full text-left"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#E2E8F0] font-medium truncate">{h.subject}</span>
                          <span className="font-mono tabular-nums text-[#64748B] shrink-0 ml-2">
                            {formatRelativeTime(h.queuedAt, now)}
                          </span>
                        </div>
                        <div className="text-xs text-[#94A3B8] mt-0.5">
                          {CHANNEL_META[h.channel].label} ·{' '}
                          {INTERACTION_STATUS_LABEL[h.status].label}
                        </div>
                      </button>
                      {previewHistoryId === h.id && (
                        <div className="mt-2 pt-2 border-t border-[#1F2937] space-y-1.5 text-xs text-[#94A3B8]">
                          {h.wrapUpNotes && (
                            <p className="text-[#CBD5E1]">Notes: {h.wrapUpNotes}</p>
                          )}
                          {h.messages.slice(-2).map((m) => (
                            <p key={m.id}>
                              <strong className="text-[#CBD5E1]">{m.author}:</strong> {m.text}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
