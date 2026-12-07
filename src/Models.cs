using System;
using System.Collections.Generic;

namespace C17App
{
    public class DocumentMetadata
    {
        public string id { get; set; }
        public string record_id { get; set; }
        public string document_name { get; set; }
        public string original_file_name { get; set; }
        public string document_category { get; set; }
        public string onedrive_file_id { get; set; }
        public string onedrive_document_link { get; set; }
        public string onedrive_folder_path { get; set; }
        public string storage_path { get; set; }
        public long file_size_bytes { get; set; }
        public string file_size_formatted { get; set; }
        public string content_type { get; set; }
        public string uploaded_at { get; set; }
        public string uploaded_by { get; set; }
        public string remarks { get; set; }

        public DocumentMetadata()
        {
            content_type = "application/pdf";
            document_category = "Appointment Letter";
        }
    }

    public class PayrollRequirementChecklist
    {
        public bool daily_time_record { get; set; }           // Daily Time Record
        public bool accomplishment_report { get; set; }       // Accomplishment Report
        public bool appointment { get; set; }                 // Appointment
        public bool assumption_of_duty { get; set; }          // Assumption of Duty
        public bool panunumpa_sa_katungkulan { get; set; }    // Panunumpa sa Katungkulan
        public bool sal_n { get; set; }                       // SAL-N
        public bool pagibig_mdf { get; set; }                 // Pag-Ibig MDF
        public bool philhealth_mdr { get; set; }              // PhilHealth MDR
        public bool lbp_deposit_slip_atm { get; set; }        // LBP Deposit Slip / ATM Photocopy
        public bool clp { get; set; }                         // CLP

        public bool IsAllComplete()
        {
            return daily_time_record &&
                   accomplishment_report &&
                   appointment &&
                   assumption_of_duty &&
                   panunumpa_sa_katungkulan &&
                   sal_n &&
                   pagibig_mdf &&
                   philhealth_mdr &&
                   lbp_deposit_slip_atm &&
                   clp;
        }

        public int CompletedCount()
        {
            int c = 0;
            if (daily_time_record) c++;
            if (accomplishment_report) c++;
            if (appointment) c++;
            if (assumption_of_duty) c++;
            if (panunumpa_sa_katungkulan) c++;
            if (sal_n) c++;
            if (pagibig_mdf) c++;
            if (philhealth_mdr) c++;
            if (lbp_deposit_slip_atm) c++;
            if (clp) c++;
            return c;
        }
    }

    public class PayrollPeriodRecord
    {
        public string period_key { get; set; }           // e.g. "2026-November-1st Half"
        public string year { get; set; }                 // "2026"
        public string month { get; set; }                // "November"
        public string duration { get; set; }             // "1st Half" or "2nd Half"
        public string period_label { get; set; }         // "Nov 1-15, 2026"
        public string status_of_salary { get; set; }     // "Not yet submitted", "Payroll Submitted to SDO", "Payroll for Signature", "Salary Released"
        public bool salary_released { get; set; }        // true if salary released for this period
        public string salary_released_at { get; set; }   // ISO timestamp
        public string salary_released_by { get; set; }   // username
        public PayrollRequirementChecklist checklist { get; set; }
        public string remarks { get; set; }              // "Complete" or custom remark
        public string updated_at { get; set; }
        public string updated_by { get; set; }

        public PayrollPeriodRecord()
        {
            checklist = new PayrollRequirementChecklist();
            remarks = "";
            status_of_salary = "Not yet submitted";
            salary_released = false;
        }
    }

    public class PayrollInfo
    {
        public bool is_committed { get; set; }
        public string committed_at { get; set; }
        public string committed_by { get; set; }

        // Payroll Pathway & IUs Commitment
        public string payroll_pathway { get; set; }        // "Regular", "IUs"
        public string commitment_status { get; set; }      // "Not Yet Committed", "Committed to Payroll", "Committed to IUs"
        public bool is_ius_committed { get; set; }
        public string ius_committed_at { get; set; }
        public string ius_committed_by { get; set; }

