using System;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace C17App
{
    public static class OneDriveService
    {
        private static readonly JavaScriptSerializer _serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

        static OneDriveService()
        {
            try
            {
                // Enable modern TLS 1.2 for Microsoft Graph / SharePoint HTTPS calls
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)768 | SecurityProtocolType.Tls;
            }
            catch { }
        }

        public static string GetDefaultOneDrivePath()
        {
            string userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            
            // Priority 1: DepEd Business OneDrive
            string depEdOneDrive = Path.Combine(userProfile, "OneDrive - Department of Education");
            if (Directory.Exists(depEdOneDrive))
            {
                return Path.Combine(depEdOneDrive, "C17 Documents");
            }

            // Priority 2: Generic OneDrive
            string genericOneDrive = Path.Combine(userProfile, "OneDrive");
            if (Directory.Exists(genericOneDrive))
            {
                return Path.Combine(genericOneDrive, "C17 Documents");
            }

            // Priority 3: Application Data folder fallback
            string appBase = AppDomain.CurrentDomain.BaseDirectory;
            return Path.Combine(appBase, "data", "onedrive_c17_documents");
        }

        public static bool ValidatePdf(byte[] bytes, out string error)
        {
            error = null;
            if (bytes == null || bytes.Length == 0)
            {
                error = "The uploaded file is empty.";
                return false;
            }

            // A genuine PDF starts with '%PDF-' (0x25, 0x50, 0x44, 0x46, 0x2D)
            if (bytes.Length < 5)
            {
                error = "Invalid file format. The file is too small to be a valid PDF.";
                return false;
            }

            // Check header magic bytes
            bool hasPdfHeader = bytes[0] == 0x25 && bytes[1] == 0x50 && bytes[2] == 0x44 && bytes[3] == 0x46 && bytes[4] == 0x2D;
            if (!hasPdfHeader)
            {
                // Also check if BOM or preamble precedes %PDF- within the first 1024 bytes
                string headStr = Encoding.ASCII.GetString(bytes, 0, Math.Min(bytes.Length, 1024));
                if (!headStr.Contains("%PDF-"))
                {
                    error = "Unsupported file type. Only genuine PDF documents (*.pdf) are accepted.";
                    return false;
                }
            }

            return true;
        }

        public static string SanitizeFileName(string name)
        {
            if (string.IsNullOrEmpty(name)) return "document.pdf";
            string clean = name.Trim();
            foreach (char c in Path.GetInvalidFileNameChars())
            {
                clean = clean.Replace(c, '_');
            }
            clean = Regex.Replace(clean, @"\s+", " ").Trim();
            if (!clean.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
            {
                clean += ".pdf";
            }
            return clean;
        }

        public static string FormatFileSize(long bytes)
        {
            if (bytes < 1024) return bytes + " B";
            if (bytes < 1024 * 1024) return (bytes / 1024.0).ToString("0.#") + " KB";
            return (bytes / (1024.0 * 1024.0)).ToString("0.##") + " MB";
        }

        public static DocumentMetadata UploadDocument(
            byte[] fileBytes,
            string originalFileName,
            string category,
            string remarks,
            AppointmentRecord record,
            UserAccount user,
            SystemSettings settings,
            out string error)
        {
            error = null;

            // 1. Validate PDF Header & Magic Bytes
            if (!ValidatePdf(fileBytes, out error))
            {
                return null;
            }

            // 1b. Validate Maximum 3 PDF Files per Record
            if (record != null && record.documents != null && record.documents.Count >= 3)
            {
                error = "Maximum of 3 PDF files per appointment record has been reached.";
                return null;
            }

            // 2. Validate File Size
            int maxMb = settings != null && settings.max_pdf_size_mb > 0 ? settings.max_pdf_size_mb : 25;
            long maxBytes = (long)maxMb * 1024 * 1024;
            if (fileBytes.Length > maxBytes)
            {
                error = string.Format("File size ({0}) exceeds the maximum allowed limit of {1} MB.",
                    FormatFileSize(fileBytes.Length), maxMb);
                return null;
            }

            // 3. Resolve Year and Category for Folder Hierarchy
            string year = "2026";
            if (record != null && !string.IsNullOrEmpty(record.effectivity_date) && record.effectivity_date.Length >= 4)
            {
                year = record.effectivity_date.Substring(0, 4);
            }
            else
            {
                year = DateTime.Now.Year.ToString();
            }

            string cleanCategory = string.IsNullOrEmpty(category) ? "Appointment Letter" : category.Trim();
            string cleanOrigName = SanitizeFileName(originalFileName);

            // 4. Construct Organized Filename
            // e.g. CU-2026-001_Juan_Dela_Cruz_Appointment_Letter.pdf
            string callUpClean = record != null && !string.IsNullOrEmpty(record.call_up_number)
                ? SanitizeFileName(record.call_up_number).Replace(".pdf", "")
                : "C17";
            string nameClean = record != null && !string.IsNullOrEmpty(record.appointee_name)
                ? SanitizeFileName(record.appointee_name).Replace(".pdf", "").Replace(' ', '_')
                : "Appointee";
            string catClean = SanitizeFileName(cleanCategory).Replace(".pdf", "").Replace(' ', '_');

            string organizedFileName = string.Format("{0}_{1}_{2}.pdf", callUpClean, nameClean, catClean);

            string relativeCloudFolderPath = string.Format("{0}/{1}/{2}",
                string.IsNullOrEmpty(settings.onedrive_base_folder) ? "C17 Documents" : settings.onedrive_base_folder.Trim('/'),
                year,
                cleanCategory);

            string onedriveFileId = "sp_doc_" + Guid.NewGuid().ToString("N").Substring(0, 12);
            string onedriveDocLink = "";
            string localFilePath = null;

            // 5. Handle Storage Mode: Direct Microsoft Graph API vs Synced OneDrive Folder
            bool useGraphApi = settings != null &&
                string.Equals(settings.onedrive_storage_mode, "GraphApi", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrEmpty(settings.onedrive_tenant_id) &&
                !string.IsNullOrEmpty(settings.onedrive_client_id) &&
                !string.IsNullOrEmpty(settings.onedrive_client_secret);

            if (useGraphApi)
            {
                // Direct Microsoft Graph API Upload
                try
                {
                    string graphId;
                    string graphWebUrl;
                    if (UploadToMicrosoftGraph(fileBytes, relativeCloudFolderPath, organizedFileName, settings, out graphId, out graphWebUrl, out error))
                    {
                        onedriveFileId = graphId;
                        onedriveDocLink = graphWebUrl;
                    }
                    else
                    {
                        // Graph upload returned error
                        return null;
                    }
                }
                catch (Exception ex)
                {
                    error = "Microsoft Graph upload failed: " + ex.Message;
                    return null;
                }
            }

            // Always save to the designated OneDrive Synced Directory (ensures both offline resilience and OneDrive Windows Sync)
            try
            {
                string baseSyncPath = settings != null && !string.IsNullOrEmpty(settings.onedrive_local_sync_path)
                    ? settings.onedrive_local_sync_path
                    : GetDefaultOneDrivePath();

                string fullTargetFolder = Path.Combine(baseSyncPath, year, cleanCategory);
                if (!Directory.Exists(fullTargetFolder))
                {
                    Directory.CreateDirectory(fullTargetFolder);
                }

                localFilePath = Path.Combine(fullTargetFolder, organizedFileName);
                
                // If a file with the same name already exists, add unique timestamp suffix
                if (File.Exists(localFilePath))
                {
                    string uniqueSuffix = DateTime.Now.ToString("yyyyMMdd_HHmmss");
                    organizedFileName = string.Format("{0}_{1}_{2}_{3}.pdf", callUpClean, nameClean, catClean, uniqueSuffix);
                    localFilePath = Path.Combine(fullTargetFolder, organizedFileName);
                }

                File.WriteAllBytes(localFilePath, fileBytes);

                // If link wasn't generated by Graph, generate SharePoint / OneDrive web link or link reference
                if (string.IsNullOrEmpty(onedriveDocLink))
                {
                    if (settings != null && !string.IsNullOrEmpty(settings.onedrive_sharepoint_site_url))
                    {
                        string site = settings.onedrive_sharepoint_site_url.TrimEnd('/');
                        onedriveDocLink = string.Format("{0}/{1}/{2}/{3}/{4}",
                            site,
                            Uri.EscapeDataString(string.IsNullOrEmpty(settings.onedrive_base_folder) ? "C17 Documents" : settings.onedrive_base_folder),
                            Uri.EscapeDataString(year),
                            Uri.EscapeDataString(cleanCategory),
                            Uri.EscapeDataString(organizedFileName));
                    }
                    else
                    {
                        // Link reference through C17 secure cloud viewer
                        onedriveDocLink = string.Format("/api/records/{0}/documents/{1}/view",
                            record != null ? record.id : "rec", onedriveFileId);
                    }
                }
            }
            catch (Exception ex)
            {
                error = "Failed writing PDF to designated OneDrive folder: " + ex.Message;
                return null;
            }

            var doc = new DocumentMetadata
            {
                id = onedriveFileId,
                record_id = record != null ? record.id : "",
                document_name = organizedFileName,
                original_file_name = cleanOrigName,
                document_category = cleanCategory,
                onedrive_file_id = onedriveFileId,
                onedrive_document_link = onedriveDocLink,
                onedrive_folder_path = relativeCloudFolderPath,
                storage_path = localFilePath,
                file_size_bytes = fileBytes.Length,
                file_size_formatted = FormatFileSize(fileBytes.Length),
                content_type = "application/pdf",
                uploaded_at = DateTime.UtcNow.ToString("o"),
                uploaded_by = user != null ? user.username : "admin",
                remarks = remarks != null ? remarks.Trim() : ""
            };

            return doc;
        }

        public static byte[] GetDocumentBytes(DocumentMetadata doc, SystemSettings settings, out string error)
        {
            error = null;
            if (doc == null)
            {
                error = "Document metadata not found.";
                return null;
            }

            // 1. Try local storage path from metadata
            if (!string.IsNullOrEmpty(doc.storage_path) && File.Exists(doc.storage_path))
            {
                try
                {
                    return File.ReadAllBytes(doc.storage_path);
                }
                catch (Exception ex)
                {
                    error = "Error reading document from OneDrive sync path: " + ex.Message;
                    return null;
                }
            }

            // 2. Try looking in current configured OneDrive sync directory
            if (settings != null)
            {
                string baseSyncPath = !string.IsNullOrEmpty(settings.onedrive_local_sync_path)
                    ? settings.onedrive_local_sync_path
                    : GetDefaultOneDrivePath();

                if (!string.IsNullOrEmpty(doc.onedrive_folder_path))
                {
                    string sub = doc.onedrive_folder_path.Replace('/', Path.DirectorySeparatorChar);
                    string candidate = Path.Combine(baseSyncPath, sub, doc.document_name);
                    if (File.Exists(candidate))
                    {
                        try { return File.ReadAllBytes(candidate); } catch { }
                    }
                }

                // Search recursively in baseSyncPath for the document_name
                if (Directory.Exists(baseSyncPath))
                {
                    try
                    {
                        var files = Directory.GetFiles(baseSyncPath, doc.document_name, SearchOption.AllDirectories);
                        if (files.Length > 0 && File.Exists(files[0]))
                        {
                            return File.ReadAllBytes(files[0]);
                        }
                    }
                    catch { }
                }
            }

            error = string.Format("Document '{0}' is currently not available in the local OneDrive sync folder. Please verify your OneDrive connection or synchronization status.", doc.original_file_name);
            return null;
        }

        public static bool TestOneDriveConnection(SystemSettings settings, out string statusMessage)
        {
            statusMessage = "";
            if (settings == null)
            {
                statusMessage = "Settings configuration is null.";
                return false;
            }

            bool isGraph = string.Equals(settings.onedrive_storage_mode, "GraphApi", StringComparison.OrdinalIgnoreCase);

            if (isGraph)
            {
                if (string.IsNullOrEmpty(settings.onedrive_tenant_id) ||
                    string.IsNullOrEmpty(settings.onedrive_client_id) ||
                    string.IsNullOrEmpty(settings.onedrive_client_secret))
                {
                    statusMessage = "Microsoft Graph credentials incomplete. Please provide Tenant ID, Client ID, and Client Secret.";
                    return false;
                }

                try
                {
                    string token;
                    string tokenErr;
                    if (!GetGraphAccessToken(settings.onedrive_tenant_id, settings.onedrive_client_id, settings.onedrive_client_secret, out token, out tokenErr))
                    {
                        statusMessage = "Microsoft Graph authentication failed: " + tokenErr;
                        return false;
                    }

                    statusMessage = "Microsoft Graph OAuth 2.0 token successfully acquired. Cloud storage is active and ready.";
                    return true;
                }
                catch (Exception ex)
                {
                    statusMessage = "Microsoft Graph test failed: " + ex.Message;
                    return false;
                }
            }
            else
            {
                // Local OneDrive Sync Folder Test
                string syncPath = !string.IsNullOrEmpty(settings.onedrive_local_sync_path)
                    ? settings.onedrive_local_sync_path
                    : GetDefaultOneDrivePath();

                try
                {
                    if (!Directory.Exists(syncPath))
                    {
                        Directory.CreateDirectory(syncPath);
                    }

                    // Test write and delete permissions
                    string testFile = Path.Combine(syncPath, ".c17_onedrive_test_" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".tmp");
                    File.WriteAllText(testFile, "C17 OneDrive Connection Test OK - " + DateTime.UtcNow.ToString("o"));
                    File.Delete(testFile);

                    statusMessage = string.Format("OneDrive folder is accessible and writable: {0}", syncPath);
                    return true;
                }
                catch (Exception ex)
                {
                    statusMessage = string.Format("Cannot access designated OneDrive sync folder '{0}': {1}", syncPath, ex.Message);
                    return false;
                }
            }
        }

        #region Microsoft Graph API Integration Helpers

        private static bool GetGraphAccessToken(string tenantId, string clientId, string clientSecret, out string token, out string error)
        {
            token = null;
            error = null;

            try
            {
                string tokenUrl = string.Format("https://login.microsoftonline.com/{0}/oauth2/v2.0/token", tenantId);
                var req = (HttpWebRequest)WebRequest.Create(tokenUrl);
                req.Method = "POST";
                req.ContentType = "application/x-www-form-urlencoded";
                req.Timeout = 15000;

                string postData = string.Format(
                    "client_id={0}&scope=https%3A%2F%2Fgraph.microsoft.com%2F.default&client_secret={1}&grant_type=client_credentials",
                    Uri.EscapeDataString(clientId),
                    Uri.EscapeDataString(clientSecret));

                byte[] postBytes = Encoding.UTF8.GetBytes(postData);
                req.ContentLength = postBytes.Length;

                using (var os = req.GetRequestStream())
                {
                    os.Write(postBytes, 0, postBytes.Length);
                }

                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string json = reader.ReadToEnd();
                    var dict = _serializer.Deserialize<System.Collections.Generic.Dictionary<string, object>>(json);
                    if (dict != null && dict.ContainsKey("access_token"))
                    {
                        token = dict["access_token"].ToString();
                        return true;
                    }
                    error = "access_token not found in token endpoint response.";
                    return false;
                }
            }
            catch (WebException wex)
            {
                if (wex.Response != null)
                {
                    using (var reader = new StreamReader(wex.Response.GetResponseStream(), Encoding.UTF8))
                    {
                        error = reader.ReadToEnd();
                    }
                }
                else
                {
                    error = wex.Message;
                }
                return false;
            }
            catch (Exception ex)
            {
                error = ex.Message;
                return false;
            }
        }

        private static bool UploadToMicrosoftGraph(
            byte[] fileBytes,
            string folderPath,
            string fileName,
            SystemSettings settings,
            out string fileId,
            out string webUrl,
            out string error)
        {
            fileId = null;
            webUrl = null;
            error = null;

            string token;
            if (!GetGraphAccessToken(settings.onedrive_tenant_id, settings.onedrive_client_id, settings.onedrive_client_secret, out token, out error))
            {
                return false;
            }

            try
            {
                string cleanFolder = folderPath.Trim('/');
                string uploadUrl;
                if (!string.IsNullOrEmpty(settings.onedrive_drive_id))
                {
                    uploadUrl = string.Format("https://graph.microsoft.com/v1.0/drives/{0}/root:/{1}/{2}:/content",
                        settings.onedrive_drive_id, cleanFolder, fileName);
                }
                else
                {
                    // Fallback to me/drive or root drive
                    uploadUrl = string.Format("https://graph.microsoft.com/v1.0/drive/root:/{0}/{1}:/content",
                        cleanFolder, fileName);
                }

                var req = (HttpWebRequest)WebRequest.Create(uploadUrl);
                req.Method = "PUT";
                req.Headers["Authorization"] = "Bearer " + token;
                req.ContentType = "application/pdf";
                req.ContentLength = fileBytes.Length;
                req.Timeout = 60000;

                using (var os = req.GetRequestStream())
                {
                    os.Write(fileBytes, 0, fileBytes.Length);
                }

                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string json = reader.ReadToEnd();
                    var dict = _serializer.Deserialize<System.Collections.Generic.Dictionary<string, object>>(json);
                    if (dict != null)
                    {
                        if (dict.ContainsKey("id")) fileId = dict["id"].ToString();
                        if (dict.ContainsKey("webUrl")) webUrl = dict["webUrl"].ToString();
                        return true;
                    }
                    error = "Unexpected response from Microsoft Graph.";
                    return false;
                }
            }
            catch (WebException wex)
            {
                if (wex.Response != null)
                {
                    using (var reader = new StreamReader(wex.Response.GetResponseStream(), Encoding.UTF8))
                    {
                        error = reader.ReadToEnd();
                    }
                }
                else
                {
                    error = wex.Message;
                }
                return false;
            }
            catch (Exception ex)
            {
                error = ex.Message;
                return false;
            }
        }

        #endregion
    }
}
