IF COL_LENGTH('dbo.IOCLUtilityCredentials', 'LOCAL_LANGUAGE_CODE') IS NULL
  ALTER TABLE dbo.IOCLUtilityCredentials
    ADD LOCAL_LANGUAGE_CODE NVARCHAR(10) NOT NULL
      CONSTRAINT DF_IOCLUtilityCredentials_LOCAL_LANGUAGE_CODE DEFAULT (N'en');
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF EXISTS (
  SELECT 1 FROM sys.check_constraints
  WHERE parent_object_id = OBJECT_ID('dbo.IOCLUtilityCredentials')
    AND name = 'CK_IOCLUtilityCredentials_LOCAL_LANGUAGE_CODE'
)
  ALTER TABLE dbo.IOCLUtilityCredentials
    DROP CONSTRAINT CK_IOCLUtilityCredentials_LOCAL_LANGUAGE_CODE;

ALTER TABLE dbo.IOCLUtilityCredentials WITH CHECK
  ADD CONSTRAINT CK_IOCLUtilityCredentials_LOCAL_LANGUAGE_CODE
  CHECK (LOCAL_LANGUAGE_CODE IN (N'bn', N'en', N'gu', N'hi', N'kn', N'ml', N'mr', N'ta', N'te'));
COMMIT TRANSACTION;
GO
