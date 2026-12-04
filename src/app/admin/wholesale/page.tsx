"use client";

import React, { useState, useEffect } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { WholesaleEnquiry } from "@/types";
import { Globe, Loader2 } from "lucide-react";

export default function AdminWholesalePage() {
  const [enquiries, setEnquiries] = useState<WholesaleEnquiry[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/wholesale");
      const data = await res.json();
      if (data.success) setEnquiries(data.enquiries || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updateStatus = async (id: string, status: WholesaleEnquiry["status"]) => {
    await fetch("/api/wholesale", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    setEnquiries((prev) => prev.map((e) => (e.id === id ? { ...e, status } : e)));
  };

  return (
    <AdminShell title="Wholesale Enquiries">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-[#1E1916]">Wholesale &amp; Export Enquiries</h1>
        <p className="text-sm text-[#66584E]">
          Review trade and export inquiries submitted via /wholesale.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8E1D3] shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#B81D24] mx-auto" />
          </div>
        ) : enquiries.length === 0 ? (
          <div className="p-12 text-center text-[#66584E]">
            <Globe className="w-10 h-10 mx-auto mb-2 text-[#C59B27]" />
            <p className="font-semibold text-[#1E1916]">No wholesale enquiries yet</p>
            <p className="text-xs mt-1">Submissions from /wholesale will appear here.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#F4F0E7] bg-[#FAF8F4] text-xs text-[#66584E] uppercase">
                  <th className="text-left px-4 py-3">Buyer / Company</th>
                  <th className="text-left px-4 py-3">Country &amp; Volume</th>
                  <th className="text-left px-4 py-3">Products / Notes</th>
                  <th className="text-left px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F0E7]">
                {enquiries.map((q) => (
                  <tr key={q.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#1E1916]">{q.name}</p>
                      <p className="text-xs text-[#66584E]">{q.company || "—"}</p>
                      <p className="text-xs text-[#B81D24]">{q.email}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#66584E]">
                      <p className="font-semibold text-[#1E1916]">{q.country || "—"}</p>
                      <p>{q.quantityRange || "—"}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#66584E] max-w-sm">
                      <p className="font-semibold text-[#1E1916]">{q.productsInterested || "—"}</p>
                      <p className="line-clamp-2 mt-0.5">{q.message}</p>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={q.status}
                        onChange={(e) =>
                          updateStatus(q.id, e.target.value as WholesaleEnquiry["status"])
                        }
                        className="px-2.5 py-1 text-xs rounded-lg border border-[#E8E1D3] bg-[#FAF8F4] font-semibold"
                      >
                        <option value="New">New</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Closed">Closed</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminShell>
  );
}