        public string payroll_year { get; set; }      // e.g. "2026"
        public string payroll_month { get; set; }     // e.g. "November"
        public string payroll_duration { get; set; }  // "1st Half" or "2nd Half"
        public string payroll_period_label { get; set; } // e.g. "Nov 1-15, 2026"
        public PayrollRequirementChecklist checklist { get; set; }
        public string remarks { get; set; }           // "Complete" or custom remark
        public string updated_at { get; set; }
        public string updated_by { get; set; }

        // Status of Salary (Appointee / Global default)
        public string status_of_salary { get; set; }  // "Not yet submitted", "Payroll Submitted to SDO", "Payroll for Signature", "Salary Released"

        // Status of Integration & RPSU tracking
        public string status_of_integration { get; set; } // "Not yet submitted", "SDO Level", "Submitted to RPSU", "Integrated in RPSU"
        public bool is_rpsu_integrated { get; set; }  // true when status_of_integration == "Integrated in RPSU"
        public string rpsu_month { get; set; }        // e.g. "November"
        public string rpsu_year { get; set; }         // e.g. "2026"
        public string rpsu_duration { get; set; }     // "1st Half" or "2nd Half"
        public string rpsu_period_label { get; set; } // e.g. "November 2026"
        public string rpsu_tagged_at { get; set; }
        public string rpsu_tagged_by { get; set; }

        // Multi-period monitoring records & active period reference
        public Dictionary<string, PayrollPeriodRecord> period_records { get; set; }
        public PayrollPeriodRecord current_period { get; set; }

        public PayrollInfo()
        {
            checklist = new PayrollRequirementChecklist();
            remarks = "";
            status_of_salary = "Not yet submitted";
            status_of_integration = "Not yet submitted";
            payroll_pathway = "Regular";
            commitment_status = "Not Yet Committed";
            period_records = new Dictionary<string, PayrollPeriodRecord>();
        }

        public string GetCommitmentStatus()
        {
            if (is_ius_committed || string.Equals(payroll_pathway, "IUs", StringComparison.OrdinalIgnoreCase) || string.Equals(commitment_status, "Committed to IUs", StringComparison.OrdinalIgnoreCase))
            {
                return "Committed to IUs";
            }
            if (is_committed || string.Equals(commitment_status, "Committed to Payroll", StringComparison.OrdinalIgnoreCase))
            {
                return "Committed to Payroll";
            }
            return "Not Yet Committed";
        }
    }

    public class AppointmentRecord
    {
        public string id { get; set; }
        public string call_up_number { get; set; }
        public string appointee_name { get; set; }
        public string unique_item_number { get; set; }
        public string school_office { get; set; }
        public string nature_of_appointment { get; set; }
        public string appointment_status { get; set; } // Permanent, Substitute, Casual, Provisional
        public string position { get; set; }
        public string position_category { get; set; } // Teaching, Related-Teaching, Non-Teaching
        public string sex_at_birth { get; set; } // Male, Female
        public string effectivity_date { get; set; } // YYYY-MM-DD
        public string remarks { get; set; }
        public string created_at { get; set; }
        public string created_by { get; set; }
        public string updated_at { get; set; }
        public string updated_by { get; set; }
        public int version { get; set; }
        public List<DocumentMetadata> documents { get; set; }
        public PayrollInfo payroll { get; set; }

        public AppointmentRecord()
        {
            version = 1;
            appointment_status = "Permanent";
            documents = new List<DocumentMetadata>();
            payroll = new PayrollInfo();
        }
    }

    public class UserAccount
    {
        public string id { get; set; }
        public string username { get; set; }
        public string password_hash { get; set; }
        public string full_name { get; set; }
        public string role { get; set; } // "Administrator" or "Encoder"
        public bool is_active { get; set; }
        public string created_at { get; set; }

