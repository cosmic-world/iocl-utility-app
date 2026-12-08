IF OBJECT_ID('dbo.IOC_IN', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.IOC_IN (
    SL_No INT IDENTITY(1,1) NOT NULL
      CONSTRAINT PK_IOC_IN PRIMARY KEY,
    Date_Entry DATETIME2(0) NULL,
    Vehicle_No NVARCHAR(30) NULL,
    [From] NVARCHAR(150) NULL,
    [To] NVARCHAR(150) NULL,
    Contractor_Name NVARCHAR(200) NULL,
    Contractor_Aadhaar NVARCHAR(20) NULL,
    Contractor_Mobile NVARCHAR(20) NULL,
    Materials NVARCHAR(MAX) NULL,
    Quantity NVARCHAR(50) NULL,
    Person_responsible NVARCHAR(200) NULL,
    Challan_No NVARCHAR(100) NULL,
    Officer_Name NVARCHAR(200) NULL,
    Time_IN NVARCHAR(20) NULL,
    Time_OUT NVARCHAR(20) NULL,
    Gate_Pass_No INT NULL,
    Security_Name NVARCHAR(200) NULL,
    Remarks NVARCHAR(MAX) NULL,
    Content NVARCHAR(MAX) NULL
  );
END;
GO
