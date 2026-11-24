using LifeHub.Models;

namespace LifeHub.DTOs;

public record TaskDTO
(
    Guid Id,
    string Title,
    string? Description,
    DateTimeOffset? DueDate,
    DateTimeOffset? CompletionDate,
    string? RecurrenceRule,
    Guid? GoalId,
    Guid? LifeAreaId,
    int? SortOrder,
    int PomodoroEstimate = 0,
    int PomodoroCompleted = 0
);

public record CreateTaskRequest(
    string Title,
    string? Description,
    DateTimeOffset? DueDate,
    string? RecurrenceRule,
    Guid? GoalId,
    Guid? LifeAreaId
);

public record UpdateTaskRequest(
    string? Title,
    string? Description,
    DateTimeOffset? DueDate,
    DateTimeOffset? CompletionDate,
    string? RecurrenceRule,
    Guid? GoalId,
    Guid? LifeAreaId,
    int? SortOrder
);

/// <summary>
/// Paginated list of completed tasks for lazy loading.
/// </summary>
public record CompletedTasksPageResponse(IReadOnlyList<TaskDTO> Items, int Total);

public static class TaskMapping
{
    public static TaskDTO ToDTO(this TaskItem task) =>
        new(
            task.Id,
            task.Title,
            task.Description,
            task.DueDate,
            task.CompletionDate,
            task.RecurrenceRule,
            task.GoalId,
            task.LifeAreaId,
            task.SortOrder,
            task.PomodoroEstimate,
            task.PomodoroCompleted
        );
}
