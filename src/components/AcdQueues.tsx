import React, { useMemo, useState } from 'react';
import { AcDSkill, Agent, Interaction, MediaChannel } from '../types';
import { computeSkillMetrics, formatDuration } from '../lib/routing';
import { ChannelIcon, CHANNEL_META } from './shared/StatusHelpers';
import { Edit2, Plus, Trash2, X } from 'lucide-react';

interface AcdQueuesProps {
  now: number;
  skills: AcDSkill[];
  agents: Agent[];
  interactions: Interaction[];
  onSaveSkill: (skill: AcDSkill) => void;
  onDeleteSkill: (skillId: string) => void;
  onToggleSkillActive: (skillId: string) => void;
  onCycleProficiency: (agentId: string, skillId: string) => void;
}

const EMPTY_SKILL: Omit<AcDSkill, 'id' | 'handledToday' | 'abandonedToday' | 'metSlaToday'> = {
  name: '',
  code: '',
  channel: 'voice',
  basePriority: 5,
  slaTargetSeconds: 30,
  ringTimeoutSeconds: 20,
  maxSecondsACW: 45,
  active: true,
};

export function AcdQueues({
  now,
  skills,
  agents,
  interactions,
  onSaveSkill,
  onDeleteSkill,
  onToggleSkillActive,
  onCycleProficiency,
}: AcdQueuesProps) {
  const [sortBy, setSortBy] = useState<'priority' | 'waiting' | 'sla' | 'name'>('priority');
  const [channelFilter, setChannelFilter] = useState<'all' | MediaChannel>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_SKILL);
  const [formError, setFormError] = useState('');

  const rows = useMemo(() => {
    const filtered = skills.filter((s) => channelFilter === 'all' || s.channel === channelFilter);
    const enriched = filtered.map((skill) => ({
      skill,
      metrics: computeSkillMetrics(skill, agents, interactions, now),
    }));

    enriched.sort((a, b) => {
      if (sortBy === 'priority') return b.skill.basePriority - a.skill.basePriority;
      if (sortBy === 'waiting') return b.metrics.waitingCount - a.metrics.waitingCount;
      if (sortBy === 'sla') return a.metrics.slaPct - b.metrics.slaPct;
      return a.skill.name.localeCompare(b.skill.name);
    });
    return enriched;
  }, [skills, agents, interactions, now, sortBy, channelFilter]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_SKILL);
    setFormError('');
    setDrawerOpen(true);
  };

  const openEdit = (skill: AcDSkill) => {
    setEditingId(skill.id);
    setForm({
      name: skill.name,
      code: skill.code,
      channel: skill.channel,
      basePriority: skill.basePriority,
      slaTargetSeconds: skill.slaTargetSeconds,
      ringTimeoutSeconds: skill.ringTimeoutSeconds,
      maxSecondsACW: skill.maxSecondsACW,
      active: skill.active,
    });
    setFormError('');
    setDrawerOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim()) {
      setFormError('Skill name and routing code are required.');
      return;
    }
    const existing = editingId ? skills.find((s) => s.id === editingId) : undefined;
    const saved: AcDSkill = {
      id: existing?.id ?? `sk-${form.channel}-${Date.now().toString(36)}`,
      name: form.name.trim(),
      code: form.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
      channel: form.channel,
      basePriority: Math.min(10, Math.max(1, Number(form.basePriority) || 1)),
      slaTargetSeconds: Math.max(5, Number(form.slaTargetSeconds) || 30),
      ringTimeoutSeconds: Math.max(5, Number(form.ringTimeoutSeconds) || 20),
      maxSecondsACW: Math.max(0, Number(form.maxSecondsACW) || 45),
      active: form.active,
      handledToday: existing?.handledToday ?? 0,
      abandonedToday: existing?.abandonedToday ?? 0,
      metSlaToday: existing?.metSlaToday ?? 0,
    };
    onSaveSkill(saved);
    setDrawerOpen(false);
  };

  return (
    <div className="h-full overflow-y-auto p-5 lg:p-6 space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-[#111827] border border-[#1F2937] rounded-md p-1">
            {(['all', 'voice', 'chat', 'email', 'sms', 'voicemail'] as const).map((ch) => (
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
                {ch === 'all' ? 'All Media' : CHANNEL_META[ch].label}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort queues"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-3 py-1.5 text-xs rounded-md bg-[#111827] border border-[#1F2937] text-[#E2E8F0]"
          >
            <option value="priority">Sort: Priority</option>
            <option value="waiting">Sort: Waiting</option>
            <option value="sla">Sort: Lowest SLA</option>
            <option value="name">Sort: Name</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          New ACD Skill
        </button>
      </div>

      {/* Skills Table */}
      <div className="bg-[#111827] border border-[#1F2937] rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1F2937] flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
            Routing Skills &amp; Queue Thresholds
          </h2>
          <span className="text-xs text-[#94A3B8] font-mono tabular-nums">
            {rows.length} skills
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1F2937] text-xs text-[#94A3B8]">
                <th className="py-2.5 px-4 font-medium">Skill</th>
                <th className="py-2.5 px-3 font-medium">Media</th>
                <th className="py-2.5 px-3 font-medium text-right">Priority</th>
                <th className="py-2.5 px-3 font-medium text-right">Waiting</th>
                <th className="py-2.5 px-3 font-medium text-right">Longest Wait</th>
                <th className="py-2.5 px-3 font-medium text-right">SLA %</th>
                <th className="py-2.5 px-3 font-medium text-right">Staffing</th>
                <th className="py-2.5 px-3 font-medium text-right">Max ACW</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2937] text-xs">
              {rows.map(({ skill, metrics }) => (
                <tr
                  key={skill.id}
                  className="h-10 hover:bg-[#161F30]/60 transition-colors"
                >
                  <td className="px-4 py-2">
                    <div className="font-medium text-[#F1F5F9]">{skill.name}</div>
                    <div className="font-mono text-[#64748B]">{skill.code}</div>
                  </td>
                  <td className="px-3 py-2 text-[#CBD5E1]">
                    <span className="inline-flex items-center gap-1.5">
                      <ChannelIcon channel={skill.channel} className="w-3.5 h-3.5 text-[#94A3B8]" />
                      {CHANNEL_META[skill.channel].label}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-[#FBBF24]">
                    P{skill.basePriority}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-[#F1F5F9]">
                    {metrics.waitingCount}
                  </td>
                  <td
                    className={`px-3 py-2 text-right font-mono tabular-nums ${
                      metrics.slaBreached ? 'text-[#EF4444]' : 'text-[#CBD5E1]'
                    }`}
                  >
                    {formatDuration(metrics.longestWaitSec)}
                    <span className="text-[#64748B]"> / {skill.slaTargetSeconds}s</span>
                  </td>
                  <td
                    className={`px-3 py-2 text-right font-mono tabular-nums ${
                      metrics.slaPct < 85
                        ? 'text-[#EF4444]'
                        : metrics.slaPct < 92
                        ? 'text-[#FBBF24]'
                        : 'text-[#4ADE80]'
                    }`}
                  >
                    {metrics.slaPct}%
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-[#CBD5E1]">
                    {metrics.availableAgents} avail / {metrics.assignedAgents}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-[#94A3B8]">
                    {skill.maxSecondsACW}s
                  </td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => onToggleSkillActive(skill.id)}
                      className={`font-medium ${
                        skill.active ? 'text-[#4ADE80]' : 'text-[#64748B]'
                      }`}
                    >
                      {skill.active ? 'Active' : 'Paused'}
                    </button>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(skill)}
                        aria-label={`Edit ${skill.name}`}
                        className="p-1 text-[#94A3B8] hover:text-[#F1F5F9]"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSkill(skill.id)}
                        aria-label={`Delete ${skill.name}`}
                        className="p-1 text-[#94A3B8] hover:text-[#EF4444]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Agent Proficiency Matrix */}
      <div className="bg-[#111827] border border-[#1F2937] rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1F2937] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
              Agent Skill Proficiency Matrix
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Click any cell to cycle routing proficiency (Unassigned · L1 Trainee · L2 Standard · L3 Specialist).
            </p>
          </div>
          <span className="text-xs text-[#94A3B8]">
            Highest proficiency routes first; ties break by longest idle.
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1F2937] text-xs text-[#94A3B8]">
                <th className="py-2.5 px-4 font-medium min-w-[180px]">Agent</th>
                {skills.map((s) => (
                  <th
                    key={s.id}
                    className="py-2.5 px-2 font-medium text-center font-mono whitespace-nowrap"
                  >
                    {s.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2937] text-xs">
              {agents.map((agent) => (
                <tr key={agent.id} className="h-10 hover:bg-[#161F30]/50">
                  <td className="px-4 py-2">
                    <div className="font-medium text-[#F1F5F9]">{agent.name}</div>
                    <div className="text-[#64748B]">
                      {agent.team} · ext {agent.extension}
                    </div>
                  </td>
                  {skills.map((skill) => {
                    const level = agent.proficiencies[skill.id];
                    return (
                      <td key={skill.id} className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => onCycleProficiency(agent.id, skill.id)}
                          className={`w-14 py-1 rounded font-mono font-medium transition-colors border ${
                            level === 3
                              ? 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#FBBF24]'
                              : level === 2
                              ? 'bg-[#38BDF8]/10 border-[#38BDF8]/40 text-[#7DD3FC]'
                              : level === 1
                              ? 'bg-[#161F30] border-[#334155] text-[#CBD5E1]'
                              : 'bg-[#0B0F17] border-[#1F2937] text-[#475569] hover:text-[#94A3B8]'
                          }`}
                        >
                          {level ? `L${level}` : '—'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Skill Create/Edit Modal */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-md bg-[#111827] border border-[#263244] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#1F2937] flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
                {editingId ? 'Edit ACD Skill' : 'Create ACD Skill'}
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">Skill Name</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Regional Fiber Dispatch"
                    className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-sm text-[#F1F5F9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">Routing Code</label>
                  <input
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="VOICE_DISPATCH"
                    className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-sm font-mono text-[#F1F5F9]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">Channel</label>
                  <select
                    value={form.channel}
                    onChange={(e) =>
                      setForm({ ...form, channel: e.target.value as MediaChannel })
                    }
                    className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-sm text-[#F1F5F9]"
                  >
                    <option value="voice">Voice</option>
                    <option value="chat">Chat</option>
                    <option value="email">Email</option>
                    <option value="sms">SMS</option>
                    <option value="voicemail">Voicemail</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">Priority (1–10)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={form.basePriority}
                    onChange={(e) =>
                      setForm({ ...form, basePriority: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-sm font-mono tabular-nums text-[#F1F5F9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">SLA Target (s)</label>
                  <input
                    type="number"
                    min={5}
                    value={form.slaTargetSeconds}
                    onChange={(e) =>
                      setForm({ ...form, slaTargetSeconds: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-sm font-mono tabular-nums text-[#F1F5F9]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">Ring Timeout (s)</label>
                  <input
                    type="number"
                    min={5}
                    value={form.ringTimeoutSeconds}
                    onChange={(e) =>
                      setForm({ ...form, ringTimeoutSeconds: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-sm font-mono tabular-nums text-[#F1F5F9]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">Max ACW (s)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.maxSecondsACW}
                    onChange={(e) =>
                      setForm({ ...form, maxSecondsACW: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-sm font-mono tabular-nums text-[#F1F5F9]"
                  />
                </div>
              </div>

              {formError && <p className="text-xs text-[#FCA5A5]">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1F2937]">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="px-3.5 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-xs font-medium text-[#E2E8F0]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] text-xs font-semibold"
                >
                  Save Skill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
