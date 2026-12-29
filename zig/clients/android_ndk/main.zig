const std = @import("std");
const core = @import("core");

pub const TouchMetrics = struct {
    pub const min_target_dp: u32 = 48;
    pub const call_bar_height_dp: u32 = 72;
};

var g_muted: bool = false;
var g_on_hold: bool = false;
var g_state: core.AgentState = .available;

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

export fn zigline_android_cycle_state() u32 {
    g_state = switch (g_state) {
        .available => .lunch,
        .lunch => .training,
        .training => .offline,
        else => .available,
    };
    return @intFromEnum(g_state);
}

export fn zigline_android_route_dtmf(digit: u8) u32 {
    const label = switch (digit) {
        '1' => "dtmf:1",
        '2' => "dtmf:2",
        '3' => "dtmf:3",
        else => "default",
    };
    const matched = core.ivr.evaluateFlow(.{ .dtmf_label = label }) orelse return 0;
    for (core.config.skills, 0..) |s, idx| {
        if (std.mem.eql(u8, s.id, matched)) return @intCast(idx + 1);
    }
    return 0;
}
