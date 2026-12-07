# C17 – REPORT ON APPOINTMENT ISSUED
### Philippine Personnel & HRMO Appointment Registry System

**C17 – REPORT ON APPOINTMENT ISSUED** is a dedicated Windows desktop and local-network (LAN) personnel management application engineered specifically for government HRMO / Personnel offices (such as the Department of Education - Schools Division Offices and CSC-accredited agencies).

---

## 1. System Architecture & LAN Topology

```
   ┌──────────────────────────────────────────────────────────────┐
   │                  COMPUTER 1: CENTRAL SERVER                  │
   │                        (IP: 10.5.56.19)                      │
   │                                                              │
   │  ┌────────────────────────┐      ┌────────────────────────┐  │
   │  │ C17 Dedicated Desktop  │      │ Central C17 HTTP/LAN   │  │
   │  │ Application Window     │<────>│ Multi-Threaded Service │  │
   │  │ (Edge App Runtime)     │      │ (Port 7170)            │  │
   │  └────────────────────────┘      └───────────┬────────────┘  │
   │                                              │               │
   │                                  ┌───────────▼────────────┐  │
   │                                  │ Central Database File  │  │
   │                                  │ (Atomic ACID Storage   │  │
   │                                  │ + Optimistic Locking)  │  │
   │                                  └────────────────────────┘  │
   └──────────────────────────────┬───────────────────────────────┘
                                  │
           LOCAL OFFICE NETWORK (LAN / Ethernet / Wi-Fi)
           (No Public Internet Required — 100% Offline-Safe)
                                  │
          ┌───────────────────────┴───────────────────────┐
          │                                               │
┌─────────▼──────────────────┐                 ┌──────────▼──────────────────┐
│    COMPUTER 2: HRMO        │                 │ COMPUTER 3: PERSONNEL STAFF │
│   (Client Workstation)     │                 │    (Client Workstation)     │
│                            │                 │                             │
│ ┌────────────────────────┐ │                 │ ┌────────────────────────┐  │
│ │ C17.exe Desktop Client │ │                 │ │ C17.exe Desktop Client │  │
│ │ (Connecting to         │ │                 │ │ (Connecting to         │  │
│ │  10.5.56.19:7170)      │ │                 │ │  10.5.56.19:7170)      │  │
│ └────────────────────────┘ │                 │ └────────────────────────┘  │
└────────────────────────────┘                 └─────────────────────────────┘
```

- **Not a Public Website**: Operates entirely within the office local area network. No data ever leaves the local network.
- **Single Source of Truth**: Data entered on any authorized workstation is stored immediately on Computer 1's central database and visible instantly to other connected computers upon refresh.
- **Zero Browser Address Bar**: Launches as a dedicated desktop application window titled *"C17 – REPORT ON APPOINTMENT ISSUED"*.
- **Native Windows Compatibility**: Written in C# targeting Microsoft .NET Framework 4.8 (pre-installed by default on Windows 10 and Windows 11). Requires zero external runtime installations.

---

## 2. Quick Start & Execution

### Option A: Standard Single-PC or Server Launch
Double-click:
```bat
Start-C17.bat
```
*(or run `C17.exe` directly)*.

### Option B: Computer 1 (Office Host / Server)
Double-click:
```bat
Start-Host-Server.bat
```
This starts the C17 Central Database Service on port `7170` and displays your LAN IP address (e.g. `http://10.5.56.19:7170`) for other staff computers.

### Option C: Computer 2 & 3 (Staff Client Workstations)
Double-click:
```bat
Start-Client-Workstation.bat
```
When prompted, type the IP of Computer 1 (e.g., `10.5.56.19:7170`) or leave blank to connect to `localhost`.

### Optional: Create Desktop Shortcut
Right-click `Install-Desktop-Shortcut.ps1` and select **Run with PowerShell** to place a *"C17 – REPORT ON APPOINTMENT ISSUED"* shortcut directly on your Windows Desktop.

---

## 3. Pre-Configured Test User Accounts

| Username | Password | Role | Permissions |
|---|---|---|---|
| `admin` | `Admin@123` | **Administrator** | Full CRUD, Delete Records, User Management, Reference Lists, Headings, Backups & Restoration |
| `encoder` | `Encoder@123` | **Encoder / HRMO User** | Add Records, Edit Records, Search, View, Print Reports (Deletion & System Config restricted) |

