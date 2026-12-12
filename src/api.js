const defaultApiBaseUrl =
  process.env.NODE_ENV === "production" ? "https://api.iocl-utility.com" : "";
const apiBaseUrl = (process.env.REACT_APP_API_URL || defaultApiBaseUrl).replace(
  /\/$/,
  "",
);

export const apiUrl = (path) => `${apiBaseUrl}${path}`;
