using System;
using System.Diagnostics;
using System.IO;

internal static class HostMonitorLauncher
{
    private static int Main(string[] args)
    {
        if (args.Length != 1 || !Path.IsPathRooted(args[0]))
            return 1;

        string development = AppDomain.CurrentDomain.BaseDirectory;
        string projectRoot = Path.GetFullPath(Path.Combine(development, ".."));
        string script = Path.Combine(projectRoot, "infrastructure", "host-agent", "agent.mjs");
        string config = Path.Combine(development, "host-agent.local.json");
        try
        {
            var start = new ProcessStartInfo
            {
                FileName = args[0],
                Arguments = "\"" + script + "\" \"" + config + "\"",
                WorkingDirectory = projectRoot,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using (Process monitor = Process.Start(start))
            {
                monitor.WaitForExit();
                return monitor.ExitCode;
            }
        }
        catch (System.ComponentModel.Win32Exception)
        {
            return 1;
        }
    }
}
