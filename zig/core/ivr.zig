const std = @import("std");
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

test "evaluateFlow routes VIP, DTMF menus, and after-hours voicemail accurately" {
    const vip = evaluateFlow(.{ .is_enterprise = true }) orelse return error.MissingRoute;
    try std.testing.expectEqualStrings("sk-voice-vip", vip);

    const billing = evaluateFlow(.{ .is_enterprise = false, .dtmf_label = "dtmf:2" }) orelse return error.MissingRoute;
    try std.testing.expectEqualStrings("sk-chat-bill", billing);

    const vm = evaluateFlow(.{ .after_hours = true }) orelse return error.MissingRoute;
    try std.testing.expectEqualStrings("sk-vm-after", vm);
}
