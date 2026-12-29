import React, { useMemo, useState } from 'react';
import { AccountTier, CrmContact, CustomerTicket, Interaction } from '../types';
import { formatRelativeTime } from '../lib/routing';
import { CHANNEL_META, INTERACTION_STATUS_LABEL, Monogram } from './shared/StatusHelpers';
import { MessageSquare, PhoneCall, Plus, X } from 'lucide-react';

interface CrmDirectoryProps {
  now: number;
  contacts: CrmContact[];
  interactions: Interaction[];
  onCreateContact: (contact: Omit<CrmContact, 'id' | 'tickets' | 'lastContactedAt'>) => void;
  onUpdateContactNotes: (contactId: string, notes: string) => void;
  onUpdateContactTier: (contactId: string, tier: AccountTier) => void;
  onAddTicket: (contactId: string, title: string, priority: CustomerTicket['priority']) => void;
  onToggleTicketStatus: (contactId: string, ticketId: string) => void;
  onPlaceOutbound: (contactId: string, channel: 'voice' | 'chat') => void;
}

export function CrmDirectory({
  now,
  contacts,
  interactions,
  onCreateContact,
  onUpdateContactNotes,
  onUpdateContactTier,
  onAddTicket,
  onToggleTicketStatus,
  onPlaceOutbound,
}: CrmDirectoryProps) {
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | AccountTier>('all');
  const [selectedId, setSelectedId] = useState<string>(contacts[0]?.id ?? '');
  const [showCreate, setShowCreate] = useState(false);
  const [ticketTitle, setTicketTitle] = useState('');
  const [ticketPriority, setTicketPriority] = useState<CustomerTicket['priority']>('medium');

  const [newContact, setNewContact] = useState({
    name: '',
    company: '',
    phone: '',
    email: '',
    accountNumber: '',
    tier: 'Pro' as AccountTier,
    region: 'US-West',
    notes: '',
  });

  const filtered = useMemo(() => {
    return contacts.filter((c) => {
      if (tierFilter !== 'all' && c.tier !== tierFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.company.toLowerCase().includes(q) ||
          c.accountNumber.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [contacts, tierFilter, search]);

  const selected = contacts.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  const history = useMemo(() => {
    if (!selected) return [];
    return interactions
      .filter((i) => i.contactId === selected.id)
      .sort((a, b) => b.queuedAt - a.queuedAt);
  }, [selected, interactions]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContact.name.trim() || !newContact.company.trim()) return;
    onCreateContact({
      ...newContact,
      name: newContact.name.trim(),
      company: newContact.company.trim(),
      accountNumber:
        newContact.accountNumber.trim() || `AC-${Math.floor(100000 + Math.random() * 900000)}`,
    });
    setNewContact({
      name: '',
      company: '',
      phone: '',
      email: '',
      accountNumber: '',
      tier: 'Pro',
      region: 'US-West',
      notes: '',
    });
    setShowCreate(false);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] h-full min-h-0">
      {/* Left: Directory Table */}
      <div className="flex flex-col min-h-0 p-5 lg:p-6 space-y-4 overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-[#111827] border border-[#1F2937] rounded-md p-1">
              {(['all', 'Enterprise', 'Pro', 'Standard'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    tierFilter === tier
                      ? 'bg-[#1F2937] text-[#F1F5F9]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {tier === 'all' ? 'All Tiers' : tier}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, company, account..."
              className="px-3 py-1.5 rounded-md bg-[#111827] border border-[#263244] text-xs text-[#F1F5F9] placeholder-[#64748B] w-60"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Contact
          </button>
        </div>

        <div className="bg-[#111827] border border-[#1F2937] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1F2937] text-xs text-[#94A3B8]">
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-3 font-medium">Account</th>
                  <th className="py-2.5 px-3 font-medium">Tier</th>
                  <th className="py-2.5 px-3 font-medium">Region</th>
                  <th className="py-2.5 px-3 font-medium text-right">Open Tickets</th>
                  <th className="py-2.5 px-4 font-medium text-right">Last Contact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2937] text-xs">
                {filtered.map((c) => {
                  const openCount = c.tickets.filter((t) => t.status !== 'resolved').length;
                  const active = selected?.id === c.id;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className={`h-11 cursor-pointer transition-colors ${
                        active ? 'bg-[#161F30]' : 'hover:bg-[#161F30]/50'
                      }`}
                    >
                      <td className="px-4 py-2">
                        <div className="font-medium text-[#F1F5F9]">{c.name}</div>
                        <div className="text-[#64748B]">{c.company}</div>
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums text-[#CBD5E1]">
                        {c.accountNumber}
                      </td>
                      <td
                        className={`px-3 py-2 font-medium ${
                          c.tier === 'Enterprise' ? 'text-[#FBBF24]' : 'text-[#CBD5E1]'
                        }`}
                      >
                        {c.tier}
                      </td>
                      <td className="px-3 py-2 text-[#94A3B8]">{c.region}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[#F1F5F9]">
                        {openCount}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-[#64748B]">
                        {formatRelativeTime(c.lastContactedAt, now)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right: Selected Account Inspector */}
      <aside className="border-t xl:border-t-0 xl:border-l border-[#1F2937] bg-[#111827] overflow-y-auto divide-y divide-[#1F2937]">
        {!selected ? (
          <div className="p-6 text-xs text-[#64748B]">Select a customer account to inspect.</div>
        ) : (
          <>
            <div className="p-5 space-y-4">
              <div className="flex items-start gap-3">
                <Monogram name={selected.name} className="w-10 h-10 text-xs" />
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-[#F1F5F9] truncate">
                    {selected.name}
                  </h2>
                  <p className="text-xs text-[#94A3B8] truncate">{selected.company}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPlaceOutbound(selected.id, 'voice')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] text-xs font-semibold"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  Outbound Call
                </button>
                <button
                  type="button"
                  onClick={() => onPlaceOutbound(selected.id, 'chat')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[#0B0F17] hover:bg-[#161F30] border border-[#263244] text-[#F1F5F9] text-xs font-medium"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Open Chat
                </button>
              </div>

              <dl className="grid grid-cols-2 gap-y-2 text-xs">
                <dt className="text-[#64748B]">Account</dt>
                <dd className="text-right font-mono tabular-nums text-[#E2E8F0]">
                  {selected.accountNumber}
                </dd>
                <dt className="text-[#64748B]">Phone</dt>
                <dd className="text-right font-mono tabular-nums text-[#E2E8F0]">
                  {selected.phone}
                </dd>
                <dt className="text-[#64748B]">Email</dt>
                <dd className="text-right text-[#E2E8F0] truncate">{selected.email}</dd>
                <dt className="text-[#64748B]">Tier</dt>
                <dd className="text-right">
                  <select
                    value={selected.tier}
                    onChange={(e) =>
                      onUpdateContactTier(selected.id, e.target.value as AccountTier)
                    }
                    className="px-2 py-0.5 rounded bg-[#0B0F17] border border-[#263244] text-xs text-[#FBBF24]"
                  >
                    <option value="Enterprise">Enterprise</option>
                    <option value="Pro">Pro</option>
                    <option value="Standard">Standard</option>
                  </select>
                </dd>
              </dl>
            </div>

            <div className="p-5">
              <label className="block text-xs font-medium text-[#CBD5E1] mb-2">
                Account Notes
              </label>
              <textarea
                rows={3}
                value={selected.notes}
                onChange={(e) => onUpdateContactNotes(selected.id, e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-[#263244] text-xs leading-relaxed text-[#E2E8F0] resize-none"
              />
            </div>

            <div className="p-5 space-y-3">
              <h3 className="text-xs font-medium text-[#CBD5E1]">
                Tickets ({selected.tickets.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!ticketTitle.trim()) return;
                  onAddTicket(selected.id, ticketTitle.trim(), ticketPriority);
                  setTicketTitle('');
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={ticketTitle}
                  onChange={(e) => setTicketTitle(e.target.value)}
                  placeholder="New ticket summary..."
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-xs text-[#F1F5F9]"
                />
                <select
                  value={ticketPriority}
                  onChange={(e) =>
                    setTicketPriority(e.target.value as CustomerTicket['priority'])
                  }
                  className="px-1.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-xs text-[#E2E8F0]"
                >
                  <option value="high">High</option>
                  <option value="medium">Med</option>
                  <option value="low">Low</option>
                </select>
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded bg-[#F59E0B] text-[#0B0F17] text-xs font-semibold"
                >
                  Add
                </button>
              </form>

              <div className="space-y-2">
                {selected.tickets.map((t) => (
                  <div
                    key={t.id}
                    className="p-2.5 rounded-md bg-[#0B0F17] border border-[#1F2937] text-xs"
                  >
                    <div className="font-medium text-[#E2E8F0]">{t.title}</div>
                    <div className="flex items-center justify-between mt-1 text-[#94A3B8]">
                      <span className="font-mono">
                        {t.id} · {t.priority}
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleTicketStatus(selected.id, t.id)}
                        className={t.status === 'resolved' ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}
                      >
                        {t.status === 'resolved' ? 'Resolved' : 'Resolve'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 space-y-2">
              <h3 className="text-xs font-medium text-[#CBD5E1]">
                Interaction History ({history.length})
              </h3>
              {history.length === 0 ? (
                <p className="text-xs text-[#64748B]">No interactions logged.</p>
              ) : (
                history.map((h) => (
                  <div
                    key={h.id}
                    className="p-2.5 rounded-md bg-[#0B0F17] border border-[#1F2937] text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#E2E8F0] font-medium truncate">{h.subject}</span>
                      <span className="font-mono tabular-nums text-[#64748B] shrink-0">
                        {formatRelativeTime(h.queuedAt, now)}
                      </span>
                    </div>
                    <div className="text-[#94A3B8] mt-0.5">
                      {CHANNEL_META[h.channel].label} · {INTERACTION_STATUS_LABEL[h.status].label}
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </aside>

      {/* Add Contact Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-40 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-md bg-[#111827] border border-[#263244]">
            <div className="px-5 py-3.5 border-b border-[#1F2937] flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">Add CRM Contact</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-[#94A3B8]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#94A3B8] mb-1">Full Name</label>
                  <input
                    required
                    type="text"
                    value={newContact.name}
                    onChange={(e) => setNewContact({ ...newContact, name: e.target.value })}
                    className="w-full px-2.5 py-2 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
                  />
                </div>
                <div>
                  <label className="block text-[#94A3B8] mb-1">Company</label>
                  <input
                    required
                    type="text"
                    value={newContact.company}
                    onChange={(e) => setNewContact({ ...newContact, company: e.target.value })}
                    className="w-full px-2.5 py-2 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#94A3B8] mb-1">Phone</label>
                  <input
                    type="text"
                    value={newContact.phone}
                    onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })}
                    className="w-full px-2.5 py-2 rounded bg-[#0B0F17] border border-[#263244] font-mono text-[#F1F5F9]"
                  />
                </div>
                <div>
                  <label className="block text-[#94A3B8] mb-1">Email</label>
                  <input
                    type="email"
                    value={newContact.email}
                    onChange={(e) => setNewContact({ ...newContact, email: e.target.value })}
                    className="w-full px-2.5 py-2 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#94A3B8] mb-1">Tier</label>
                  <select
                    value={newContact.tier}
                    onChange={(e) =>
                      setNewContact({ ...newContact, tier: e.target.value as AccountTier })
                    }
                    className="w-full px-2.5 py-2 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
                  >
                    <option value="Enterprise">Enterprise</option>
                    <option value="Pro">Pro</option>
                    <option value="Standard">Standard</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#94A3B8] mb-1">Region</label>
                  <input
                    type="text"
                    value={newContact.region}
                    onChange={(e) => setNewContact({ ...newContact, region: e.target.value })}
                    className="w-full px-2.5 py-2 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#1F2937]">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-3 py-2 rounded bg-[#0B0F17] border border-[#263244] text-[#E2E8F0]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-[#F59E0B] text-[#0B0F17] font-semibold"
                >
                  Create Contact
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
