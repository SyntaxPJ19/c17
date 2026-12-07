using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Web.Script.Serialization;

namespace C17App
{
    public class Database
    {
        private static readonly object _dbLock = new object();
        private readonly string _dbFilePath;
        private readonly string _backupsDirectory;
        private DatabaseSchema _data;
        private readonly JavaScriptSerializer _serializer;

        public Database(string dataDir)
        {
            if (!Directory.Exists(dataDir))
            {
                Directory.CreateDirectory(dataDir);
            }

            _backupsDirectory = Path.Combine(dataDir, "backups");
            if (!Directory.Exists(_backupsDirectory))
            {
                Directory.CreateDirectory(_backupsDirectory);
            }

            _dbFilePath = Path.Combine(dataDir, "c17_database.json");
            _serializer = new JavaScriptSerializer
            {
                MaxJsonLength = int.MaxValue
            };

            LoadOrInitialize();
        }

        private void LoadOrInitialize()
        {
            lock (_dbLock)
            {
                if (File.Exists(_dbFilePath))
                {
                    try
                    {
                        string json = File.ReadAllText(_dbFilePath);
                        _data = _serializer.Deserialize<DatabaseSchema>(json);
                        if (_data != null)
                        {
                            EnsureSchemaIntegrity();
                            return;
                        }
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine("Warning: Could not read existing DB file, backing it up and re-initializing: " + ex.Message);
                        try
                        {
                            string corruptBackup = _dbFilePath + ".corrupt_" + DateTime.Now.ToString("yyyyMMdd_HHmmss");
                            File.Move(_dbFilePath, corruptBackup);
                        }
                        catch { }
                    }
                }

                InitializeDefaultData();
                SaveUnsafe();
            }
        }

        private void EnsureSchemaIntegrity()
        {
            if (_data.reference_data == null) _data.reference_data = new ReferenceData();
            if (_data.reference_data.appointment_statuses == null || _data.reference_data.appointment_statuses.Count == 0)
            {
                _data.reference_data.appointment_statuses = new List<string>
                {
                    "Permanent",
                    "Substitute",
                    "Casual",
                    "Provisional"
                };
            }

            if (_data.reference_data.positions == null || _data.reference_data.positions.Count < 50)
            {
                _data.reference_data.positions = GetDefaultPositionsList();
            }

            if (_data.appointments != null)
            {
                foreach (var r in _data.appointments)
                {
                    if (string.IsNullOrEmpty(r.appointment_status))
                    {
                        r.appointment_status = "Permanent";
                    }

                    if (r.payroll != null)
                    {
                        if (r.payroll.is_ius_committed ||
                            string.Equals(r.payroll.payroll_pathway, "IUs", StringComparison.OrdinalIgnoreCase) ||
                            string.Equals(r.payroll.commitment_status, "Committed to IUs", StringComparison.OrdinalIgnoreCase))
                        {
                            r.payroll.is_ius_committed = true;
                            r.payroll.payroll_pathway = "IUs";
                            r.payroll.commitment_status = "Committed to IUs";
                            r.payroll.is_committed = false;
                            r.payroll.is_rpsu_integrated = false;
                        }
                        else if (r.payroll.is_committed || string.Equals(r.payroll.commitment_status, "Committed to Payroll", StringComparison.OrdinalIgnoreCase))
                        {
                            r.payroll.is_committed = true;
                            r.payroll.is_ius_committed = false;
                            r.payroll.payroll_pathway = "Regular";
                            r.payroll.commitment_status = "Committed to Payroll";
                        }
                        else
                        {
                            r.payroll.is_committed = false;
                            r.payroll.is_ius_committed = false;
                            if (string.IsNullOrEmpty(r.payroll.payroll_pathway))
                            {
                                r.payroll.payroll_pathway = "Regular";
                            }
                            if (string.IsNullOrEmpty(r.payroll.commitment_status))
                            {
                                r.payroll.commitment_status = "Not Yet Committed";
                            }
                        }

                        if (r.payroll.is_rpsu_integrated)
                        {
                            r.payroll.status_of_integration = "Integrated in RPSU";
                        }
                        else if (string.IsNullOrEmpty(r.payroll.status_of_integration))
                        {
                            r.payroll.status_of_integration = "Not yet submitted";
                        }

                        if (string.IsNullOrEmpty(r.payroll.status_of_salary))
                        {
                            r.payroll.status_of_salary = "Not yet submitted";
                        }
                    }
                }
            }
        }

