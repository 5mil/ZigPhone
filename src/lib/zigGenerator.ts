import JSZip from 'jszip';
import { AppState } from '../types';

export interface GeneratedFile {
  path: string;
  group: 'build' | 'core' | 'windows' | 'wasm' | 'android';
  language: 'zig' | 'kotlin' | 'markdown' | 'zon';
  summary: string;
  content: string;
}

function zigStringEscape(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
}

function sanitizeIdent(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/^_+/, '')
    .replace(/_+/g, '_');
  return cleaned || 'zigline_cx';
}

export function generateZigBundle(state: AppState): GeneratedFile[] {
  const cfg = state.zigConfig;
  const pkgName = sanitizeIdent(cfg.projectName);
  const activeFlow =
    state.ivrFlows.find((f) => f.id === state.activeIvrFlowId) ?? state.ivrFlows[0];

  const skillEntries = state.skills
    .map(
      (s) =>
        `    .{ .id = "${zigStringEscape(s.id)}", .code = "${zigStringEscape(
          s.code
        )}", .name = "${zigStringEscape(s.name)}", .channel = .${s.channel}, .priority = ${
          s.basePriority
        }, .sla_target_sec = ${s.slaTargetSeconds}, .ring_timeout_sec = ${
          s.ringTimeoutSeconds
        }, .max_acw_sec = ${s.maxSecondsACW}, .active = ${s.active} },`
    )
    .join('\n');

  const dispoEntries = state.dispositions
    .map(
      (d) =>
        `    .{ .id = "${zigStringEscape(d.id)}", .label = "${zigStringEscape(
          d.label
        )}", .category = "${zigStringEscape(d.category)}", .requires_notes = ${
          d.requiresNotes
        } },`
    )
    .join('\n');

  const ivrNodeEntries = (activeFlow?.nodes ?? [])
    .map((n) => {
      const edges = n.edges
        .map(
          (e) =>
            `.{ .label = "${zigStringEscape(e.label)}", .target = "${zigStringEscape(
              e.targetNodeId
            )}" }`
        )
        .join(', ');
      return `    .{ .id = "${zigStringEscape(n.id)}", .kind = .${
        n.type
      }, .title = "${zigStringEscape(n.title)}", .skill_id = ${
        n.config.skillId ? `"${zigStringEscape(n.config.skillId)}"` : 'null'
      }, .prompt = "${zigStringEscape(
        n.config.prompt ?? n.config.hoursLabel ?? n.config.mailbox ?? ''
      )}", .edges = &.{ ${edges} } },`;
    })
    .join('\n');

  const files: GeneratedFile[] = [
    {
      path: 'build.zig',
      group: 'build',
      language: 'zig',
      summary: 'Cross-target build graph for Windows (raylib-zig), WASM (Mach / Emscripten), and Android NDK.',
      content: `const std = @import("std");

pub fn build(b: *std.Build) void {
    const target = b.standardTargetOptions(.{});
    const optimize = b.standardOptimizeOption(.{});

    const wasm_backend = b.option(
        []const u8,
        "wasm-backend",
        "WASM renderer backend: mach_webgpu or raylib_emscripten",
    ) orelse "${cfg.wasmBackend}";

    // Shared zero-dependency contact center core module
    const core_mod = b.addModule("${pkgName}_core", .{
        .root_source_file = b.path("core/state.zig"),
        .target = target,
        .optimize = optimize,
    });

    // Core unit tests (runs natively with zero graphics deps)
    const core_tests = b.addTest(.{
        .root_source_file = b.path("core/acd.zig"),
        .target = target,
        .optimize = optimize,
    });
    const run_core_tests = b.addRunArtifact(core_tests);
    const test_step = b.step("test", "Run shared core ACD and IVR unit tests");
    test_step.dependOn(&run_core_tests.step);

    // 1. Windows / Desktop client via raylib-zig
    if (target.result.os.tag == .windows or target.result.os.tag == .linux or target.result.os.tag == .macos) {
        const exe = b.addExecutable(.{
            .name = "${pkgName}_desktop",
            .root_source_file = b.path("clients/windows_raylib/main.zig"),
            .target = target,
            .optimize = optimize,
        });
        exe.root_module.addImport("core", core_mod);

        // Uncomment once raylib-zig is fetched via zig fetch in build.zig.zon:
        // const rlz = b.dependency("raylib_zig", .{ .target = target, .optimize = optimize });
        // exe.linkLibrary(rlz.artifact("raylib"));
        // exe.root_module.addImport("raylib", rlz.module("raylib"));

        b.installArtifact(exe);
        const run_cmd = b.addRunArtifact(exe);
        const run_step = b.step("run", "Run desktop Raylib client");
        run_step.dependOn(&run_cmd.step);
    }

    // 2. WebAssembly client (Mach WebGPU or raylib-zig Emscripten)
    if (target.result.cpu.arch == .wasm32) {
        const entry = if (std.mem.eql(u8, wasm_backend, "raylib_emscripten"))
            "clients/wasm_mach/emscripten_bridge.zig"
        else
            "clients/wasm_mach/main.zig";

        const wasm = b.addExecutable(.{
            .name = "${pkgName}_web",
            .root_source_file = b.path(entry),
            .target = target,
            .optimize = optimize,
        });
        wasm.rdynamic = true;
        wasm.entry = .disabled;
        wasm.root_module.addImport("core", core_mod);
        b.installArtifact(wasm);
    }

    // 3. Android shared library (loaded by Raylib NativeActivity + Kotlin JNI service)
    if (target.result.abi == .android) {
        const android_lib = b.addSharedLibrary(.{
            .name = "main",
            .root_source_file = b.path("clients/android_ndk/main.zig"),
            .target = target,
            .optimize = optimize,
        });
        android_lib.root_module.addImport("core", core_mod);
        b.installArtifact(android_lib);
    }
}
`,
    },
    {
      path: 'build.zig.zon',
      group: 'build',
      language: 'zon',
      summary: 'Zig package manifest pinned for core + optional raylib-zig and Mach dependencies.',
      content: `.{
    .name = .${pkgName},
    .version = "0.1.0",
    .minimum_zig_version = "${cfg.zigVersion}",
    .dependencies = .{
        // Fetch current hashes locally:
        // zig fetch --save https://github.com/Not-Nik/raylib-zig/archive/devel.tar.gz
        // zig fetch --save https://github.com/hexops/mach/archive/main.tar.gz
    },
    .paths = .{
        "build.zig",
        "build.zig.zon",
        "core",
        "clients",
        "README.md",
    },
}
`,
    },
    {
      path: 'README.md',
      group: 'build',
      language: 'markdown',
      summary: 'Quick-start build commands for Desktop, WASM, and Android NDK targets.',
      content: `# ${cfg.projectName}

Multi-target Zig contact center client exported directly from **Zigline**.

## Included Targets

1. **Shared Core (\`core/\`)** — Zero-dependency agent state machine, ACD skill router, IVR graph evaluator, wire protocol types, and live-synced configuration (\`core/config.zig\`).
2. **Windows Desktop (\`clients/windows_raylib/\`)** — Immediate-mode high-density console styled for \`raylib-zig\`.
3. **WebAssembly (\`clients/wasm_mach/\`)** — Mach Engine WebGPU module skeleton plus an optional \`wasm32-emscripten\` non-blocking loop bridge for \`raylib-zig\`.
4. **Android (\`clients/android_ndk/\`)** — Shared library entry point for Raylib NativeActivity plus Kotlin foreground call-service bridge.

## Synced Console Configuration

- Gateway endpoint: \`${cfg.gatewayUrl}\`
- Audio sample rate: \`${cfg.sampleRate} Hz\`
- Skills exported: **${state.skills.length}**
- Dispositions exported: **${state.dispositions.length}**
- Active IVR flow: **${activeFlow?.name ?? 'None'}** (${activeFlow?.nodes.length ?? 0} nodes)

## Build Commands

\`\`\`bash
# Run shared core routing unit tests
zig build test

# Build Windows desktop binary (Raylib)
zig build -Dtarget=x86_64-windows-gnu -Doptimize=ReleaseFast

# Build WebAssembly (Mach WebGPU path — pin Mach's nominated Zig nightly)
zig build -Dtarget=wasm32-freestanding -Dwasm-backend=mach_webgpu

# Build WebAssembly (raylib-zig + Emscripten path)
zig build -Dtarget=wasm32-emscripten -Dwasm-backend=raylib_emscripten

# Build Android ARM64 shared library (requires Android NDK toolchain)
zig build -Dtarget=aarch64-linux-android -Doptimize=ReleaseSafe
\`\`\`
`,
    },
    {
      path: 'core/config.zig',
      group: 'core',
      language: 'zig',
      summary: 'Auto-generated constants synced directly from your active skills, dispositions, and IVR flow.',
      content: `//! Auto-generated by Zigline Console.
//! Re-export the bundle whenever you modify ACD queues, dispositions, or IVR flows.

pub const app_name = "${zigStringEscape(cfg.projectName)}";
pub const gateway_url = "${zigStringEscape(cfg.gatewayUrl)}";
pub const audio_sample_rate: u32 = ${cfg.sampleRate};
pub const accent_hex = "${cfg.accentHex}";

pub const enabled_channels = struct {
    pub const voice = ${cfg.enableVoice};
    pub const chat = ${cfg.enableChat};
    pub const email = ${cfg.enableEmail};
    pub const sms = ${cfg.enableSms};
};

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
${skillEntries}
};

pub const DispositionDef = struct {
    id: []const u8,
    label: []const u8,
    category: []const u8,
    requires_notes: bool,
};

pub const dispositions = [_]DispositionDef{
${dispoEntries}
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

pub const active_ivr_name = "${zigStringEscape(activeFlow?.name ?? 'Default Flow')}";
pub const active_ivr_nodes = [_]IvrNodeDef{
${ivrNodeEntries}
};
`,
    },
    {
      path: 'core/state.zig',
      group: 'core',
      language: 'zig',
      summary: 'Shared agent lifecycle, interaction state machine, and fixed-capacity event ring buffer.',
      content: `const std = @import("std");
pub const config = @import("config.zig");
pub const acd = @import("acd.zig");
pub const ivr = @import("ivr.zig");
pub const protocol = @import("protocol.zig");

pub const AgentState = enum {
    available,
    busy,
    acw,
    lunch,
    training,
    offline,
};

pub const InteractionStatus = enum {
    ivr,
    queued,
    ringing,
    active,
    hold,
    acw,
    closed,
};

pub const MonitorMode = enum {
    none,
    listen,
    whisper,
    barge,
};

pub const AgentSnapshot = struct {
    id: []const u8,
    extension: []const u8,
    state: AgentState,
    state_changed_epoch_ms: u64,
    active_interaction_id: ?[]const u8 = null,
};

pub const Interaction = struct {
    id: []const u8,
    skill_id: []const u8,
    channel: config.MediaChannel,
    status: InteractionStatus,
    monitor_mode: MonitorMode = .none,
    muted: bool = false,
    queued_epoch_ms: u64,
    answered_epoch_ms: ?u64 = null,
    acw_deadline_epoch_ms: ?u64 = null,

    pub fn transition(self: *Interaction, next: InteractionStatus, now_ms: u64, max_acw_sec: u32) void {
        self.status = next;
        switch (next) {
            .active => if (self.answered_epoch_ms == null) {
                self.answered_epoch_ms = now_ms;
            },
            .acw => self.acw_deadline_epoch_ms = now_ms + (@as(u64, max_acw_sec) * 1000),
            .closed => self.acw_deadline_epoch_ms = null,
            else => {},
        }
    }
};

/// Bounded, heap-free event ring buffer shared safely across native and WASM targets.
pub fn EventRingBuffer(comptime T: type, comptime capacity: usize) type {
    return struct {
        const Self = @This();
        items: [capacity]T = undefined,
        head: usize = 0,
        tail: usize = 0,
        len: usize = 0,

        pub fn push(self: *Self, value: T) bool {
            if (self.len == capacity) return false;
            self.items[self.head] = value;
            self.head = (self.head + 1) % capacity;
            self.len += 1;
            return true;
        }

        pub fn pop(self: *Self) ?T {
            if (self.len == 0) return null;
            const value = self.items[self.tail];
            self.tail = (self.tail + 1) % capacity;
            self.len -= 1;
            return value;
        }
    };
}
`,
    },
    {
      path: 'core/acd.zig',
      group: 'core',
      language: 'zig',
      summary: 'Skill-based routing matcher ranking available agents by proficiency level then longest idle time.',
      content: `const std = @import("std");
const state = @import("state.zig");

pub const SkillProficiency = struct {
    skill_id: []const u8,
    level: u8, // 1 = trainee, 2 = standard, 3 = specialist
};

pub const CandidateAgent = struct {
    id: []const u8,
    agent_state: state.AgentState,
    idle_since_ms: u64,
    proficiencies: []const SkillProficiency,

    pub fn proficiencyFor(self: CandidateAgent, skill_id: []const u8) u8 {
        for (self.proficiencies) |p| {
            if (std.mem.eql(u8, p.skill_id, skill_id)) return p.level;
        }
        return 0;
    }
};

/// Returns the index of the highest-proficiency available agent (ties broken by longest idle).
pub fn matchBestAgent(candidates: []const CandidateAgent, skill_id: []const u8) ?usize {
    var best_idx: ?usize = null;
    var best_prof: u8 = 0;
    var best_idle_since: u64 = std.math.maxInt(u64);

    for (candidates, 0..) |agent, idx| {
        if (agent.agent_state != .available) continue;
        const prof = agent.proficiencyFor(skill_id);
        if (prof == 0) continue;

        const better_prof = prof > best_prof;
        const same_prof_longer_idle = (prof == best_prof and agent.idle_since_ms < best_idle_since);
        if (better_prof or same_prof_longer_idle) {
            best_idx = idx;
            best_prof = prof;
            best_idle_since = agent.idle_since_ms;
        }
    }

    return best_idx;
}

test "matchBestAgent prefers higher proficiency then longest idle" {
    const prof_l2 = [_]SkillProficiency{.{ .skill_id = "sk-voice-vip", .level = 2 }};
    const prof_l3 = [_]SkillProficiency{.{ .skill_id = "sk-voice-vip", .level = 3 }};

    const agents = [_]CandidateAgent{
        .{ .id = "agt-a", .agent_state = .available, .idle_since_ms = 100, .proficiencies = &prof_l2 },
        .{ .id = "agt-b", .agent_state = .available, .idle_since_ms = 500, .proficiencies = &prof_l3 },
        .{ .id = "agt-c", .agent_state = .available, .idle_since_ms = 200, .proficiencies = &prof_l3 },
    };

    const chosen = matchBestAgent(&agents, "sk-voice-vip");
    try std.testing.expectEqual(@as(?usize, 2), chosen);
}
`,
    },
    {
      path: 'core/ivr.zig',
      group: 'core',
      language: 'zig',
      summary: 'Evaluates your active IVR node graph and returns the matched ACD skill ID.',
      content: `const std = @import("std");
const config = @import("config.zig");

pub const TraceContext = struct {
    after_hours: bool = false,
    is_enterprise: bool = false,
    dtmf_label: []const u8 = "dtmf:1",
};

fn findNode(id: []const u8) ?config.IvrNodeDef {
    for (config.active_ivr_nodes) |node| {
        if (std.mem.eql(u8, node.id, id)) return node;
    }
    return null;
}

fn findEdge(edges: []const config.IvrEdgeDef, label: []const u8) ?[]const u8 {
    for (edges) |e| {
        if (std.mem.eql(u8, e.label, label)) return e.target;
    }
    if (edges.len > 0) return edges[0].target;
    return null;
}

/// Walks the exported IVR graph from the start node and returns the destination ACD skill ID.
pub fn evaluateFlow(ctx: TraceContext) ?[]const u8 {
    if (config.active_ivr_nodes.len == 0) return null;
    var current = config.active_ivr_nodes[0];
    var steps: usize = 0;

    while (steps < 32) : (steps += 1) {
        switch (current.kind) {
            .queue, .voicemail => return current.skill_id,
            .schedule => {
                const branch = if (ctx.after_hours) "closed" else "open";
                const next_id = findEdge(current.edges, branch) orelse return null;
                current = findNode(next_id) orelse return null;
            },
            .condition => {
                const branch = if (ctx.is_enterprise) "vip" else "default";
                const next_id = findEdge(current.edges, branch) orelse return null;
                current = findNode(next_id) orelse return null;
            },
            .menu => {
                const next_id = findEdge(current.edges, ctx.dtmf_label) orelse return null;
                current = findNode(next_id) orelse return null;
            },
            else => {
                const next_id = findEdge(current.edges, "default") orelse return null;
                current = findNode(next_id) orelse return null;
            },
        }
    }
    return null;
}
`,
    },
    {
      path: 'core/protocol.zig',
      group: 'core',
      language: 'zig',
      summary: 'Compact command and event payload definitions for WebSocket / SIP gateway transport.',
      content: `const state = @import("state.zig");

pub const ClientCommand = union(enum) {
    set_agent_state: state.AgentState,
    accept_interaction: []const u8,
    hold_interaction: []const u8,
    mute_toggle: bool,
    send_dtmf: u8,
    submit_disposition: struct {
        interaction_id: []const u8,
        disposition_id: []const u8,
        notes: []const u8,
    },
    supervisor_monitor: struct {
        interaction_id: []const u8,
        mode: state.MonitorMode,
    },
};

pub const ServerEvent = union(enum) {
    connected: struct { session_id: []const u8 },
    queue_depth: struct { skill_id: []const u8, waiting: u32, longest_wait_sec: u32 },
    interaction_offer: struct { interaction_id: []const u8, skill_id: []const u8 },
    sla_alert: struct { skill_id: []const u8, wait_sec: u32 },
};
`,
    },
    {
      path: 'clients/windows_raylib/main.zig',
      group: 'windows',
      language: 'zig',
      summary: 'Windows desktop host entry point using raylib-zig with immediate-mode operations UI.',
      content: `const std = @import("std");
const core = @import("core");
const ui = @import("ui.zig");

pub fn main() !void {
    std.debug.print("Starting {s} desktop client -> {s}\\n", .{
        core.config.app_name,
        core.config.gateway_url,
    });

    // When raylib-zig is linked in build.zig:
    // const rl = @import("raylib");
    // rl.setConfigFlags(.{ .window_resizable = true, .msaa_4x_hint = true });
    // rl.initWindow(1440, 900, core.config.app_name);
    // defer rl.closeWindow();
    // rl.initAudioDevice();
    // defer rl.closeAudioDevice();
    // rl.setTargetFPS(60);

    var app_ui = ui.ConsoleUi{
        .agent_state = .available,
        .selected_skill_idx = 0,
    };

    // Sample single-frame smoke check (replace with while (!rl.windowShouldClose()) loop)
    const routed = core.ivr.evaluateFlow(.{ .is_enterprise = true });
    app_ui.last_routed_skill = routed orelse "unassigned";
    std.debug.print("IVR self-test routed enterprise call to: {s}\\n", .{app_ui.last_routed_skill});
}
`,
    },
    {
      path: 'clients/windows_raylib/ui.zig',
      group: 'windows',
      language: 'zig',
      summary: 'Immediate-mode dark operations console palette and panel layout spec for Raylib.',
      content: `const core = @import("core");

pub const Palette = struct {
    pub const canvas_hex: u32 = 0x0B0F17FF;
    pub const surface_hex: u32 = 0x111827FF;
    pub const elevated_hex: u32 = 0x161F30FF;
    pub const border_hex: u32 = 0x1F2937FF;
    pub const text_primary_hex: u32 = 0xF1F5F9FF;
    pub const text_muted_hex: u32 = 0x94A3B8FF;
    pub const accent_amber_hex: u32 = 0xF59E0BFF;
    pub const state_ok_hex: u32 = 0x22C55EFF;
    pub const state_call_hex: u32 = 0x38BDF8FF;
    pub const state_alert_hex: u32 = 0xEF4444FF;
};

pub const LayoutMetrics = struct {
    pub const sidebar_width: i32 = 240;
    pub const topbar_height: i32 = 56;
    pub const crm_panel_width: i32 = 340;
    pub const table_row_height: i32 = 40;
};

pub const ConsoleUi = struct {
    agent_state: core.AgentState,
    selected_skill_idx: usize,
    active_muted: bool = false,
    active_on_hold: bool = false,
    last_routed_skill: []const u8 = "",

    pub fn cycleAgentState(self: *ConsoleUi) void {
        self.agent_state = switch (self.agent_state) {
            .available => .lunch,
            .lunch => .training,
            .training => .offline,
            else => .available,
        };
    }
};
`,
    },
    {
      path: 'clients/wasm_mach/main.zig',
      group: 'wasm',
      language: 'zig',
      summary: 'Mach Engine WebGPU module skeleton exposing non-blocking init/step exports for WebAssembly.',
      content: `const std = @import("std");
const core = @import("core");

/// Browser-safe static state buffer (avoids OS heap calls on freestanding WASM).
var g_ring = core.EventRingBuffer(u32, 256){};
var g_frame_count: u64 = 0;

/// Exported entry points invoked by the Mach WebGPU browser host or JS glue.
export fn zigline_init() void {
    g_frame_count = 0;
    _ = core.ivr.evaluateFlow(.{ .is_enterprise = false, .dtmf_label = "dtmf:1" });
}

export fn zigline_step(dt_ms: f32) void {
    _ = dt_ms;
    g_frame_count +%= 1;

    // Drain queued gateway/UI events before encoding WebGPU UI draw pass.
    while (g_ring.pop()) |evt_code| {
        _ = evt_code;
    }
}

export fn zigline_push_event(code: u32) bool {
    return g_ring.push(code);
}

export fn zigline_skill_count() usize {
    return core.config.skills.len;
}

export fn zigline_frame_count() u64 {
    return g_frame_count;
}
`,
    },
    {
      path: 'clients/wasm_mach/emscripten_bridge.zig',
      group: 'wasm',
      language: 'zig',
      summary: 'Non-blocking main-loop callback bridge for compiling raylib-zig to wasm32-emscripten.',
      content: `const std = @import("std");
const core = @import("core");

/// Required for Emscripten: never block inside \`while (!WindowShouldClose())\`.
/// Register this callback via \`emscripten_set_main_loop(updateFrame, 0, 1)\`.
export fn updateFrame() callconv(.c) void {
    // 1. Poll WebSocket events bridged from JS into EventRingBuffer
    // 2. Render Raylib immediate-mode contact center console
    _ = core.config.skills.len;
}

export fn routeDtmfPreview(digit: u8) callconv(.c) u32 {
    const label = switch (digit) {
        '1' => "dtmf:1",
        '2' => "dtmf:2",
        '3' => "dtmf:3",
        else => "default",
    };
    const matched = core.ivr.evaluateFlow(.{ .dtmf_label = label }) orelse return 0;
    for (core.config.skills, 0..) |s, idx| {
        if (std.mem.eql(u8, s.id, matched)) {
            return @intCast(idx + 1);
        }
    }
    return 0;
}
`,
    },
    {
      path: 'clients/android_ndk/main.zig',
      group: 'android',
      language: 'zig',
      summary: 'Android NDK shared library entry point exposing touch-safe agent controls to Raylib/JNI.',
      content: `const core = @import("core");

pub const TouchMetrics = struct {
    pub const min_target_dp: u32 = 48;
    pub const call_bar_height_dp: u32 = 72;
};

var g_muted: bool = false;
var g_on_hold: bool = false;

export fn zigline_android_toggle_mute() bool {
    g_muted = !g_muted;
    return g_muted;
}

export fn zigline_android_toggle_hold() bool {
    g_on_hold = !g_on_hold;
    return g_on_hold;
}

export fn zigline_android_sample_rate() u32 {
    return core.config.audio_sample_rate;
}
`,
    },
    {
      path: 'clients/android_ndk/AndroidCallBridge.kt',
      group: 'android',
      language: 'kotlin',
      summary: 'Kotlin JNI wrapper and foreground audio service stub for Android background calls.',
      content: `package ${cfg.androidPackageId}

/**
 * Bridges Android foreground call audio and push wakeups into the Zig NDK library.
 */
object AndroidCallBridge {
    init {
        System.loadLibrary("main")
    }

    external fun zigline_android_toggle_mute(): Boolean
    external fun zigline_android_toggle_hold(): Boolean
    external fun zigline_android_sample_rate(): Int

    const val NOTIFICATION_CHANNEL_ID = "${pkgName}_active_call"
    const val GATEWAY_URL = "${zigStringEscape(cfg.gatewayUrl)}"
}
`,
    },
  ];

  return files;
}

export async function downloadZigBundleZip(state: AppState): Promise<string> {
  const zip = new JSZip();
  const rootName = sanitizeIdent(state.zigConfig.projectName);
  const folder = zip.folder(rootName) ?? zip;
  const files = generateZigBundle(state);

  for (const file of files) {
    folder.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `${rootName}_bundle.zip`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
