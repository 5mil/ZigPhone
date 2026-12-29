import React, { useMemo, useState } from 'react';
import {
  AcDSkill,
  Agent,
  AgentState,
  CrmContact,
  Interaction,
  MonitorMode,
  SupervisorEvent,
} from '../types';
import {
  computeSkillMetrics,
  computeWallboardKpis,
  formatDuration,
  formatRelativeTime,
} from '../lib/routing';
import { AGENT_STATE_META, CHANNEL_META } from './shared/StatusHelpers';
import { AlertTriangle, Ear, MessageSquare, PhoneForwarded, Users } from 'lucide-react';

interface SupervisorWallboardProps {
  now: number;
  agents: Agent[];
  skills: AcDSkill[];
  contacts: CrmContact[];
  interactions: Interaction[];
  supervisorLog: SupervisorEvent[];
  onSetMonitorMode: (interactionId: string, mode: MonitorMode) => void;
  onSendWhisperNote: (interactionId: string, text: string) => void;
  onTakeOverInteraction: (interactionId: string) => void;
  onForceAgentState: (agentId: string, nextState: AgentState) => void;
}

export function SupervisorWallboard({
  now,
  agents,
  skills,
  contacts,
  interactions,
  supervisorLog,
  onSetMonitorMode,
  onSendWhisperNote,
  onTakeOverInteraction,
  onForceAgentState,
}: SupervisorWallboardProps) {
  const [stateFilter, setStateFilter] = useState<'all' | AgentState>('all');
  const [search, setSearch] = useState('');
  const [whisperDraft, setWhisperDraft] = useState<Record<string, string>>({});

  const kpis = useMemo(
    () => computeWallboardKpis(skills, agents, interactions),
    [skills, agents, interactions]
  );

  const skillMap = useMemo(() => new Map(skills.map((s) => [s.id, s])), [skills]);
  const contactMap = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const interactionMap = useMemo(
    () => new Map(interactions.map((i) => [i.id, i])),
    [interactions]
  );

  const alerts = useMemo(() => {
    const list: { id: string; severity: 'critical' | 'warning'; text: string }[] = [];
    for (const skill of skills) {
      const m = computeSkillMetrics(skill, agents, interactions, now);
      if (m.slaBreached) {
        list.push({
          id: `sla-${skill.id}`,
          severity: 'critical',
          text: `${skill.name} wait reached ${formatDuration(m.longestWaitSec)} (target ${skill.slaTargetSeconds}s).`,
        });
      }
    }
    for (const agent of agents) {
      if (agent.state === 'acw') {
        const dur = Math.floor((now - agent.stateChangedAt) / 1000);
        if (dur > 45) {
          list.push({
            id: `acw-${agent.id}`,
            severity: 'warning',
            text: `${agent.name} has been in Wrap-Up (ACW) for ${formatDuration(dur)}.`,
          });
        }
      }
    }
    return list;
  }, [skills, agents, interactions, now]);

  const filteredAgents = useMemo(() => {
    return agents.filter((a) => {
      if (stateFilter !== 'all' && a.state !== stateFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          a.name.toLowerCase().includes(q) ||
          a.team.toLowerCase().includes(q) ||
          a.extension.includes(q)
        );
      }
      return true;
    });
  }, [agents, stateFilter, search]);

  const monitoredInteractions = interactions.filter(
    (i) => i.monitorMode !== 'none' && (i.status === 'active' || i.status === 'hold')
  );

  return (
    <div className="h-full overflow-y-auto p-5 lg:p-6 space-y-6">
      {/* KPI Band */}
      <div className="grid grid-cols-2 lg:grid-cols-5 border border-[#1F2937] rounded-md bg-[#111827] divide-y lg:divide-y-0 lg:divide-x divide-[#1F2937]">
        {[
          {
            label: 'Contacts in Queue',
            value: String(kpis.contactsInQueue),
            sub: `${kpis.activeContacts} active now`,
            tone: kpis.contactsInQueue > 3 ? 'text-[#FBBF24]' : 'text-[#F1F5F9]',
          },
          {
            label: 'Service Level',
            value: `${kpis.serviceLevelPct}%`,
            sub: 'Target 90%',
            tone:
              kpis.serviceLevelPct < 85
                ? 'text-[#EF4444]'
                : kpis.serviceLevelPct < 92
                ? 'text-[#FBBF24]'
                : 'text-[#4ADE80]',
          },
          {
            label: 'Available Agents',
            value: `${kpis.availableAgents}/${kpis.totalAgents}`,
            sub: 'Ready for routing',
            tone: 'text-[#F1F5F9]',
          },
          {
            label: 'Avg Handle Time',
            value: formatDuration(kpis.avgHandleSeconds),
            sub: 'Rolling today',
            tone: 'text-[#F1F5F9]',
          },
          {
            label: 'Abandoned Today',
            value: String(kpis.abandonedToday),
            sub: 'Across all queues',
            tone: kpis.abandonedToday > 10 ? 'text-[#EF4444]' : 'text-[#CBD5E1]',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="px-4 py-3.5">
            <div className="text-xs text-[#94A3B8]">{kpi.label}</div>
            <div className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${kpi.tone}`}>
              {kpi.value}
            </div>
            <div className="text-xs text-[#64748B] mt-0.5">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Threshold Alerts */}
      {alerts.length > 0 && (
        <div className="bg-[#111827] border border-[#1F2937] rounded-md p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FBBF24]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Active Threshold Alerts ({alerts.length})
          </div>
          <div className="divide-y divide-[#1F2937]">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className="py-1.5 flex items-center justify-between gap-4 text-xs"
              >
                <span className="text-[#E2E8F0]">{alert.text}</span>
                <span
                  className={`font-medium shrink-0 ${
                    alert.severity === 'critical' ? 'text-[#EF4444]' : 'text-[#FBBF24]'
                  }`}
                >
                  {alert.severity === 'critical' ? 'SLA Breach' : 'Warning'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Monitoring Console */}
      {monitoredInteractions.length > 0 && (
        <div className="bg-[#111827] border border-[#263244] rounded-md p-4 space-y-3">
          <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
            Live Monitoring Sessions ({monitoredInteractions.length})
          </h2>
          <div className="space-y-3">
            {monitoredInteractions.map((inter) => {
              const agent = agents.find((a) => a.id === inter.assignedAgentId);
              const contact = contactMap.get(inter.contactId);
              const draft = whisperDraft[inter.id] ?? '';
              return (
                <div
                  key={inter.id}
                  className="p-3 rounded-md bg-[#0B0F17] border border-[#1F2937] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="text-xs space-y-0.5">
                    <div className="text-[#F1F5F9] font-medium">
                      {agent?.name ?? 'Unassigned'} handling {contact?.name ?? 'Caller'}
                      <span className="text-[#64748B] font-mono"> ({inter.id})</span>
                    </div>
                    <div className="text-[#94A3B8]">
                      Mode:{' '}
                      <span className="text-[#FBBF24] font-medium capitalize">
                        {inter.monitorMode}
                      </span>{' '}
                      · {CHANNEL_META[inter.channel].label} ·{' '}
                      {formatDuration(
                        Math.floor((now - (inter.answeredAt ?? inter.queuedAt)) / 1000)
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {inter.monitorMode === 'whisper' && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!draft.trim()) return;
                          onSendWhisperNote(inter.id, draft.trim());
                          setWhisperDraft((prev) => ({ ...prev, [inter.id]: '' }));
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={draft}
                          onChange={(e) =>
                            setWhisperDraft((prev) => ({ ...prev, [inter.id]: e.target.value }))
                          }
                          placeholder="Coach agent privately..."
                          className="px-2.5 py-1.5 rounded bg-[#111827] border border-[#263244] text-xs text-[#F1F5F9] w-52"
                        />
                        <button
                          type="submit"
                          className="px-2.5 py-1.5 rounded bg-[#F59E0B] text-[#0B0F17] text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          Send
                        </button>
                      </form>
                    )}
                    <button
                      type="button"
                      onClick={() => onSetMonitorMode(inter.id, 'none')}
                      className="px-3 py-1.5 rounded bg-[#111827] border border-[#263244] text-xs text-[#E2E8F0] hover:bg-[#161F30] whitespace-nowrap shrink-0"
                    >
                      Stop Monitoring
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Agent Adherence & Intervention Table */}
      <div className="bg-[#111827] border border-[#1F2937] rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1F2937] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-semibold text-[#F1F5F9] mr-2">
              Live Agents
            </h2>
            {(['all', 'available', 'busy', 'acw', 'lunch', 'offline'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStateFilter(st)}
                className={`px-2 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                  stateFilter === st
                    ? 'bg-[#1F2937] text-[#F1F5F9] font-medium'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {st === 'all' ? 'All' : AGENT_STATE_META[st].label}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter agent, team, ext..."
            className="px-3 py-1.5 rounded-md bg-[#0B0F17] border border-[#263244] text-xs text-[#F1F5F9] placeholder-[#64748B] w-52"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1F2937] text-xs text-[#94A3B8]">
                <th className="py-2.5 px-4 font-medium">Agent</th>
                <th className="py-2.5 px-3 font-medium">State</th>
                <th className="py-2.5 px-3 font-medium text-right">Duration</th>
                <th className="py-2.5 px-3 font-medium">Active Interaction</th>
                <th className="py-2.5 px-3 font-medium text-right">Handled</th>
                <th className="py-2.5 px-3 font-medium text-right">AHT</th>
                <th className="py-2.5 px-3 font-medium">Monitor Controls</th>
                <th className="py-2.5 px-4 font-medium text-right">Force State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2937] text-xs">
              {filteredAgents.map((agent) => {
                const activeInt = agent.activeInteractionId
                  ? interactionMap.get(agent.activeInteractionId)
                  : undefined;
                const activeSkill = activeInt ? skillMap.get(activeInt.skillId) : undefined;
                const activeContact = activeInt ? contactMap.get(activeInt.contactId) : undefined;
                const meta = AGENT_STATE_META[agent.state];
                const stateSec = Math.floor((now - agent.stateChangedAt) / 1000);
                const canMonitor =
                  activeInt && (activeInt.status === 'active' || activeInt.status === 'hold');

                return (
                  <tr key={agent.id} className="h-11 hover:bg-[#161F30]/50">
                    <td className="px-4 py-2">
                      <div className="font-medium text-[#F1F5F9]">{agent.name}</div>
                      <div className="text-[#64748B]">
                        {agent.team} · ext {agent.extension}
                      </div>
                    </td>
                    <td className={`px-3 py-2 font-medium whitespace-nowrap ${meta.colorClass}`}>
                      {meta.label}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[#CBD5E1]">
                      {formatDuration(stateSec)}
                    </td>
                    <td className="px-3 py-2">
                      {activeInt ? (
                        <div>
                          <div className="text-[#E2E8F0]">
                            {activeContact?.name ?? 'Caller'}
                          </div>
                          <div className="text-[#64748B]">
                            {CHANNEL_META[activeInt.channel].label} ·{' '}
                            {activeSkill?.code ?? activeInt.skillId}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[#475569]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[#F1F5F9]">
                      {agent.handledToday}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[#94A3B8]">
                      {agent.avgHandleSeconds > 0 ? formatDuration(agent.avgHandleSeconds) : '—'}
                    </td>
                    <td className="px-3 py-2">
                      {canMonitor && activeInt ? (
                        <div className="flex items-center gap-1">
                          {(
                            [
                              { mode: 'listen', label: 'Listen', Icon: Ear },
                              { mode: 'whisper', label: 'Whisper', Icon: MessageSquare },
                              { mode: 'barge', label: 'Barge', Icon: Users },
                            ] as const
                          ).map(({ mode, label, Icon }) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() =>
                                onSetMonitorMode(
                                  activeInt.id,
                                  activeInt.monitorMode === mode ? 'none' : mode
                                )
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-xs transition-colors whitespace-nowrap shrink-0 ${
                                activeInt.monitorMode === mode
                                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#FBBF24]'
                                  : 'bg-[#0B0F17] border-[#263244] text-[#CBD5E1] hover:text-[#F1F5F9]'
                              }`}
                            >
                              <Icon className="w-3 h-3" />
                              {label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => onTakeOverInteraction(activeInt.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border bg-[#0B0F17] border-[#263244] text-[#CBD5E1] hover:text-[#F1F5F9] whitespace-nowrap shrink-0"
                          >
                            <PhoneForwarded className="w-3 h-3" />
                            Take Over
                          </button>
                        </div>
                      ) : (
                        <span className="text-[#475569]">No live call</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <select
                        aria-label={`Force state for ${agent.name}`}
                        value={agent.state}
                        onChange={(e) =>
                          onForceAgentState(agent.id, e.target.value as AgentState)
                        }
                        className="px-2 py-1 rounded bg-[#0B0F17] border border-[#263244] text-xs text-[#E2E8F0]"
                      >
                        <option value="available">Available</option>
                        <option value="lunch">Lunch</option>
                        <option value="training">Training</option>
                        <option value="offline">Offline</option>
                        {agent.state === 'busy' && <option value="busy">On Interaction</option>}
                        {agent.state === 'acw' && <option value="acw">Wrap-Up</option>}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Activity Feed */}
      <div className="bg-[#111827] border border-[#1F2937] rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1F2937] flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
            Supervisor Action Log
          </h2>
          <span className="text-xs text-[#64748B] font-mono tabular-nums">
            {supervisorLog.length} events
          </span>
        </div>
        <div className="divide-y divide-[#1F2937] max-h-60 overflow-y-auto">
          {supervisorLog.map((evt) => (
            <div
              key={evt.id}
              className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <span className="font-medium text-[#F1F5F9]">{evt.action}</span>
                <span aria-hidden="true" className="text-[#475569]"> · </span>
                <span className="text-[#CBD5E1]">{evt.target}</span>
                <span aria-hidden="true" className="text-[#475569]"> · </span>
                <span className="text-[#94A3B8]">{evt.detail}</span>
              </div>
              <div className="text-[#64748B] shrink-0">
                <span>{evt.actor}</span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums">
                  {formatRelativeTime(evt.timestamp, now)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
