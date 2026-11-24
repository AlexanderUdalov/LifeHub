using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using LifeHub.Controllers;
using LifeHub.Models;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace Backend.Tests;

public class PomodoroHttpTests
{
    [Fact]
    public async Task EstimatesAndSettings_AcceptValidRequestsAndRejectInvalidValuesThroughMvc()
    {
        // Exercise routing, JSON binding and MVC validation, which direct controller calls bypass.
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        builder.Services.AddDbContext<ApplicationContext>(options => options.UseSqlite(connection));
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddAuthentication("Test").AddScheme<AuthenticationSchemeOptions, TestAuthentication>("Test", _ => { });
        builder.Services.AddAuthorization();
        builder.Services.AddControllers().AddApplicationPart(typeof(PomodoroController).Assembly);
        await using var app = builder.Build();
        app.UseDeveloperExceptionPage();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapControllers();
        var taskId = Guid.NewGuid();
        using (var scope = app.Services.CreateScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<ApplicationContext>();
            await database.Database.EnsureCreatedAsync();
            database.Users.Add(new() { Id = TestAuthentication.UserId, Name = "Test", Email = "test@example.test", PasswordHash = "unused" });
            database.Tasks.Add(new() { Id = taskId, UserId = TestAuthentication.UserId, Title = "Today", DueDate = DateTimeOffset.UtcNow });
            await database.SaveChangesAsync();
        }
        await app.StartAsync();
        try
        {
            using var client = new HttpClient { BaseAddress = new Uri(app.Urls.Single()) };
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/pomodoro")).StatusCode);
            var estimate = await client.PutAsJsonAsync($"/api/pomodoro/tasks/{taskId}/estimate", new { intervals = 2 });
            Assert.True(estimate.IsSuccessStatusCode, $"Estimate returned {(int)estimate.StatusCode}: {await estimate.Content.ReadAsStringAsync()}");
            var settings = await client.PutAsJsonAsync("/api/pomodoro/settings", new { workMinutes = 30, breakMinutes = 5 });
            Assert.True(settings.IsSuccessStatusCode, $"Settings returned {(int)settings.StatusCode}: {await settings.Content.ReadAsStringAsync()}");
            using var snapshot = System.Text.Json.JsonDocument.Parse(await estimate.Content.ReadAsStringAsync());
            Assert.Equal(2, snapshot.RootElement.GetProperty("progress")[0].GetProperty("estimate").GetInt32());
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/pomodoro/tasks/{taskId}/estimate", new { intervals = -1 })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/pomodoro/tasks/{taskId}/estimate", new { intervals = 101 })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/pomodoro/settings", new { workMinutes = 0, breakMinutes = 5 })).StatusCode);
            using var verifyScope = app.Services.CreateScope();
            var saved = await verifyScope.ServiceProvider.GetRequiredService<ApplicationContext>().Tasks.SingleAsync();
            Assert.Equal(2, saved.PomodoroEstimate);
        }
        finally { await app.StopAsync(); }
    }

    private sealed class TestAuthentication(IOptionsMonitor<AuthenticationSchemeOptions> options,
        ILoggerFactory logger, UrlEncoder encoder) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        public static readonly Guid UserId = Guid.NewGuid();
        protected override Task<AuthenticateResult> HandleAuthenticateAsync() => Task.FromResult(AuthenticateResult.Success(
            new AuthenticationTicket(new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, UserId.ToString())], "Test")), Scheme.Name)));
    }
}
