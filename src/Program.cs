using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;

namespace C17App
{
    class Program
    {
        private static HttpServer _server;
        private static Process _appProcess;
        private const int DefaultPort = 7170;

        [STAThread]
        static void Main(string[] args)
        {
            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            string dataDir = Path.Combine(appDir, "data");
            string webRoot = Path.Combine(appDir, "web");

            // In development, fallback to scratch project folder if needed
            if (!Directory.Exists(webRoot))
            {
                string devWeb = Path.GetFullPath(Path.Combine(appDir, "..", "web"));
                if (Directory.Exists(devWeb)) webRoot = devWeb;
            }
            if (!Directory.Exists(dataDir))
            {
                string devData = Path.GetFullPath(Path.Combine(appDir, "..", "data"));
                if (Directory.Exists(devData)) dataDir = devData;
                else Directory.CreateDirectory(dataDir);
            }

            int port = DefaultPort;
            bool serverOnly = false;
            bool forceHost = false;
            bool forceClient = false;
            string clientServerUrl = null;

            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i].ToLowerInvariant();
                if (a == "--server-only" || a == "-s") serverOnly = true;
                else if (a == "--host" || a == "-h") forceHost = true;
                else if (a == "--client" || a == "-c") forceClient = true;
                else if (a == "--port" && i + 1 < args.Length) int.TryParse(args[++i], out port);
                else if (a == "--server" && i + 1 < args.Length) clientServerUrl = args[++i];
            }

            Console.WriteLine("==================================================================");
            Console.WriteLine("  C17 – REPORT ON APPOINTMENT ISSUED");
            Console.WriteLine("  Philippine Government HRMO / Personnel Registry System");
            Console.WriteLine("==================================================================");

            string configFile = Path.Combine(dataDir, "c17_client_config.json");
            var config = LoadConfig(configFile);

            // Determine operating mode
            bool isHost = true;
            string targetUrl = string.Format("http://localhost:{0}/", port);

            if (forceHost)
            {
                isHost = true;
            }
            else if (forceClient || (!string.IsNullOrEmpty(clientServerUrl)))
            {
                isHost = false;
                targetUrl = NormalizeUrl(clientServerUrl ?? config.server_url ?? string.Format("http://localhost:{0}/", port));
            }
            else if (config != null && config.mode == "client" && !string.IsNullOrEmpty(config.server_url))
            {
                isHost = false;
                targetUrl = NormalizeUrl(config.server_url);
            }

            if (isHost)
            {
                Console.WriteLine("\n[MODE] Starting as CENTRAL HOST SERVER...");
                Database db = new Database(dataDir);
                _server = new HttpServer(port, webRoot, db);
                _server.Start();
                targetUrl = string.Format("http://localhost:{0}/", port);
            }
            else
            {
                Console.WriteLine(string.Format("\n[MODE] Starting as LAN CLIENT connecting to: {0}", targetUrl));
            }

            if (serverOnly)
            {
                Console.WriteLine("\nRunning in dedicated SERVER-ONLY background mode. Press Ctrl+C to exit.");
                while (true)
                {
                    Thread.Sleep(5000);
                }
            }

            // Launch Dedicated Desktop Window
            Console.WriteLine(string.Format("\nOpening C17 Desktop Window at {0}...", targetUrl));
            LaunchDesktopWindow(targetUrl);

            // If we're hosting, keep process alive until user closes the desktop window
            if (isHost && _server != null)
            {
                if (_appProcess != null && !_appProcess.HasExited)
                {
                    _appProcess.WaitForExit();
                    Console.WriteLine("\nDesktop application closed. Shutting down server...");
                    _server.Stop();
                }
                else
                {
                    // Fallback console wait
                    Console.WriteLine("\nPress Ctrl+C or Enter to stop C17 Server.");
                    Console.ReadLine();
                    _server.Stop();
                }
            }
        }

        private static void LaunchDesktopWindow(string targetUrl)
        {
            string edgePath = FindEdgeBrowser();
            string profileDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "C17_App_Profile"
            );

            if (!Directory.Exists(profileDir))
            {
                Directory.CreateDirectory(profileDir);
            }

            if (!string.IsNullOrEmpty(edgePath) && File.Exists(edgePath))
            {
                string arguments = string.Format(
                    "--app=\"{0}\" --user-data-dir=\"{1}\" --window-name=\"C17 – REPORT ON APPOINTMENT ISSUED\" --window-size=1366,850",
                    targetUrl,
                    profileDir
                );

                var psi = new ProcessStartInfo
                {
                    FileName = edgePath,
                    Arguments = arguments,
                    UseShellExecute = false
                };

                try
                {
                    _appProcess = Process.Start(psi);
                    return;
                }
                catch (Exception ex)
                {
                    Console.WriteLine("Warning: Could not launch Edge in app mode: " + ex.Message);
                }
            }

            // Fallback: standard system launcher
            try
            {
                _appProcess = Process.Start(new ProcessStartInfo
                {
                    FileName = targetUrl,
                    UseShellExecute = true
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine("Error opening URL: " + ex.Message);
            }
        }

        private static string FindEdgeBrowser()
        {
            string[] paths = new string[]
            {
                @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\Edge\Application\msedge.exe")
            };

            foreach (var p in paths)
            {
                if (File.Exists(p)) return p;
            }
            return null;
        }

        private static string NormalizeUrl(string url)
        {
            if (string.IsNullOrEmpty(url)) return "http://localhost:7170/";
            url = url.Trim();
            if (!url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) && !url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                url = "http://" + url;
            }
            if (!url.EndsWith("/"))
            {
                url += "/";
            }
            return url;
        }

        private class ClientConfig
        {
            public string mode { get; set; } // "host" or "client"
            public string server_url { get; set; }
        }

        private static ClientConfig LoadConfig(string configFile)
        {
            try
            {
                if (File.Exists(configFile))
                {
                    string json = File.ReadAllText(configFile);
                    var ser = new JavaScriptSerializer();
                    return ser.Deserialize<ClientConfig>(json);
                }
            }
            catch { }
            return new ClientConfig { mode = "host", server_url = "http://localhost:7170/" };
        }
    }
}
