using System;
using System.IO;
using System.Runtime.InteropServices;
using System.IO.Compression;
using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;

static class Launcher {
    const int Block = 8 * 1024 * 1024;
    [DllImport("cabinet.dll", SetLastError=true)]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    static extern bool CreateDecompressor(uint algorithm, IntPtr allocator, out IntPtr handle);
    [DllImport("cabinet.dll", SetLastError=true)]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    static extern bool Decompress(IntPtr handle, byte[] input, UIntPtr length,
                                  [Out] byte[] output, UIntPtr capacity, out UIntPtr written);
    [DllImport("cabinet.dll")]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    static extern bool CloseDecompressor(IntPtr handle);

    static string Inside(string root, string name) {
        var path = Path.GetFullPath(Path.Combine(root, name));
        if (!path.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException(name);
        return path;
    }

    static void Extract(ZipArchive zip, string stage) {
        IntPtr handle;
        if (!CreateDecompressor(5, IntPtr.Zero, out handle))
            throw new System.ComponentModel.Win32Exception();
        try {
            var output = new byte[Block];
            foreach (var entry in zip.Entries) {
                var name = entry.FullName;
                bool copy = name.EndsWith(".copy", StringComparison.Ordinal);
                bool lzms = name.EndsWith(".lzms", StringComparison.Ordinal);
                var dest = Inside(stage, copy || lzms ? name.Substring(0, name.Length - 5) : name);
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                if (copy) {
                    // The producer writes each original before its aliases.
                    using (var reader = new StreamReader(entry.Open()))
                        File.Copy(Inside(stage, reader.ReadToEnd()), dest);
                } else if (!lzms) {
                    entry.ExtractToFile(dest);
                } else {
                    using (var source = new BinaryReader(entry.Open()))
                    using (var file = new FileStream(dest, FileMode.CreateNew, FileAccess.Write)) {
                        long remaining = entry.Length;
                        while (remaining > 0) {
                            int raw = source.ReadInt32(), packed = source.ReadInt32();
                            if (packed <= 0 || packed > raw || raw > Block || packed + 8 > remaining)
                                throw new InvalidDataException(name);
                            var data = source.ReadBytes(packed);
                            if (data.Length != packed) throw new EndOfStreamException();
                            if (packed == raw) file.Write(data, 0, raw);
                            else {
                                UIntPtr count;
                                if (!Decompress(handle, data, (UIntPtr)(uint)packed, output,
                                                (UIntPtr)(uint)raw, out count) || count.ToUInt64() != (uint)raw)
                                    throw new InvalidDataException(name);
                                file.Write(output, 0, raw);
                            }
                            remaining -= packed + 8;
                        }
                    }
                }
            }
        } finally { CloseDecompressor(handle); }
    }

    [STAThread]
    static int Main(string[] args) {
        try {
            var assembly = Assembly.GetExecutingAssembly();
            var home = Path.GetDirectoryName(assembly.Location);
            var runtime = Path.Combine(home, "Runtime");
            var marker = Path.Combine(runtime, ".release");
            var exe = Path.Combine(runtime, "MonaReshape.exe");
            const string digest = "PAYLOAD_HASH";
            if (!File.Exists(marker) || File.ReadAllText(marker) != digest || !File.Exists(exe)) {
                if (Directory.Exists(runtime))
                    throw new IOException("请退出旧程序，将 Runtime 改名后重试。请保留 Data。");
                var stage = runtime + "-" + Guid.NewGuid().ToString("N");
                using (var stream = assembly.GetManifestResourceStream("payload"))
                using (var hash = SHA256.Create()) {
                    if (BitConverter.ToString(hash.ComputeHash(stream)).Replace("-", "") != digest)
                        throw new InvalidDataException("发行包校验失败");
                    stream.Position = 0;
                    using (var zip = new ZipArchive(stream, ZipArchiveMode.Read))
                        Extract(zip, stage);
                }
                File.WriteAllText(Path.Combine(stage, ".release"), digest);
                Directory.Move(stage, runtime);
            }
            if (args.Length == 1 && args[0] == "--extract-only") return 0;
            var start = new ProcessStartInfo(exe) { WorkingDirectory = runtime, UseShellExecute = false };
            start.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
            start.EnvironmentVariables.Remove("NODE_OPTIONS");
            Process.Start(start);
            return 0;
        } catch (Exception e) {
            if (args.Length == 0) MessageBox.Show(e.Message, "MonaReshape");
            return 1;
        }
    }
}
