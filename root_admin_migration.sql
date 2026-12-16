/*
  Apply once to the application Azure SQL database before deploying /admin.
  Bootstrap the first root account through the API using the server-side
  ROOT_ADMIN_BOOTSTRAP_KEY; never store a plaintext password in this table.
*/

IF OBJECT_ID('dbo.RootAdminUsers', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.RootAdminUsers (
    ID INT IDENTITY(1, 1) NOT NULL PRIMARY KEY,
    EMAIL NVARCHAR(254) NOT NULL,
    PASSWORD_SALT CHAR(32) NOT NULL,
    PASSWORD_HASH CHAR(128) NOT NULL,
    IS_ACTIVE BIT NOT NULL
      CONSTRAINT DF_RootAdminUsers_IS_ACTIVE DEFAULT (1),
    FAILED_LOGIN_ATTEMPTS INT NOT NULL
      CONSTRAINT DF_RootAdminUsers_FAILED_LOGIN_ATTEMPTS DEFAULT (0),
    LOCKED_UNTIL DATETIME2(0) NULL,
    CREATED_AT DATETIME2(0) NOT NULL
      CONSTRAINT DF_RootAdminUsers_CREATED_AT DEFAULT (SYSUTCDATETIME()),
    LAST_LOGIN_AT DATETIME2(0) NULL,
    CONSTRAINT UQ_RootAdminUsers_EMAIL UNIQUE (EMAIL)
  );
END;
GO
