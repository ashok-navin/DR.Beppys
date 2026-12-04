import { CustomerDetails } from "@/types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Validates and normalises the shopper details sent with an order. */
export function validateCustomerDetails(
  raw: any
): { ok: true; customer: CustomerDetails } | { ok: false; error: string } {
  const fullName = typeof raw?.fullName === "string" ? raw.fullName.trim() : "";
  const email = typeof raw?.email === "string" ? raw.email.trim() : "";
  const phone = typeof raw?.phone === "string" ? raw.phone.replace(/\D/g, "").slice(-10) : "";
  const address = typeof raw?.address === "string" ? raw.address.trim() : "";

  if (!fullName) return { ok: false, error: "Please enter your full name." };
  if (fullName.length > 150) return { ok: false, error: "Name is too long." };
  if (phone.length !== 10) return { ok: false, error: "Please enter a valid 10-digit mobile number." };
  if (!EMAIL_RE.test(email) || email.length > 191) return { ok: false, error: "Please enter a valid email address." };
  if (!address) return { ok: false, error: "Please enter your delivery address." };
  if (address.length > 600) return { ok: false, error: "Address is too long." };

  return { ok: true, customer: { fullName, email, phone, address } };
}