---

## 4. Key Modules & Features

### 1. Main Dashboard
- Real-time counters: **Total Appointments**, **Appointments This Month**, **Appointments This Year**.
- Visual distribution breakdown by **Nature of Appointment** with percentages.
- Recent 5 encoded appointments table with quick-view modal.
- Live Central Server & LAN Connection Indicator.

### 2. C17 Records Module
- **Live Search**: Instant multi-field matching across Call-Up No., Appointee Name, Item No., School, Position, and Remarks.
- **Granular Filters**: Filter by Period (*All, This Month, This Year, Custom Date Range*), Nature of Appointment, School/Office Assignment, and Position.
- **Record Actions**:
  - `👁️ View`: Displays complete appointment metadata, including version history, Created By/At, and Updated By/At.
  - `✏️ Edit`: Modifies existing appointment with concurrency version control.
  - `📋 Duplicate`: Pre-fills a new entry copying school, position, and nature, automatically suggesting the next sequential Call-Up Number.
  - `🖨️ Print Slip`: Prints an official single-record appointment verification slip.
  - `🗑️ Delete`: Permitted exclusively for Administrators with confirmation modal.
- **Exports**: Instant export to CSV and JSON for Excel or national reporting.

### 3. Dedicated Add / Edit Form
Organized into 3 logical fieldsets:
1. **Appointment Identification**: Call-Up Number, Name of Proposed Appointee (auto proper-casing), Unique Item Number.
2. **Assignment & Position Details**: School / Office Assignment (datalist directory), Position (datalist directory), Nature of Appointment dropdown.
3. **Effectivity & Remarks**: Effectivity Date picker, Remarks textarea.
- **Buttons**: `Save Record`, `Save & New` (for rapid continuous batch encoding), `Cancel`.

### 4. Duplicate Detection System
Before saving, the system checks for potential duplicates:
- Exact Call-Up Number match.
- Name + Unique Item Number match.
- Name + Effectivity Date match.
If detected, a **"⚠️ Possible Duplicate Record Detected"** warning modal appears with existing record details, giving the authorized officer the option to **Review Existing Record** or **Proceed Anyway (Authorized Exception)**.

### 5. Optimistic Concurrency Conflict Control
In a multi-user office network, if User A and User B open the same record simultaneously:
- When User B saves their change first, the database version increments (e.g. from v1 to v2).
- When User A attempts to submit an edit based on outdated v1 data, the server rejects the overwrite with **HTTP 409 Conflict**.
- A dedicated Conflict Modal prompts User A to reload the latest record, preventing silent data loss.

### 6. Official Printable C17 Reports
- **Formal Government Styling**: DepEd / CSC document header (*Republic of the Philippines, Department of Education, Division Office, Personnel Section*).
- **Roster Print Layout**: Optimized for **A4 / Legal Landscape** paper with clean borders and page-break handling.
- **Single Appointment Slip**: Optimized for **A4 Portrait** verification documentation.
- **Official Signatories**: Configurable in Settings (*Prepared by, Certified Correct, Approved/Noted by*).

### 7. Audit Log Module
- Tracks every `CREATE`, `UPDATE`, `DELETE`, `LOGIN`, `BACKUP`, and `SETTINGS` operation.
- Includes timestamp, username, record affected, and a **"Diff"** inspector comparing previous values vs. new values.

### 8. Settings & Reference Data Maintenance
- **Local Network Config**: Change server host address, test ping latency, view connected IP endpoints.
- **Reference Lists**: Maintain custom school/office directories, positions, and nature of appointment lists.
- **System Headings & Signatories**: Customize official office names and signing officer titles.
- **Disaster Recovery**: One-click database snapshot creation and safe restoration.

---

## 5. Office Network Firewall Configuration (Host PC Only)
If client workstations cannot connect to Computer 1, run the following command **once as Administrator** on Computer 1 to allow inbound LAN traffic on port 7170:
```powershell
netsh advfirewall firewall add rule name="C17 Central Server Port 7170" dir=in action=allow protocol=TCP localport=7170
```
