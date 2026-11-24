using System.Security.Claims;
using LifeHub.Controllers;
using LifeHub.DTOs;
using LifeHub.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Xunit;

namespace Backend.Tests;

public class PomodoroTests : IDisposable
{
    private readonly SqliteConnection connection = new("Data Source=:memory:");
    private readonly ApplicationContext context;
    private readonly Guid userId = Guid.NewGuid();
    private readonly Guid otherId = Guid.NewGuid();
    private readonly ManualClock clock = new();
    private readonly TaskItem task;
    private readonly PomodoroController controller;

    public PomodoroTests()
    {
        connection.Open();
        context = NewContext();
        context.Database.EnsureCreated();
        foreach (var id in new[] { userId, otherId })
            context.Users.Add(new() { Id = id, Name = "Test", Email = $"{id}@example.test", PasswordHash = "unused" });
        task = new() { Id = Guid.NewGuid(), UserId = userId, Title = "Focus", PomodoroEstimate = 2 };
        context.Tasks.Add(task);
        context.SaveChanges();
        controller = ForUser(userId);
    }

    [Fact]
    public async Task PauseResume_PersistsRemainingAndCountsAnIntervalOnlyOnce()
    {
        var start = (await controller.Start(new(task.Id))).Value!;
        Assert.Equal("running", start.Timer.Status);
        clock.Advance(10);
        var paused = (await controller.Pause()).Value!;
        Assert.Equal(1490, paused.Timer.RemainingSeconds);
        Assert.Null(paused.Timer.Deadline);
        clock.Advance(3600);
        using (var reloaded = NewContext())
        {
            var afterReload = (await ForUser(userId, reloaded).Get()).Value!;
            Assert.Equal("paused", afterReload.Timer.Status);
            Assert.Equal(1490, afterReload.Timer.RemainingSeconds);
        }
        await controller.Resume();
        clock.Advance(1490);
        var completed = (await controller.Get()).Value!;
        Assert.Equal("break", completed.Timer.Phase);
        Assert.Equal(300, completed.Timer.RemainingSeconds);
        Assert.Single(completed.History);
        Assert.Equal(1, task.PomodoroCompleted);
        Assert.Null(task.CompletionDate);
        Assert.Single((await controller.Get()).Value!.History);
        clock.Advance(300);
        Assert.Equal("idle", (await controller.Get()).Value!.Timer.Status);
    }

    [Fact]
    public async Task SleepingPastFocusAndBreak_RecordsOneFocusWithoutStartingMoreWork()
    {
        await controller.Start(new(task.Id));
        clock.Advance(7200);
        var result = (await controller.Get()).Value!;
        Assert.Equal("idle", result.Timer.Status);
        var interval = Assert.Single(result.History);
        Assert.Equal(25, interval.WorkMinutes);
        Assert.Equal(clock.GetUtcNow().UtcDateTime.AddSeconds(-7200 + 1500), interval.CompletedAt);
    }

    [Fact]
    public async Task Stop_DiscardsPartialFocusButPreservesCompletedFocus()
    {
        await controller.Start(new(task.Id));
        clock.Advance(10);
        Assert.Empty((await controller.Stop()).Value!.History);
        Assert.Equal(0, task.PomodoroCompleted);
        await controller.Start(new(task.Id));
        clock.Advance(1500);
        var result = (await controller.Stop()).Value!;
        Assert.Equal("idle", result.Timer.Status);
        Assert.Single(result.History);
    }

    [Fact]
    public async Task SettingsDuringFocus_PreserveCurrentDurationAndApplyToNextIntervals()
    {
        await controller.Start(new(task.Id));
        clock.Advance(60);
        var updated = (await controller.Settings(new(50, 10))).Value!;
        Assert.Equal(1500, updated.Timer.DurationSeconds);
        Assert.Equal(1440, updated.Timer.RemainingSeconds);
        clock.Advance(1440);
        var rest = (await controller.Get()).Value!;
        Assert.Equal(600, rest.Timer.DurationSeconds);
        Assert.Equal(25, Assert.Single(rest.History).WorkMinutes);
        clock.Advance(600);
        var next = (await controller.Start(new(task.Id))).Value!;
        Assert.Equal(3000, next.Timer.DurationSeconds);
    }

    [Fact]
    public async Task OwnershipAndValidation_ProtectOtherUsersAndExistingProgress()
    {
        var other = ForUser(otherId);
        Assert.IsType<NotFoundResult>((await other.Start(new(task.Id))).Result);
        Assert.IsType<NotFoundResult>((await other.Estimate(task.Id, new(3))).Result);
        Assert.IsType<BadRequestResult>((await controller.Settings(new(0, 5))).Result);
        Assert.IsType<BadRequestResult>((await controller.Estimate(task.Id, new(-1))).Result);
        await controller.Start(new(task.Id));
        Assert.IsType<ConflictResult>((await controller.Start(new(task.Id))).Result);
        Assert.IsType<BadRequestResult>((await controller.Estimate(task.Id, new(0))).Result);
        clock.Advance(1500);
        await controller.Get();
        Assert.Empty((await other.Get()).Value!.History);
        Assert.IsType<BadRequestResult>((await controller.Estimate(task.Id, new(0))).Result);
    }

