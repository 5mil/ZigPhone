import React, { useMemo, useRef, useState } from 'react';
import {
  AcDSkill,
  CrmContact,
  IvrEdge,
  IvrFlow,
  IvrNode,
  IvrNodeType,
} from '../types';
import { evaluateIvrFlow, IvrTraceResult } from '../lib/routing';
import {
  Clock,
  GitBranch,
  Hash,
  MessageSquare,
  PhoneIncoming,
  Play,
  Plus,
  Route,
  Search,
  Trash2,
  Voicemail,
} from 'lucide-react';

interface IvrStudioProps {
  flows: IvrFlow[];
  activeFlowId: string;
  skills: AcDSkill[];
  contacts: CrmContact[];
  onSelectFlow: (flowId: string) => void;
  onCreateFlow: () => void;
  onUpdateFlow: (flow: IvrFlow) => void;
  onDispatchFromIvr: (contactId: string, skillId: string, ivrPath: string[]) => void;
}

const NODE_W = 192;
const NODE_H = 74;

const NODE_META: Record<IvrNodeType, { label: string; colorClass: string; Icon: React.FC<{ className?: string }> }> = {
  start: { label: 'Entry', colorClass: 'text-[#4ADE80]', Icon: PhoneIncoming },
  schedule: { label: 'Hours', colorClass: 'text-[#FBBF24]', Icon: Clock },
  greeting: { label: 'TTS Prompt', colorClass: 'text-[#7DD3FC]', Icon: MessageSquare },
  menu: { label: 'DTMF Menu', colorClass: 'text-[#F59E0B]', Icon: Hash },
  crm_lookup: { label: 'CRM Lookup', colorClass: 'text-[#38BDF8]', Icon: Search },
  condition: { label: 'Condition', colorClass: 'text-[#FBBF24]', Icon: GitBranch },
  queue: { label: 'ACD Queue', colorClass: 'text-[#4ADE80]', Icon: Route },
  voicemail: { label: 'Voicemail', colorClass: 'text-[#94A3B8]', Icon: Voicemail },
};

const PALETTE_TYPES: IvrNodeType[] = [
  'schedule',
  'greeting',
  'menu',
  'crm_lookup',
  'condition',
  'queue',
  'voicemail',
];

