const std = @import("std");

pub const ConnectionPhase = enum {
    disconnected,
    connecting,
    connected,
    backing_off,
};

/// Non-blocking WebSocket gateway state machine shared across all native and WASM clients.
pub const GatewaySession = struct {
    phase: ConnectionPhase = .disconnected,
    attempts: u32 = 0,
    next_retry_ms: u64 = 0,
    last_heartbeat_ms: u64 = 0,

    pub fn beginConnect(self: *GatewaySession) void {
        self.phase = .connecting;
    }

    pub fn markConnected(self: *GatewaySession, now_ms: u64) void {
        self.phase = .connected;
        self.attempts = 0;
        self.next_retry_ms = 0;
        self.last_heartbeat_ms = now_ms;
    }

    pub fn markDropped(self: *GatewaySession, now_ms: u64) void {
        self.phase = .backing_off;
        const shift: u6 = @intCast(@min(self.attempts, 4));
        const backoff_ms = @min(@as(u64, 15_000), @as(u64, 1_000) << shift);
        self.next_retry_ms = now_ms + backoff_ms;
        self.attempts +%= 1;
    }

    pub fn shouldRetry(self: GatewaySession, now_ms: u64) bool {
        return self.phase == .backing_off and now_ms >= self.next_retry_ms;
    }
};

test "GatewaySession applies capped exponential reconnect backoff" {
    var session = GatewaySession{};
    session.markDropped(1_000);
    try std.testing.expectEqual(@as(u64, 2_000), session.next_retry_ms);
    try std.testing.expect(!session.shouldRetry(1_500));
    try std.testing.expect(session.shouldRetry(2_000));

    session.markDropped(2_000);
    try std.testing.expectEqual(@as(u64, 4_000), session.next_retry_ms);

    session.markConnected(5_000);
    try std.testing.expectEqual(@as(u32, 0), session.attempts);
    try std.testing.expectEqual(ConnectionPhase.connected, session.phase);
}
