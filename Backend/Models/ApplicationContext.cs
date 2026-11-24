namespace LifeHub.Models;

using Microsoft.EntityFrameworkCore;


public class ApplicationContext(DbContextOptions<ApplicationContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<Goal> Goals => Set<Goal>();
    public DbSet<LifeFocus> LifeFocuses => Set<LifeFocus>();
    public DbSet<Habit> Habits => Set<Habit>();
    public DbSet<HabitDay> HabitDays => Set<HabitDay>();
    public DbSet<HabitSchedule> HabitSchedules => Set<HabitSchedule>();
    public DbSet<HabitInactivePeriod> HabitInactivePeriods => Set<HabitInactivePeriod>();
    public DbSet<Addiction> Addictions => Set<Addiction>();
    public DbSet<AddictionReset> AddictionResets => Set<AddictionReset>();
    public DbSet<AddictionTriggerEvent> AddictionTriggerEvents => Set<AddictionTriggerEvent>();
    public DbSet<LifeArea> LifeAreas => Set<LifeArea>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<JournalEntry> JournalEntries => Set<JournalEntry>();
    public DbSet<DayFeedback> DayFeedbacks => Set<DayFeedback>();
    public DbSet<PomodoroTimer> PomodoroTimers => Set<PomodoroTimer>();
    public DbSet<PomodoroInterval> PomodoroIntervals => Set<PomodoroInterval>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<PomodoroTimer>().HasKey(t => t.UserId);
        modelBuilder.Entity<PomodoroTimer>().Property(t => t.Revision).IsConcurrencyToken();
        modelBuilder.Entity<PomodoroTimer>().HasOne<User>().WithMany()
            .HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Cascade);
        modelBuilder.Entity<PomodoroTimer>().HasOne<TaskItem>().WithMany()
            .HasForeignKey(t => t.TaskId).OnDelete(DeleteBehavior.SetNull);
        modelBuilder.Entity<PomodoroInterval>().HasOne<User>().WithMany()
            .HasForeignKey(i => i.UserId).OnDelete(DeleteBehavior.Cascade);
        modelBuilder.Entity<PomodoroInterval>().HasOne<TaskItem>().WithMany()
            .HasForeignKey(i => i.TaskId).OnDelete(DeleteBehavior.SetNull);
        modelBuilder.Entity<PomodoroInterval>().HasIndex(i => new { i.UserId, i.CompletedAt });

        modelBuilder.Entity<HabitSchedule>()
            .HasOne(x => x.Habit).WithMany(x => x.Schedules)
            .HasForeignKey(x => x.HabitId).OnDelete(DeleteBehavior.Cascade);
        modelBuilder.Entity<HabitSchedule>()
            .HasIndex(x => new { x.HabitId, x.EffectiveFrom }).IsUnique();
        modelBuilder.Entity<HabitInactivePeriod>()
            .HasOne(x => x.Habit).WithMany(x => x.InactivePeriods)
            .HasForeignKey(x => x.HabitId).OnDelete(DeleteBehavior.Cascade);
        modelBuilder.Entity<HabitInactivePeriod>()
            .HasIndex(x => new { x.HabitId, x.StartDate });
        modelBuilder.Entity<HabitInactivePeriod>()
            .HasIndex(x => x.HabitId).IsUnique().HasFilter("\"EndDate\" IS NULL");

        modelBuilder.Entity<DayFeedback>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<DayFeedback>()
            .HasIndex(x => new { x.UserId, x.Date })
            .IsUnique();

        modelBuilder.Entity<DayFeedback>()
            .Property(x => x.Note)
            .HasMaxLength(1000);

        modelBuilder.Entity<DayFeedback>()
            .ToTable(t => t.HasCheckConstraint("CK_DayFeedbacks_Score", "Score >= 0 AND Score <= 10"));

        // Keep delete behaviors explicit for consistency across the model.

        modelBuilder.Entity<User>()
            .HasMany(x => x.Tasks)
            .WithOne()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<User>()
            .HasMany(x => x.Habits)
            .WithOne()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<User>()
            .HasMany(x => x.Addictions)
            .WithOne()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<User>()
            .HasMany(x => x.LifeAreas)
            .WithOne()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<User>()
            .HasMany(x => x.Goals)
            .WithOne()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<User>()
            .HasMany(x => x.Focuses)
            .WithOne()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<TaskItem>()
            .HasOne(x => x.Goal)
            .WithMany(x => x.Tasks)
            .HasForeignKey(x => x.GoalId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<Habit>()
            .HasOne(x => x.Goal)
            .WithMany()
            .HasForeignKey(x => x.GoalId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<Addiction>()
            .HasOne(x => x.Goal)
            .WithMany()
            .HasForeignKey(x => x.GoalId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<TaskItem>()
            .HasOne(x => x.LifeArea)
            .WithMany()
            .HasForeignKey(x => x.LifeAreaId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<Habit>()
            .HasOne(x => x.LifeArea)
            .WithMany()
            .HasForeignKey(x => x.LifeAreaId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<Addiction>()
            .HasOne(x => x.LifeArea)
            .WithMany()
            .HasForeignKey(x => x.LifeAreaId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<Goal>()
            .HasOne(x => x.LifeArea)
            .WithMany()
            .HasForeignKey(x => x.LifeAreaId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<AddictionReset>()
            .HasOne(x => x.Addiction)
            .WithMany(x => x.Resets)
            .HasForeignKey(x => x.AddictionId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<AddictionReset>()
            .HasOne(x => x.JournalEntry)
            .WithMany()
            .HasForeignKey(x => x.JournalEntryId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<AddictionTriggerEvent>()
            .HasOne(x => x.Addiction)
            .WithMany(x => x.TriggerEvents)
            .HasForeignKey(x => x.AddictionId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<AddictionTriggerEvent>()
            .HasOne(x => x.JournalEntry)
            .WithMany()
            .HasForeignKey(x => x.JournalEntryId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<Goal>()
            .HasOne(x => x.LifeFocus)
            .WithMany(x => x.Goals)
            .HasForeignKey(x => x.LifeFocusId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<HabitDay>()
            .HasIndex(x => new { x.HabitId, x.Date })
            .IsUnique();

        modelBuilder.Entity<RefreshToken>()
            .HasOne(x => x.User)
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<RefreshToken>()
            .HasIndex(x => x.Token)
            .IsUnique();

        modelBuilder.Entity<HabitDay>()
            .HasOne(x => x.Habit)
            .WithMany(x => x.Days)
            .HasForeignKey(x => x.HabitId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<JournalEntry>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<JournalEntry>()
            .HasOne(x => x.TaskItem)
            .WithMany()
            .HasForeignKey(x => x.TaskItemId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<JournalEntry>()
            .HasOne(x => x.Habit)
            .WithMany()
            .HasForeignKey(x => x.HabitId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<JournalEntry>()
            .HasOne(x => x.Addiction)
            .WithMany()
            .HasForeignKey(x => x.AddictionId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<JournalEntry>()
            .HasOne(x => x.Goal)
            .WithMany()
            .HasForeignKey(x => x.GoalId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<JournalEntry>()
            .HasOne(x => x.LifeArea)
            .WithMany()
            .HasForeignKey(x => x.LifeAreaId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<JournalEntry>()
            .HasIndex(x => new { x.UserId, x.IsPinned, x.CreatedAt });
    }
}
