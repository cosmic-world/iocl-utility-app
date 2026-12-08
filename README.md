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