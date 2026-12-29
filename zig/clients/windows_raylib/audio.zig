const core = @import("core");

/// Fixed-size PCM ring buffer for low-latency Opus/WebRTC voice integration on desktop.
pub const AudioPipeline = struct {
    sample_rate: u32,
    muted: bool = false,
    on_hold: bool = false,
    jitter_buffer: core.EventRingBuffer(i16, 4096) = .{},

    pub fn init(sample_rate: u32) AudioPipeline {
        return .{ .sample_rate = sample_rate };
    }

    pub fn deinit(self: *AudioPipeline) void {
        self.* = undefined;
    }

    pub fn setMuted(self: *AudioPipeline, muted: bool) void {
        self.muted = muted;
    }

    pub fn setHold(self: *AudioPipeline, on_hold: bool) void {
        self.on_hold = on_hold;
    }
};
