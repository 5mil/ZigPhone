const std = @import("std");
const core = @import("core");
const build_options = @import("build_options");
const ui = @import("ui.zig");
const audio = @import("audio.zig");

pub fn main() !void {
    var session = core.gateway.GatewaySession{};
    session.beginConnect();

    var console = ui.ConsoleUi{
        .agent_state = .available,
        .selected_tab = .agent_desktop,
        .gateway_url = core.config.gateway_url,
    };

    var pcm_device = audio.AudioPipeline.init(core.config.audio_sample_rate);
    defer pcm_device.deinit();

    // Verify default IVR routing table on startup
    if (core.ivr.evaluateFlow(.{ .is_enterprise = true })) |vip_skill| {
        console.last_routed_skill = vip_skill;
    }

    if (build_options.enable_raylib) {
        const rl = @import("raylib");
        rl.setConfigFlags(.{ .window_resizable = true, .msaa_4x_hint = true });
        rl.initWindow(1440, 900, "Zigline — Desktop Agent Console");
        defer rl.closeWindow();
        rl.initAudioDevice();
        defer rl.closeAudioDevice();
        rl.setTargetFPS(60);

        while (!rl.windowShouldClose()) {
            console.handleShortcuts(rl);
            rl.beginDrawing();
            defer rl.endDrawing();
            ui.renderFrame(rl, &console);
        }
        return;
    }

    // Headless build mode (default for CI cross-compilation without system graphics libs)
    var cmd_buf: [256]u8 = undefined;
    var fbs = std.io.fixedBufferStream(&cmd_buf);
    try core.protocol.encodeAgentStateCommand(fbs.writer(), "agt-1", console.agent_state);

    std.debug.print(
        "{s} desktop ready | gateway={s} | sample_rate={d}Hz | skills={d} | sample_cmd={s}\n",
        .{
            core.config.app_name,
            console.gateway_url,
            pcm_device.sample_rate,
            core.config.skills.len,
            fbs.getWritten(),
        },
    );
}
