const core = @import("core");

/// Static memory arena avoiding OS heap allocations in freestanding wasm32 builds.
var g_ring = core.EventRingBuffer(u32, 256){};
var g_session = core.gateway.GatewaySession{};
var g_frames: u64 = 0;

export fn zigline_init() void {
    g_frames = 0;
    g_session.markConnected(0);
    _ = core.ivr.evaluateFlow(.{ .is_enterprise = false, .dtmf_label = "dtmf:1" });
}

export fn zigline_step(dt_ms: f32) void {
    _ = dt_ms;
    g_frames +%= 1;

    while (g_ring.pop()) |code| {
        // Dispatch bridged gateway / UI events before encoding Mach WebGPU pass
        _ = code;
    }
}

export fn zigline_push_event(code: u32) bool {
    return g_ring.push(code);
}

export fn zigline_skill_count() usize {
    return core.config.skills.len;
}

export fn zigline_frame_count() u64 {
    return g_frames;
}

export fn zigline_route_dtmf(digit: u8) u32 {
    const std = @import("std");
    const label = switch (digit) {
        '1' => "dtmf:1",
        '2' => "dtmf:2",
        '3' => "dtmf:3",
        else => "default",
    };
    const matched = core.ivr.evaluateFlow(.{ .dtmf_label = label }) orelse return 0;
    for (core.config.skills, 0..) |skill, idx| {
        if (std.mem.eql(u8, skill.id, matched)) return @intCast(idx + 1);
    }
    return 0;
}
