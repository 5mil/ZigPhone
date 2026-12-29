const std = @import("std");

pub fn build(b: *std.Build) void {
    const target = b.standardTargetOptions(.{});
    const optimize = b.standardOptimizeOption(.{});

    const wasm_backend = b.option(
        []const u8,
        "wasm-backend",
        "WASM renderer backend: mach_webgpu or raylib_emscripten",
    ) orelse "mach_webgpu";

    const enable_raylib = b.option(
        bool,
        "enable-raylib",
        "Link raylib-zig native graphics/audio dependency (fetch in build.zig.zon first)",
    ) orelse false;

    const core_mod = b.addModule("zigline_core", .{
        .root_source_file = b.path("core/state.zig"),
        .target = target,
        .optimize = optimize,
    });

    // Headless unit test suite covering core state, ACD, IVR, protocol, and gateway FSM
    const test_step = b.step("test", "Run shared Zig core unit tests");
    const test_files = [_][]const u8{
        "core/state.zig",
        "core/acd.zig",
        "core/ivr.zig",
        "core/protocol.zig",
        "core/gateway.zig",
    };
    for (test_files) |tf| {
        const unit_tests = b.addTest(.{
            .root_source_file = b.path(tf),
            .target = target,
            .optimize = optimize,
        });
        const run_tests = b.addRunArtifact(unit_tests);
        test_step.dependOn(&run_tests.step);
    }

    // 1. Desktop client (Windows / Linux / macOS via raylib-zig)
    if (target.result.cpu.arch != .wasm32 and target.result.abi != .android) {
        const exe = b.addExecutable(.{
            .name = "zigline_desktop",
            .root_source_file = b.path("clients/windows_raylib/main.zig"),
            .target = target,
            .optimize = optimize,
        });
        exe.root_module.addImport("core", core_mod);

        const options = b.addOptions();
        options.addOption(bool, "enable_raylib", enable_raylib);
        exe.root_module.addOptions("build_options", options);

        if (enable_raylib) {
            const rlz = b.dependency("raylib_zig", .{
                .target = target,
                .optimize = optimize,
            });
            exe.linkLibrary(rlz.artifact("raylib"));
            exe.root_module.addImport("raylib", rlz.module("raylib"));
        }

        b.installArtifact(exe);

        const run_cmd = b.addRunArtifact(exe);
        run_cmd.step.dependOn(b.getInstallStep());
        if (b.args) |args| {
            run_cmd.addArgs(args);
        }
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
            .name = "zigline_web",
            .root_source_file = b.path(entry),
            .target = target,
            .optimize = optimize,
        });
        wasm.rdynamic = true;
        wasm.entry = .disabled;
        wasm.root_module.addImport("core", core_mod);
        b.installArtifact(wasm);
    }

    // 3. Android NDK shared library (loaded by Raylib NativeActivity + Kotlin JNI bridge)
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
