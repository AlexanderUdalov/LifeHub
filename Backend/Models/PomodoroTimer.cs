namespace LifeHub.Models;

/// <summary>One shared timer per user. Deadlines, rather than ticks, drive the countdown.</summary>
public class PomodoroTimer
{
    public Guid UserId { get; set; }
    public int WorkMinutes { get; set; } = 25;
    public int BreakMinutes { get; set; } = 5;
    public string Phase { get; set; } = "focus";
    public string Status { get; set; } = "idle";
    public Guid? SessionId { get; set; }
    public Guid? TaskId { get; set; }
    public string? TaskTitle { get; set; }
    public DateTime? StartedAt { get; set; }
    public DateTime? Deadline { get; set; }
    public double RemainingSeconds { get; set; } = 25 * 60;
    public int DurationSeconds { get; set; } = 25 * 60;
    public int SessionWorkMinutes { get; set; } = 25;
    public Guid Revision { get; set; } = Guid.NewGuid();
}

/// <summary>The title snapshot preserves history when a task is renamed or deleted.</summary>
public class PomodoroInterval
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid? TaskId { get; set; }
    public required string TaskTitle { get; set; }
    public DateTime StartedAt { get; set; }
    public DateTime CompletedAt { get; set; }
    public int WorkMinutes { get; set; }
}
