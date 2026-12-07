using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace C17App
{
    public class HttpServer
    {
        private readonly int _port;
        private readonly string _webRoot;
        private readonly Database _db;
        private TcpListener _listener;
        private bool _isRunning;
        private readonly JavaScriptSerializer _serializer;

        public HttpServer(int port, string webRoot, Database db)
        {
            _port = port;
            _webRoot = webRoot;
            _db = db;
            _serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        }

        public void Start()
        {
            _listener = new TcpListener(IPAddress.Any, _port);
            _listener.Start();
            _isRunning = true;

            Console.WriteLine(string.Format("[C17 Server] Started listening on 0.0.0.0:{0}", _port));
            var ips = GetLocalIpAddresses();
            Console.WriteLine("[C17 Server] Available network endpoints:");
            Console.WriteLine(string.Format("  - Localhost: http://localhost:{0}/", _port));
            foreach (var ip in ips)
            {
                Console.WriteLine(string.Format("  - Office LAN: http://{0}:{1}/", ip, _port));
            }

            ThreadPool.QueueUserWorkItem(ListenLoop);
        }

        public void Stop()
        {
            _isRunning = false;
            try { _listener.Stop(); } catch { }
            Console.WriteLine("[C17 Server] Stopped.");
        }

        private void ListenLoop(object state)
        {
            while (_isRunning)
            {
                try
                {
                    TcpClient client = _listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(ProcessClient, client);
                }
                catch (Exception ex)
                {
                    if (!_isRunning) break;
                    Console.WriteLine("[C17 Server] Accept error: " + ex.Message);
                }
            }
        }

        private void ProcessClient(object state)
        {
            using (TcpClient client = (TcpClient)state)
            {
                client.ReceiveTimeout = 15000;
                client.SendTimeout = 15000;

                try
                {
                    using (NetworkStream stream = client.GetStream())
                    {
                        var req = ParseRequest(stream);
                        if (req == null) return;

                        var res = HandleRequest(req);
                        SendResponse(stream, res);
                    }
                }
                catch (Exception)
                {
                    // Connection closed or timed out
                }
            }
        }

        #region HTTP Parsing & Dispatch

        private class HttpRequest
        {
            public string Method { get; set; }
            public string RawUrl { get; set; }
            public string Path { get; set; }
            public Dictionary<string, string> Query { get; set; }
            public Dictionary<string, string> Headers { get; set; }
            public string Body { get; set; }

            public HttpRequest()
            {
                Query = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                Headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            }
        }

        private class HttpResponse
        {
            public int StatusCode { get; set; }
            public string StatusText { get; set; }
            public string ContentType { get; set; }
            public byte[] BodyBytes { get; set; }
            public Dictionary<string, string> Headers { get; set; }

            public HttpResponse(int code = 200, string text = "OK")
            {
                StatusCode = code;
                StatusText = text;
                ContentType = "application/json; charset=utf-8";
                Headers = new Dictionary<string, string>();
            }
        }

        private void SendResponse(NetworkStream stream, HttpResponse res)
        {
            byte[] body = res.BodyBytes ?? new byte[0];

            var sb = new StringBuilder();
            sb.Append(string.Format("HTTP/1.1 {0} {1}\r\n", res.StatusCode, res.StatusText));
            sb.Append(string.Format("Content-Type: {0}\r\n", res.ContentType));
            sb.Append("Access-Control-Allow-Origin: *\r\n");
            sb.Append("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\n");
            sb.Append("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With\r\n");
            sb.Append("Connection: close\r\n");

            if (res.Headers != null)
            {
                foreach (var h in res.Headers)
                {
                    sb.Append(string.Format("{0}: {1}\r\n", h.Key, h.Value));
                }
            }

            sb.Append(string.Format("Content-Length: {0}\r\n", body.Length));
            sb.Append("\r\n");

            byte[] headerBytes = Encoding.UTF8.GetBytes(sb.ToString());
            stream.Write(headerBytes, 0, headerBytes.Length);

            if (body.Length > 0)
            {
                stream.Write(body, 0, body.Length);
            }
            stream.Flush();
        }

        private HttpRequest ParseRequest(NetworkStream stream)
        {
            var reader = new StreamReader(stream, new UTF8Encoding(false));
            string line = reader.ReadLine();
            if (string.IsNullOrEmpty(line)) return null;

            string[] reqParts = line.Split(' ');
            if (reqParts.Length < 2) return null;

            var req = new HttpRequest
            {
                Method = reqParts[0].Trim().ToUpperInvariant(),
                RawUrl = reqParts[1].Trim()
            };

            int queryIdx = req.RawUrl.IndexOf('?');
            if (queryIdx >= 0)
            {
                req.Path = req.RawUrl.Substring(0, queryIdx);
                string queryString = req.RawUrl.Substring(queryIdx + 1);
                string[] queryPairs = queryString.Split('&');
                foreach (var pair in queryPairs)
                {
                    string[] kv = pair.Split('=');
                    if (kv.Length > 0 && !string.IsNullOrEmpty(kv[0]))
                    {
                        string k = Uri.UnescapeDataString(kv[0].Replace('+', ' '));
                        string v = kv.Length > 1 ? Uri.UnescapeDataString(kv[1].Replace('+', ' ')) : "";
                        req.Query[k] = v;
                    }
                }
            }
            else
            {
                req.Path = req.RawUrl;
            }

            int contentLength = 0;
            string headerLine;
            while (!string.IsNullOrEmpty(headerLine = reader.ReadLine()))
            {
                int colon = headerLine.IndexOf(':');
                if (colon > 0)
                {
                    string headerKey = headerLine.Substring(0, colon).Trim();
                    string headerVal = headerLine.Substring(colon + 1).Trim();
                    req.Headers[headerKey] = headerVal;
                    if (headerKey.Equals("Content-Length", StringComparison.OrdinalIgnoreCase))
                    {
                        int.TryParse(headerVal, out contentLength);
                    }
                }
            }

            if (contentLength > 0)
            {
                char[] bodyChars = new char[contentLength];
                int readTotal = 0;
                while (readTotal < contentLength)
                {
                    int r = reader.Read(bodyChars, readTotal, contentLength - readTotal);
                    if (r <= 0) break;
                    readTotal += r;
                }
                req.Body = new string(bodyChars, 0, readTotal);
            }

            return req;
        }

        private HttpResponse HandleRequest(HttpRequest req)
        {
            // Handle CORS Preflight
            if (req.Method == "OPTIONS")
            {
                return new HttpResponse(204, "No Content") { BodyBytes = new byte[0] };
            }

            // Route API calls
            if (req.Path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
            {
                return HandleApiRequest(req);
            }

            // Serve Static Files
            return HandleStaticFile(req);
        }

        #endregion



        #region Static Files

        private HttpResponse HandleStaticFile(HttpRequest req)
        {
            string cleanPath = req.Path.TrimStart('/');
            if (string.IsNullOrEmpty(cleanPath) || cleanPath == "/")
            {
                cleanPath = "index.html";
            }

            cleanPath = cleanPath.Replace('/', Path.DirectorySeparatorChar);
            string fullPath = Path.Combine(_webRoot, cleanPath);

            if (!File.Exists(fullPath))
            {
                // Fallback to index.html for SPA client navigation
                fullPath = Path.Combine(_webRoot, "index.html");
            }

            if (!File.Exists(fullPath))
            {
                return JsonError(404, "Static file not found: " + cleanPath);
            }

            try
            {
                byte[] bytes = File.ReadAllBytes(fullPath);
                string ext = Path.GetExtension(fullPath).ToLowerInvariant();
                string contentType = GetContentType(ext);

                var res = new HttpResponse(200, "OK")
                {
                    ContentType = contentType,
                    BodyBytes = bytes
                };
                return res;
            }
            catch (Exception ex)
            {
                return JsonError(500, "Error reading file: " + ex.Message);
            }
        }

        private static string GetContentType(string ext)
        {
            switch (ext)
            {
                case ".html": return "text/html; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".js": return "application/javascript; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".svg": return "image/svg+xml";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".ico": return "image/x-icon";
                case ".woff2": return "font/woff2";
                case ".ttf": return "font/ttf";
                default: return "application/octet-stream";
            }
        }

        #endregion



        #region REST API Endpoints

        private HttpResponse HandleApiRequest(HttpRequest req)
        {
            try
            {
                string path = req.Path.ToLowerInvariant();

                // Public Endpoint: Health / Status
                if (path == "/api/status" && req.Method == "GET")
                {
                    return HandleGetStatus();
                }

                // Public Endpoint: Login
                if (path == "/api/auth/login" && req.Method == "POST")
                {
                    return HandleLogin(req);
                }

                // Authenticate all remaining /api/* endpoints
                var user = GetAuthenticatedUser(req);
                if (user == null)
                {
                    return JsonError(401, "Authentication required. Please log in.");
                }

                // Auth Info
                if (path == "/api/auth/me" && req.Method == "GET")
                {
                    return JsonOk(new
                    {
                        id = user.id,
                        username = user.username,
                        full_name = user.full_name,
                        role = user.role
                    });
                }

                if (path == "/api/auth/logout" && req.Method == "POST")
                {
                    string token = ExtractBearerToken(req);
                    AuthService.InvalidateSession(token);
                    return JsonOk(new { message = "Logged out successfully." });
                }

                // Dashboard summary
                if (path == "/api/dashboard" && req.Method == "GET")
                {
                    return HandleGetDashboard(req);
                }

                // Check Duplicate
                if (path == "/api/records/check-duplicate" && req.Method == "POST")
                {
                    return HandleCheckDuplicate(req);
                }

                // For Payroll Roster & Summary
                if (path == "/api/payroll" && req.Method == "GET")
                {
                    return HandleGetPayroll(req);
                }

                // RPSU Integration Roster & Summary
                if (path == "/api/rpsu" && req.Method == "GET")
                {
                    return HandleGetRpsu(req);
                }

                // For IUs Payroll Roster & Summary
                if (path == "/api/ius" && req.Method == "GET")
                {
                    return HandleGetIUs(req);
                }

                // Records CRUD & Export
                if (path == "/api/records/export" && req.Method == "GET")
                {
                    return HandleExportRecords(req);
                }

                if (path == "/api/records" && req.Method == "GET")
                {
                    return HandleGetRecords(req);
                }

                if (path == "/api/records" && req.Method == "POST")
                {
                    return HandleCreateRecord(req, user);
                }

                // Document Upload: POST /api/records/{id}/documents/upload
                if (path.StartsWith("/api/records/") && path.EndsWith("/documents/upload") && req.Method == "POST")
                {
                    return HandleDocumentUpload(req, user);
                }

                // Document View: GET /api/records/{id}/documents/{docId}/view or /download
                if (path.StartsWith("/api/records/") && path.Contains("/documents/") && (path.EndsWith("/view") || path.EndsWith("/download")) && req.Method == "GET")
                {
                    return HandleDocumentView(req, user);
                }

                // Document Delete: DELETE /api/records/{id}/documents/{docId}
                if (path.StartsWith("/api/records/") && path.Contains("/documents/") && req.Method == "DELETE")
                {
                    return HandleDocumentDelete(req, user);
                }

                // Documents List: GET /api/records/{id}/documents
                if (path.StartsWith("/api/records/") && path.EndsWith("/documents") && req.Method == "GET")
                {
                    return HandleGetDocuments(req);
                }

                // Payroll Commit: POST /api/records/{id}/payroll/commit
                if (path.StartsWith("/api/records/") && path.EndsWith("/payroll/commit") && req.Method == "POST")
                {
                    return HandleCommitPayroll(req, user);
                }

                // Payroll Commit to IUs: POST /api/records/{id}/payroll/commit-ius
                if (path.StartsWith("/api/records/") && path.EndsWith("/payroll/commit-ius") && req.Method == "POST")
                {
                    return HandleCommitIUs(req, user);
                }

                // Payroll Checklist Update: PUT /api/records/{id}/payroll/checklist
                if (path.StartsWith("/api/records/") && path.EndsWith("/payroll/checklist") && req.Method == "PUT")
                {
                    return HandleUpdatePayrollChecklist(req, user);
                }

                // Payroll Salary Release: PUT /api/records/{id}/payroll/salary
                if (path.StartsWith("/api/records/") && path.EndsWith("/payroll/salary") && req.Method == "PUT")
                {
                    return HandleUpdateSalaryRelease(req, user);
                }

                // Payroll RPSU Integration Tagging: POST /api/records/{id}/payroll/rpsu
                if (path.StartsWith("/api/records/") && path.EndsWith("/payroll/rpsu") && req.Method == "POST")
                {
                    return HandleTagRpsu(req, user);
                }

                // Payroll Status Update (Integration & Salary): PUT /api/records/{id}/payroll/status
                if (path.StartsWith("/api/records/") && path.EndsWith("/payroll/status") && req.Method == "PUT")
                {
                    return HandleUpdatePayrollStatus(req, user);
                }

                if (path.StartsWith("/api/records/") && req.Method == "GET")
                {
                    string id = req.Path.Substring("/api/records/".Length);
                    var rec = _db.GetAppointmentById(id);
                    if (rec == null) return JsonError(404, "Appointment record not found.");
                    return JsonOk(rec);
                }

                if (path.StartsWith("/api/records/") && req.Method == "PUT")
                {
                    return HandleUpdateRecord(req, user);
                }

                if (path.StartsWith("/api/records/") && req.Method == "DELETE")
                {
                    return HandleDeleteRecord(req, user);
                }

                // Audit Logs
                if (path == "/api/audit-logs" && req.Method == "GET")
                {
                    int limit = 200;
                    if (req.Query.ContainsKey("limit")) int.TryParse(req.Query["limit"], out limit);
                    var logs = _db.GetAuditLogs(limit);
                    return JsonOk(logs);
                }

                // Reference Data
                if (path == "/api/references" && req.Method == "GET")
                {
                    return JsonOk(_db.GetReferenceData());
                }

                if (path == "/api/references" && req.Method == "PUT")
                {
                    if (user.role != "Administrator") return JsonError(403, "Administrator permission required.");
                    var refData = _serializer.Deserialize<ReferenceData>(req.Body ?? "{}");
                    _db.UpdateReferenceData(refData, user.username);
                    return JsonOk(_db.GetReferenceData(), "Reference lists updated successfully.");
                }

                // Settings
                if (path == "/api/settings" && req.Method == "GET")
                {
                    var s = _db.GetSettings();
                    var safe = new SystemSettings
                    {
                        agency_name = s.agency_name,
                        division_name = s.division_name,
                        office_unit = s.office_unit,
                        prepared_by = s.prepared_by,
                        prepared_by_title = s.prepared_by_title,
                        certified_correct = s.certified_correct,
                        certified_correct_title = s.certified_correct_title,
                        noted_by = s.noted_by,
                        noted_by_title = s.noted_by_title,
                        last_backup_at = s.last_backup_at,
                        onedrive_storage_mode = s.onedrive_storage_mode,
                        onedrive_base_folder = s.onedrive_base_folder,
                        onedrive_local_sync_path = s.onedrive_local_sync_path,
                        onedrive_sharepoint_site_url = s.onedrive_sharepoint_site_url,
                        onedrive_tenant_id = s.onedrive_tenant_id,
                        onedrive_client_id = s.onedrive_client_id,
                        onedrive_client_secret = !string.IsNullOrEmpty(s.onedrive_client_secret) ? "******" : "",
                        onedrive_drive_id = s.onedrive_drive_id,
                        max_pdf_size_mb = s.max_pdf_size_mb
                    };
                    return JsonOk(safe);
                }

                if (path == "/api/settings" && req.Method == "PUT")
                {
                    if (user.role != "Administrator") return JsonError(403, "Administrator permission required.");
                    var settings = _serializer.Deserialize<SystemSettings>(req.Body ?? "{}");
                    _db.UpdateSettings(settings, user.username);
                    return JsonOk(_db.GetSettings(), "System settings updated successfully.");
                }

                if (path == "/api/settings/onedrive/test" && req.Method == "POST")
                {
                    if (user.role != "Administrator") return JsonError(403, "Administrator permission required.");
                    var incoming = _serializer.Deserialize<SystemSettings>(req.Body ?? "{}");
                    var current = _db.GetSettings();
                    if (incoming != null)
                    {
                        if (string.IsNullOrEmpty(incoming.onedrive_client_secret) || incoming.onedrive_client_secret == "******")
                        {
                            incoming.onedrive_client_secret = current.onedrive_client_secret;
                        }
                    }
                    string msg;
                    bool ok = OneDriveService.TestOneDriveConnection(incoming ?? current, out msg);
                    return JsonOk(new { success = ok, message = msg });
                }

                // Users Management (Admin only)
                if (path == "/api/users" && req.Method == "GET")
                {
                    if (user.role != "Administrator") return JsonError(403, "Administrator permission required.");
                    return JsonOk(_db.GetUsers());
                }

                if (path == "/api/users" && req.Method == "POST")
                {
                    if (user.role != "Administrator") return JsonError(403, "Administrator permission required.");
                    return HandleCreateUser(req, user);
                }

                if (path.StartsWith("/api/users/") && req.Method == "PUT")
                {
                    if (user.role != "Administrator") return JsonError(403, "Administrator permission required.");
                    return HandleUpdateUser(req, user);
                }

                // Backup & Restore (Admin only)
                if (path == "/api/backup/create" && req.Method == "POST")
                {
                    if (user.role != "Administrator") return JsonError(403, "Administrator permission required.");
                    string filePath;
                    string filename = _db.CreateBackup(user.username, out filePath);
                    return JsonOk(new { filename = filename, message = "Database backup created successfully." });
                }

                if (path == "/api/backup/list" && req.Method == "GET")
                {
                    if (user.role != "Administrator") return JsonError(403, "Administrator permission required.");
                    return JsonOk(_db.ListBackups());
                }

                if (path == "/api/backup/restore" && req.Method == "POST")
                {
                    if (user.role != "Administrator") return JsonError(403, "Administrator permission required.");
                    var data = _serializer.Deserialize<Dictionary<string, string>>(req.Body ?? "{}");
                    string filename = data != null && data.ContainsKey("filename") ? data["filename"] : null;
                    if (string.IsNullOrEmpty(filename)) return JsonError(400, "Backup filename is required.");

                    string err;
                    if (_db.RestoreBackup(filename, user.username, out err))
                    {
                        return JsonOk(new { message = "Database backup restored successfully." });
                    }
                    return JsonError(400, err ?? "Backup restore failed.");
                }

                return JsonError(404, "API route not found: " + req.Path);
            }
            catch (Exception ex)
            {
                return JsonError(500, "Server Internal Error: " + ex.Message);
            }
        }

        private HttpResponse HandleGetStatus()
        {
            var ips = GetLocalIpAddresses();
            var all = _db.GetAppointments();
            var settings = _db.GetSettings();

            return JsonOk(new
            {
                app_name = "C17 – REPORT ON APPOINTMENT ISSUED",
                version = "1.0.0",
                status = "online",
                port = _port,
                local_ips = ips,
                total_records = all.Count,
                last_backup_at = settings.last_backup_at,
                server_time = DateTime.UtcNow.ToString("o")
            });
        }

        private HttpResponse HandleLogin(HttpRequest req)
        {
            var dict = _serializer.Deserialize<Dictionary<string, string>>(req.Body ?? "{}");
            string uname = dict != null && dict.ContainsKey("username") ? dict["username"] : "";
            string pwd = dict != null && dict.ContainsKey("password") ? dict["password"] : "";

            var user = _db.AuthenticateUser(uname, pwd);
            if (user == null)
            {
                return JsonError(401, "Invalid username or password, or account is disabled.");
            }

            var session = AuthService.CreateSession(user);
            return JsonOk(new
            {
                token = session.Token,
                user = new
                {
                    id = user.id,
                    username = user.username,
                    full_name = user.full_name,
                    role = user.role
                }
            }, "Login successful.");
        }

        private HttpResponse HandleGetDashboard(HttpRequest req)
        {
            var all = _db.GetAppointments();
            var filtered = FilterAppointmentList(all, req.Query);

            int totalAppointments = filtered.Count;
            int countPermanent = 0;
            int countSubstitute = 0;
            int countCasual = 0;
            int countProvisional = 0;
            int countUnclassifiedStatus = 0;

            int countOriginal = 0;
            int countPromotion = 0;
            int countReemployment = 0;
            int countReappointment = 0;
            int countTransfer = 0;
            int countReclassification = 0;
            int countDemotion = 0;
            int countUnclassifiedNature = 0;

            int countTeaching = 0;
            int countRelatedTeaching = 0;
            int countNonTeaching = 0;
            int countUnclassifiedCategory = 0;

            int countMale = 0;
            int countFemale = 0;
            int countUnclassifiedSex = 0;

            foreach (var rec in filtered)
            {
                // Status breakdown
                string st = (rec.appointment_status ?? "").Trim();
                if (string.Equals(st, "Permanent", StringComparison.OrdinalIgnoreCase))
                {
                    countPermanent++;
                }
                else if (string.Equals(st, "Substitute", StringComparison.OrdinalIgnoreCase))
                {
                    countSubstitute++;
                }
                else if (string.Equals(st, "Casual", StringComparison.OrdinalIgnoreCase))
                {
                    countCasual++;
                }
                else if (string.Equals(st, "Provisional", StringComparison.OrdinalIgnoreCase))
                {
                    countProvisional++;
                }
                else
                {
                    countUnclassifiedStatus++;
                }

                // Nature breakdown (7 DepEd categories + Unclassified)
                string nat = (rec.nature_of_appointment ?? "").Trim();
                if (string.Equals(nat, "Original", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(nat, "Original Appointment", StringComparison.OrdinalIgnoreCase))
                {
                    countOriginal++;
                }
                else if (string.Equals(nat, "Promotion", StringComparison.OrdinalIgnoreCase))
                {
                    countPromotion++;
                }
                else if (string.Equals(nat, "Reemployment", StringComparison.OrdinalIgnoreCase))
                {
                    countReemployment++;
                }
                else if (string.Equals(nat, "Reappointment", StringComparison.OrdinalIgnoreCase))
                {
                    countReappointment++;
                }
                else if (string.Equals(nat, "Transfer", StringComparison.OrdinalIgnoreCase))
                {
                    countTransfer++;
                }
                else if (string.Equals(nat, "Reclassification", StringComparison.OrdinalIgnoreCase))
                {
                    countReclassification++;
                }
                else if (string.Equals(nat, "Demotion", StringComparison.OrdinalIgnoreCase))
                {
                    countDemotion++;
                }
                else
                {
                    countUnclassifiedNature++;
                }

                // Position Category breakdown
                string cat = !string.IsNullOrEmpty(rec.position_category) ? rec.position_category.Trim() : Database.ResolvePositionCategory(rec.position);
                if (string.Equals(cat, "Teaching", StringComparison.OrdinalIgnoreCase))
                {
                    countTeaching++;
                }
                else if (string.Equals(cat, "Related-Teaching", StringComparison.OrdinalIgnoreCase) ||
                         string.Equals(cat, "Related Teaching", StringComparison.OrdinalIgnoreCase))
                {
                    countRelatedTeaching++;
                }
                else if (string.Equals(cat, "Non-Teaching", StringComparison.OrdinalIgnoreCase) ||
                         string.Equals(cat, "Non Teaching", StringComparison.OrdinalIgnoreCase))
                {
                    countNonTeaching++;
                }
                else
                {
                    countUnclassifiedCategory++;
                }

                // Sex at Birth breakdown
                string sx = (rec.sex_at_birth ?? "").Trim();
                if (string.Equals(sx, "Male", StringComparison.OrdinalIgnoreCase))
                {
                    countMale++;
                }
                else if (string.Equals(sx, "Female", StringComparison.OrdinalIgnoreCase))
                {
                    countFemale++;
                }
                else
                {
                    countUnclassifiedSex++;
                }
            }

            var byStatus = new List<object>
            {
                new { status = "Permanent", count = countPermanent, color = "#15803d", icon = "🟦" },
                new { status = "Substitute", count = countSubstitute, color = "#b45309", icon = "🟨" },
                new { status = "Casual", count = countCasual, color = "#1d4ed8", icon = "🟧" },
                new { status = "Provisional", count = countProvisional, color = "#be185d", icon = "🟪" }
            };

            if (countUnclassifiedStatus > 0)
            {
                byStatus.Add(new { status = "Unclassified / No Status", count = countUnclassifiedStatus, color = "#64748b", icon = "⚪" });
            }

            var byNature = new List<object>
            {
                new { nature = "Original", count = countOriginal, color = "#2563eb", icon = "🔹" },
                new { nature = "Promotion", count = countPromotion, color = "#16a34a", icon = "🟢" },
                new { nature = "Reemployment", count = countReemployment, color = "#0d9488", icon = "🟩" },
                new { nature = "Reappointment", count = countReappointment, color = "#f59e0b", icon = "🟡" },
                new { nature = "Transfer", count = countTransfer, color = "#8b5cf6", icon = "🟣" },
                new { nature = "Reclassification", count = countReclassification, color = "#0284c7", icon = "🔷" },
                new { nature = "Demotion", count = countDemotion, color = "#e11d48", icon = "🔴" }
            };

            if (countUnclassifiedNature > 0)
            {
                byNature.Add(new { nature = "Unclassified / No Nature", count = countUnclassifiedNature, color = "#64748b", icon = "⚪" });
            }

            var byPositionCategory = new List<object>
            {
                new { category = "Teaching", count = countTeaching, color = "#2563eb", icon = "🎓" },
                new { category = "Related-Teaching", count = countRelatedTeaching, color = "#0d9488", icon = "🏫" },
                new { category = "Non-Teaching", count = countNonTeaching, color = "#f59e0b", icon = "💼" }
            };

            if (countUnclassifiedCategory > 0)
            {
                byPositionCategory.Add(new { category = "Unclassified", count = countUnclassifiedCategory, color = "#64748b", icon = "⚪" });
            }

            var bySex = new List<object>
            {
                new { sex = "Male", count = countMale, color = "#0284c7", icon = "♂️" },
                new { sex = "Female", count = countFemale, color = "#ec4899", icon = "♀️" }
            };

            if (countUnclassifiedSex > 0)
            {
                bySex.Add(new { sex = "Unclassified", count = countUnclassifiedSex, color = "#64748b", icon = "⚪" });
            }

            // Collect available years from records, plus current year
            var yearSet = new SortedSet<int>();
            int curYearInt = DateTime.Now.Year;
            yearSet.Add(curYearInt);
            yearSet.Add(curYearInt - 1);
            yearSet.Add(curYearInt - 2);
            foreach (var r in all)
            {
                if (!string.IsNullOrEmpty(r.effectivity_date) && r.effectivity_date.Length >= 4)
                {
                    int y;
                    if (int.TryParse(r.effectivity_date.Substring(0, 4), out y) && y >= 1970 && y <= 2100)
                    {
                        yearSet.Add(y);
                    }
                }
            }
            var availableYears = yearSet.Reverse().ToList();

            return JsonOk(new
            {
                total_appointments = totalAppointments,
                by_status = byStatus,
                status_totals = new
                {
                    permanent = countPermanent,
                    substitute = countSubstitute,
                    casual = countCasual,
                    provisional = countProvisional,
                    unclassified = countUnclassifiedStatus,
                    total = totalAppointments
                },
                by_nature = byNature,
                nature_totals = new
                {
                    original = countOriginal,
                    promotion = countPromotion,
                    reemployment = countReemployment,
                    reappointment = countReappointment,
                    transfer = countTransfer,
                    reclassification = countReclassification,
                    demotion = countDemotion,
                    unclassified = countUnclassifiedNature,
                    total = totalAppointments
                },
                by_position_category = byPositionCategory,
                position_category_totals = new
                {
                    teaching = countTeaching,
                    related_teaching = countRelatedTeaching,
                    non_teaching = countNonTeaching,
                    unclassified = countUnclassifiedCategory,
                    total = totalAppointments
                },
                by_sex = bySex,
                sex_totals = new
                {
                    male = countMale,
                    female = countFemale,
                    unclassified = countUnclassifiedSex,
                    total = totalAppointments
                },
                available_years = availableYears,
                records = filtered
            });
        }

        private HttpResponse HandleGetRecords(HttpRequest req)
        {
            var all = _db.GetAppointments();
            var filtered = FilterAppointmentList(all, req.Query);
            return JsonOk(filtered);
        }

        private List<AppointmentRecord> FilterAppointmentList(List<AppointmentRecord> all, Dictionary<string, string> query)
        {
            string search = query.ContainsKey("search") ? query["search"].Trim().ToLowerInvariant() : "";
            string nameFilter = query.ContainsKey("name") ? query["name"].Trim().ToLowerInvariant() : "";
            string callUpFilter = query.ContainsKey("call_up") ? query["call_up"].Trim().ToLowerInvariant() : "";
            string itemFilter = query.ContainsKey("item_no") ? query["item_no"].Trim().ToLowerInvariant() : "";
            string nature = query.ContainsKey("nature") ? query["nature"].Trim() : "";
            string status = query.ContainsKey("status") ? query["status"].Trim() : "";
            string school = query.ContainsKey("school") ? query["school"].Trim() : "";
            string position = query.ContainsKey("position") ? query["position"].Trim() : "";
            string positionCategory = query.ContainsKey("position_category") ? query["position_category"].Trim() : (query.ContainsKey("category") ? query["category"].Trim() : "");
            string sexAtBirth = query.ContainsKey("sex_at_birth") ? query["sex_at_birth"].Trim() : (query.ContainsKey("sex") ? query["sex"].Trim() : "");
            string monthStr = query.ContainsKey("month") ? query["month"].Trim() : "";
            string yearStr = query.ContainsKey("year") ? query["year"].Trim() : "";

            int filterMonth = 0;
            if (!string.IsNullOrEmpty(monthStr) && !monthStr.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                int m;
                if (int.TryParse(monthStr, out m) && m >= 1 && m <= 12)
                {
                    filterMonth = m;
                }
                else
                {
                    string ml = monthStr.ToLowerInvariant();
                    if (ml.StartsWith("jan")) filterMonth = 1;
                    else if (ml.StartsWith("feb")) filterMonth = 2;
                    else if (ml.StartsWith("mar")) filterMonth = 3;
                    else if (ml.StartsWith("apr")) filterMonth = 4;
                    else if (ml.StartsWith("may")) filterMonth = 5;
                    else if (ml.StartsWith("jun")) filterMonth = 6;
                    else if (ml.StartsWith("jul")) filterMonth = 7;
                    else if (ml.StartsWith("aug")) filterMonth = 8;
                    else if (ml.StartsWith("sep")) filterMonth = 9;
                    else if (ml.StartsWith("oct")) filterMonth = 10;
                    else if (ml.StartsWith("nov")) filterMonth = 11;
                    else if (ml.StartsWith("dec")) filterMonth = 12;
                }
            }

            int filterYear = 0;
            if (!string.IsNullOrEmpty(yearStr) && !yearStr.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                int y;
                if (int.TryParse(yearStr, out y) && y >= 1900 && y <= 2100)
                {
                    filterYear = y;
                }
            }
            string period = query.ContainsKey("period") ? query["period"].Trim().ToLowerInvariant() : "all";
            string dateFrom = query.ContainsKey("date_from") ? query["date_from"].Trim() : "";
            string dateTo = query.ContainsKey("date_to") ? query["date_to"].Trim() : "";

            DateTime now = DateTime.Now;
            string curMonth = now.ToString("yyyy-MM");
            string prevMonth = now.AddMonths(-1).ToString("yyyy-MM");
            string twoMonthsAgo = now.AddMonths(-2).ToString("yyyy-MM");
            string curYear = now.ToString("yyyy");

            return all.Where(r =>
            {
                // Month and Year filtering (sole primary date-based filter)
                string effDate = r.effectivity_date ?? "";
                if (filterYear > 0 && filterMonth > 0)
                {
                    string target = string.Format("{0:D4}-{1:D2}", filterYear, filterMonth);
                    if (!effDate.StartsWith(target)) return false;
                }
                else if (filterYear > 0 && filterMonth == 0)
                {
                    string target = string.Format("{0:D4}-", filterYear);
                    if (!effDate.StartsWith(target)) return false;
                }
                else if (filterYear == 0 && filterMonth > 0)
                {
                    string target = string.Format("-{0:D2}-", filterMonth);
                    if (!effDate.Contains(target)) return false;
                }
                else if (period != "all")
                {
                    // Fallback for legacy period if month/year are unset
                    if (period == "month" || period == "this_month")
                    {
                        if (!effDate.StartsWith(curMonth)) return false;
                    }
                    else if (period == "prev_month" || period == "previous_month")
                    {
                        if (!effDate.StartsWith(prevMonth)) return false;
                    }
                    else if (period == "last3months" || period == "last_3_months")
                    {
                        if (!effDate.StartsWith(curMonth) && !effDate.StartsWith(prevMonth) && !effDate.StartsWith(twoMonthsAgo)) return false;
                    }
                    else if (period == "year")
                    {
                        if (!effDate.StartsWith(curYear)) return false;
                    }
                    else if (period == "custom")
                    {
                        if (!string.IsNullOrEmpty(dateFrom) && string.Compare(effDate, dateFrom, StringComparison.Ordinal) < 0) return false;
                        if (!string.IsNullOrEmpty(dateTo) && string.Compare(effDate, dateTo, StringComparison.Ordinal) > 0) return false;
                    }
                }

                // Dropdown filters
                if (!string.IsNullOrEmpty(nature) && !nature.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    string rNat = (r.nature_of_appointment ?? "").Trim();
                    bool match = string.Equals(nature, rNat, StringComparison.OrdinalIgnoreCase);
                    if (!match && (nature.Equals("Original", StringComparison.OrdinalIgnoreCase) || nature.Equals("Original Appointment", StringComparison.OrdinalIgnoreCase)))
                    {
                        match = rNat.Equals("Original", StringComparison.OrdinalIgnoreCase) || rNat.Equals("Original Appointment", StringComparison.OrdinalIgnoreCase);
                    }
                    if (!match) return false;
                }

                if (!string.IsNullOrEmpty(status) && !status.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    if (!status.Equals(r.appointment_status, StringComparison.OrdinalIgnoreCase)) return false;
                }

                if (!string.IsNullOrEmpty(school) && !school.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    if (!school.Equals(r.school_office, StringComparison.OrdinalIgnoreCase)) return false;
                }

                if (!string.IsNullOrEmpty(position) && !position.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    if (!position.Equals(r.position, StringComparison.OrdinalIgnoreCase)) return false;
                }

                if (!string.IsNullOrEmpty(positionCategory) && !positionCategory.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    string rCat = !string.IsNullOrEmpty(r.position_category) ? r.position_category.Trim() : Database.ResolvePositionCategory(r.position);
                    if (!string.Equals(positionCategory, rCat, StringComparison.OrdinalIgnoreCase)) return false;
                }

                if (!string.IsNullOrEmpty(sexAtBirth) && !sexAtBirth.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    string rSex = !string.IsNullOrEmpty(r.sex_at_birth) ? r.sex_at_birth.Trim() : "Female";
                    if (!string.Equals(sexAtBirth, rSex, StringComparison.OrdinalIgnoreCase)) return false;
                }

                // Specific Field Filters
                if (!string.IsNullOrEmpty(nameFilter))
                {
                    string appointee = (r.appointee_name ?? "").ToLowerInvariant();
                    if (!appointee.Contains(nameFilter)) return false;
                }

                if (!string.IsNullOrEmpty(callUpFilter))
                {
                    string callUp = (r.call_up_number ?? "").ToLowerInvariant();
                    if (!callUp.Contains(callUpFilter)) return false;
                }

                if (!string.IsNullOrEmpty(itemFilter))
                {
                    string item = (r.unique_item_number ?? "").ToLowerInvariant();
                    if (!item.Contains(itemFilter)) return false;
                }

                // Global search across fields
                if (!string.IsNullOrEmpty(search))
                {
                    string combo = string.Format("{0} {1} {2} {3} {4} {5} {6} {7} {8} {9} {10}",
                        r.call_up_number,
                        r.appointee_name,
                        r.unique_item_number,
                        r.school_office,
                        r.nature_of_appointment,
                        r.appointment_status,
                        r.position,
                        r.position_category,
                        r.sex_at_birth,
                        r.effectivity_date,
                        r.remarks).ToLowerInvariant();

                    if (!combo.Contains(search)) return false;
                }

                return true;
            })
            .OrderByDescending(r => r.effectivity_date)
            .ThenByDescending(r => r.call_up_number)
            .ToList();
        }

        private HttpResponse HandleCheckDuplicate(HttpRequest req)
        {
            var dict = _serializer.Deserialize<Dictionary<string, string>>(req.Body ?? "{}");
            string id = dict != null && dict.ContainsKey("id") ? dict["id"] : null;
            string callUp = dict != null && dict.ContainsKey("call_up_number") ? dict["call_up_number"] : "";
            string name = dict != null && dict.ContainsKey("appointee_name") ? dict["appointee_name"] : "";
            string itemNo = dict != null && dict.ContainsKey("unique_item_number") ? dict["unique_item_number"] : "";
            string effDate = dict != null && dict.ContainsKey("effectivity_date") ? dict["effectivity_date"] : "";

            var check = _db.CheckDuplicate(id, callUp, name, itemNo, effDate);
            return JsonOk(check);
        }

        private HttpResponse HandleCreateRecord(HttpRequest req, UserAccount user)
        {
            var record = _serializer.Deserialize<AppointmentRecord>(req.Body ?? "{}");
            if (record == null) return JsonError(400, "Invalid record data.");

            if (string.IsNullOrEmpty(record.call_up_number)) return JsonError(400, "Call-Up Number is required.");
            if (string.IsNullOrEmpty(record.appointee_name)) return JsonError(400, "Name of Proposed Appointee is required.");
            if (string.IsNullOrEmpty(record.unique_item_number)) return JsonError(400, "Unique Item Number is required.");
            if (string.IsNullOrEmpty(record.effectivity_date)) return JsonError(400, "Effectivity Date is required.");

            var created = _db.CreateAppointment(record, user.username);
            return JsonOk(created, "Appointment record saved successfully.");
        }

        private HttpResponse HandleUpdateRecord(HttpRequest req, UserAccount user)
        {
            string id = req.Path.Substring("/api/records/".Length);
            var record = _serializer.Deserialize<AppointmentRecord>(req.Body ?? "{}");
            if (record == null) return JsonError(400, "Invalid record data.");

            record.id = id;

            string conflictError;
            var updated = _db.UpdateAppointment(record, user.username, out conflictError);
            if (updated == null)
            {
                return JsonError(409, conflictError ?? "Update conflict occurred.");
            }

            return JsonOk(updated, "Appointment record updated successfully.");
        }

        private HttpResponse HandleDeleteRecord(HttpRequest req, UserAccount user)
        {
            if (user.role != "Administrator")
            {
                return JsonError(403, "Administrator permission required to delete records.");
            }

            string id = req.Path.Substring("/api/records/".Length);
            string error;
            if (_db.DeleteAppointment(id, user.username, out error))
            {
                return JsonOk(new { message = "Appointment record deleted successfully." });
            }
            return JsonError(400, error ?? "Could not delete record.");
        }

        #region Document Handlers

        private HttpResponse HandleDocumentUpload(HttpRequest req, UserAccount user)
        {
            // Path: /api/records/{id}/documents/upload
            string sub = req.Path.Substring("/api/records/".Length);
            int idx = sub.IndexOf("/documents/upload", StringComparison.OrdinalIgnoreCase);
            if (idx <= 0) return JsonError(400, "Invalid document upload URL path.");
            string recordId = sub.Substring(0, idx);

            var record = _db.GetAppointmentById(recordId);
            if (record == null) return JsonError(404, "Appointment record not found.");

            var dict = _serializer.Deserialize<Dictionary<string, string>>(req.Body ?? "{}");
            if (dict == null) return JsonError(400, "Invalid upload payload.");

            string originalFileName = dict.ContainsKey("file_name") ? dict["file_name"] : null;
            string category = dict.ContainsKey("document_category") ? dict["document_category"] : "Appointment Letter";
            string remarks = dict.ContainsKey("remarks") ? dict["remarks"] : "";
            string base64Data = dict.ContainsKey("file_base64") ? dict["file_base64"] : null;

            if (string.IsNullOrEmpty(originalFileName))
            {
                return JsonError(400, "File name is required.");
            }
            if (!originalFileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
            {
                return JsonError(400, "Unsupported file format. Only PDF documents (*.pdf) are accepted.");
            }
            if (string.IsNullOrEmpty(base64Data))
            {
                return JsonError(400, "File content is missing or empty.");
            }

            int commaIdx = base64Data.IndexOf(',');
            if (commaIdx >= 0)
            {
                base64Data = base64Data.Substring(commaIdx + 1);
            }

            byte[] pdfBytes;
            try
            {
                pdfBytes = Convert.FromBase64String(base64Data);
            }
            catch (Exception ex)
            {
                return JsonError(400, "Invalid base64 encoded document: " + ex.Message);
            }

            var settings = _db.GetSettings();
            string uploadError;
            var docMetadata = OneDriveService.UploadDocument(pdfBytes, originalFileName, category, remarks, record, user, settings, out uploadError);
            if (docMetadata == null)
            {
                return JsonError(400, uploadError ?? "Failed to upload document to OneDrive/SharePoint.");
            }

            string dbError;
            var savedDoc = _db.AddDocumentToAppointment(recordId, docMetadata, user.username, out dbError);
            if (savedDoc == null)
            {
                return JsonError(500, dbError ?? "Failed to attach document reference to C17 record.");
            }

            return JsonOk(savedDoc, "PDF document successfully uploaded to OneDrive/SharePoint.");
        }

        private HttpResponse HandleGetDocuments(HttpRequest req)
        {
            // Path: /api/records/{id}/documents
            string sub = req.Path.Substring("/api/records/".Length);
            int idx = sub.IndexOf("/documents", StringComparison.OrdinalIgnoreCase);
            if (idx <= 0) return JsonError(400, "Invalid document list URL path.");
            string recordId = sub.Substring(0, idx);

            var docs = _db.GetDocumentsByAppointment(recordId);
            return JsonOk(docs);
        }

        private HttpResponse HandleDocumentView(HttpRequest req, UserAccount user)
        {
            // Path: /api/records/{id}/documents/{docId}/view (or /download)
            string sub = req.Path.Substring("/api/records/".Length);
            string[] parts = sub.Split('/');
            if (parts.Length < 4) return JsonError(400, "Invalid document path.");

            string recordId = parts[0];
            string docId = parts[2];
            bool isDownload = string.Equals(parts[3], "download", StringComparison.OrdinalIgnoreCase);

            var doc = _db.GetDocument(recordId, docId);
            if (doc == null)
            {
                return JsonError(404, "Document reference not found in C17 record.");
            }

            var settings = _db.GetSettings();
            string readError;
            byte[] bytes = OneDriveService.GetDocumentBytes(doc, settings, out readError);
            if (bytes == null)
            {
                return JsonError(404, readError ?? "Document is currently unavailable on OneDrive/SharePoint.");
            }

            var res = new HttpResponse(200, "OK")
            {
                ContentType = "application/pdf",
                BodyBytes = bytes
            };

            string disposition = isDownload ? "attachment" : "inline";
            res.Headers["Content-Disposition"] = string.Format("{0}; filename=\"{1}\"", disposition, doc.document_name);
            return res;
        }

        private HttpResponse HandleDocumentDelete(HttpRequest req, UserAccount user)
        {
            // Path: /api/records/{id}/documents/{docId}
            string sub = req.Path.Substring("/api/records/".Length);
            string[] parts = sub.Split('/');
            if (parts.Length < 3) return JsonError(400, "Invalid document delete path.");

            string recordId = parts[0];
            string docId = parts[2];

            string error;
            if (_db.DeleteDocumentFromAppointment(recordId, docId, user.username, out error))
            {
                return JsonOk(new { message = "Document reference removed successfully from C17 record." });
            }
            return JsonError(400, error ?? "Could not remove document.");
        }

        #endregion

        #region Payroll Handlers

        private HttpResponse HandleCommitPayroll(HttpRequest req, UserAccount user)
        {
            // Path: /api/records/{id}/payroll/commit
            string sub = req.Path.Substring("/api/records/".Length);
            int idx = sub.IndexOf("/payroll/commit", StringComparison.OrdinalIgnoreCase);
            if (idx <= 0) return JsonError(400, "Invalid URL path.");
            string recordId = sub.Substring(0, idx);

            string error;
            var updated = _db.CommitAppointmentToPayroll(recordId, user.username, out error);
            if (updated == null)
            {
                return JsonError(400, error ?? "Could not commit appointment to payroll.");
            }

            return JsonOk(updated, string.Format("Appointment record {0} ({1}) successfully committed to payroll for {2}.",
                updated.call_up_number, updated.appointee_name, updated.payroll.payroll_period_label));
        }

        private HttpResponse HandleCommitIUs(HttpRequest req, UserAccount user)
        {
            // Path: /api/records/{id}/payroll/commit-ius
            string sub = req.Path.Substring("/api/records/".Length);
            int idx = sub.IndexOf("/payroll/commit-ius", StringComparison.OrdinalIgnoreCase);
            if (idx <= 0) return JsonError(400, "Invalid URL path.");
            string recordId = sub.Substring(0, idx);

            string error;
            var updated = _db.CommitAppointmentToIUs(recordId, user.username, out error);
            if (updated == null)
            {
                return JsonError(400, error ?? "Could not commit appointment to Independent Units.");
            }

            return JsonOk(updated, string.Format("Appointment record {0} ({1}) successfully committed to Independent Units (IUs) payroll.",
                updated.call_up_number, updated.appointee_name));
        }

        private HttpResponse HandleUpdatePayrollChecklist(HttpRequest req, UserAccount user)
        {
            // Path: /api/records/{id}/payroll/checklist
            string sub = req.Path.Substring("/api/records/".Length);
            int idx = sub.IndexOf("/payroll/checklist", StringComparison.OrdinalIgnoreCase);
            if (idx <= 0) return JsonError(400, "Invalid URL path.");
            string recordId = sub.Substring(0, idx);

            var dict = _serializer.Deserialize<Dictionary<string, object>>(req.Body ?? "{}");
            if (dict == null) return JsonError(400, "Invalid payload.");

            string year = dict.ContainsKey("year") && dict["year"] != null ? dict["year"].ToString().Trim() : "";
            string month = dict.ContainsKey("month") && dict["month"] != null ? dict["month"].ToString().Trim() : "";
            string duration = dict.ContainsKey("duration") && dict["duration"] != null ? dict["duration"].ToString().Trim() : "";

            PayrollRequirementChecklist checklist = null;
            if (dict.ContainsKey("checklist") && dict["checklist"] != null)
            {
                string chkJson = _serializer.Serialize(dict["checklist"]);
                checklist = _serializer.Deserialize<PayrollRequirementChecklist>(chkJson);
            }
            if (checklist == null) checklist = new PayrollRequirementChecklist();

            string remarks = dict.ContainsKey("remarks") && dict["remarks"] != null ? dict["remarks"].ToString() : "";

            string error;
            var updated = _db.UpdatePayrollChecklist(recordId, year, month, duration, checklist, remarks, user.username, out error);
            if (updated == null)
            {
                return JsonError(400, error ?? "Could not update payroll checklist.");
            }

            return JsonOk(updated, "Payroll checklist updated successfully.");
        }

        private HttpResponse HandleUpdateSalaryRelease(HttpRequest req, UserAccount user)
        {
            // Path: /api/records/{id}/payroll/salary
            string sub = req.Path.Substring("/api/records/".Length);
            int idx = sub.IndexOf("/payroll/salary", StringComparison.OrdinalIgnoreCase);
            if (idx <= 0) return JsonError(400, "Invalid URL path.");
            string recordId = sub.Substring(0, idx);

            var dict = _serializer.Deserialize<Dictionary<string, object>>(req.Body ?? "{}");
            if (dict == null) return JsonError(400, "Invalid payload.");

            string year = dict.ContainsKey("year") && dict["year"] != null ? dict["year"].ToString().Trim() : DateTime.Now.Year.ToString();
            string month = dict.ContainsKey("month") && dict["month"] != null ? dict["month"].ToString().Trim() : DateTime.Now.ToString("MMMM");
            string duration = dict.ContainsKey("duration") && dict["duration"] != null ? dict["duration"].ToString().Trim() : "1st Half";
            bool released = dict.ContainsKey("released") && dict["released"] != null && Convert.ToBoolean(dict["released"]);

            string error;
            var updated = _db.UpdateSalaryReleaseStatus(recordId, year, month, duration, released, user.username, out error);
            if (updated == null)
            {
                return JsonError(400, error ?? "Could not update salary release status.");
            }

            return JsonOk(updated, string.Format("Salary status for {0} updated to {1}.",
                updated.appointee_name, released ? "Released" : "Pending"));
        }

        private HttpResponse HandleTagRpsu(HttpRequest req, UserAccount user)
        {
            // Path: /api/records/{id}/payroll/rpsu
            string sub = req.Path.Substring("/api/records/".Length);
            int idx = sub.IndexOf("/payroll/rpsu", StringComparison.OrdinalIgnoreCase);
            if (idx <= 0) return JsonError(400, "Invalid URL path.");
            string recordId = sub.Substring(0, idx);

            var dict = _serializer.Deserialize<Dictionary<string, object>>(req.Body ?? "{}");
            if (dict == null) return JsonError(400, "Invalid payload.");

            string month = dict.ContainsKey("month") && dict["month"] != null ? dict["month"].ToString().Trim() : "";
            string year = dict.ContainsKey("year") && dict["year"] != null ? dict["year"].ToString().Trim() : DateTime.Now.Year.ToString();
            string duration = dict.ContainsKey("duration") && dict["duration"] != null ? dict["duration"].ToString().Trim() : "1st Half";
            bool isIntegrated = !dict.ContainsKey("untag") || !Convert.ToBoolean(dict["untag"]);

            if (isIntegrated && string.IsNullOrEmpty(month))
            {
                return JsonError(400, "Month integrated in RPSU is required.");
            }

            string error;
            var updated = _db.TagRpsuIntegration(recordId, month, year, duration, isIntegrated, user.username, out error);
            if (updated == null)
            {
                return JsonError(400, error ?? "Could not tag RPSU integration.");
            }

            return JsonOk(updated, isIntegrated
                ? string.Format("{0} tagged as Integrated in RPSU effective {1} {2}.", updated.appointee_name, month, year)
                : string.Format("RPSU integration removed for {0}.", updated.appointee_name));
        }

        private HttpResponse HandleUpdatePayrollStatus(HttpRequest req, UserAccount user)
        {
            // Path: /api/records/{id}/payroll/status
            string sub = req.Path.Substring("/api/records/".Length);
            int idx = sub.IndexOf("/payroll/status", StringComparison.OrdinalIgnoreCase);
            if (idx <= 0) return JsonError(400, "Invalid URL path.");
            string recordId = sub.Substring(0, idx);

            var dict = _serializer.Deserialize<Dictionary<string, object>>(req.Body ?? "{}");
            if (dict == null) return JsonError(400, "Invalid payload.");

            string statusOfIntegration = dict.ContainsKey("status_of_integration") && dict["status_of_integration"] != null
                ? dict["status_of_integration"].ToString().Trim() : "Not yet submitted";
            string month = dict.ContainsKey("month") && dict["month"] != null ? dict["month"].ToString().Trim() : "";
            string year = dict.ContainsKey("year") && dict["year"] != null ? dict["year"].ToString().Trim() : DateTime.Now.Year.ToString();
            string statusOfSalary = dict.ContainsKey("status_of_salary") && dict["status_of_salary"] != null
                ? dict["status_of_salary"].ToString().Trim() : "";
            string remarks = dict.ContainsKey("remarks") && dict["remarks"] != null ? dict["remarks"].ToString().Trim() : null;

            if (statusOfIntegration.Equals("Integrated in RPSU", StringComparison.OrdinalIgnoreCase) && string.IsNullOrEmpty(month))
            {
                return JsonError(400, "Month integrated in RPSU is required.");
            }

            string error;
            var updated = _db.UpdatePayrollStatus(recordId, statusOfIntegration, month, year, statusOfSalary, remarks, user.username, out error);
            if (updated == null)
            {
                return JsonError(400, error ?? "Could not update status.");
            }

            return JsonOk(updated, string.Format("Status updated successfully for {0}.", updated.appointee_name));
        }

        private HttpResponse HandleGetRpsu(HttpRequest req)
        {
            string year = req.Query.ContainsKey("year") ? req.Query["year"].Trim() : "";
            string month = req.Query.ContainsKey("month") ? req.Query["month"].Trim() : "";
            string search = req.Query.ContainsKey("search") ? req.Query["search"].Trim() : "";
            string salaryStatus = req.Query.ContainsKey("salary_status") ? req.Query["salary_status"].Trim() : "";

            var records = _db.GetRpsuRecords(year, month, search, salaryStatus);

            int total = records.Count;
            int salaryReleasedCount = records.Count(r => r.payroll != null && string.Equals(r.payroll.status_of_salary, "Salary Released", StringComparison.OrdinalIgnoreCase));
            int completeReqsCount = records.Count(r => r.payroll != null && r.payroll.checklist != null && r.payroll.checklist.IsAllComplete());

            // Collect available integration years
            var allAppointments = _db.GetAppointments();
            var yearSet = new SortedSet<int>();
            int curYear = DateTime.Now.Year;
            yearSet.Add(curYear);
            yearSet.Add(curYear - 1);
            yearSet.Add(curYear + 1);
            foreach (var r in allAppointments)
            {
                if (r.payroll != null && !string.IsNullOrEmpty(r.payroll.rpsu_year))
                {
                    int y;
                    if (int.TryParse(r.payroll.rpsu_year, out y) && y >= 2020)
                    {
                        yearSet.Add(y);
                    }
                }
            }

            return JsonOk(new
            {
                total_integrated = total,
                salary_released_count = salaryReleasedCount,
                complete_requirements = completeReqsCount,
                selected_year = year,
                selected_month = month,
                selected_salary_status = salaryStatus,
                available_years = yearSet.Reverse().ToList(),
                records = records
            });
        }

        private HttpResponse HandleGetIUs(HttpRequest req)
        {
            string year = req.Query.ContainsKey("year") ? req.Query["year"].Trim() : "";
            string month = req.Query.ContainsKey("month") ? req.Query["month"].Trim() : "";
            string school = req.Query.ContainsKey("school") ? req.Query["school"].Trim() : "";
            string search = req.Query.ContainsKey("search") ? req.Query["search"].Trim() : "";
            string salaryStatus = req.Query.ContainsKey("salary_status") ? req.Query["salary_status"].Trim() : "";

            var records = _db.GetIUsRecords(year, month, school, search, salaryStatus);

            int total = records.Count;
            int salaryReleasedCount = records.Count(r => r.payroll != null && string.Equals(r.payroll.status_of_salary, "Salary Released", StringComparison.OrdinalIgnoreCase));
            int completeReqsCount = records.Count(r => r.payroll != null && r.payroll.checklist != null && r.payroll.checklist.IsAllComplete());

            // Collect available years and schools across all IUs appointments
            var allIus = _db.GetIUsRecords("", "", "", "", "");
            var yearSet = new SortedSet<int>();
            int curYear = DateTime.Now.Year;
            yearSet.Add(curYear);
            yearSet.Add(curYear - 1);
            yearSet.Add(curYear + 1);

            var schoolSet = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);

            foreach (var r in allIus)
            {
                if (r.payroll != null && !string.IsNullOrEmpty(r.payroll.payroll_year))
                {
                    int y;
                    if (int.TryParse(r.payroll.payroll_year, out y) && y >= 2020)
                    {
                        yearSet.Add(y);
                    }
                }
                else if (!string.IsNullOrEmpty(r.effectivity_date) && r.effectivity_date.Length >= 4)
                {
                    int y;
                    if (int.TryParse(r.effectivity_date.Substring(0, 4), out y) && y >= 2020)
                    {
                        yearSet.Add(y);
                    }
                }

                if (!string.IsNullOrEmpty(r.school_office))
                {
                    schoolSet.Add(r.school_office.Trim());
                }
            }

            return JsonOk(new
            {
                total_ius = total,
                salary_released_count = salaryReleasedCount,
                complete_requirements = completeReqsCount,
                selected_year = year,
                selected_month = month,
                selected_school = school,
                selected_salary_status = salaryStatus,
                available_years = yearSet.Reverse().ToList(),
                available_schools = schoolSet.ToList(),
                records = records
            });
        }

        private HttpResponse HandleGetPayroll(HttpRequest req)
        {
            string year = req.Query.ContainsKey("year") ? req.Query["year"].Trim() : "";
            string month = req.Query.ContainsKey("month") ? req.Query["month"].Trim() : "";
            string duration = req.Query.ContainsKey("duration") ? req.Query["duration"].Trim() : "";

            var records = _db.GetPayrollRecords(year, month, duration);

            int total = records.Count;
            int complete = records.Count(r => r.payroll != null && r.payroll.current_period != null && r.payroll.current_period.checklist != null && r.payroll.current_period.checklist.IsAllComplete());
            int pctSubmission = total > 0 ? (int)Math.Round((double)complete / total * 100.0) : 0;

            int salaryReleasedCount = records.Count(r => r.payroll != null && r.payroll.current_period != null && r.payroll.current_period.salary_released);
            int pctSalaryReleased = total > 0 ? (int)Math.Round((double)salaryReleasedCount / total * 100.0) : 0;

            // Collect available years from all records with effectivity date
            var allAppointments = _db.GetAppointments();
            var yearSet = new SortedSet<int>();
            int curYear = DateTime.Now.Year;
            yearSet.Add(curYear);
            yearSet.Add(curYear - 1);
            yearSet.Add(curYear + 1);
            foreach (var r in allAppointments)
            {
                if (!string.IsNullOrEmpty(r.effectivity_date))
                {
                    int y, m, h;
                    string lbl;
                    Database.ResolveInitialPeriod(r.effectivity_date, out y, out m, out h, out lbl);
                    if (y >= 2020) yearSet.Add(y);
                }
            }

            return JsonOk(new
            {
                total_appointees = total,
                complete_requirements = complete,
                submission_percentage = pctSubmission,
                salary_released_count = salaryReleasedCount,
                salary_released_percentage = pctSalaryReleased,
                selected_year = year,
                selected_month = month,
                selected_duration = duration,
                available_years = yearSet.Reverse().ToList(),
                records = records
            });
        }

        #endregion

        private HttpResponse HandleExportRecords(HttpRequest req)
        {
            var all = _db.GetAppointments().OrderBy(r => r.call_up_number).ToList();
            string format = req.Query.ContainsKey("format") ? req.Query["format"].ToLowerInvariant() : "csv";

            if (format == "json")
            {
                byte[] jsonBytes = Encoding.UTF8.GetBytes(_serializer.Serialize(all));
                var res = new HttpResponse(200, "OK")
                {
                    ContentType = "application/json",
                    BodyBytes = jsonBytes
                };
                res.Headers["Content-Disposition"] = string.Format("attachment; filename=C17_Records_{0}.json", DateTime.Now.ToString("yyyyMMdd"));
                return res;
            }

            // CSV Export
            var sb = new StringBuilder();
            sb.AppendLine("Call-Up No.,Proposed Appointee,Unique Item No.,School / Office Assignment,Nature of Appointment,Status,Position,Effectivity Date,Remarks,Created At,Created By,Updated At,Updated By");
            foreach (var r in all)
            {
                sb.AppendLine(string.Format("\"{0}\",\"{1}\",\"{2}\",\"{3}\",\"{4}\",\"{5}\",\"{6}\",\"{7}\",\"{8}\",\"{9}\",\"{10}\",\"{11}\",\"{12}\"",
                    EscapeCsv(r.call_up_number),
                    EscapeCsv(r.appointee_name),
                    EscapeCsv(r.unique_item_number),
                    EscapeCsv(r.school_office),
                    EscapeCsv(r.nature_of_appointment),
                    EscapeCsv(r.appointment_status),
                    EscapeCsv(r.position),
                    EscapeCsv(r.effectivity_date),
                    EscapeCsv(r.remarks),
                    EscapeCsv(r.created_at),
                    EscapeCsv(r.created_by),
                    EscapeCsv(r.updated_at),
                    EscapeCsv(r.updated_by)
                ));
            }

            byte[] csvBytes = Encoding.UTF8.GetBytes(sb.ToString());
            var csvRes = new HttpResponse(200, "OK")
            {
                ContentType = "text/csv; charset=utf-8",
                BodyBytes = csvBytes
            };
            csvRes.Headers["Content-Disposition"] = string.Format("attachment; filename=C17_Report_Appointments_{0}.csv", DateTime.Now.ToString("yyyyMMdd"));
            return csvRes;
        }

        private HttpResponse HandleCreateUser(HttpRequest req, UserAccount admin)
        {
            var dict = _serializer.Deserialize<Dictionary<string, object>>(req.Body ?? "{}");
            var newUser = new UserAccount
            {
                username = dict.ContainsKey("username") ? dict["username"].ToString() : "",
                full_name = dict.ContainsKey("full_name") ? dict["full_name"].ToString() : "",
                role = dict.ContainsKey("role") ? dict["role"].ToString() : "Encoder"
            };
            string rawPwd = dict.ContainsKey("password") ? dict["password"].ToString() : "Password@123";

            string error;
            var created = _db.CreateUser(newUser, rawPwd, admin.username, out error);
            if (created == null) return JsonError(400, error);

            return JsonOk(new
            {
                id = created.id,
                username = created.username,
                full_name = created.full_name,
                role = created.role,
                is_active = created.is_active
            }, "User account created successfully.");
        }

        private HttpResponse HandleUpdateUser(HttpRequest req, UserAccount admin)
        {
            string userId = req.Path.Substring("/api/users/".Length);
            var dict = _serializer.Deserialize<Dictionary<string, object>>(req.Body ?? "{}");

            string fullName = dict.ContainsKey("full_name") ? dict["full_name"].ToString() : null;
            string role = dict.ContainsKey("role") ? dict["role"].ToString() : null;
            bool isActive = dict.ContainsKey("is_active") ? Convert.ToBoolean(dict["is_active"]) : true;
            string newPwd = dict.ContainsKey("password") && dict["password"] != null ? dict["password"].ToString() : null;

            string error;
            var updated = _db.UpdateUser(userId, fullName, role, isActive, newPwd, admin.username, out error);
            if (updated == null) return JsonError(400, error);

            return JsonOk(new
            {
                id = updated.id,
                username = updated.username,
                full_name = updated.full_name,
                role = updated.role,
                is_active = updated.is_active
            }, "User account updated successfully.");
        }

        #endregion



        #region Helpers

        private UserAccount GetAuthenticatedUser(HttpRequest req)
        {
            string token = ExtractBearerToken(req);
            return AuthService.ValidateToken(token);
        }

        private string ExtractBearerToken(HttpRequest req)
        {
            if (req.Headers.ContainsKey("Authorization"))
            {
                string auth = req.Headers["Authorization"];
                if (auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                {
                    return auth.Substring(7).Trim();
                }
            }
            if (req.Query.ContainsKey("token"))
            {
                return req.Query["token"];
            }
            return null;
        }

        private HttpResponse JsonOk<T>(T data, string message = "Success")
        {
            var envelope = new ApiResponse<T>
            {
                success = true,
                message = message,
                data = data
            };
            string json = _serializer.Serialize(envelope);
            return new HttpResponse(200, "OK")
            {
                ContentType = "application/json; charset=utf-8",
                BodyBytes = Encoding.UTF8.GetBytes(json)
            };
        }

        private HttpResponse JsonError(int code, string message)
        {
            var envelope = new ApiResponse<object>
            {
                success = false,
                error = message,
                message = message
            };
            string json = _serializer.Serialize(envelope);
            return new HttpResponse(code, code == 401 ? "Unauthorized" : (code == 403 ? "Forbidden" : (code == 409 ? "Conflict" : (code == 404 ? "Not Found" : "Error"))))
            {
                ContentType = "application/json; charset=utf-8",
                BodyBytes = Encoding.UTF8.GetBytes(json)
            };
        }

        public static List<string> GetLocalIpAddresses()
        {
            var list = new List<string>();
            try
            {
                var interfaces = NetworkInterface.GetAllNetworkInterfaces();
                foreach (var ni in interfaces)
                {
                    if (ni.OperationalStatus != OperationalStatus.Up) continue;
                    if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;

                    var ipProps = ni.GetIPProperties();
                    foreach (var addr in ipProps.UnicastAddresses)
                    {
                        if (addr.Address.AddressFamily == AddressFamily.InterNetwork)
                        {
                            string ipStr = addr.Address.ToString();
                            if (!ipStr.StartsWith("127.") && !ipStr.StartsWith("169.254."))
                            {
                                list.Add(ipStr);
                            }
                        }
                    }
                }
            }
            catch { }

            if (list.Count == 0) list.Add("127.0.0.1");
            return list.Distinct().ToList();
        }

        private static string EscapeCsv(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\"", "\"\"");
        }

        #endregion


    }
}
