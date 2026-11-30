using koala.src.Modules.Core.Services;
using Microsoft.AspNetCore.Http;

namespace koala.src.Modules.Core.Tests.UnitTests;

internal sealed class CoreFileOperations : ITaskItemFileOperations
{
    public HashSet<string> ExistingFiles { get; } = [];
    public List<string> DirectoryCreations { get; } = [];
    public List<string> Deletes { get; } = [];
    public List<string> Writes { get; } = [];
    public List<(string Source, string Destination)> Moves { get; } = [];
    public bool ThrowOnCreateDirectory { get; init; }
    public bool ThrowOnWrite { get; init; }
    public bool ThrowOnDelete { get; init; }
    public bool ThrowOnMove { get; init; }

    public void CreateDirectory(string path)
    {
        if (ThrowOnCreateDirectory) throw new IOException("Simulated directory failure");
        DirectoryCreations.Add(path);
    }

    public void Move(string source, string destination, bool overwrite)
    {
        if (ThrowOnMove) throw new IOException("Simulated move failure");
        Moves.Add((source, destination));
        ExistingFiles.Remove(source);
        ExistingFiles.Add(destination);
    }

    public Task WriteAsync(string path, IFormFile file, bool createNew)
    {
        if (ThrowOnWrite) throw new IOException("Simulated write failure");
        Writes.Add(path);
        ExistingFiles.Add(path);
        return Task.CompletedTask;
    }

    public Task<byte[]> ReadAllBytesAsync(string path) => Task.FromResult(Array.Empty<byte>());
    public bool Exists(string path) => ExistingFiles.Contains(path);

    public void Delete(string path)
    {
        if (ThrowOnDelete) throw new IOException("Simulated delete failure");
        Deletes.Add(path);
        ExistingFiles.Remove(path);
    }
}