    [Fact]
    public async Task OrdinaryTaskEditing_PreservesEstimatesAndProgress()
    {
        await controller.Start(new(task.Id));
        clock.Advance(1500);
        await controller.Get();
        var tasks = new TasksController(context) { ControllerContext = controller.ControllerContext };
        var result = (await tasks.Update(task.Id, new("Renamed", null, null, null, null, null, null, 1))).Value!;
        Assert.Equal(2, result.PomodoroEstimate);
        Assert.Equal(1, result.PomodoroCompleted);
        Assert.Equal("Focus", Assert.Single((await controller.Get()).Value!.History).TaskTitle);
    }

    [Theory]
    [InlineData(10, 0)]
    [InlineData(1501, 1)]
    public async Task CompletingTask_CancelsPartialFocusButKeepsAlreadyEarnedFocus(int elapsed, int earned)
    {
        await controller.Start(new(task.Id));
        clock.Advance(elapsed);
        task.CompletionDate = clock.GetUtcNow();
        await context.SaveChangesAsync();
        var result = (await controller.Get()).Value!;
        Assert.Equal(earned, result.History.Count);
        Assert.Equal(earned, task.PomodoroCompleted);
        Assert.Equal(earned == 0 ? "idle" : "running", result.Timer.Status);
    }

    [Fact]
    public async Task DeletingTask_KeepsHistoryAndCancelsUnfinishedTimer()
    {
        await controller.Start(new(task.Id));
        clock.Advance(1500);
        await controller.Stop();
        await controller.Start(new(task.Id));
        clock.Advance(10);
        context.Tasks.Remove(task);
        await context.SaveChangesAsync();
        var result = (await controller.Get()).Value!;
        Assert.Equal("idle", result.Timer.Status);
        Assert.Equal("Focus", Assert.Single(result.History).TaskTitle);
        Assert.Null(result.History[0].TaskId);
    }

    [Fact]
    public async Task ConcurrentTabs_DoNotDoubleCountTheSameInterval()
    {
        await controller.Start(new(task.Id));
        using var stale = NewContext();
        await stale.PomodoroTimers.SingleAsync();
        await stale.Tasks.SingleAsync();
        clock.Advance(1500);
        await controller.Get();
        var race = await ForUser(userId, stale).Get();
        Assert.IsType<ConflictResult>(race.Result);
        Assert.Single(await context.PomodoroIntervals.ToListAsync());
        Assert.Equal(1, (await context.Tasks.AsNoTracking().SingleAsync()).PomodoroCompleted);
    }

    private ApplicationContext NewContext() => new(new DbContextOptionsBuilder<ApplicationContext>().UseSqlite(connection).Options);
    [Fact]
    public async Task Migration_UpgradesExistingTasksWithoutChangingTheirData()
    {
        using var migrationConnection = new SqliteConnection("Data Source=:memory:");
        migrationConnection.Open();
        using var database = new ApplicationContext(new DbContextOptionsBuilder<ApplicationContext>().UseSqlite(migrationConnection).Options);
        var prior = database.Database.GetMigrations().Last(name => !name.EndsWith("_AddPomodoro"));
        await database.GetService<IMigrator>().MigrateAsync(prior);
        var id = Guid.NewGuid();
        await database.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO Users (Id, Name, Email, PasswordHash) VALUES ({userId}, 'Test', 'test@example.test', 'unused')");
        await database.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO Tasks (Id, UserId, Title, SortOrder) VALUES ({id}, {userId}, 'Existing task', 7)");
        await database.Database.MigrateAsync();
        var existing = await database.Tasks.SingleAsync();
        Assert.Equal("Existing task", existing.Title);
        Assert.Equal(7, existing.SortOrder);
        Assert.Equal(0, existing.PomodoroEstimate);
        Assert.Equal(0, existing.PomodoroCompleted);
        Assert.Empty(await database.PomodoroIntervals.ToListAsync());
        Assert.Empty(await database.PomodoroTimers.ToListAsync());
    }
    private PomodoroController ForUser(Guid id, ApplicationContext? db = null) => new(db ?? context, clock)
    {
        ControllerContext = new() { HttpContext = new DefaultHttpContext {
            User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id.ToString())], "Test"))
        }}
    };
    public void Dispose() { context.Dispose(); connection.Dispose(); }
    private sealed class ManualClock : TimeProvider
    {
        private DateTimeOffset now = new(2026, 11, 24, 10, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => now;
        public void Advance(int seconds) => now = now.AddSeconds(seconds);
    }
}
