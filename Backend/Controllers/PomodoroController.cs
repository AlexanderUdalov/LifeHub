using LifeHub.DTOs;
using LifeHub.Models;
using LifeHub.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.Sqlite;

namespace LifeHub.Controllers;

[Authorize]
[ApiController]
[Route("api/pomodoro")]
public class PomodoroController(ApplicationContext context, TimeProvider clock) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType(typeof(PomodoroStateDTO), StatusCodes.Status200OK)]
    public Task<ActionResult<PomodoroStateDTO>> Get() => WithTimer();

    [HttpPut("settings")]
    [ProducesResponseType(typeof(PomodoroStateDTO), StatusCodes.Status200OK)]
    public Task<ActionResult<PomodoroStateDTO>> Settings(PomodoroSettingsRequest request) => WithTimer((timer, _) =>
    {
        if (request.WorkMinutes is < 1 or > 120 || request.BreakMinutes is < 1 or > 60)
            return Task.FromResult<IActionResult?>(BadRequest());
        timer.WorkMinutes = request.WorkMinutes;
        timer.BreakMinutes = request.BreakMinutes;
        if (timer.Status == "idle") Reset(timer);
        return Task.FromResult<IActionResult?>(null);
    });

    [HttpPut("tasks/{id:guid}/estimate")]
    [ProducesResponseType(typeof(PomodoroStateDTO), StatusCodes.Status200OK)]
    public Task<ActionResult<PomodoroStateDTO>> Estimate(Guid id, PomodoroEstimateRequest request) => WithTimer(async (timer, _) =>
    {
        var task = await context.Tasks.FirstOrDefaultAsync(t => t.Id == id && t.UserId == timer.UserId);
        if (task is null) return NotFound();
        var minimum = task.PomodoroCompleted + (timer.Status != "idle" && timer.Phase == "focus" && timer.TaskId == id ? 1 : 0);
        if (request.Intervals < minimum || request.Intervals > 100) return BadRequest();
        task.PomodoroEstimate = request.Intervals;
        return null;
    });

    [HttpPost("start")]
    [ProducesResponseType(typeof(PomodoroStateDTO), StatusCodes.Status200OK)]
    public Task<ActionResult<PomodoroStateDTO>> Start(StartPomodoroRequest request) => WithTimer(async (timer, now) =>
    {
        if (timer.Status != "idle") return Conflict();
        var task = await context.Tasks.FirstOrDefaultAsync(t => t.Id == request.TaskId && t.UserId == timer.UserId);
        if (task is null) return NotFound();
        if (task.CompletionDate.HasValue || task.PomodoroEstimate <= task.PomodoroCompleted) return BadRequest();
        timer.TaskId = task.Id;
        timer.TaskTitle = task.Title;
        timer.SessionId = Guid.NewGuid();
        timer.SessionWorkMinutes = timer.WorkMinutes;
        timer.StartedAt = now;
        timer.DurationSeconds = timer.WorkMinutes * 60;
        timer.RemainingSeconds = timer.DurationSeconds;
        timer.Deadline = now.AddSeconds(timer.RemainingSeconds);
        timer.Phase = "focus";
        timer.Status = "running";
        return null;
    });

    [HttpPost("pause")]
    [ProducesResponseType(typeof(PomodoroStateDTO), StatusCodes.Status200OK)]
    public Task<ActionResult<PomodoroStateDTO>> Pause() => WithTimer((timer, now) =>
    {
        if (timer.Status == "running")
        {
            timer.RemainingSeconds = Math.Max(0, (timer.Deadline!.Value - now).TotalSeconds);
            timer.Deadline = null;
            timer.Status = "paused";
        }
        return Task.FromResult<IActionResult?>(null);
    });

    [HttpPost("resume")]
    [ProducesResponseType(typeof(PomodoroStateDTO), StatusCodes.Status200OK)]
    public Task<ActionResult<PomodoroStateDTO>> Resume() => WithTimer((timer, now) =>
    {
        if (timer.Status == "paused")
        {
            timer.Status = "running";
            timer.Deadline = now.AddSeconds(timer.RemainingSeconds);
        }
        return Task.FromResult<IActionResult?>(null);
    });

    [HttpPost("stop")]
    [ProducesResponseType(typeof(PomodoroStateDTO), StatusCodes.Status200OK)]
    public Task<ActionResult<PomodoroStateDTO>> Stop() => WithTimer((timer, _) =>
    {
        Reset(timer);
        return Task.FromResult<IActionResult?>(null);
    });

    private static void Reset(PomodoroTimer timer)
    {
        timer.Phase = "focus";
        timer.Status = "idle";
        timer.TaskId = null;
        timer.TaskTitle = null;
        timer.SessionId = null;
        timer.StartedAt = null;
        timer.Deadline = null;
        timer.DurationSeconds = timer.WorkMinutes * 60;
        timer.RemainingSeconds = timer.DurationSeconds;
    }

    private async Task Reconcile(PomodoroTimer timer, DateTime now)
    {
        if (timer.Status == "idle") return;
        // Deleting or completing the task cancels an unfinished focus, but keeps an earned break.
        if (timer.Phase == "focus")
        {
            var task = timer.TaskId.HasValue
                ? await context.Tasks.FirstOrDefaultAsync(t => t.Id == timer.TaskId && t.UserId == timer.UserId)
                : null;
            var completedBeforeDeadline = task?.CompletionDate is { } completed &&
                (timer.Status != "running" || completed.UtcDateTime < timer.Deadline);
            if (task is null || completedBeforeDeadline) { Reset(timer); return; }
            if (timer.Status != "running" || timer.Deadline > now) return;
            var finishedAt = timer.Deadline!.Value;
            context.PomodoroIntervals.Add(new()
            {
                Id = timer.SessionId!.Value, UserId = timer.UserId, TaskId = task.Id,
                TaskTitle = timer.TaskTitle!, StartedAt = timer.StartedAt!.Value,
                CompletedAt = finishedAt, WorkMinutes = timer.SessionWorkMinutes
            });
            task.PomodoroCompleted++;
            timer.Phase = "break";
            timer.DurationSeconds = timer.BreakMinutes * 60;
            timer.RemainingSeconds = timer.DurationSeconds;
            timer.Deadline = finishedAt.AddSeconds(timer.DurationSeconds);
        }
        if (timer.Status == "running" && timer.Deadline <= now) Reset(timer);
    }

    private async Task<ActionResult<PomodoroStateDTO>> WithTimer(
        Func<PomodoroTimer, DateTime, Task<IActionResult?>>? change = null)
    {
        var userId = User.GetUserId();
        var now = clock.GetUtcNow().UtcDateTime;
        var timer = await context.PomodoroTimers.SingleOrDefaultAsync(t => t.UserId == userId);
        if (timer is null)
        {
            timer = new() { UserId = userId };
            context.PomodoroTimers.Add(timer);
        }
        await Reconcile(timer, now);
        var error = change is null ? null : await change(timer, now);
        if (context.ChangeTracker.HasChanges())
        {
            // Updating the revision makes simultaneous tabs/devices reconcile a session only once.
            timer.Revision = Guid.NewGuid();
            try { await context.SaveChangesAsync(); }
            catch (DbUpdateConcurrencyException) { return Conflict(); }
            catch (DbUpdateException exception) when (exception.InnerException is SqliteException { SqliteErrorCode: 19 })
            { return Conflict(); }
        }
        if (error is not null) return (ActionResult)error;
        var progress = await context.Tasks.AsNoTracking().Where(t => t.UserId == userId && t.CompletionDate == null)
            .Select(t => new PomodoroProgressDTO(t.Id, t.PomodoroEstimate, t.PomodoroCompleted)).ToListAsync();
        var history = await context.PomodoroIntervals.AsNoTracking().Where(i => i.UserId == userId)
            .OrderByDescending(i => i.CompletedAt).Take(100)
            .Select(i => new PomodoroIntervalDTO(i.Id, i.TaskId, i.TaskTitle, i.StartedAt, i.CompletedAt, i.WorkMinutes)).ToListAsync();
        var remaining = timer.Status == "running" ? Math.Max(0, (timer.Deadline!.Value - now).TotalSeconds) : timer.RemainingSeconds;
        return new PomodoroStateDTO(timer.WorkMinutes, timer.BreakMinutes, now,
            new(timer.Phase, timer.Status, timer.TaskId, timer.TaskTitle, timer.StartedAt, timer.Deadline, remaining, timer.DurationSeconds),
            progress, history);
    }
}