        private void InitializeDefaultData()
        {
            _data = new DatabaseSchema();

            // Default Administrator and Encoder
            _data.users.Add(new UserAccount
            {
                id = "usr_admin",
                username = "admin",
                password_hash = AuthService.HashPassword("Admin@123"),
                full_name = "System Administrator (HRMO Head)",
                role = "Administrator",
                is_active = true,
                created_at = DateTime.UtcNow.ToString("o")
            });

            _data.users.Add(new UserAccount
            {
                id = "usr_encoder",
                username = "encoder",
                password_hash = AuthService.HashPassword("Encoder@123"),
                full_name = "Personnel Encoder / Staff",
                role = "Encoder",
                is_active = true,
                created_at = DateTime.UtcNow.ToString("o")
            });

            // Default Reference Data
            _data.reference_data.schools_offices = new List<string>
            {
                "Sample Elementary School",
                "Sample National High School",
                "SDO Proper - Personnel Section",
                "Mabini Central Elementary School",
                "Bonifacio National High School",
                "Rizal Memorial High School",
                "Del Pilar Integrated School",
                "Luna Science High School",
                "Quezon District Office"
            };

            _data.reference_data.positions = GetDefaultPositionsList();

            _data.reference_data.nature_of_appointments = new List<string>
            {
                "Original",
                "Promotion",
                "Reemployment",
                "Reappointment",
                "Transfer",
                "Reclassification",
                "Demotion"
            };

            _data.reference_data.appointment_statuses = new List<string>
            {
                "Permanent",
                "Substitute",
                "Casual",
                "Provisional"
            };

            // Sample Initial Appointments distributed across September, October, and November 2026
            // September 2026 (Two Months Ago)
            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_001",
                call_up_number = "CU-2026-001",
                appointee_name = "Juan Dela Cruz",
                unique_item_number = "ITEM-0001",
                school_office = "Sample Elementary School",
                nature_of_appointment = "Original Appointment",
                appointment_status = "Permanent",
                position = "Teacher I",
                effectivity_date = "2026-09-01",
                remarks = "Regular permanent appointment via PSB ranking",
                created_at = DateTime.UtcNow.AddDays(-75).ToString("o"),
                created_by = "admin",
                updated_at = DateTime.UtcNow.AddDays(-75).ToString("o"),
                updated_by = "admin",
                version = 1
            });

            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_002",
                call_up_number = "CU-2026-002",
                appointee_name = "Maria Santos",
                unique_item_number = "ITEM-0002",
                school_office = "Sample National High School",
                nature_of_appointment = "Promotion",
                appointment_status = "Permanent",
                position = "Teacher III",
                effectivity_date = "2026-09-15",
                remarks = "Promoted from Teacher II via ranking",
                created_at = DateTime.UtcNow.AddDays(-65).ToString("o"),
                created_by = "admin",
                updated_at = DateTime.UtcNow.AddDays(-65).ToString("o"),
                updated_by = "admin",
                version = 1
            });

            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_003",
                call_up_number = "CU-2026-003",
                appointee_name = "Pedro Reyes",
                unique_item_number = "ITEM-0003",
                school_office = "SDO Proper - Personnel Section",
                nature_of_appointment = "Reappointment",
                appointment_status = "Permanent",
                position = "Administrative Assistant II",
                effectivity_date = "2026-09-20",
                remarks = "Reappointment with salary step increment",
                created_at = DateTime.UtcNow.AddDays(-60).ToString("o"),
                created_by = "encoder",
                updated_at = DateTime.UtcNow.AddDays(-60).ToString("o"),
                updated_by = "encoder",
                version = 1
            });

            // October 2026 (Previous Month)
            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_004",
                call_up_number = "CU-2026-004",
                appointee_name = "Elena Bautista",
                unique_item_number = "ITEM-0004",
                school_office = "Mabini Central Elementary School",
                nature_of_appointment = "Transfer",
                appointment_status = "Permanent",
                position = "Teacher II",
                effectivity_date = "2026-10-01",
                remarks = "Lateral transfer from Division of Bulacan",
                created_at = DateTime.UtcNow.AddDays(-50).ToString("o"),
                created_by = "encoder",
                updated_at = DateTime.UtcNow.AddDays(-50).ToString("o"),
                updated_by = "encoder",
                version = 1
            });

            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_005",
                call_up_number = "CU-2026-005",
                appointee_name = "Roberto Ramos",
                unique_item_number = "ITEM-0005",
                school_office = "Bonifacio National High School",
                nature_of_appointment = "Reclassification",
                appointment_status = "Permanent",
                position = "Master Teacher I",
                effectivity_date = "2026-10-15",
                remarks = "Approved ERF reclassification",
                created_at = DateTime.UtcNow.AddDays(-38).ToString("o"),
                created_by = "admin",
                updated_at = DateTime.UtcNow.AddDays(-38).ToString("o"),
                updated_by = "admin",
                version = 1
            });

            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_006",
                call_up_number = "CU-2026-006",
                appointee_name = "Ana Marie Dizon",
                unique_item_number = "ITEM-0006",
                school_office = "Sample Elementary School",
                nature_of_appointment = "Original Appointment",
                appointment_status = "Substitute",
                position = "Teacher I",
                effectivity_date = "2026-10-20",
                remarks = "Substitute appointment vice Mrs. Cruz on maternity leave",
                created_at = DateTime.UtcNow.AddDays(-32).ToString("o"),
                created_by = "encoder",
                updated_at = DateTime.UtcNow.AddDays(-32).ToString("o"),
                updated_by = "encoder",
                version = 1
            });

            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_007",
                call_up_number = "CU-2026-007",
                appointee_name = "Jose Rizalino Lim",
                unique_item_number = "ITEM-0007",
                school_office = "SDO Proper - Personnel Section",
                nature_of_appointment = "Original Appointment",
                appointment_status = "Casual",
                position = "Administrative Assistant I",
                effectivity_date = "2026-10-25",
                remarks = "Casual personnel plantilla allocation",
                created_at = DateTime.UtcNow.AddDays(-28).ToString("o"),
                created_by = "admin",
                updated_at = DateTime.UtcNow.AddDays(-28).ToString("o"),
                updated_by = "admin",
                version = 1
            });

            // November 2026 (Current Month)
            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_008",
                call_up_number = "CU-2026-008",
                appointee_name = "Corazon Aquino-Roxas",
                unique_item_number = "ITEM-0008",
                school_office = "Luna Science High School",
                nature_of_appointment = "Promotion",
                appointment_status = "Permanent",
                position = "Master Teacher II",
                effectivity_date = "2026-11-03",
                remarks = "Promotion vice retired faculty",
                created_at = DateTime.UtcNow.AddDays(-18).ToString("o"),
                created_by = "admin",
                updated_at = DateTime.UtcNow.AddDays(-18).ToString("o"),
                updated_by = "admin",
                version = 1
            });

            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_009",
                call_up_number = "CU-2026-009",
                appointee_name = "Manuel Quezon Jr.",
                unique_item_number = "ITEM-0009",
                school_office = "Del Pilar Integrated School",
                nature_of_appointment = "Original Appointment",
                appointment_status = "Provisional",
                position = "Special Education Teacher I",
                effectivity_date = "2026-11-10",
                remarks = "Provisional status pending licensure renewal",
                created_at = DateTime.UtcNow.AddDays(-12).ToString("o"),
                created_by = "encoder",
                updated_at = DateTime.UtcNow.AddDays(-12).ToString("o"),
                updated_by = "encoder",
                version = 1
            });

            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_010",
                call_up_number = "CU-2026-010",
                appointee_name = "Gloria Macapagal",
                unique_item_number = "ITEM-0100",
                school_office = "Sample Elementary School",
                nature_of_appointment = "Promotion",
                appointment_status = "Permanent",
                position = "School Principal I",
                effectivity_date = "2026-11-15",
                remarks = "Promoted from Head Teacher III",
                created_at = DateTime.UtcNow.AddDays(-8).ToString("o"),
                created_by = "admin",
                updated_at = DateTime.UtcNow.AddDays(-8).ToString("o"),
                updated_by = "admin",
                version = 1
            });

            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_011",
                call_up_number = "CU-2026-011",
                appointee_name = "Ramon Magsaysay",
                unique_item_number = "ITEM-0011",
                school_office = "Rizal Memorial High School",
                nature_of_appointment = "Reappointment",
                appointment_status = "Substitute",
                position = "Teacher II",
                effectivity_date = "2026-11-18",
                remarks = "Substitute appointment for study leave personnel",
                created_at = DateTime.UtcNow.AddDays(-5).ToString("o"),
                created_by = "encoder",
                updated_at = DateTime.UtcNow.AddDays(-5).ToString("o"),
                updated_by = "encoder",
                version = 1
            });

            _data.appointments.Add(new AppointmentRecord
            {
                id = "rec_012",
                call_up_number = "CU-2026-012",
                appointee_name = "Teodoro Agoncillo",
                unique_item_number = "ITEM-0012",
                school_office = "SDO Proper - Personnel Section",
                nature_of_appointment = "Original Appointment",
                appointment_status = "Casual",
                position = "Administrative Officer II",
                effectivity_date = "2026-11-20",
                remarks = "Casual administrative staff assignment",
                created_at = DateTime.UtcNow.AddDays(-2).ToString("o"),
                created_by = "admin",
                updated_at = DateTime.UtcNow.AddDays(-2).ToString("o"),
                updated_by = "admin",
                version = 1
            });

            // Initial Audit Log
            _data.audit_logs.Add(new AuditEntry
            {
                id = Guid.NewGuid().ToString("N"),
                timestamp = DateTime.UtcNow.AddDays(-75).ToString("o"),
                username = "admin",
                action = "SYSTEM_INITIALIZE",
                record_affected = "SYSTEM",
                details = "System database initialized with standard DepEd reference data and default users.",
                previous_value = null,
                new_value = null
            });
        }

        private void SaveUnsafe()
        {
            string json = _serializer.Serialize(_data);
            string tempFile = _dbFilePath + ".tmp";
            File.WriteAllText(tempFile, json, System.Text.Encoding.UTF8);
            if (File.Exists(_dbFilePath))
            {
                File.Delete(_dbFilePath);
            }
            File.Move(tempFile, _dbFilePath);
        }

        public void Save()
        {
            lock (_dbLock)
            {
                SaveUnsafe();
            }
        }

        #region Appointments CRUD & Concurrency

        public List<AppointmentRecord> GetAppointments()
        {
            lock (_dbLock)
            {
                return _data.appointments.Select(r => CloneRecord(r)).ToList();
            }
        }

        public AppointmentRecord GetAppointmentById(string id)
        {
            lock (_dbLock)
            {
                var rec = _data.appointments.FirstOrDefault(r => r.id == id);
                return rec != null ? CloneRecord(rec) : null;
            }
        }

        public static string ResolvePositionCategory(string position)
        {
            if (string.IsNullOrEmpty(position)) return "Unclassified";
            string p = position.Trim();
            string lower = p.ToLowerInvariant();

            // Teaching: Classroom Teachers & Master Teachers
            if (lower.Contains("head teacher")) return "Related-Teaching";
            if (lower.StartsWith("teacher") || lower.Contains("master teacher") || 
                lower.Contains("special education teacher") || lower.Contains("special science teacher") ||
                lower.Contains("sped teacher"))
            {
                return "Teaching";
            }

            // Related-Teaching: School Leaders, Instructional Specialists & Education Supervisors
            if (lower.Contains("principal") || lower.Contains("head teacher") ||
                lower.Contains("education program") || lower.Contains("education supervisor") ||
                lower.Contains("superintendent") || lower.Contains("guidance counselor") ||
                lower.Contains("librarian") || lower.Contains("registrar") || lower.Contains("district supervisor"))
            {
                return "Related-Teaching";
            }

            // Non-Teaching: Administrative, Financial, Medical, Legal & Technical Personnel
            if (lower.Contains("administrative") || lower.Contains("accountant") ||
                lower.Contains("planning officer") || lower.Contains("project development") ||
                lower.Contains("legal") || lower.Contains("attorney") ||
                lower.Contains("medical") || lower.Contains("dentist") || lower.Contains("nurse") ||
                lower.Contains("information technology") || lower.Contains("aide") || lower.Contains("officer"))
            {
                return "Non-Teaching";
            }

            return "Non-Teaching";
        }

        public AppointmentRecord CreateAppointment(AppointmentRecord record, string username)
        {
            lock (_dbLock)
            {
                record.id = "rec_" + Guid.NewGuid().ToString("N").Substring(0, 8);
                if (string.IsNullOrEmpty(record.appointment_status))
                {
                    record.appointment_status = "Permanent";
                }
                if (string.IsNullOrEmpty(record.position_category))
                {
                    record.position_category = ResolvePositionCategory(record.position);
                }
                if (string.IsNullOrEmpty(record.sex_at_birth))
                {
                    record.sex_at_birth = "Female";
                }
                if (record.documents == null)
                {
                    record.documents = new List<DocumentMetadata>();
                }
                if (record.payroll == null)
                {
                    record.payroll = new PayrollInfo();
                }
                ResolvePayrollPeriod(record.effectivity_date, record.payroll);
                record.created_at = DateTime.UtcNow.ToString("o");
                record.created_by = username;
                record.updated_at = record.created_at;
                record.updated_by = username;
                record.version = 1;

                _data.appointments.Add(record);

                AddAuditEntryUnsafe(username, "CREATE",
                    string.Format("{0} ({1})", record.call_up_number, record.appointee_name),
                    string.Format("{0} added C17 record {1} [Status: {2}]", username, record.call_up_number, record.appointment_status),
                    null,
                    _serializer.Serialize(record));

                SaveUnsafe();
                return CloneRecord(record);
            }
        }

        public AppointmentRecord UpdateAppointment(AppointmentRecord incoming, string username, out string conflictError)
        {
            conflictError = null;
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == incoming.id);
                if (existing == null)
                {
                    conflictError = "Record not found.";
                    return null;
                }

                // Optimistic Concurrency Control Check
                if (incoming.version != 0 && existing.version != incoming.version)
                {
                    conflictError = string.Format(
                        "Conflict: This record was modified by {0} at {1} while you were editing. Latest version is v{2} (your copy was v{3}). Please review the changes before saving.",
                        existing.updated_by,
                        FormatTimestampForDisplay(existing.updated_at),
                        existing.version,
                        incoming.version);
                    return null;
                }

                string prevJson = _serializer.Serialize(existing);

                // Update fields
                existing.call_up_number = incoming.call_up_number;
                existing.appointee_name = incoming.appointee_name;
                existing.unique_item_number = incoming.unique_item_number;
                existing.school_office = incoming.school_office;
                existing.nature_of_appointment = incoming.nature_of_appointment;
                existing.appointment_status = incoming.appointment_status ?? existing.appointment_status ?? "Permanent";
                existing.position = incoming.position;
                existing.position_category = !string.IsNullOrEmpty(incoming.position_category)
                    ? incoming.position_category
                    : ResolvePositionCategory(incoming.position);
                existing.sex_at_birth = !string.IsNullOrEmpty(incoming.sex_at_birth)
                    ? incoming.sex_at_birth
                    : (existing.sex_at_birth ?? "Female");
                existing.effectivity_date = incoming.effectivity_date;
                existing.remarks = incoming.remarks;
                if (incoming.documents != null)
                {
                    existing.documents = incoming.documents;
                }
                else if (existing.documents == null)
                {
                    existing.documents = new List<DocumentMetadata>();
                }
                if (incoming.payroll != null)
                {
                    existing.payroll = incoming.payroll;
                }
                else if (existing.payroll == null)
                {
                    existing.payroll = new PayrollInfo();
                }
                ResolvePayrollPeriod(existing.effectivity_date, existing.payroll);
                existing.updated_at = DateTime.UtcNow.ToString("o");
                existing.updated_by = username;
                existing.version = existing.version + 1;

                string newJson = _serializer.Serialize(existing);

                AddAuditEntryUnsafe(username, "UPDATE",
                    string.Format("{0} ({1})", existing.call_up_number, existing.appointee_name),
                    string.Format("{0} edited C17 record {1}", username, existing.call_up_number),
                    prevJson,
                    newJson);

                SaveUnsafe();
                return CloneRecord(existing);
            }
        }

        public bool DeleteAppointment(string id, string username, out string error)
        {
            error = null;
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == id);
                if (existing == null)
                {
                    error = "Record not found.";
                    return false;
                }

                string prevJson = _serializer.Serialize(existing);
                string callUp = existing.call_up_number;
                string name = existing.appointee_name;

                _data.appointments.Remove(existing);

                AddAuditEntryUnsafe(username, "DELETE",
                    string.Format("{0} ({1})", callUp, name),
                    string.Format("{0} deleted C17 record {1}", username, callUp),
                    prevJson,
                    null);

                SaveUnsafe();
                return true;
            }
        }

        public DuplicateCheckResult CheckDuplicate(string id, string callUp, string name, string itemNo, string effectivityDate)
        {
            lock (_dbLock)
            {
                return DuplicateDetector.CheckForDuplicates(_data.appointments, id, callUp, name, itemNo, effectivityDate);
            }
        }

        #region Documents

        public DocumentMetadata AddDocumentToAppointment(string recordId, DocumentMetadata doc, string username, out string error)
        {
            error = null;
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == recordId);
                if (existing == null)
                {
                    error = "Record not found.";
                    return null;
                }

                if (existing.documents == null)
                {
                    existing.documents = new List<DocumentMetadata>();
                }

                if (existing.documents.Count >= 3)
                {
                    error = "Maximum of 3 PDF files per appointment record has been reached.";
                    return null;
                }

                doc.record_id = recordId;
                if (string.IsNullOrEmpty(doc.id))
                {
                    doc.id = "doc_" + Guid.NewGuid().ToString("N").Substring(0, 8);
                }
                if (string.IsNullOrEmpty(doc.uploaded_at))
                {
                    doc.uploaded_at = DateTime.UtcNow.ToString("o");
                }
                doc.uploaded_by = username;

                existing.documents.Add(doc);
                existing.updated_at = DateTime.UtcNow.ToString("o");
                existing.updated_by = username;
                existing.version = existing.version + 1;

                AddAuditEntryUnsafe(username, "UPLOAD_DOCUMENT",
                    string.Format("{0} ({1})", existing.call_up_number, existing.appointee_name),
                    string.Format("{0} uploaded document '{1}' ({2}) to OneDrive/SharePoint for {3}",
                        username, doc.original_file_name, doc.document_category, existing.call_up_number),
                    null,
                    _serializer.Serialize(doc));

                SaveUnsafe();
                return CloneDocument(doc);
            }
        }

        public bool DeleteDocumentFromAppointment(string recordId, string docId, string username, out string error)
        {
            error = null;
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == recordId);
                if (existing == null)
                {
                    error = "Record not found.";
                    return false;
                }

                if (existing.documents == null)
                {
                    error = "No documents found on this record.";
                    return false;
                }

                var doc = existing.documents.FirstOrDefault(d => d.id == docId);
                if (doc == null)
                {
                    error = "Document not found.";
                    return false;
                }

                string docJson = _serializer.Serialize(doc);
                existing.documents.Remove(doc);
                existing.updated_at = DateTime.UtcNow.ToString("o");
                existing.updated_by = username;
                existing.version = existing.version + 1;

                AddAuditEntryUnsafe(username, "DELETE_DOCUMENT",
                    string.Format("{0} ({1})", existing.call_up_number, existing.appointee_name),
                    string.Format("{0} removed document reference '{1}' from {2}",
                        username, doc.original_file_name, existing.call_up_number),
                    docJson,
                    null);

                SaveUnsafe();
                return true;
            }
        }

        public DocumentMetadata GetDocument(string recordId, string docId)
        {
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == recordId);
                if (existing == null || existing.documents == null) return null;
                var doc = existing.documents.FirstOrDefault(d => d.id == docId);
                return doc != null ? CloneDocument(doc) : null;
            }
        }

        public List<DocumentMetadata> GetDocumentsByAppointment(string recordId)
        {
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == recordId);
                if (existing == null || existing.documents == null) return new List<DocumentMetadata>();
                return existing.documents.Select(d => CloneDocument(d)).ToList();
            }
        }

        #endregion

        #region Payroll Module

        public AppointmentRecord CommitAppointmentToPayroll(string recordId, string username, out string error)
        {
            error = null;
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == recordId);
                if (existing == null)
                {
                    error = "Appointment record not found.";
                    return null;
                }

                if (existing.payroll == null)
                {
                    existing.payroll = new PayrollInfo();
                }

                if (existing.payroll.is_committed && string.Equals(existing.payroll.payroll_pathway, "Regular", StringComparison.OrdinalIgnoreCase))
                {
                    // Refresh payroll period derivation in case effectivity_date changed
                    ResolvePayrollPeriod(existing.effectivity_date, existing.payroll);
                    return CloneRecord(existing);
                }

                existing.payroll.is_committed = true;
                existing.payroll.committed_at = DateTime.UtcNow.ToString("o");
                existing.payroll.committed_by = username;
                existing.payroll.payroll_pathway = "Regular";
                existing.payroll.commitment_status = "Committed to Payroll";
                existing.payroll.is_ius_committed = false;
                existing.payroll.ius_committed_at = null;
                existing.payroll.ius_committed_by = null;
                existing.payroll.updated_at = existing.payroll.committed_at;
                existing.payroll.updated_by = username;

                ResolvePayrollPeriod(existing.effectivity_date, existing.payroll);

                if (existing.payroll.checklist == null)
                {
                    existing.payroll.checklist = new PayrollRequirementChecklist();
                }

                if (existing.payroll.checklist.IsAllComplete())
                {
                    existing.payroll.remarks = "Complete";
                }

                existing.updated_at = DateTime.UtcNow.ToString("o");
                existing.updated_by = username;
                existing.version = existing.version + 1;

                AddAuditEntryUnsafe(username, "COMMIT_PAYROLL",
                    string.Format("{0} ({1})", existing.call_up_number, existing.appointee_name),
                    string.Format("{0} committed appointee {1} to payroll for period {2} ({3} {4})",
                        username, existing.appointee_name, existing.payroll.payroll_period_label,
                        existing.payroll.payroll_month, existing.payroll.payroll_year),
                    null,
                    _serializer.Serialize(existing.payroll));

                SaveUnsafe();
                return CloneRecord(existing);
            }
        }

        public AppointmentRecord CommitAppointmentToIUs(string recordId, string username, out string error)
        {
            error = null;
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == recordId);
                if (existing == null)
                {
                    error = "Appointment record not found.";
                    return null;
                }

                if (existing.payroll == null)
                {
                    existing.payroll = new PayrollInfo();
                }

                if (existing.payroll.is_ius_committed && string.Equals(existing.payroll.payroll_pathway, "IUs", StringComparison.OrdinalIgnoreCase))
                {
                    ResolvePayrollPeriod(existing.effectivity_date, existing.payroll);
                    return CloneRecord(existing);
                }

                existing.payroll.is_ius_committed = true;
                existing.payroll.ius_committed_at = DateTime.UtcNow.ToString("o");
                existing.payroll.ius_committed_by = username;
                existing.payroll.payroll_pathway = "IUs";
                existing.payroll.commitment_status = "Committed to IUs";

                // Exclude / clear regular payroll and RPSU flags
                existing.payroll.is_committed = false;
                existing.payroll.is_rpsu_integrated = false;
                if (string.Equals(existing.payroll.status_of_integration, "Integrated in RPSU", StringComparison.OrdinalIgnoreCase))
                {
                    existing.payroll.status_of_integration = "Not yet submitted";
                }
                existing.payroll.updated_at = existing.payroll.ius_committed_at;
                existing.payroll.updated_by = username;

                ResolvePayrollPeriod(existing.effectivity_date, existing.payroll);

                if (existing.payroll.checklist == null)
                {
                    existing.payroll.checklist = new PayrollRequirementChecklist();
                }

                if (existing.payroll.checklist.IsAllComplete())
                {
                    existing.payroll.remarks = "Complete";
                }

                existing.updated_at = DateTime.UtcNow.ToString("o");
                existing.updated_by = username;
                existing.version = existing.version + 1;

                AddAuditEntryUnsafe(username, "COMMIT_IUS",
                    string.Format("{0} ({1})", existing.call_up_number, existing.appointee_name),
                    string.Format("{0} committed appointee {1} to Independent Units (IUs) payroll.",
                        username, existing.appointee_name),
                    null,
                    _serializer.Serialize(existing.payroll));

                SaveUnsafe();
                return CloneRecord(existing);
            }
        }

        public AppointmentRecord UpdatePayrollChecklist(
            string recordId,
            PayrollRequirementChecklist incomingChecklist,
            string customRemarks,
            string username,
            out string error)
        {
            return UpdatePayrollChecklist(recordId, "", "", "", incomingChecklist, customRemarks, username, out error);
        }

        public AppointmentRecord UpdatePayrollChecklist(
            string recordId,
            string year,
            string month,
            string duration,
            PayrollRequirementChecklist incomingChecklist,
            string customRemarks,
            string username,
            out string error)
        {
            error = null;
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == recordId);
                if (existing == null)
                {
                    error = "Appointment record not found.";
                    return null;
                }

                if (existing.payroll == null)
                {
                    existing.payroll = new PayrollInfo();
                }
                if (existing.payroll.period_records == null)
                {
                    existing.payroll.period_records = new Dictionary<string, PayrollPeriodRecord>();
                }

                existing.payroll.is_committed = true;
                if (string.IsNullOrEmpty(existing.payroll.committed_at))
                {
                    existing.payroll.committed_at = DateTime.UtcNow.ToString("o");
                    existing.payroll.committed_by = username;
                }

                ResolvePayrollPeriod(existing.effectivity_date, existing.payroll);

                existing.payroll.checklist = incomingChecklist ?? new PayrollRequirementChecklist();
                existing.payroll.updated_at = DateTime.UtcNow.ToString("o");
                existing.payroll.updated_by = username;

                // Automatic Remarks Logic:
                // If ALL 10 requirements are checked: automatically display "Complete".
                // If ONE OR MORE are unchecked: preserve custom remarks or pending notes.
                if (existing.payroll.checklist.IsAllComplete())
                {
                    existing.payroll.remarks = "Complete";
                }
                else
                {
                    existing.payroll.remarks = customRemarks != null ? customRemarks.Trim() : "";
                }

                // If specific period is specified, update period record as well
                PayrollPeriodRecord pr = null;
                if (!string.IsNullOrEmpty(year) && !string.IsNullOrEmpty(month) && !string.IsNullOrEmpty(duration))
                {
                    int qMonth = GetMonthNumber(month);
                    string qMonthName = GetMonthName(qMonth);
                    string qDuration = duration.StartsWith("2") ? "2nd Half" : "1st Half";
                    string periodKey = string.Format("{0}-{1}-{2}", year, qMonthName, qDuration);
                    int qYear;
                    if (!int.TryParse(year, out qYear)) qYear = DateTime.Now.Year;
                    string periodLabel = ResolvePeriodLabel(qYear, qMonth, qDuration == "2nd Half" ? 2 : 1);

                    if (!existing.payroll.period_records.TryGetValue(periodKey, out pr))
                    {
                        pr = new PayrollPeriodRecord
                        {
                            period_key = periodKey,
                            year = year,
                            month = qMonthName,
                            duration = qDuration,
                            period_label = periodLabel,
                            salary_released = false
                        };
                        existing.payroll.period_records[periodKey] = pr;
                    }

                    pr.checklist = ClonePayrollChecklist(existing.payroll.checklist);
                    pr.remarks = existing.payroll.remarks;
                    pr.updated_at = DateTime.UtcNow.ToString("o");
                    pr.updated_by = username;
                }

                existing.updated_at = DateTime.UtcNow.ToString("o");
                existing.updated_by = username;
                existing.version = existing.version + 1;

                AddAuditEntryUnsafe(username, "UPDATE_PAYROLL_CHECKLIST",
                    string.Format("{0} ({1})", existing.call_up_number, existing.appointee_name),
                    string.Format("{0} updated payroll checklist for {1} [{2}/10 items checked, Remarks: '{3}']",
                        username, existing.appointee_name, existing.payroll.checklist.CompletedCount(), existing.payroll.remarks),
                    null,
                    _serializer.Serialize(existing.payroll));

                SaveUnsafe();

                var clone = CloneRecord(existing);
                if (pr != null)
                {
                    clone.payroll.current_period = ClonePayrollPeriodRecord(pr);
                }
                return clone;
            }
        }

        public AppointmentRecord UpdateSalaryReleaseStatus(
            string recordId,
            string year,
            string month,
            string duration,
            bool released,
            string username,
            out string error)
        {
            error = null;
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == recordId);
                if (existing == null)
                {
                    error = "Appointment record not found.";
                    return null;
                }

                if (existing.payroll == null) existing.payroll = new PayrollInfo();
                if (existing.payroll.period_records == null) existing.payroll.period_records = new Dictionary<string, PayrollPeriodRecord>();

                int qMonth = GetMonthNumber(month);
                string qMonthName = GetMonthName(qMonth);
                string qDuration = duration != null && duration.StartsWith("2") ? "2nd Half" : "1st Half";
                string periodKey = string.Format("{0}-{1}-{2}", year, qMonthName, qDuration);
                int qYear;
                if (!int.TryParse(year, out qYear)) qYear = DateTime.Now.Year;
                string periodLabel = ResolvePeriodLabel(qYear, qMonth, qDuration == "2nd Half" ? 2 : 1);

                PayrollPeriodRecord pr;
                if (!existing.payroll.period_records.TryGetValue(periodKey, out pr))
                {
                    pr = new PayrollPeriodRecord
                    {
                        period_key = periodKey,
                        year = year,
                        month = qMonthName,
                        duration = qDuration,
                        period_label = periodLabel,
                        checklist = ClonePayrollChecklist(existing.payroll.checklist),
                        remarks = existing.payroll.remarks ?? ""
                    };
                    existing.payroll.period_records[periodKey] = pr;
                }

                pr.salary_released = released;
                pr.salary_released_at = released ? DateTime.UtcNow.ToString("o") : null;
                pr.salary_released_by = released ? username : null;
                pr.updated_at = DateTime.UtcNow.ToString("o");
                pr.updated_by = username;

                existing.updated_at = DateTime.UtcNow.ToString("o");
                existing.updated_by = username;
                existing.version = existing.version + 1;

                AddAuditEntryUnsafe(username, "SALARY_RELEASE",
                    string.Format("{0} ({1})", existing.call_up_number, existing.appointee_name),
                    string.Format("{0} marked salary for {1} as {2} for {3} ({4}).",
                        username, existing.appointee_name, released ? "RELEASED" : "PENDING", periodLabel, qDuration),
                    null,
                    _serializer.Serialize(pr));

                SaveUnsafe();

                var clone = CloneRecord(existing);
                clone.payroll.current_period = ClonePayrollPeriodRecord(pr);
                return clone;
            }
        }

        public AppointmentRecord TagRpsuIntegration(
            string recordId,
            string month,
            string year,
            string duration,
            bool isIntegrated,
            string username,
            out string error)
        {
            error = null;
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == recordId);
                if (existing == null)
                {
                    error = "Appointment record not found.";
                    return null;
                }

                if (existing.payroll == null) existing.payroll = new PayrollInfo();

                if (isIntegrated)
                {
                    int mNum = GetMonthNumber(month);
                    string mName = GetMonthName(mNum);
                    int yNum;
                    if (!int.TryParse(year, out yNum)) yNum = DateTime.Now.Year;
                    string dur = duration != null && duration.StartsWith("2") ? "2nd Half" : "1st Half";

                    existing.payroll.status_of_integration = "Integrated in RPSU";
                    existing.payroll.is_rpsu_integrated = true;
                    existing.payroll.rpsu_month = mName;
                    existing.payroll.rpsu_year = yNum.ToString();
                    existing.payroll.rpsu_duration = dur;
                    existing.payroll.rpsu_period_label = string.Format("{0} {1}", mName, yNum);
                    existing.payroll.rpsu_tagged_at = DateTime.UtcNow.ToString("o");
                    existing.payroll.rpsu_tagged_by = username;

                    AddAuditEntryUnsafe(username, "TAG_RPSU",
                        string.Format("{0} ({1})", existing.call_up_number, existing.appointee_name),
                        string.Format("{0} marked {1} as Integrated in RPSU effective {2} ({3}).",
                            username, existing.appointee_name, existing.payroll.rpsu_period_label, dur),
                        null,
                        _serializer.Serialize(existing.payroll));
                }
                else
                {
                    existing.payroll.status_of_integration = "Not yet submitted";
                    existing.payroll.is_rpsu_integrated = false;
                    existing.payroll.rpsu_month = null;
                    existing.payroll.rpsu_year = null;
                    existing.payroll.rpsu_duration = null;
                    existing.payroll.rpsu_period_label = null;
                    existing.payroll.rpsu_tagged_at = null;
                    existing.payroll.rpsu_tagged_by = null;

                    AddAuditEntryUnsafe(username, "UNTAG_RPSU",
                        string.Format("{0} ({1})", existing.call_up_number, existing.appointee_name),
                        string.Format("{0} removed RPSU Integration status for {1}.", username, existing.appointee_name),
                        null,
                        _serializer.Serialize(existing.payroll));
                }

                existing.updated_at = DateTime.UtcNow.ToString("o");
                existing.updated_by = username;
                existing.version = existing.version + 1;

                SaveUnsafe();
                return CloneRecord(existing);
            }
        }

        public AppointmentRecord UpdatePayrollStatus(
            string recordId,
            string statusOfIntegration,
            string rpsuMonth,
            string rpsuYear,
            string statusOfSalary,
            string remarks,
            string username,
            out string error)
        {
            error = null;
            lock (_dbLock)
            {
                var existing = _data.appointments.FirstOrDefault(r => r.id == recordId);
                if (existing == null)
                {
                    error = "Appointment record not found.";
                    return null;
                }

                if (existing.payroll == null) existing.payroll = new PayrollInfo();

                // Normalize Status of Integration
                // Options: "Not yet submitted", "SDO Level", "Submitted to RPSU", "Integrated in RPSU"
                string normIntStatus = string.IsNullOrEmpty(statusOfIntegration) ? "Not yet submitted" : statusOfIntegration.Trim();
                if (normIntStatus.Equals("Integrated to RPSU", StringComparison.OrdinalIgnoreCase) ||
                    normIntStatus.Equals("Integrated in RPSU", StringComparison.OrdinalIgnoreCase))
                {
                    normIntStatus = "Integrated in RPSU";
                }

                bool isIntegrated = normIntStatus == "Integrated in RPSU";

                if (isIntegrated)
                {
                    if (string.IsNullOrEmpty(rpsuMonth))
                    {
                        error = "Month integrated in RPSU is required.";
                        return null;
                    }
                    int mNum = GetMonthNumber(rpsuMonth);
                    string mName = GetMonthName(mNum);
                    int yNum;
                    if (!int.TryParse(rpsuYear, out yNum) || yNum < 1900)
                    {
                        yNum = DateTime.Now.Year;
                    }

                    existing.payroll.status_of_integration = "Integrated in RPSU";
                    existing.payroll.is_rpsu_integrated = true;
                    existing.payroll.rpsu_month = mName;
                    existing.payroll.rpsu_year = yNum.ToString();
                    existing.payroll.rpsu_period_label = string.Format("{0} {1}", mName, yNum);
                    existing.payroll.rpsu_tagged_at = DateTime.UtcNow.ToString("o");
                    existing.payroll.rpsu_tagged_by = username;
                }
                else
                {
                    existing.payroll.status_of_integration = normIntStatus;
                    existing.payroll.is_rpsu_integrated = false;
                }

                // Status of Salary: "Not yet submitted", "Payroll Submitted to SDO", "Payroll for Signature", "Salary Released"
                if (!string.IsNullOrEmpty(statusOfSalary))
                {
                    string normSalary = statusOfSalary.Trim();
                    existing.payroll.status_of_salary = normSalary;

                    bool isReleased = normSalary.Equals("Salary Released", StringComparison.OrdinalIgnoreCase);
                    if (existing.payroll.period_records != null)
                    {
                        foreach (var kvp in existing.payroll.period_records.Values)
                        {
                            kvp.status_of_salary = normSalary;
                            if (isReleased)
                            {
                                kvp.salary_released = true;
                                if (string.IsNullOrEmpty(kvp.salary_released_at))
                                {
                                    kvp.salary_released_at = DateTime.UtcNow.ToString("o");
                                    kvp.salary_released_by = username;
                                }
                            }
                        }
                    }
                }

                if (remarks != null)
                {
                    existing.payroll.remarks = remarks.Trim();
                    if (existing.payroll.period_records != null)
                    {
                        foreach (var kvp in existing.payroll.period_records.Values)
                        {
                            kvp.remarks = existing.payroll.remarks;
                        }
                    }
                }

                existing.updated_at = DateTime.UtcNow.ToString("o");
                existing.updated_by = username;
                existing.version = existing.version + 1;

                AddAuditEntryUnsafe(username, "UPDATE_STATUS",
                    string.Format("{0} ({1})", existing.call_up_number, existing.appointee_name),
                    string.Format("{0} updated status: Integration='{1}', Salary='{2}'.",
                        username, existing.payroll.status_of_integration, existing.payroll.status_of_salary),
                    null,
                    _serializer.Serialize(existing.payroll));

                SaveUnsafe();
                return CloneRecord(existing);
            }
        }

        public List<AppointmentRecord> GetPayrollRecords(string year, string month, string duration)
        {
            lock (_dbLock)
            {
                // Determine target query period parameters
                int qYear = DateTime.Now.Year;
                if (!string.IsNullOrEmpty(year) && !year.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    int.TryParse(year, out qYear);
                }
                if (qYear <= 1900) qYear = DateTime.Now.Year;

                int qMonth = DateTime.Now.Month;
                if (!string.IsNullOrEmpty(month) && !month.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    qMonth = GetMonthNumber(month);
                }
                string qMonthName = GetMonthName(qMonth);

                int qHalf = (duration != null && duration.StartsWith("2")) ? 2 : 1;
                string qDuration = qHalf == 1 ? "1st Half" : "2nd Half";

                int queryScore = GetPeriodScore(qYear, qMonth, qHalf);
                string periodKey = string.Format("{0}-{1}-{2}", qYear, qMonthName, qDuration);
                string periodLabel = ResolvePeriodLabel(qYear, qMonth, qHalf);

                var result = new List<AppointmentRecord>();

                foreach (var r in _data.appointments)
                {
                    // Automatic Inclusion: must have an effectivity_date
                    if (string.IsNullOrEmpty(r.effectivity_date)) continue;

                    // Classification Rule: Appointees with Status of Integration = "Integrated in RPSU" belong strictly to RPSU Integration tab
                    if (r.payroll != null && (r.payroll.is_rpsu_integrated || string.Equals(r.payroll.status_of_integration, "Integrated in RPSU", StringComparison.OrdinalIgnoreCase)))
                    {
                        continue;
                    }

                    // Classification Rule: Appointees committed to Independent Units (IUs) belong strictly to For IUs Payroll tab
                    if (r.payroll != null && (r.payroll.is_ius_committed || string.Equals(r.payroll.payroll_pathway, "IUs", StringComparison.OrdinalIgnoreCase) || string.Equals(r.payroll.commitment_status, "Committed to IUs", StringComparison.OrdinalIgnoreCase)))
                    {
                        continue;
                    }

                    if (r.payroll == null)
                    {
                        r.payroll = new PayrollInfo();
                    }

                    // Auto-resolve initial payroll period from effectivity_date
                    if (string.IsNullOrEmpty(r.payroll.payroll_year) || string.IsNullOrEmpty(r.payroll.payroll_month))
                    {
                        ResolvePayrollPeriod(r.effectivity_date, r.payroll);
                    }

                    // Determine initial eligibility period
                    int initYear, initMonth, initHalf;
                    string initLabel;
                    ResolveInitialPeriod(r.effectivity_date, out initYear, out initMonth, out initHalf, out initLabel);
                    int initScore = GetPeriodScore(initYear, initMonth, initHalf);

                    // Rule 1: Not yet effective in this period
                    if (queryScore < initScore) continue;

                    // Rule 2: Continuing Appearance until Integrated to RPSU
                    if (r.payroll.is_rpsu_integrated)
                    {
                        int rpsuYear;
                        if (!int.TryParse(r.payroll.rpsu_year, out rpsuYear) || rpsuYear <= 1900)
                        {
                            rpsuYear = initYear;
                        }
                        int rpsuMonth = GetMonthNumber(r.payroll.rpsu_month);
                        int rpsuHalf = (r.payroll.rpsu_duration == "2nd Half") ? 2 : 1;
                        int rpsuScore = Math.Max(initScore, GetPeriodScore(rpsuYear, rpsuMonth, rpsuHalf));

                        // Stop carrying forward into future pending payroll periods after RPSU integration
                        if (queryScore > rpsuScore) continue;
                    }

                    // Appointee is included in this period!
                    if (r.payroll.period_records == null)
                    {
                        r.payroll.period_records = new Dictionary<string, PayrollPeriodRecord>();
                    }

                    PayrollPeriodRecord pr;
                    if (!r.payroll.period_records.TryGetValue(periodKey, out pr))
                    {
                        pr = new PayrollPeriodRecord
                        {
                            period_key = periodKey,
                            year = qYear.ToString(),
                            month = qMonthName,
                            duration = qDuration,
                            period_label = periodLabel,
                            salary_released = false,
                            checklist = ClonePayrollChecklist(r.payroll.checklist),
                            remarks = r.payroll.remarks ?? "",
                            updated_at = DateTime.UtcNow.ToString("o"),
                            updated_by = "system"
                        };
                        r.payroll.period_records[periodKey] = pr;
                    }

                    var clone = CloneRecord(r);
                    clone.payroll.current_period = ClonePayrollPeriodRecord(pr);
                    result.Add(clone);
                }

                return result.OrderBy(r => r.appointee_name).ToList();
            }
        }

        public List<AppointmentRecord> GetRpsuRecords(string year, string month, string search, string salaryStatus)
        {
            lock (_dbLock)
            {
                var query = _data.appointments.Where(r =>
                    r.payroll != null &&
                    (r.payroll.is_rpsu_integrated || string.Equals(r.payroll.status_of_integration, "Integrated in RPSU", StringComparison.OrdinalIgnoreCase))
                );

                if (!string.IsNullOrEmpty(year) && !year.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(r => r.payroll != null && string.Equals(r.payroll.rpsu_year, year, StringComparison.OrdinalIgnoreCase));
                }

                if (!string.IsNullOrEmpty(month) && !month.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    int mNum = GetMonthNumber(month);
                    string mName = GetMonthName(mNum);
                    query = query.Where(r => r.payroll != null && (
                        string.Equals(r.payroll.rpsu_month, mName, StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(r.payroll.rpsu_month, month, StringComparison.OrdinalIgnoreCase)
                    ));
                }

                if (!string.IsNullOrEmpty(salaryStatus) && !salaryStatus.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(r => r.payroll != null &&
                        string.Equals(r.payroll.status_of_salary, salaryStatus, StringComparison.OrdinalIgnoreCase)
                    );
                }

                if (!string.IsNullOrEmpty(search))
                {
                    string s = search.Trim().ToLowerInvariant();
                    query = query.Where(r =>
                        (r.appointee_name != null && r.appointee_name.ToLowerInvariant().Contains(s)) ||
                        (r.call_up_number != null && r.call_up_number.ToLowerInvariant().Contains(s)) ||
                        (r.position != null && r.position.ToLowerInvariant().Contains(s)) ||
                        (r.school_office != null && r.school_office.ToLowerInvariant().Contains(s)) ||
                        (r.payroll != null && r.payroll.remarks != null && r.payroll.remarks.ToLowerInvariant().Contains(s))
                    );
                }

                return query.OrderBy(r => r.appointee_name).Select(r => CloneRecord(r)).ToList();
            }
        }

        public List<AppointmentRecord> GetIUsRecords(string year, string month, string school, string search, string salaryStatus)
        {
            lock (_dbLock)
            {
                var query = _data.appointments.Where(r =>
                    r.payroll != null &&
                    (r.payroll.is_ius_committed ||
                     string.Equals(r.payroll.payroll_pathway, "IUs", StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(r.payroll.commitment_status, "Committed to IUs", StringComparison.OrdinalIgnoreCase))
                );

                if (!string.IsNullOrEmpty(year) && !year.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(r =>
                        (r.payroll != null && string.Equals(r.payroll.payroll_year, year, StringComparison.OrdinalIgnoreCase)) ||
                        (!string.IsNullOrEmpty(r.effectivity_date) && r.effectivity_date.StartsWith(year))
                    );
                }

                if (!string.IsNullOrEmpty(month) && !month.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    int mNum = GetMonthNumber(month);
                    string mName = GetMonthName(mNum);
                    string m2Digit = mNum.ToString("D2");
                    query = query.Where(r =>
                        (r.payroll != null && (
                            string.Equals(r.payroll.payroll_month, mName, StringComparison.OrdinalIgnoreCase) ||
                            string.Equals(r.payroll.payroll_month, month, StringComparison.OrdinalIgnoreCase))) ||
                        (!string.IsNullOrEmpty(r.effectivity_date) && r.effectivity_date.Length >= 7 && r.effectivity_date.Substring(5, 2) == m2Digit)
                    );
                }

                if (!string.IsNullOrEmpty(school) && !school.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    string sch = school.Trim();
                    query = query.Where(r => !string.IsNullOrEmpty(r.school_office) &&
                        (string.Equals(r.school_office.Trim(), sch, StringComparison.OrdinalIgnoreCase) ||
                         r.school_office.IndexOf(sch, StringComparison.OrdinalIgnoreCase) >= 0));
                }

                if (!string.IsNullOrEmpty(salaryStatus) && !salaryStatus.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(r => r.payroll != null &&
                        string.Equals(r.payroll.status_of_salary ?? "Not yet submitted", salaryStatus, StringComparison.OrdinalIgnoreCase));
                }

                if (!string.IsNullOrEmpty(search))
                {
                    string s = search.Trim().ToLowerInvariant();
                    query = query.Where(r =>
                        (r.appointee_name != null && r.appointee_name.ToLowerInvariant().Contains(s)) ||
                        (r.call_up_number != null && r.call_up_number.ToLowerInvariant().Contains(s)) ||
                        (r.position != null && r.position.ToLowerInvariant().Contains(s)) ||
                        (r.school_office != null && r.school_office.ToLowerInvariant().Contains(s)) ||
                        (r.unique_item_number != null && r.unique_item_number.ToLowerInvariant().Contains(s)) ||
                        (r.payroll != null && r.payroll.remarks != null && r.payroll.remarks.ToLowerInvariant().Contains(s))
                    );
                }

                return query.OrderBy(r => r.appointee_name).Select(r => CloneRecord(r)).ToList();
            }
        }

        #endregion

        #endregion

        #region Users

        public List<UserAccount> GetUsers()
        {
            lock (_dbLock)
            {
                return _data.users.Select(u => new UserAccount
                {
                    id = u.id,
                    username = u.username,
                    full_name = u.full_name,
                    role = u.role,
                    is_active = u.is_active,
                    created_at = u.created_at
                }).ToList();
            }
        }

        public UserAccount AuthenticateUser(string username, string password)
        {
            lock (_dbLock)
            {
                if (string.IsNullOrEmpty(username)) return null;
                var user = _data.users.FirstOrDefault(u => u.username.Equals(username.Trim(), StringComparison.OrdinalIgnoreCase));
                if (user == null || !user.is_active) return null;

                if (AuthService.VerifyPassword(password, user.password_hash))
                {
                    AddAuditEntryUnsafe(user.username, "LOGIN", "AUTH",
                        string.Format("User {0} ({1}) logged into the system.", user.username, user.full_name),
                        null, null);
                    SaveUnsafe();
                    return user;
                }
                return null;
            }
        }

        public UserAccount CreateUser(UserAccount newUser, string rawPassword, string adminUsername, out string error)
        {
            error = null;
            lock (_dbLock)
            {
                string uname = (newUser.username ?? "").Trim();
                if (string.IsNullOrEmpty(uname))
                {
                    error = "Username is required.";
                    return null;
                }
                if (_data.users.Any(u => u.username.Equals(uname, StringComparison.OrdinalIgnoreCase)))
                {
                    error = "Username already exists.";
                    return null;
                }

                newUser.id = "usr_" + Guid.NewGuid().ToString("N").Substring(0, 8);
                newUser.username = uname;
                newUser.password_hash = AuthService.HashPassword(rawPassword ?? "Password@123");
                newUser.created_at = DateTime.UtcNow.ToString("o");
                newUser.is_active = true;

                _data.users.Add(newUser);

                AddAuditEntryUnsafe(adminUsername, "USER_CREATE",
                    newUser.username,
                    string.Format("{0} created user account {1} with role {2}", adminUsername, newUser.username, newUser.role),
                    null, null);

                SaveUnsafe();
                return newUser;
            }
        }

        public UserAccount UpdateUser(string userId, string fullName, string role, bool isActive, string newPassword, string adminUsername, out string error)
        {
            error = null;
            lock (_dbLock)
            {
                var user = _data.users.FirstOrDefault(u => u.id == userId);
                if (user == null)
                {
                    error = "User not found.";
                    return null;
                }

                if (user.role == "Administrator" && (!isActive || role != "Administrator"))
                {
                    int activeAdmins = _data.users.Count(u => u.role == "Administrator" && u.is_active && u.id != userId);
                    if (activeAdmins < 1)
                    {
                        error = "Cannot deactivate or change role of the sole remaining active Administrator.";
                        return null;
                    }
                }

                user.full_name = fullName ?? user.full_name;
                user.role = role ?? user.role;
                user.is_active = isActive;
                if (!string.IsNullOrEmpty(newPassword))
                {
                    user.password_hash = AuthService.HashPassword(newPassword);
                }

                AddAuditEntryUnsafe(adminUsername, "USER_UPDATE",
                    user.username,
                    string.Format("{0} updated user account {1}", adminUsername, user.username),
                    null, null);

                SaveUnsafe();
                return user;
            }
        }

        #endregion

        #region Audit Logs

        public List<AuditEntry> GetAuditLogs(int limit = 200)
        {
            lock (_dbLock)
            {
                return _data.audit_logs
                    .OrderByDescending(a => a.timestamp)
                    .Take(limit)
                    .ToList();
            }
        }

        private void AddAuditEntryUnsafe(string username, string action, string recordAffected, string details, string prevVal, string newVal)
        {
            _data.audit_logs.Add(new AuditEntry
            {
                id = Guid.NewGuid().ToString("N"),
                timestamp = DateTime.UtcNow.ToString("o"),
                username = username ?? "System",
                action = action,
                record_affected = recordAffected,
                details = details,
                previous_value = prevVal,
                new_value = newVal
            });
        }

        public void AddAuditEntry(string username, string action, string recordAffected, string details)
        {
            lock (_dbLock)
            {
                AddAuditEntryUnsafe(username, action, recordAffected, details, null, null);
                SaveUnsafe();
            }
        }

        #endregion

        #region Reference Data & Settings

        public ReferenceData GetReferenceData()
        {
            lock (_dbLock)
            {
                return new ReferenceData
                {
                    schools_offices = new List<string>(_data.reference_data.schools_offices ?? new List<string>()),
                    positions = new List<string>(_data.reference_data.positions ?? new List<string>()),
                    nature_of_appointments = new List<string>(_data.reference_data.nature_of_appointments ?? new List<string>()),
                    appointment_statuses = new List<string>(_data.reference_data.appointment_statuses ?? new List<string> { "Permanent", "Substitute", "Casual", "Provisional" })
                };
            }
        }

        public void UpdateReferenceData(ReferenceData incoming, string username)
        {
            lock (_dbLock)
            {
                _data.reference_data.schools_offices = incoming.schools_offices ?? _data.reference_data.schools_offices;
                _data.reference_data.positions = incoming.positions ?? _data.reference_data.positions;
                _data.reference_data.nature_of_appointments = incoming.nature_of_appointments ?? _data.reference_data.nature_of_appointments;
                _data.reference_data.appointment_statuses = incoming.appointment_statuses ?? _data.reference_data.appointment_statuses;

                AddAuditEntryUnsafe(username, "REFERENCE_DATA_UPDATE", "REFERENCE_LISTS",
                    string.Format("{0} updated reference dropdown lists.", username),
                    null, null);

                SaveUnsafe();
            }
        }

        public SystemSettings GetSettings()
        {
            lock (_dbLock)
            {
                return _data.settings;
            }
        }

        public void UpdateSettings(SystemSettings incoming, string username)
        {
            lock (_dbLock)
            {
                incoming.last_backup_at = _data.settings.last_backup_at;
                if (string.IsNullOrEmpty(incoming.onedrive_client_secret) || incoming.onedrive_client_secret == "******")
                {
                    incoming.onedrive_client_secret = _data.settings.onedrive_client_secret;
                }
                _data.settings = incoming;

                AddAuditEntryUnsafe(username, "SETTINGS_UPDATE", "SYSTEM_SETTINGS",
                    string.Format("{0} updated system settings and document storage configuration.", username),
                    null, null);

                SaveUnsafe();
            }
        }

        #endregion

        #region Backup and Restore

        public string CreateBackup(string username, out string filePath)
        {
            lock (_dbLock)
            {
                string timestamp = DateTime.Now.ToString("yyyyMMdd_HHmmss");
                string filename = string.Format("c17_backup_{0}.json", timestamp);
                filePath = Path.Combine(_backupsDirectory, filename);

                string json = _serializer.Serialize(_data);
                File.WriteAllText(filePath, json, System.Text.Encoding.UTF8);

                _data.settings.last_backup_at = DateTime.UtcNow.ToString("o");
                AddAuditEntryUnsafe(username, "BACKUP_CREATE", filename,
                    string.Format("{0} created database backup {1} ({2} appointments)", username, filename, _data.appointments.Count),
                    null, null);

                SaveUnsafe();
                return filename;
            }
        }

        public List<Dictionary<string, object>> ListBackups()
        {
            var list = new List<Dictionary<string, object>>();
            if (!Directory.Exists(_backupsDirectory)) return list;

            var files = Directory.GetFiles(_backupsDirectory, "c17_backup_*.json")
                .OrderByDescending(f => File.GetCreationTime(f));

            foreach (var file in files)
            {
                var fi = new FileInfo(file);
                list.Add(new Dictionary<string, object>
                {
                    { "filename", fi.Name },
                    { "size_bytes", fi.Length },
                    { "created_at", fi.CreationTime.ToString("yyyy-MM-dd HH:mm:ss") }
                });
            }
            return list;
        }

        public bool RestoreBackup(string backupFilename, string username, out string error)
        {
            error = null;
            lock (_dbLock)
            {
                string path = Path.Combine(_backupsDirectory, Path.GetFileName(backupFilename));
                if (!File.Exists(path))
                {
                    error = "Backup file not found.";
                    return false;
                }

                try
                {
                    string json = File.ReadAllText(path);
                    var restored = _serializer.Deserialize<DatabaseSchema>(json);
                    if (restored == null || restored.appointments == null || restored.users == null)
                    {
                        error = "Invalid backup file format.";
                        return false;
                    }

                    string autoBackupName = string.Format("c17_auto_pre_restore_{0}.json", DateTime.Now.ToString("yyyyMMdd_HHmmss"));
                    File.WriteAllText(Path.Combine(_backupsDirectory, autoBackupName), _serializer.Serialize(_data), System.Text.Encoding.UTF8);

                    _data = restored;
                    EnsureSchemaIntegrity();
                    _data.settings.last_backup_at = DateTime.UtcNow.ToString("o");

                    AddAuditEntryUnsafe(username, "BACKUP_RESTORE", backupFilename,
                        string.Format("{0} restored database from backup {1}. Active appointments: {2}", username, backupFilename, _data.appointments.Count),
                        null, null);

                    SaveUnsafe();
                    return true;
                }
                catch (Exception ex)
                {
                    error = "Failed to restore backup: " + ex.Message;
                    return false;
                }
            }
        }

        #endregion

        private static DocumentMetadata CloneDocument(DocumentMetadata d)
        {
            if (d == null) return null;
            return new DocumentMetadata
            {
                id = d.id,
                record_id = d.record_id,
                document_name = d.document_name,
                original_file_name = d.original_file_name,
                document_category = d.document_category,
                onedrive_file_id = d.onedrive_file_id,
                onedrive_document_link = d.onedrive_document_link,
                onedrive_folder_path = d.onedrive_folder_path,
                storage_path = d.storage_path,
                file_size_bytes = d.file_size_bytes,
                file_size_formatted = d.file_size_formatted,
                content_type = d.content_type,
                uploaded_at = d.uploaded_at,
                uploaded_by = d.uploaded_by,
                remarks = d.remarks
            };
        }

        private static PayrollRequirementChecklist ClonePayrollChecklist(PayrollRequirementChecklist c)
        {
            if (c == null) return new PayrollRequirementChecklist();
            return new PayrollRequirementChecklist
            {
                daily_time_record = c.daily_time_record,
                accomplishment_report = c.accomplishment_report,
                appointment = c.appointment,
                assumption_of_duty = c.assumption_of_duty,
                panunumpa_sa_katungkulan = c.panunumpa_sa_katungkulan,
                sal_n = c.sal_n,
                pagibig_mdf = c.pagibig_mdf,
                philhealth_mdr = c.philhealth_mdr,
                lbp_deposit_slip_atm = c.lbp_deposit_slip_atm,
                clp = c.clp
            };
        }

        private static PayrollPeriodRecord ClonePayrollPeriodRecord(PayrollPeriodRecord pr)
        {
            if (pr == null) return null;
            return new PayrollPeriodRecord
            {
                period_key = pr.period_key,
                year = pr.year,
                month = pr.month,
                duration = pr.duration,
                period_label = pr.period_label,
                status_of_salary = pr.status_of_salary ?? "Not yet submitted",
                salary_released = pr.salary_released,
                salary_released_at = pr.salary_released_at,
                salary_released_by = pr.salary_released_by,
                checklist = ClonePayrollChecklist(pr.checklist),
                remarks = pr.remarks,
                updated_at = pr.updated_at,
                updated_by = pr.updated_by
            };
        }

        private static PayrollInfo ClonePayrollInfo(PayrollInfo p)
        {
            if (p == null) return new PayrollInfo();
            var info = new PayrollInfo
            {
                is_committed = p.is_committed,
                committed_at = p.committed_at,
                committed_by = p.committed_by,
                payroll_pathway = p.payroll_pathway ?? "Regular",
                commitment_status = p.commitment_status ?? "Not Yet Committed",
                is_ius_committed = p.is_ius_committed,
                ius_committed_at = p.ius_committed_at,
                ius_committed_by = p.ius_committed_by,
                payroll_year = p.payroll_year,
                payroll_month = p.payroll_month,
                payroll_duration = p.payroll_duration,
                payroll_period_label = p.payroll_period_label,
                checklist = ClonePayrollChecklist(p.checklist),
                remarks = p.remarks,
                status_of_salary = p.status_of_salary ?? "Not yet submitted",
                status_of_integration = p.status_of_integration ?? "Not yet submitted",
                updated_at = p.updated_at,
                updated_by = p.updated_by,
                is_rpsu_integrated = p.is_rpsu_integrated,
                rpsu_month = p.rpsu_month,
                rpsu_year = p.rpsu_year,
                rpsu_duration = p.rpsu_duration,
                rpsu_period_label = p.rpsu_period_label,
                rpsu_tagged_at = p.rpsu_tagged_at,
                rpsu_tagged_by = p.rpsu_tagged_by,
                current_period = ClonePayrollPeriodRecord(p.current_period)
            };

            if (p.period_records != null)
            {
                foreach (var kvp in p.period_records)
                {
                    info.period_records[kvp.Key] = ClonePayrollPeriodRecord(kvp.Value);
                }
            }

            return info;
        }

        public static int GetMonthNumber(string monthName)
        {
            if (string.IsNullOrEmpty(monthName)) return 1;
            monthName = monthName.Trim().ToLowerInvariant();
            if (monthName.StartsWith("jan")) return 1;
            if (monthName.StartsWith("feb")) return 2;
            if (monthName.StartsWith("mar")) return 3;
            if (monthName.StartsWith("apr")) return 4;
            if (monthName.StartsWith("may")) return 5;
            if (monthName.StartsWith("jun")) return 6;
            if (monthName.StartsWith("jul")) return 7;
            if (monthName.StartsWith("aug")) return 8;
            if (monthName.StartsWith("sep")) return 9;
            if (monthName.StartsWith("oct")) return 10;
            if (monthName.StartsWith("nov")) return 11;
            if (monthName.StartsWith("dec")) return 12;
            int num;
            if (int.TryParse(monthName, out num) && num >= 1 && num <= 12) return num;
            return 1;
        }

        public static string GetMonthName(int monthNum)
        {
            switch (monthNum)
            {
                case 1: return "January";
                case 2: return "February";
                case 3: return "March";
                case 4: return "April";
                case 5: return "May";
                case 6: return "June";
                case 7: return "July";
                case 8: return "August";
                case 9: return "September";
                case 10: return "October";
                case 11: return "November";
                case 12: return "December";
                default: return "January";
            }
        }

        public static int GetPeriodScore(int year, int month, int half)
        {
            return year * 24 + (month - 1) * 2 + (half <= 1 ? 0 : 1);
        }

        public static void ResolveInitialPeriod(string effectivityDate, out int year, out int month, out int half, out string periodLabel)
        {
            DateTime dt = DateTime.Now;
            if (!string.IsNullOrEmpty(effectivityDate))
            {
                if (!DateTime.TryParse(effectivityDate, out dt))
                {
                    string[] parts = effectivityDate.Split('-');
                    if (parts.Length >= 3)
                    {
                        int y, m, d;
                        int.TryParse(parts[0], out y);
                        int.TryParse(parts[1], out m);
                        int.TryParse(parts[2], out d);
                        if (y >= 1900 && m >= 1 && m <= 12 && d >= 1)
                        {
                            dt = new DateTime(y, m, Math.Min(d, DateTime.DaysInMonth(y, m)));
                        }
                    }
                }
            }

            year = dt.Year;
            month = dt.Month;
            int day = dt.Day;
            half = day <= 15 ? 1 : 2;
            string monthAbbr = dt.ToString("MMM");
            int daysInMonth = DateTime.DaysInMonth(year, month);
            periodLabel = half == 1
                ? string.Format("{0} 1-15, {1}", monthAbbr, year)
                : string.Format("{0} 16-{1}, {2}", monthAbbr, daysInMonth, year);
        }

        public static string ResolvePeriodLabel(int year, int month, int half)
        {
            int daysInMonth = DateTime.DaysInMonth(year, month);
            DateTime dt = new DateTime(year, month, 1);
            string monthAbbr = dt.ToString("MMM");
            return half == 1
                ? string.Format("{0} 1-15, {1}", monthAbbr, year)
                : string.Format("{0} 16-{1}, {2}", monthAbbr, daysInMonth, year);
        }

        public static void ResolvePayrollPeriod(string effectivityDate, PayrollInfo info)
        {
            if (info == null) return;
            int year, month, half;
            string periodLabel;
            ResolveInitialPeriod(effectivityDate, out year, out month, out half, out periodLabel);

            info.payroll_year = year.ToString();
            info.payroll_month = GetMonthName(month);
            info.payroll_duration = half == 1 ? "1st Half" : "2nd Half";
            info.payroll_period_label = periodLabel;
        }

        private static AppointmentRecord CloneRecord(AppointmentRecord r)
        {
            return new AppointmentRecord
            {
                id = r.id,
                call_up_number = r.call_up_number,
                appointee_name = r.appointee_name,
                unique_item_number = r.unique_item_number,
                school_office = r.school_office,
                nature_of_appointment = r.nature_of_appointment,
                appointment_status = r.appointment_status ?? "Permanent",
                position = r.position,
                position_category = r.position_category,
                sex_at_birth = r.sex_at_birth,
                effectivity_date = r.effectivity_date,
                remarks = r.remarks,
                created_at = r.created_at,
                created_by = r.created_by,
                updated_at = r.updated_at,
                updated_by = r.updated_by,
                version = r.version,
                documents = r.documents != null
                    ? r.documents.Select(d => CloneDocument(d)).ToList()
                    : new List<DocumentMetadata>(),
                payroll = ClonePayrollInfo(r.payroll)
            };
        }

        private static string FormatTimestampForDisplay(string iso)
        {
            if (string.IsNullOrEmpty(iso)) return "unknown time";
            DateTime dt;
            if (DateTime.TryParse(iso, out dt))
            {
                return dt.ToLocalTime().ToString("MMM d, yyyy h:mm tt");
            }
            return iso;
        }

        public static List<string> GetDefaultPositionsList()
        {
            return new List<string>
            {
                "Accountant I",
                "Accountant II",
                "Accountant III",
                "Accountant IV",
                "Administrative Aide I",
                "Administrative Aide VI",
                "Administrative Assistant I",
                "Administrative Assistant II",
                "Administrative Assistant IV",
                "Administrative Assistant V",
                "Administrative Assistant VI",
                "Administrative Officer II",
                "Administrative Officer IV",
                "Administrative Officer V",
                "Assistant School Principal I",
                "Assistant School Principal II",
                "Assistant School Principal III",
                "Assistant Schools Division Superintendent",
                "Attorney I",
                "Attorney II",
                "Attorney III",
                "Attorney IV",
                "Attorney V",
                "Chief Education Program Specialist",
                "Chief Education Supervisor",
                "Dentist I",
                "Dentist II",
                "Dentist III",
                "Education Program Specialist I",
                "Education Program Specialist II",
                "Education Program Supervisor",
                "Guidance Counselor Associate I",
                "Guidance Counselor I",
                "Guidance Counselor II",
                "Head Teacher I",
                "Head Teacher III",
                "Information Technology Officer I",
                "Legal Assistant I",
                "Legal Assistant II",
                "Legal Assistant III",
                "Librarian I",
                "Librarian II",
                "Librarian III",
                "Master Teacher I",
                "Master Teacher II",
                "Master Teacher III",
                "Master Teacher IV",
                "Master Teacher V",
                "Medical Officer I",
                "Medical Officer II",
                "Medical Officer III",
                "Medical Officer IV",
                "Medical Officer V",
                "Nurse I",
                "Nurse II",
                "Nurse III",
                "Planning Officer I",
                "Planning Officer II",
                "Planning Officer III",
                "Planning Officer IV",
                "Planning Officer V",
                "Project Development Officer I",
                "Project Development Officer II",
                "Project Development Officer III",
                "Project Development Officer IV",
                "Project Development Officer V",
                "Registrar I",
                "Registrar II",
                "School Principal I",
                "School Principal II",
                "School Principal III",
                "School Principal IV",
                "Schools Division Superintendent",
                "Senior Education Program Specialist",
                "Special Education Teacher I",
                "Special Science Teacher I",
                "Teacher I",
                "Teacher II",
                "Teacher III",
                "Teacher IV",
                "Teacher V",
                "Teacher VI",
                "Teacher VII"
            };
        }
    }
}
