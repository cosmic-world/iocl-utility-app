git init
git add .
git commit -m "my commit"
git branch -M main
git remote add origin https://github.com/cosmic-world/permit-display-web.git
git push -u origin main

npx prettier --write "src/**/*.{js,jsx,css}" <!-- for local -->
prettier --write "src/**/*.{js,jsx,css}"  <!-- for global -->

# nginx commands

taskkill /f /IM nginx.exe
nginx.exe -t
start nginx
nginx -s reload

# create a new git repository on the command line

git init
git add README.md
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/cosmic-world/iocl-utility-app.git
git push -u origin main

Deployment ID
AKfycbwIhhhfFufeF9aQzpTqiakivSyQ216TFsuprFyCUodT-D9m9jqSwj5gYRr8I7z4kX6tKQ

URL
https://script.google.com/macros/s/AKfycbwIhhhfFufeF9aQzpTqiakivSyQ216TFsuprFyCUodT-D9m9jqSwj5gYRr8I7z4kX6tKQ/exec

CREATE TABLE VendorMasterRecord (
    ID INT IDENTITY(1,1) PRIMARY KEY, -- Automatically increments unique IDs
    LOCATION_CODE NVARCHAR(50) NOT NULL,
    CREW_NAME NVARCHAR(150) NOT NULL,
    VENDOR NVARCHAR(150),
    CREW_TYPE NVARCHAR(50),
    TT_NO NVARCHAR(50) NOT NULL,
    CREATED_AT DATETIME DEFAULT GETDATE() -- Automatically tracks when row was added
);


ALTER TABLE temp_pass_records ALTER COLUMN location_code NVARCHAR(150) NOT NULL;
ALTER TABLE temp_pass_records ALTER COLUMN crew_type NVARCHAR(50) NOT NULL;

TRUNCATE TABLE temp_pass_records;
TRUNCATE TABLE VendorMasterRecord;

ALTER TABLE VendorMasterRecord 
ADD MOBILE_NO NVARCHAR(50) NOT NULL;

temp_pass_records

ALTER TABLE temp_pass_records 
ADD 
    approval_history NVARCHAR(500) NOT NULL

EXEC sp_rename 'temp_pass_records.aadhaar_no', 'govt_id', 'COLUMN';

UPDATE temp_pass_records
SET approval_history = '26-06-2026'
WHERE Id = 1; -- Replace 1 with the actual ID number of that row

ALTER TABLE temp_pass_records ALTER COLUMN request_to DATE NOT NULL;
ALTER TABLE temp_pass_records ALTER COLUMN request_from DATE NOT NULL;

ALTER TABLE VendorMasterRecord ADD CONSTRAINT Unique_Mobile_No UNIQUE (MOBILE_NO);
ALTER TABLE VendorMasterRecord ADD CONSTRAINT Unique_GovtID UNIQUE (GOVT_ID);
ALTER TABLE VendorMasterRecord ADD CONSTRAINT Unique_Driving_Licence UNIQUE (DRIVING_LICENCE);

EXEC sp_rename 'dbo.VendorMasterRecord.UQ_Mobile', 'Unique_Mobile_No', 'OBJECT'
EXEC sp_rename 'dbo.VendorMasterRecord.UQ_GovtID', 'Unique_GovtID', 'OBJECT'
EXEC sp_rename 'dbo.VendorMasterRecord.UQ_Licence', 'Unique_Driving_Licence', 'OBJECT'

DELETE FROM VendorMasterRecord WHERE ID = 1;

CREATE TABLE LabourEntryRecord (
    ID INT IDENTITY(1,1) PRIMARY KEY, -- Automatically increments unique IDs
    LOCATION_CODE NVARCHAR(50) NOT NULL,
    LABOUR_NAME NVARCHAR(150) NOT NULL,
    CONTRACTOR NVARCHAR(150),
    MOBILE_NO NVARCHAR(50) NOT NULL,
    AADHAAR_NO NVARCHAR(50) NOT NULL,
    ADDRESS NVARCHAR(500) NULL,
    GATE_PASS_NO NVARCHAR(20) NULL,
    PURPOSE NVARCHAR(100) NULL,
    TIME_IN NVARCHAR(50) NULL,
    TIME_OUT NVARCHAR(50) NULL,
    CREATED_AT DATETIME DEFAULT GETDATE() -- Automatically tracks when row was added
);

