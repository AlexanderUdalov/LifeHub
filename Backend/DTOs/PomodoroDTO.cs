using System.ComponentModel.DataAnnotations;
using LifeHub.Models;

namespace LifeHub.DTOs;

public record PomodoroSettingsRequest([property: Range(1, 120)] int WorkMinutes,
    [property: Range(1, 60)] int BreakMinutes);
public record PomodoroEstimateRequest([property: Range(0, 100)] int Intervals);
public record StartPomodoroRequest(Guid TaskId);
public record PomodoroProgressDTO(Guid TaskId, int Estimate, int Completed);
public record PomodoroIntervalDTO(Guid Id, Guid? TaskId, string TaskTitle, DateTime StartedAt,
    DateTime CompletedAt, int WorkMinutes);
public record PomodoroTimerDTO(string Phase, string Status, Guid? TaskId, string? TaskTitle,
    DateTime? StartedAt, DateTime? Deadline, double RemainingSeconds, int DurationSeconds);
public record PomodoroStateDTO(int WorkMinutes, int BreakMinutes, DateTime ServerNow,
    PomodoroTimerDTO Timer, IReadOnlyList<PomodoroProgressDTO> Progress,
    IReadOnlyList<PomodoroIntervalDTO> History);
