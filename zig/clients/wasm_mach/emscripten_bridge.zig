const std = @import("std");
const core = @import("core");

/// Non-blocking Emscripten callback bridge for compiling raylib-zig to wasm32-emscripten.
/// Register with emscripten_set_main_loop(updateFrame, 0, 1).
export fn updateFrame() callconv(.c) void {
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
        if (std.mem.eql(u8, s.id, matched)) return @intCast(idx + 1);
    }
    return 0;
}