-- 1. Correctly drop the old INDEXES instead of constraints
DROP INDEX IF EXISTS Unique_Mobile_no ON LabourMasterRecord;
DROP INDEX IF EXISTS Unique_Aadhaar ON LabourMasterRecord;

-- 2. Create the fresh FILTERED Unique Indexes that ignore NULL values
CREATE UNIQUE NONCLUSTERED INDEX Unique_Mobile_no 
ON LabourMasterRecord(MOBILE_NO) 
WHERE MOBILE_NO IS NOT NULL;

CREATE UNIQUE NONCLUSTERED INDEX Unique_Aadhaar 
ON LabourMasterRecord(AADHAAR_NO) 
WHERE AADHAAR_NO IS NOT NULL;

CREATE TABLE OfficerCredentials (
    ID INT IDENTITY(1,1) PRIMARY KEY, -- Automatically increments unique IDs
    LOCATION_CODE NVARCHAR(50) NOT NULL,
    OFFICER_NAME NVARCHAR(150) NOT NULL,
    MAIL_ID NVARCHAR(150),
    MOBILE_NO NVARCHAR(50) NOT NULL,
    STATUS NVARCHAR(20) NOT NULL CONSTRAINT DF_OfficerCredentials_Status DEFAULT 'ACTIVE',
    CREATED_AT DATETIME DEFAULT GETDATE() -- Automatically tracks when row was added
);

CREATE TABLE ContractorCredentials (
    ID INT IDENTITY(1,1) PRIMARY KEY, -- Automatically increments unique IDs
    LOCATION_CODE NVARCHAR(50) NOT NULL,
    CONTRACTOR_NAME NVARCHAR(150) NOT NULL,
    MAIL_ID NVARCHAR(150),
    MOBILE_NO NVARCHAR(50) NOT NULL,
    CREATED_AT DATETIME DEFAULT GETDATE() -- Automatically tracks when row was added
);

CREATE UNIQUE NONCLUSTERED INDEX Unique_Contractor_Mobile_no 
ON ContractorCredentials(MOBILE_NO) 
WHERE MOBILE_NO IS NOT NULL;

ALTER TABLE OfficerCredentials ALTER COLUMN MAIL_ID NVARCHAR(150) NOT NULL;
ALTER TABLE ContractorCredentials ALTER COLUMN MAIL_ID NVARCHAR(150) NOT NULL;

TRUNCATE TABLE ContractorCredentials;
TRUNCATE TABLE VendorMasterRecord;

ALTER TABLE LabourEntryRecord 
ADD 
    doc1_path NVARCHAR(200) NULL,
    doc2_path NVARCHAR(200) NULL,
    doc3_path NVARCHAR(200) NULL;

UPDATE dbo.temp_pass_records
SET vendor = 'SRI RAMAKRISHNA YARN CARRIERS LTD (11020069)'
WHERE vendor = 'SRIRAMAKRISHNA YARN CARRIERS LTD (11020069)';

ALTER TABLE dbo.OfficerCredentials
ADD [ROLE] NVARCHAR(20) NOT NULL
    CONSTRAINT DF_OfficerCredentials_ROLE DEFAULT 'USER';

UPDATE dbo.temp_pass_records
SET vendor = LTRIM(RTRIM(vendor))
WHERE vendor IS NOT NULL;

outlook credentials
Password:
zxsgjzdqgknvrjgz
Password name:
ioclUtilityApp

SELECT
    'INDEX' AS ObjectType,
    i.name AS ObjectName,
    CASE
        WHEN i.is_primary_key = 1 THEN 'PRIMARY KEY INDEX'
        WHEN i.is_unique = 1 THEN 'UNIQUE INDEX'
        ELSE 'INDEX'
    END AS ObjectTypeDetail,
    c.name AS ColumnName
FROM sys.indexes i
INNER JOIN sys.index_columns ic
    ON i.object_id = ic.object_id
    AND i.index_id = ic.index_id
INNER JOIN sys.columns c
    ON ic.object_id = c.object_id
    AND ic.column_id = c.column_id
WHERE i.object_id = OBJECT_ID('dbo.OfficerCredentials')
  AND i.type > 0

ORDER BY ObjectType, ObjectName;

SELECT * FROM [dbo].[LabourEntryRecord] WHERE CAST(CREATED_AT AS DATE) = '2026-09-22'

