const std = @import("std");
pub const config = @import("config.zig");
pub const acd = @import("acd.zig");
pub const ivr = @import("ivr.zig");
pub const protocol = @import("protocol.zig");
pub const gateway = @import("gateway.zig");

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

pub const Interaction = struct {
    id: []const u8,
    skill_id: []const u8,
    channel: config.MediaChannel,
    status: InteractionStatus,
    monitor_mode: MonitorMode = .none,
    muted: bool = false,
    queued_epoch_ms: u64,
    answered_epoch_ms: ?u64 = null,
    ended_epoch_ms: ?u64 = null,
    acw_deadline_epoch_ms: ?u64 = null,

    pub fn transition(self: *Interaction, next: InteractionStatus, now_ms: u64, max_acw_sec: u32) void {
        self.status = next;
        switch (next) {
            .active => if (self.answered_epoch_ms == null) {
                self.answered_epoch_ms = now_ms;
            },
            .acw => {
                self.ended_epoch_ms = now_ms;
                self.acw_deadline_epoch_ms = now_ms + (@as(u64, max_acw_sec) * 1000);
                self.monitor_mode = .none;
            },
            .closed => {
                self.acw_deadline_epoch_ms = null;
            },
            else => {},
        }
    }

    pub fn acwRemainingSec(self: Interaction, now_ms: u64) u64 {
        const deadline = self.acw_deadline_epoch_ms orelse return 0;
        if (now_ms >= deadline) return 0;
        return (deadline - now_ms) / 1000;
    }
};

/// Bounded, heap-free event ring buffer shared safely across desktop, Android, and freestanding WASM.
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

test "interaction lifecycle sets answered timestamp and ACW deadline" {
    var call = Interaction{
        .id = "int-1",
        .skill_id = "sk-voice-tech",
        .channel = .voice,
        .status = .queued,
        .queued_epoch_ms = 1_000,
    };
    call.transition(.active, 5_000, 45);
    try std.testing.expectEqual(@as(?u64, 5_000), call.answered_epoch_ms);

    call.transition(.acw, 65_000, 45);
    try std.testing.expectEqual(@as(u64, 35), call.acwRemainingSec(75_000));

    call.transition(.closed, 90_000, 45);
    try std.testing.expectEqual(@as(?u64, null), call.acw_deadline_epoch_ms);
}

test "EventRingBuffer enforces capacity and FIFO ordering" {
    var ring = EventRingBuffer(u32, 2){};
    try std.testing.expect(ring.push(10));
    try std.testing.expect(ring.push(20));
    try std.testing.expect(!ring.push(30));
    try std.testing.expectEqual(@as(?u32, 10), ring.pop());
    try std.testing.expectEqual(@as(?u32, 20), ring.pop());
    try std.testing.expectEqual(@as(?u32, null), ring.pop());
}
