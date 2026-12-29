//! Default synced routing configuration for Zigline native & WebAssembly clients.
//! Replace this file with the exported core/config.zig from the Zig Bundle Studio
//! whenever ACD skills, dispositions, or IVR flows change.

pub const app_name = "zigline_cx";
pub const gateway_url = "ws://127.0.0.1:3000/ws";
pub const audio_sample_rate: u32 = 48000;
pub const accent_hex = "#F59E0B";

pub const MediaChannel = enum {
    voice,
    chat,
    email,
    sms,
    voicemail,
};

pub const SkillDef = struct {
    id: []const u8,
    code: []const u8,
    name: []const u8,
    channel: MediaChannel,
    priority: u8,
    sla_target_sec: u32,
    ring_timeout_sec: u32,
    max_acw_sec: u32,
    active: bool,
};

pub const skills = [_]SkillDef{
    .{ .id = "sk-voice-vip", .code = "VOICE_VIP", .name = "Enterprise Fiber VIP", .channel = .voice, .priority = 10, .sla_target_sec = 20, .ring_timeout_sec = 18, .max_acw_sec = 60, .active = true },
    .{ .id = "sk-voice-tech", .code = "VOICE_TECH", .name = "Network Support Voice", .channel = .voice, .priority = 8, .sla_target_sec = 30, .ring_timeout_sec = 20, .max_acw_sec = 45, .active = true },
    .{ .id = "sk-chat-bill", .code = "CHAT_BILL", .name = "Billing & Account Chat", .channel = .chat, .priority = 6, .sla_target_sec = 45, .ring_timeout_sec = 30, .max_acw_sec = 30, .active = true },
    .{ .id = "sk-sms-outage", .code = "SMS_OUTAGE", .name = "Outage Dispatch SMS", .channel = .sms, .priority = 7, .sla_target_sec = 60, .ring_timeout_sec = 45, .max_acw_sec = 30, .active = true },
    .{ .id = "sk-email-ent", .code = "EMAIL_ENT", .name = "Account Escalations Email", .channel = .email, .priority = 4, .sla_target_sec = 300, .ring_timeout_sec = 60, .max_acw_sec = 90, .active = true },
    .{ .id = "sk-vm-after", .code = "VM_AFTER", .name = "After-Hours Voicemail", .channel = .voicemail, .priority = 3, .sla_target_sec = 600, .ring_timeout_sec = 30, .max_acw_sec = 45, .active = true },
};

pub const DispositionDef = struct {
    id: []const u8,
    label: []const u8,
    category: []const u8,
    requires_notes: bool,
};

pub const dispositions = [_]DispositionDef{
    .{ .id = "disp-res", .label = "Resolved First Contact", .category = "Resolved", .requires_notes = false },
    .{ .id = "disp-esc-net", .label = "Escalated to NOC Tier 3", .category = "Escalated", .requires_notes = true },
    .{ .id = "disp-cb", .label = "Scheduled Callback", .category = "Callback", .requires_notes = true },
    .{ .id = "disp-credit", .label = "Billing Adjustment Issued", .category = "Billing", .requires_notes = true },
    .{ .id = "disp-info", .label = "Account Info Provided", .category = "Resolved", .requires_notes = false },
    .{ .id = "disp-spam", .label = "Wrong Number / Spam", .category = "Spam", .requires_notes = false },
};

pub const IvrNodeKind = enum {
    start,
    schedule,
    greeting,
    menu,
    crm_lookup,
    condition,
    queue,
    voicemail,
};

pub const IvrEdgeDef = struct {
    label: []const u8,
    target: []const u8,
};

pub const IvrNodeDef = struct {
    id: []const u8,
    kind: IvrNodeKind,
    title: []const u8,
    skill_id: ?[]const u8,
    prompt: []const u8,
    edges: []const IvrEdgeDef,
};

pub const active_ivr_name = "Enterprise Inbound Main";
pub const active_ivr_nodes = [_]IvrNodeDef{
    .{ .id = "node-start", .kind = .start, .title = "Inbound SIP Entry", .skill_id = null, .prompt = "", .edges = &.{ .{ .label = "default", .target = "node-hours" } } },
    .{ .id = "node-hours", .kind = .schedule, .title = "Business Hours Gate", .skill_id = null, .prompt = "Mon-Fri 06:00-22:00 PT", .edges = &.{ .{ .label = "open", .target = "node-crm" }, .{ .label = "closed", .target = "node-vm" } } },
    .{ .id = "node-crm", .kind = .crm_lookup, .title = "CRM Account Lookup", .skill_id = null, .prompt = "Query CRM by caller phone", .edges = &.{ .{ .label = "default", .target = "node-tier" } } },
    .{ .id = "node-tier", .kind = .condition, .title = "Tier Check", .skill_id = null, .prompt = "Enterprise", .edges = &.{ .{ .label = "vip", .target = "node-q-vip" }, .{ .label = "default", .target = "node-menu" } } },
    .{ .id = "node-menu", .kind = .menu, .title = "Main DTMF Menu", .skill_id = null, .prompt = "Press 1 Support, 2 Billing, 3 Outage SMS.", .edges = &.{ .{ .label = "dtmf:1", .target = "node-q-tech" }, .{ .label = "dtmf:2", .target = "node-q-bill" }, .{ .label = "dtmf:3", .target = "node-q-sms" } } },
    .{ .id = "node-q-vip", .kind = .queue, .title = "Enterprise VIP Queue", .skill_id = "sk-voice-vip", .prompt = "", .edges = &.{} },
    .{ .id = "node-q-tech", .kind = .queue, .title = "Network Support Queue", .skill_id = "sk-voice-tech", .prompt = "", .edges = &.{} },
    .{ .id = "node-q-bill", .kind = .queue, .title = "Billing Chat Queue", .skill_id = "sk-chat-bill", .prompt = "", .edges = &.{} },
    .{ .id = "node-q-sms", .kind = .queue, .title = "Outage SMS Queue", .skill_id = "sk-sms-outage", .prompt = "", .edges = &.{} },
    .{ .id = "node-vm", .kind = .voicemail, .title = "After-Hours Voicemail", .skill_id = "sk-vm-after", .prompt = "noc-oncall", .edges = &.{} },
};