-- Rename existing licence document column
IF COL_LENGTH('dbo.temp_pass_records', 'driving_licence_path') IS NOT NULL
   AND COL_LENGTH('dbo.temp_pass_records', 'driving_licence_front_path') IS NULL
BEGIN
    EXEC sp_rename
        'dbo.temp_pass_records.driving_licence_path',
        'driving_licence_front_path',
        'COLUMN';
END;

-- Add new document columns
IF COL_LENGTH('dbo.Material_Inward', 'driving_licence_back_path') IS NULL
BEGIN
    ALTER TABLE dbo.Material_Inward
    ADD Driver_License NVARCHAR(50) NULL,
    ADD Type NVARCHAR(12) NOT NULL,
END;

IF COL_LENGTH('dbo.temp_pass_records', 'additional_doc_path') IS NULL
BEGIN
    ALTER TABLE dbo.temp_pass_records
    ADD additional_doc_path NVARCHAR(MAX) NULL;
END;

INSERT INTO IOCLUtilityCredentials
(
    STATE_OFFICE,
    LOCATION_NAME,
    PASSCODE,
    LOCATION_CODE,
    ADMIN_MAIL_ID
)
VALUES
(
    'TNSO',
    'COIMBATORE Terminal',
    '4149',
    '4149',
    'roym1@indianoil.in'
);

## Permit Records (Azure SQL)

Run `permit_records.sql` once against the application Azure SQL database before deploying the permit API. It creates `dbo.PermitRecords` and enforces a unique index on `PERMIT_NO` so repeated Gmail messages or concurrent sync cycles cannot create duplicate permit rows.

"start": "concurrently \"npm run server\" \"cross-env SKIP_PREFLIGHT_CHECK=true PORT=3001 react-app-rewired start\"",
"proxy": "http://localhost:5000",
export const apiUrl = (path) => `${apiBaseUrl}${path}`;

CREATE TABLE Material_Outward (
    ID INT IDENTITY(1,1) PRIMARY KEY, -- Automatically increments unique IDs
    Date_Entry Date NOT NULL,
    Location_Code NVARCHAR(50) NOT NULL,
    Vehicle_No NVARCHAR(50) NULL,
    [From] NVARCHAR(50) NOT NULL,
    [To] NVARCHAR(50) NOT NULL,
    Contractor_Name NVARCHAR(50) NOT NULL,
    Contractor_Aadhaar NVARCHAR(12) NULL,
    Contractor_Mobile NVARCHAR(10) NOT NULL,
    Materials NVARCHAR(200) NOT NULL,
    Content NVARCHAR(200) NOT NULL,
    Purpose NVARCHAR(200) NOT NULL,
    Quantity NVARCHAR(50) NOT NULL,
    Person_responsible NVARCHAR(50) NOT NULL,
    Challan_No NVARCHAR(50) NULL,
    Officer_Name NVARCHAR(50) NOT NULL,
    Security_Name NVARCHAR(50) NOT NULL,
    Time_OUT NVARCHAR(50) NOT NULL,
    Gate_Pass_No NVARCHAR(50) NOT NULL,
    Remarks NVARCHAR(50) NOT NULL,
    Person_OR_Vehicle NVARCHAR(50) NOT NULL,
    Driver_Name NVARCHAR(50) NULL,
    Helper_Name NVARCHAR(50) NULL,
    Driver_Aadhaar NVARCHAR(12) NULL,
    Driver_Mobile NVARCHAR(10) NULL,
    Driver_License NVARCHAR(50) NULL,
    Type NVARCHAR(12) NOT NULL,
    Return_Status NVARCHAR(10) NULL,
    CREATED_AT DATETIME DEFAULT GETDATE()
);

## Location trials and application subscriptions

Before deploying the matching server and UI changes, run
[`trial_entitlements_migration.sql`](./trial_entitlements_migration.sql) against
the application Azure SQL database. New registrations start with
`TRIAL_ELIGIBLE = 0`; when activated, they receive a 30-day trial starting at
the activation time. Set `TRIAL_ELIGIBLE = 1` explicitly for a legacy location
that should bypass trial and payment requirements. Root admins can change this
flag from the location editor.

