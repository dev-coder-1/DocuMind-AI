
import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  timeout: 120000,
});

// Attach JWT to every API request.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("documind_token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

// Automatically handle expired or invalid JWTs.
api.interceptors.response.use(
  (response) => response,

  (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || "";

    const isAuthRequest =
      requestUrl.includes("/auth/login") ||
      requestUrl.includes("/auth/register");

    if (status === 401 && !isAuthRequest) {
      const token = localStorage.getItem("documind_token");

      if (token) {
        localStorage.removeItem("documind_token");
        localStorage.removeItem("documind_user");

        window.location.assign("/login");
      }
    }

    return Promise.reject(error);
  }
);

export const getErrorMessage = (error) =>
  error?.response?.data?.message ||
  error?.message ||
  "Something went wrong";

export default api;
