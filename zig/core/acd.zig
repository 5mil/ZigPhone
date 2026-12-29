const std = @import("std");
const state = @import("state.zig");

pub const SkillProficiency = struct {
    skill_id: []const u8,
    level: u8, // 1 = trainee, 2 = standard, 3 = specialist
};

pub const CandidateAgent = struct {
    id: []const u8,
    agent_state: state.AgentState,
    idle_since_ms: u64,
    proficiencies: []const SkillProficiency,

    pub fn proficiencyFor(self: CandidateAgent, skill_id: []const u8) u8 {
        for (self.proficiencies) |p| {
            if (std.mem.eql(u8, p.skill_id, skill_id)) return p.level;
        }
        return 0;
    }
};

/// Ranks available agents by highest proficiency level (3 -> 1), breaking ties by longest idle time.
pub fn matchBestAgent(candidates: []const CandidateAgent, skill_id: []const u8) ?usize {
    var best_idx: ?usize = null;
    var best_prof: u8 = 0;
    var best_idle_since: u64 = std.math.maxInt(u64);

    for (candidates, 0..) |agent, idx| {
        if (agent.agent_state != .available) continue;
        const prof = agent.proficiencyFor(skill_id);
        if (prof == 0) continue;

        const better_prof = prof > best_prof;
        const same_prof_longer_idle = (prof == best_prof and agent.idle_since_ms < best_idle_since);
        if (better_prof or same_prof_longer_idle) {
            best_idx = idx;
            best_prof = prof;
            best_idle_since = agent.idle_since_ms;
        }
    }

    return best_idx;
}

test "matchBestAgent chooses highest proficiency and longest idle tie-breaker" {
    const prof_l2 = [_]SkillProficiency{.{ .skill_id = "sk-voice-vip", .level = 2 }};
    const prof_l3 = [_]SkillProficiency{.{ .skill_id = "sk-voice-vip", .level = 3 }};

    const agents = [_]CandidateAgent{
        .{ .id = "agt-1", .agent_state = .available, .idle_since_ms = 50, .proficiencies = &prof_l2 },
        .{ .id = "agt-2", .agent_state = .busy, .idle_since_ms = 10, .proficiencies = &prof_l3 },
        .{ .id = "agt-3", .agent_state = .available, .idle_since_ms = 400, .proficiencies = &prof_l3 },
        .{ .id = "agt-4", .agent_state = .available, .idle_since_ms = 150, .proficiencies = &prof_l3 },
    };

    try std.testing.expectEqual(@as(?usize, 3), matchBestAgent(&agents, "sk-voice-vip"));
    try std.testing.expectEqual(@as(?usize, null), matchBestAgent(&agents, "sk-unknown"));
}
