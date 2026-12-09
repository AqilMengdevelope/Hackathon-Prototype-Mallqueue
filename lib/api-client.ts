export async function readApiResponse(response: Response) {
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error(`Booking service returned an unexpected response (HTTP ${response.status}). Please retry; staff should check the deployment.`);
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error || `Booking service request failed (HTTP ${response.status}).`);
  if (!data || typeof data !== "object") throw new Error("Booking service returned invalid data. Please retry.");
  return data;
}
export function apiErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Could not connect to the booking service. Please retry.";
}
