import { AgentState, InteractionStatus, MediaChannel } from '../../types';
import { Mail, MessageSquare, Phone, Smartphone, Voicemail } from 'lucide-react';

export const AGENT_STATE_META: Record<
  AgentState,
  { label: string; colorClass: string; dotClass: string }
> = {
  available: { label: 'Available', colorClass: 'text-[#4ADE80]', dotClass: 'bg-[#22C55E]' },
  busy: { label: 'On Interaction', colorClass: 'text-[#38BDF8]', dotClass: 'bg-[#38BDF8]' },
  acw: { label: 'Wrap-Up (ACW)', colorClass: 'text-[#FBBF24]', dotClass: 'bg-[#F59E0B]' },
  lunch: { label: 'Lunch', colorClass: 'text-[#94A3B8]', dotClass: 'bg-[#64748B]' },
  training: { label: 'Training', colorClass: 'text-[#94A3B8]', dotClass: 'bg-[#64748B]' },
  offline: { label: 'Offline', colorClass: 'text-[#64748B]', dotClass: 'bg-[#475569]' },
};

export const INTERACTION_STATUS_LABEL: Record<InteractionStatus, { label: string; colorClass: string }> = {
  ivr: { label: 'In IVR', colorClass: 'text-[#94A3B8]' },
  queued: { label: 'Queued', colorClass: 'text-[#FBBF24]' },
  ringing: { label: 'Ringing', colorClass: 'text-[#F59E0B]' },
  active: { label: 'Active', colorClass: 'text-[#4ADE80]' },
  hold: { label: 'On Hold', colorClass: 'text-[#38BDF8]' },
  acw: { label: 'Wrap-Up', colorClass: 'text-[#FBBF24]' },
  closed: { label: 'Closed', colorClass: 'text-[#64748B]' },
};

export const CHANNEL_META: Record<MediaChannel, { label: string }> = {
  voice: { label: 'Voice' },
  chat: { label: 'Chat' },
  email: { label: 'Email' },
  sms: { label: 'SMS' },
  voicemail: { label: 'Voicemail' },
};

export function ChannelIcon({
  channel,
  className = 'w-3.5 h-3.5',
}: {
  channel: MediaChannel;
  className?: string;
}) {
  switch (channel) {
    case 'voice':
      return <Phone className={className} />;
    case 'chat':
      return <MessageSquare className={className} />;
    case 'email':
      return <Mail className={className} />;
    case 'sms':
      return <Smartphone className={className} />;
    case 'voicemail':
      return <Voicemail className={className} />;
  }
}

export function Monogram({
  name,
  className = 'w-8 h-8 text-xs',
}: {
  name: string;
  className?: string;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      className={`rounded-md bg-[#161F30] border border-[#263244] text-[#E2E8F0] font-mono font-medium flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
