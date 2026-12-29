const core = @import("core");

pub const Palette = struct {
    pub const canvas_hex: u32 = 0x0B0F17FF;
    pub const surface_hex: u32 = 0x111827FF;
    pub const elevated_hex: u32 = 0x161F30FF;
    pub const border_hex: u32 = 0x1F2937FF;
    pub const text_primary_hex: u32 = 0xF1F5F9FF;
    pub const text_muted_hex: u32 = 0x94A3B8FF;
    pub const accent_amber_hex: u32 = 0xF59E0BFF;
    pub const state_ok_hex: u32 = 0x22C55EFF;
    pub const state_call_hex: u32 = 0x38BDF8FF;
    pub const state_alert_hex: u32 = 0xEF4444FF;
};

pub const Layout = struct {
    pub const sidebar_w: i32 = 236;
    pub const topbar_h: i32 = 56;
    pub const queue_pane_w: i32 = 310;
    pub const crm_pane_w: i32 = 330;
    pub const table_row_h: i32 = 40;
};

pub const Tab = enum {
    agent_desktop,
    acd_queues,
    supervisor,
    ivr_studio,
    crm_directory,
};

pub const ConsoleUi = struct {
    agent_state: core.AgentState,
    selected_tab: Tab,
    gateway_url: []const u8,
    muted: bool = false,
    on_hold: bool = false,
    dtmf_len: usize = 0,
    dtmf_buf: [16]u8 = undefined,
    last_routed_skill: []const u8 = "",

    pub fn pushDtmf(self: *ConsoleUi, digit: u8) void {
        if (self.dtmf_len >= self.dtmf_buf.len) return;
        self.dtmf_buf[self.dtmf_len] = digit;
        self.dtmf_len += 1;
    }

    pub fn handleShortcuts(self: *ConsoleUi, rl: anytype) void {
        if (rl.isKeyPressed(.f1)) self.selected_tab = .agent_desktop;
        if (rl.isKeyPressed(.f2)) self.selected_tab = .acd_queues;
        if (rl.isKeyPressed(.f3)) self.selected_tab = .supervisor;
        if (rl.isKeyPressed(.f4)) self.selected_tab = .ivr_studio;
        if (rl.isKeyPressed(.f5)) self.selected_tab = .crm_directory;
        if (rl.isKeyPressed(.m)) self.muted = !self.muted;
        if (rl.isKeyPressed(.h)) self.on_hold = !self.on_hold;
    }
};

pub fn renderFrame(rl: anytype, console: *const ConsoleUi) void {
    const w = rl.getScreenWidth();
    const h = rl.getScreenHeight();

    rl.clearBackground(rl.getColor(Palette.canvas_hex));

    // Left sidebar
    rl.drawRectangle(0, 0, Layout.sidebar_w, h, rl.getColor(Palette.canvas_hex));
    rl.drawLine(Layout.sidebar_w, 0, Layout.sidebar_w, h, rl.getColor(Palette.border_hex));
    rl.drawText("Zigline", 20, 18, 20, rl.getColor(Palette.text_primary_hex));

    // Top bar
    rl.drawRectangle(Layout.sidebar_w, 0, w - Layout.sidebar_w, Layout.topbar_h, rl.getColor(Palette.surface_hex));
    rl.drawLine(Layout.sidebar_w, Layout.topbar_h, w, Layout.topbar_h, rl.getColor(Palette.border_hex));
    rl.drawText(@tagName(console.selected_tab), Layout.sidebar_w + 20, 20, 16, rl.getColor(Palette.text_primary_hex));

    // Active agent state readout
    const state_color = switch (console.agent_state) {
        .available => Palette.state_ok_hex,
        .busy => Palette.state_call_hex,
        .acw => Palette.accent_amber_hex,
        else => Palette.text_muted_hex,
    };
    rl.drawText(@tagName(console.agent_state), w - 140, 20, 14, rl.getColor(state_color));

    // Main queue list preview rows
    var y: i32 = Layout.topbar_h + 24;
    for (core.config.skills) |skill| {
        rl.drawRectangle(Layout.sidebar_w + 20, y, w - Layout.sidebar_w - 40, Layout.table_row_h, rl.getColor(Palette.surface_hex));
        rl.drawRectangleLines(Layout.sidebar_w + 20, y, w - Layout.sidebar_w - 40, Layout.table_row_h, rl.getColor(Palette.border_hex));
        rl.drawText(skill.name.ptr, Layout.sidebar_w + 34, y + 12, 14, rl.getColor(Palette.text_primary_hex));
        rl.drawText(skill.code.ptr, w - 180, y + 12, 13, rl.getColor(Palette.accent_amber_hex));
        y += Layout.table_row_h + 8;
    }
}