export function IvrStudio({
  flows,
  activeFlowId,
  skills,
  contacts,
  onSelectFlow,
  onCreateFlow,
  onUpdateFlow,
  onDispatchFromIvr,
}: IvrStudioProps) {
  const activeFlow = flows.find((f) => f.id === activeFlowId) ?? flows[0];
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    activeFlow?.nodes[0]?.id ?? null
  );
  const [dragging, setDragging] = useState<{
    nodeId: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const [testContactId, setTestContactId] = useState(contacts[0]?.id ?? '');
  const [testAfterHours, setTestAfterHours] = useState(false);
  const [testDtmf, setTestDtmf] = useState('1');
  const [trace, setTrace] = useState<IvrTraceResult | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  const selectedNode = activeFlow?.nodes.find((n) => n.id === selectedNodeId) ?? null;

  const nodeMap = useMemo(
    () => new Map((activeFlow?.nodes ?? []).map((n) => [n.id, n])),
    [activeFlow]
  );

  const visitedNodes = useMemo(() => new Set(trace?.visitedNodeIds ?? []), [trace]);
  const visitedEdges = useMemo(() => new Set(trace?.visitedEdgeIds ?? []), [trace]);

  const updateNode = (nodeId: string, updater: (n: IvrNode) => IvrNode) => {
    if (!activeFlow) return;
    onUpdateFlow({
      ...activeFlow,
      updatedAt: Date.now(),
      nodes: activeFlow.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
    });
  };

  const addNode = (type: IvrNodeType) => {
    if (!activeFlow) return;
    const id = `n-${Date.now().toString(36)}`;
    const newNode: IvrNode = {
      id,
      type,
      title: `New ${NODE_META[type].label}`,
      x: 340 + (activeFlow.nodes.length % 4) * 50,
      y: 120 + (activeFlow.nodes.length % 3) * 90,
      config:
        type === 'queue'
          ? { skillId: skills[0]?.id }
          : type === 'schedule'
          ? { hoursLabel: 'Mon–Fri 08:00–18:00' }
          : type === 'menu'
          ? { prompt: 'Press 1 for Support, 2 for Billing.', timeoutSeconds: 8 }
          : type === 'condition'
          ? { conditionField: 'tier', conditionValue: 'Enterprise' }
          : type === 'voicemail'
          ? { mailbox: 'general', skillId: skills.find((s) => s.channel === 'voicemail')?.id }
          : { prompt: 'Welcome to Zigline support.' },
      edges: [],
    };
    onUpdateFlow({
      ...activeFlow,
      updatedAt: Date.now(),
      nodes: [...activeFlow.nodes, newNode],
    });
    setSelectedNodeId(id);
  };

  const deleteNode = (nodeId: string) => {
    if (!activeFlow) return;
    onUpdateFlow({
      ...activeFlow,
      updatedAt: Date.now(),
      nodes: activeFlow.nodes
        .filter((n) => n.id !== nodeId)
        .map((n) => ({
          ...n,
          edges: n.edges.filter((e) => e.targetNodeId !== nodeId),
        })),
    });
    setSelectedNodeId(null);
    setTrace(null);
  };

  const addEdge = (sourceId: string) => {
    if (!activeFlow) return;
    const fallbackTarget = activeFlow.nodes.find((n) => n.id !== sourceId)?.id;
    if (!fallbackTarget) return;
    const edge: IvrEdge = {
      id: `e-${Date.now().toString(36)}`,
      label: 'default',
      targetNodeId: fallbackTarget,
    };
    updateNode(sourceId, (n) => ({ ...n, edges: [...n.edges, edge] }));
  };

  const handlePointerDown = (e: React.PointerEvent, node: IvrNode) => {
    e.stopPropagation();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSelectedNodeId(node.id);
    setDragging({
      nodeId: node.id,
      offsetX: e.clientX - rect.left - node.x,
      offsetY: e.clientY - rect.top - node.y,
    });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging || !canvasRef.current || !activeFlow) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nextX = Math.max(16, Math.min(1040, Math.round(e.clientX - rect.left - dragging.offsetX)));
    const nextY = Math.max(16, Math.min(480, Math.round(e.clientY - rect.top - dragging.offsetY)));
    updateNode(dragging.nodeId, (n) => ({ ...n, x: nextX, y: nextY }));
  };

  const handlePointerUp = () => {
    setDragging(null);
  };

  const runTrace = () => {
    if (!activeFlow) return;
    const contact = contacts.find((c) => c.id === testContactId) ?? null;
    const result = evaluateIvrFlow(activeFlow, {
      contact,
      afterHours: testAfterHours,
      dtmfDigit: testDtmf,
    });
    setTrace(result);
  };

  const handleDispatchTrace = () => {
    if (!trace || !trace.finalSkillId || !testContactId) return;
    onDispatchFromIvr(testContactId, trace.finalSkillId, trace.visitedNodeIds);
  };

  if (!activeFlow) return null;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Studio Sub-Toolbar */}
      <div className="px-5 py-3 border-b border-[#1F2937] bg-[#111827] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[#0B0F17] border border-[#1F2937] rounded-md p-1">
            {flows.map((flow) => (
              <button
                key={flow.id}
                type="button"
                onClick={() => {
                  onSelectFlow(flow.id);
                  setSelectedNodeId(flow.nodes[0]?.id ?? null);
                  setTrace(null);
                }}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  flow.id === activeFlow.id
                    ? 'bg-[#1F2937] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {flow.name}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onCreateFlow}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#0B0F17] border border-[#263244] text-xs text-[#E2E8F0] hover:bg-[#161F30] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Flow
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-[#64748B] mr-1">Add Node:</span>
          {PALETTE_TYPES.map((type) => {
            const { label } = NODE_META[type];
            return (
              <button
                key={type}
                type="button"
                onClick={() => addNode(type)}
                className="px-2.5 py-1 rounded bg-[#0B0F17] hover:bg-[#161F30] border border-[#263244] text-xs text-[#CBD5E1] transition-colors whitespace-nowrap shrink-0"
              >
                + {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Canvas + Inspector Split */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] min-h-0">
        {/* Draggable Node Canvas */}
        <div className="overflow-auto bg-[#0B0F17] relative min-h-[460px]">
          <div
            ref={canvasRef}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="relative w-[1260px] h-[580px]"
            style={{
              backgroundImage:
                'radial-gradient(circle, rgba(148,163,184,0.12) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          >
            {/* SVG Edges */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none">
              <defs>
                <marker
                  id="arrow-default"
                  markerWidth="8"
                  markerHeight="8"
                  refX="6"
                  refY="3"
                  orient="auto"
                >
                  <path d="M0,0 L0,6 L6,3 z" fill="#475569" />
                </marker>
                <marker
                  id="arrow-active"
                  markerWidth="8"
                  markerHeight="8"
                  refX="6"
                  refY="3"
                  orient="auto"
                >
                  <path d="M0,0 L0,6 L6,3 z" fill="#F59E0B" />
                </marker>
              </defs>
              {activeFlow.nodes.map((source) =>
                source.edges.map((edge) => {
                  const target = nodeMap.get(edge.targetNodeId);
                  if (!target) return null;
                  const x1 = source.x + NODE_W;
                  const y1 = source.y + NODE_H / 2;
                  const x2 = target.x;
                  const y2 = target.y + NODE_H / 2;
                  const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);
                  const isActive = visitedEdges.has(edge.id);
                  const midX = (x1 + x2) / 2;
                  const midY = (y1 + y2) / 2 - 8;

                  return (
                    <g key={edge.id}>
                      <path
                        d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2 - 2} ${y2}`}
                        fill="none"
                        stroke={isActive ? '#F59E0B' : '#334155'}
                        strokeWidth={isActive ? 2.5 : 1.5}
                        markerEnd={isActive ? 'url(#arrow-active)' : 'url(#arrow-default)'}
                      />
                      <text
                        x={midX}
                        y={midY}
                        textAnchor="middle"
                        className="font-mono text-[10px]"
                        fill={isActive ? '#FBBF24' : '#94A3B8'}
                      >
                        {edge.label}
                      </text>
                    </g>
                  );
                })
              )}
            </svg>

            {/* Nodes */}
            {activeFlow.nodes.map((node) => {
              const meta = NODE_META[node.type];
              const Icon = meta.Icon;
              const isSelected = node.id === selectedNodeId;
              const isVisited = visitedNodes.has(node.id);
              const targetSkill = node.config.skillId
                ? skills.find((s) => s.id === node.config.skillId)
                : undefined;

              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => handlePointerDown(e, node)}
                  style={{
                    transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
                    width: NODE_W,
                    height: NODE_H,
                  }}
                  className={`absolute top-0 left-0 rounded-md p-2.5 border select-none cursor-grab active:cursor-grabbing transition-colors ${
                    isSelected
                      ? 'bg-[#161F30] border-[#F59E0B]'
                      : isVisited
                      ? 'bg-[#161F30] border-[#F59E0B]/70'
                      : 'bg-[#111827] border-[#263244] hover:border-[#475569]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${meta.colorClass}`}>
                      <Icon className="w-3 h-3 shrink-0" />
                      {meta.label}
                    </span>
                    <span className="font-mono text-[10px] text-[#64748B] truncate">
                      {node.edges.length > 0 ? `${node.edges.length} out` : 'end'}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[#F1F5F9] truncate mt-1">
                    {node.title}
                  </div>
                  <div className="text-[11px] text-[#94A3B8] truncate mt-0.5 font-mono">
                    {targetSkill
                      ? targetSkill.code
                      : node.config.hoursLabel ??
                        node.config.number ??
                        node.config.conditionValue ??
                        node.config.mailbox ??
                        node.config.prompt ??
                        'Configured'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Panel: Node Inspector & Flow Tester */}
        <aside className="border-t xl:border-t-0 xl:border-l border-[#1F2937] bg-[#111827] flex flex-col min-h-0 overflow-y-auto divide-y divide-[#1F2937]">
          {/* Node Inspector */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
                Node Inspector
              </h3>
              {selectedNode && selectedNode.type !== 'start' && (
                <button
                  type="button"
                  onClick={() => deleteNode(selectedNode.id)}
                  className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#EF4444]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              )}
            </div>

            {!selectedNode ? (
              <p className="text-xs text-[#64748B]">Select a node on the canvas to inspect or edit.</p>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-[#94A3B8] mb-1">Label</label>
                  <input
                    type="text"
                    value={selectedNode.title}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({ ...n, title: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
                  />
                </div>

                {(selectedNode.type === 'greeting' ||
                  selectedNode.type === 'menu' ||
                  selectedNode.type === 'crm_lookup') && (
                  <div>
                    <label className="block text-[#94A3B8] mb-1">Prompt / Action Note</label>
                    <textarea
                      rows={2}
                      value={selectedNode.config.prompt ?? ''}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({
                          ...n,
                          config: { ...n.config, prompt: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9] resize-none"
                    />
                  </div>
                )}

                {selectedNode.type === 'schedule' && (
                  <div>
                    <label className="block text-[#94A3B8] mb-1">Business Hours Rule</label>
                    <input
                      type="text"
                      value={selectedNode.config.hoursLabel ?? ''}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({
                          ...n,
                          config: { ...n.config, hoursLabel: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
                    />
                  </div>
                )}

                {selectedNode.type === 'condition' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[#94A3B8] mb-1">Field</label>
                      <select
                        value={selectedNode.config.conditionField ?? 'tier'}
                        onChange={(e) =>
                          updateNode(selectedNode.id, (n) => ({
                            ...n,
                            config: {
                              ...n.config,
                              conditionField: e.target.value as 'tier' | 'region' | 'afterHours',
                            },
                          }))
                        }
                        className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
                      >
                        <option value="tier">Account Tier</option>
                        <option value="region">Region</option>
                        <option value="afterHours">After Hours</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[#94A3B8] mb-1">Equals</label>
                      <input
                        type="text"
                        value={selectedNode.config.conditionValue ?? ''}
                        onChange={(e) =>
                          updateNode(selectedNode.id, (n) => ({
                            ...n,
                            config: { ...n.config, conditionValue: e.target.value },
                          }))
                        }
                        className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
                      />
                    </div>
                  </div>
                )}

                {(selectedNode.type === 'queue' || selectedNode.type === 'voicemail') && (
                  <div>
                    <label className="block text-[#94A3B8] mb-1">Target ACD Skill</label>
                    <select
                      value={selectedNode.config.skillId ?? ''}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({
                          ...n,
                          config: { ...n.config, skillId: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
                    >
                      {skills.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Outgoing Edges */}
                {selectedNode.type !== 'queue' && selectedNode.type !== 'voicemail' && (
                  <div className="pt-2 border-t border-[#1F2937] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[#CBD5E1] font-medium">Outgoing Branches</span>
                      <button
                        type="button"
                        onClick={() => addEdge(selectedNode.id)}
                        className="text-[#F59E0B] hover:text-[#FBBF24] font-medium"
                      >
                        + Add Branch
                      </button>
                    </div>
                    {selectedNode.edges.map((edge) => (
                      <div key={edge.id} className="grid grid-cols-[90px_minmax(0,1fr)_24px] gap-1.5 items-center">
                        <input
                          type="text"
                          value={edge.label}
                          onChange={(e) =>
                            updateNode(selectedNode.id, (n) => ({
                              ...n,
                              edges: n.edges.map((x) =>
                                x.id === edge.id ? { ...x, label: e.target.value } : x
                              ),
                            }))
                          }
                          className="px-2 py-1 rounded bg-[#0B0F17] border border-[#263244] font-mono text-[#FBBF24]"
                        />
                        <select
                          value={edge.targetNodeId}
                          onChange={(e) =>
                            updateNode(selectedNode.id, (n) => ({
                              ...n,
                              edges: n.edges.map((x) =>
                                x.id === edge.id ? { ...x, targetNodeId: e.target.value } : x
                              ),
                            }))
                          }
                          className="px-2 py-1 rounded bg-[#0B0F17] border border-[#263244] text-[#E2E8F0] truncate"
                        >
                          {activeFlow.nodes
                            .filter((n) => n.id !== selectedNode.id)
                            .map((n) => (
                              <option key={n.id} value={n.id}>
                                {n.title}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            updateNode(selectedNode.id, (n) => ({
                              ...n,
                              edges: n.edges.filter((x) => x.id !== edge.id),
                            }))
                          }
                          aria-label="Remove branch"
                          className="text-[#64748B] hover:text-[#EF4444] text-center"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Step-by-Step Flow Tester */}
          <div className="p-4 space-y-3 text-xs">
            <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
              Step-by-Step Flow Tester
            </h3>
            <div>
              <label className="block text-[#94A3B8] mb-1">Simulated Caller (CRM)</label>
              <select
                value={testContactId}
                onChange={(e) => setTestContactId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.tier} · {c.region})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[#94A3B8] mb-1">DTMF Input</label>
                <select
                  value={testDtmf}
                  onChange={(e) => setTestDtmf(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] font-mono text-[#F1F5F9]"
                >
                  <option value="1">1 (Support)</option>
                  <option value="2">2 (Billing)</option>
                  <option value="3">3 (Outage SMS)</option>
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={testAfterHours}
                    onChange={(e) => setTestAfterHours(e.target.checked)}
                    className="accent-[#F59E0B]"
                  />
                  After hours
                </label>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={runTrace}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] font-semibold"
              >
                <Play className="w-3.5 h-3.5" />
                Trace Path
              </button>
              {trace?.finalSkillId && (
                <button
                  type="button"
                  onClick={handleDispatchTrace}
                  className="px-3 py-2 rounded-md bg-[#0B0F17] hover:bg-[#161F30] border border-[#263244] text-[#F1F5F9] font-medium whitespace-nowrap shrink-0"
                >
                  Dispatch Call
                </button>
              )}
            </div>

            {trace && (
              <div className="space-y-1.5 pt-2 border-t border-[#1F2937]">
                {trace.steps.map((step, idx) => (
                  <div key={`${step.nodeId}-${idx}`} className="p-2 rounded bg-[#0B0F17] border border-[#1F2937]">
                    <div className="font-medium text-[#FBBF24]">
                      {idx + 1}. {step.title}
                    </div>
                    <div className="text-[#94A3B8] mt-0.5">{step.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
