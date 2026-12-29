const std = @import("std");
const state = @import("state.zig");

pub const ActionEnvelope = struct {
    type: []const u8,
    agentId: ?[]const u8 = null,
    interactionId: ?[]const u8 = null,
    state: ?[]const u8 = null,
    digit: ?[]const u8 = null,
    mode: ?[]const u8 = null,
};

/// Encodes a WebSocket command envelope matching the Zigline Node/Express /ws protocol.
pub fn encodeAgentStateCommand(
    writer: anytype,
    agent_id: []const u8,
    next_state: state.AgentState,
) !void {
    try writer.print(
        "{{\"type\":\"action\",\"action\":{{\"type\":\"agent:set_state\",\"agentId\":\"{s}\",\"state\":\"{s}\"}}}}",
        .{ agent_id, @tagName(next_state) },
    );
}

pub fn encodeDtmfCommand(
    writer: anytype,
    interaction_id: []const u8,
    digit: u8,
) !void {
    try writer.print(
        "{{\"type\":\"action\",\"action\":{{\"type\":\"interaction:dtmf\",\"interactionId\":\"{s}\",\"digit\":\"{c}\"}}}}",
        .{ interaction_id, digit },
    );
}

test "encodeAgentStateCommand emits valid JSON payload matching server protocol" {
    var buf: [256]u8 = undefined;
    var fbs = std.io.fixedBufferStream(&buf);
    try encodeAgentStateCommand(fbs.writer(), "agt-1", .available);
    const out = fbs.getWritten();
    try std.testing.expect(std.mem.indexOf(u8, out, "\"agent:set_state\"") != null);
    try std.testing.expect(std.mem.indexOf(u8, out, "\"available\"") != null);
}