        public UserAccount()
        {
            is_active = true;
        }
    }

    public class AuditEntry
    {
        public string id { get; set; }
        public string timestamp { get; set; }
        public string username { get; set; }
        public string action { get; set; }
        public string record_affected { get; set; }
        public string details { get; set; }
        public string previous_value { get; set; }
        public string new_value { get; set; }
    }

    public class ReferenceData
    {
        public List<string> schools_offices { get; set; }
        public List<string> positions { get; set; }
        public List<string> nature_of_appointments { get; set; }
        public List<string> appointment_statuses { get; set; }

        public ReferenceData()
        {
            schools_offices = new List<string>();
            positions = new List<string>();
            nature_of_appointments = new List<string>();
            appointment_statuses = new List<string>();
        }
    }

    public class SystemSettings
    {
        public string agency_name { get; set; }
        public string division_name { get; set; }
        public string office_unit { get; set; }
        public string prepared_by { get; set; }
        public string prepared_by_title { get; set; }
        public string certified_correct { get; set; }
        public string certified_correct_title { get; set; }
        public string noted_by { get; set; }
        public string noted_by_title { get; set; }
        public string last_backup_at { get; set; }

        // OneDrive / SharePoint Document Storage Configuration
        public string onedrive_storage_mode { get; set; } // "LocalSync" or "GraphApi"
        public string onedrive_base_folder { get; set; }
        public string onedrive_local_sync_path { get; set; }
        public string onedrive_sharepoint_site_url { get; set; }
        public string onedrive_tenant_id { get; set; }
        public string onedrive_client_id { get; set; }
        public string onedrive_client_secret { get; set; }
        public string onedrive_drive_id { get; set; }
        public int max_pdf_size_mb { get; set; }

        public SystemSettings()
        {
            agency_name = "DEPARTMENT OF EDUCATION";
            division_name = "SCHOOLS DIVISION OFFICE";
            office_unit = "Personnel / HRMO Section";
            prepared_by = "Personnel Staff";
            prepared_by_title = "Administrative Assistant II";
            certified_correct = "HRMO Head";
            certified_correct_title = "Administrative Officer V (HRMO)";
            noted_by = "Schools Division Superintendent";
            noted_by_title = "Schools Division Superintendent";
            last_backup_at = "";

            onedrive_storage_mode = "LocalSync";
            onedrive_base_folder = "C17 Documents";
            onedrive_local_sync_path = @"C:\Users\AOIV_HR\OneDrive - Department of Education\C17 Documents";
            onedrive_sharepoint_site_url = "";
            onedrive_tenant_id = "";
            onedrive_client_id = "";
            onedrive_client_secret = "";
            onedrive_drive_id = "";
            max_pdf_size_mb = 25;
        }
    }

    public class DatabaseSchema
    {
        public int schema_version { get; set; }
        public List<AppointmentRecord> appointments { get; set; }
        public List<UserAccount> users { get; set; }
        public List<AuditEntry> audit_logs { get; set; }
        public ReferenceData reference_data { get; set; }
        public SystemSettings settings { get; set; }

        public DatabaseSchema()
        {
            schema_version = 2;
            appointments = new List<AppointmentRecord>();
            users = new List<UserAccount>();
            audit_logs = new List<AuditEntry>();
            reference_data = new ReferenceData();
            settings = new SystemSettings();
        }
    }

    public class DuplicateMatch
    {
        public AppointmentRecord existing_record { get; set; }
        public string matched_by { get; set; }
        public string description { get; set; }
    }

    public class DuplicateCheckResult
    {
        public bool is_duplicate { get; set; }
        public List<DuplicateMatch> matches { get; set; }

        public DuplicateCheckResult()
        {
            matches = new List<DuplicateMatch>();
        }
    }

    public class ApiResponse<T>
    {
        public bool success { get; set; }
        public string message { get; set; }
        public T data { get; set; }
        public string error { get; set; }
    }
}