The migration adds a per-application `*_PAID_ON`, `*_STARTED_AT`, and
`*_VALID_TILL` field. With payment links deferred, an administrator records a
manual payment by updating that application's `*_PAID_ON` value. The database
trigger immediately sets its `*_STARTED_AT` to that payment timestamp and
`*_VALID_TILL` to one year later. Clearing `*_PAID_ON` clears both related
dates. Trial and payment dates are nullable and remain `NULL` until set.
The login response keeps each application's payment dates separate from its
effective `accessValidTill`, which can be the shared trial end date. When both
trial and paid access are active, the later expiry determines access.
Signing in does not update these fields; login
only reads them to decide which apps are available. The seeded annual pricing
is ₹15,000 per application and ₹50,000 for the four-application bundle. Payment
confirmation and purchase history are not automated yet.

To test, register a test location, activate it by changing `ACTIVE` from `N` to
`Y`, and sign in; all four app cards should show the trial end date. Set
`TRIAL_ELIGIBLE = 1` in the root admin page to grant legacy access without a
trial end date. To test trial expiry, set the test row's `TRIAL_STARTED_AT` to a
past UTC timestamp; the trigger sets the end date to 30 days later. To test a
single paid application, update its payment date in SQL, then sign in again:

```sql
UPDATE dbo.IOCLUtilityCredentials
SET PERMIT_DASHBOARD_PAID_ON = SYSUTCDATETIME()
WHERE LOCATION_CODE = N'<TEST_LOCATION_CODE>';
```

The trigger fills `PERMIT_DASHBOARD_STARTED_AT` and
`PERMIT_DASHBOARD_VALID_TILL` as part of that `UPDATE`. Run the entitlement
logic tests with `npm run test:entitlements`.

The current entitlement check is returned at login and enforced in the
application UI. Existing data APIs do not yet authenticate a session or
enforce application entitlements on every request, so add server-side API
authorization before treating this as tamper-proof subscription enforcement.

The root-admin location grid shows each application's subscription or trial
status. `isAllPaid` is calculated from active paid validity for all four
applications; trial and legacy access do not count as payments. Statuses are
calculated when the location list is loaded; refresh it to update them.

## Material outward by an inward vehicle

On IOCL and contractor returnable or non-returnable outward pages, select a
pending vehicle inward when the material is leaving in that vehicle. The
vehicle and driver details are populated without replacing the material
details. The selection is optional for other material outwards; empty vehicle
outward still requires a selection. The inward is linked when the outward is
approved, or immediately when an already-approved request is completed.

## Location language

Run [`location_language_migration.sql`](./location_language_migration.sql)
before deploying the matching server changes, including when upgrading from the
earlier Hindi-only version. Existing and new locations default to English.
In `/admin`, choose Bengali, English, Gujarati, Hindi, Kannada, Malayalam,
Marathi, Tamil or Telugu. The setting is loaded at sign-in. On the application
dashboard, any user can choose English-only or English plus any supported
language for the current browser session. This does not change the location's
default; changes to that default take effect at the next sign-in.

The shared `useBilingual` hook and the dictionary in
[`bilingual.js`](./src/i18n/bilingual.js) can be used on other pages. Pass
stable English display text to the hook; keep route names, database values,
field identifiers and validation logic unchanged. Material Management form
labels, navigation and common required-field messages have initial translations.
The other three applications have translated navigation and initial bilingual
form labels and table headings. Some titles, controls and other text remain in
English. Permit request types display bilingually while their stored values stay
in English.
Untranslated text and existing PDFs remain in English.
Review terminology with speakers of each language before broader rollout.

## Root administration

Run [`root_admin_migration.sql`](./root_admin_migration.sql) against the Azure
SQL database before deploying the `/admin` page. Set both
`ROOT_ADMIN_BOOTSTRAP_KEY` and `ROOT_ADMIN_SESSION_SECRET` in the server
environment to separate random values of at least 32 characters. 

node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

Open `/admin` to create the first root account with the bootstrap key and a password
of at least 14 characters. Remove `ROOT_ADMIN_BOOTSTRAP_KEY` from the server
environment after setup. Root passwords are stored as scrypt hashes; root API
sessions expire after one hour.

The root page can edit location activation and trial dates, per-app paid/start/
validity dates, add/edit/delete location-master rows, and edit/delete officers.
Deleting a master location referenced by a registered utility location is
blocked; deleting the last active super admin for a location is also blocked.
Payment-gateway processing remains manual and is not included.

Run the authentication helper tests with `npm run test:root-admin`.