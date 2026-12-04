"use client";

import React, { useState, useEffect } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { StaticPage } from "@/types";
import { Save, CheckCircle, Loader2, Plus, Trash2, FileText } from "lucide-react";

export default function AdminPagesManager() {
  const [pages, setPages] = useState<StaticPage[]>([]);
  const [activeSlug, setActiveSlug] = useState("faq");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    fetch("/api/pages")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.pages)) {
          setPages(d.pages);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const current = pages.find((p) => p.slug === activeSlug);

  const updateCurrent = (patch: Partial<StaticPage>) => {
    setPages((prev) =>
      prev.map((p) => (p.slug === activeSlug ? { ...p, ...patch } : p))
    );
  };

  const handleSave = async () => {
    if (!current) return;
    setSaving(true);
    try {
      const res = await fetch("/api/pages", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(current),
      });
      const data = await res.json();
      if (data.success) {
        setToast(`"${current.title}" saved!`);
        setTimeout(() => setToast(""), 3000);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell title="Pages & Policies">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#1E1916] text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-sm border border-[#C59B27]/40">
          <CheckCircle className="w-4 h-4 text-[#C59B27]" />
          <span>{toast}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold text-[#1E1916]">Pages &amp; Policies CMS</h1>
          <p className="text-sm text-[#66584E]">
            Edit FAQ, Terms &amp; Conditions, Privacy Policy, and Shipping &amp; Returns without code.
          </p>
        </div>
        {current && (
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#B81D24] hover:bg-[#96141A] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Save Page</span>
          </button>
        )}
      </div>

      {/* Page Selector Tabs */}
      <div className="flex flex-wrap gap-2 mb-6">
        {pages.map((p) => (
          <button
            key={p.slug}
            onClick={() => setActiveSlug(p.slug)}
            className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors flex items-center gap-1.5 ${
              activeSlug === p.slug
                ? "bg-[#1E1916] text-white border-[#1E1916]"
                : "bg-white text-[#66584E] border-[#E8E1D3] hover:border-[#C59B27]"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{p.title}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#E8E1D3] p-12 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#B81D24] mx-auto" />
        </div>
      ) : current ? (
        <div className="bg-white rounded-2xl border border-[#E8E1D3] p-6 space-y-5 shadow-sm">
          <div>
            <label className="block text-xs font-bold text-[#1E1916] mb-1">Page Title</label>
            <input
              type="text"
              value={current.title}
              onChange={(e) => updateCurrent({ title: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#1E1916] mb-1">
              {current.slug === "faq" ? "Introductory Subtitle" : "Policy Content"}
            </label>
            <textarea
              rows={current.slug === "faq" ? 2 : 12}
              value={current.content}
              onChange={(e) => updateCurrent({ content: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
            />
          </div>

          {current.slug === "faq" && (
            <div className="space-y-3 pt-2 border-t border-[#F4F0E7]">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E1916]">
                  FAQ Questions &amp; Answers
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    updateCurrent({
                      faqs: [...(current.faqs || []), { question: "", answer: "" }],
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E1916] text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Question
                </button>
              </div>

              {(current.faqs || []).map((faq, idx) => (
                <div key={idx} className="p-4 rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={faq.question}
                      onChange={(e) => {
                        const copy = [...(current.faqs || [])];
                        copy[idx] = { ...copy[idx], question: e.target.value };
                        updateCurrent({ faqs: copy });
                      }}
                      placeholder="Question..."
                      className="flex-1 px-3 py-2 text-sm font-semibold rounded-lg border border-[#E8E1D3] bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const copy = (current.faqs || []).filter((_, i) => i !== idx);
                        updateCurrent({ faqs: copy });
                      }}
                      className="p-2 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={faq.answer}
                    onChange={(e) => {
                      const copy = [...(current.faqs || [])];
                      copy[idx] = { ...copy[idx], answer: e.target.value };
                      updateCurrent({ faqs: copy });
                    }}
                    placeholder="Answer..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E1D3] bg-white"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </AdminShell>
  );
}

