"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Mail,
  Phone,
  Clock,
  MapPin,
  CheckCircle2,
  Loader2,
  Send,
  Globe,
} from "lucide-react";
import { fetchPublicSettings } from "@/lib/public-settings";
import { BRAND } from "@/lib/brand-tokens";

interface ContactClientProps {
  siteImages?: Record<string, string>;
}

export const ContactClient: React.FC<ContactClientProps> = () => {
  const [settings, setSettings] = useState({
    storeEmail: BRAND.supportEmail,
    storePhone: "",
    storeAddress: "",
    shopTimings: "",
  });

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    topic: "Order & Product Support",
    message: "",
  });
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchPublicSettings().then((s) => {
      if (s) {
        setSettings({
          storeEmail: s.storeEmail || BRAND.supportEmail,
          storePhone: s.storePhone || "",
          storeAddress: s.storeAddress || "",
          shopTimings: s.shopTimings || "",
        });
      }
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSuccess(true);
        setFormData({
          name: "",
          email: "",
          phone: "",
          topic: "Order & Product Support",
          message: "",
        });
      } else {
        setError(data.error || "Could not send message. Please try again.");
      }
    } catch {
      setError("Network error while sending message.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="py-12 sm:py-16 bg-[#FAF8F4]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#9E7B1B] mb-2">
            Customer Support
          </p>
          <h1 className="font-serif text-3xl sm:text-5xl font-bold text-[#1E1916] tracking-tight">
            Contact Us
          </h1>
          <p className="text-sm sm:text-base text-[#66584E] mt-2">
            Have questions about our products, an existing order, or bulk enquiries? Send us a
            note and our team will reply promptly.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Contact Details */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white rounded-3xl border border-[#E8E1D3] p-6 space-y-4 shadow-subtle">
              <h2 className="font-serif text-xl font-bold text-[#1E1916]">Direct Details</h2>

              {settings.storeEmail && (
                <div className="flex items-start gap-3">
                  <Mail className="w-5 h-5 text-[#B81D24] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold uppercase text-[#66584E]">Email</p>
                    <a
                      href={`mailto:${settings.storeEmail}`}
                      className="text-sm font-semibold text-[#1E1916] hover:text-[#B81D24]"
                    >
                      {settings.storeEmail}
                    </a>
                  </div>
                </div>
              )}

              {settings.storePhone && (
                <div className="flex items-start gap-3">
                  <Phone className="w-5 h-5 text-[#B81D24] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold uppercase text-[#66584E]">Phone</p>
                    <p className="text-sm font-semibold text-[#1E1916]">{settings.storePhone}</p>
                  </div>
                </div>
              )}

              {settings.shopTimings &&
                !settings.shopTimings.toLowerCase().includes("editable in admin") && (
                  <div className="flex items-start gap-3">
                    <Clock className="w-5 h-5 text-[#9E7B1B] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold uppercase text-[#66584E]">Support Hours</p>
                      <p className="text-sm text-[#1E1916]">{settings.shopTimings}</p>
                    </div>
                  </div>
                )}

              {settings.storeAddress &&
                !settings.storeAddress.toLowerCase().includes("editable via admin") && (
                  <div className="flex items-start gap-3">
                    <MapPin className="w-5 h-5 text-[#2E6B34] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold uppercase text-[#66584E]">Address</p>
                      <p className="text-sm text-[#1E1916]">{settings.storeAddress}</p>
                    </div>
                  </div>
                )}
            </div>

            <div className="bg-[#1E1916] text-[#FAF8F4] rounded-3xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#C59B27] text-xs font-bold uppercase tracking-wider">
                <Globe className="w-4 h-4" />
                <span>Wholesale &amp; Export</span>
              </div>
              <h3 className="font-serif text-xl font-bold">Looking for Bulk Orders?</h3>
              <p className="text-xs text-[#CFC6B8] leading-relaxed">
                Use our dedicated Wholesale &amp; Export Enquiry form for business and export
                requests.
              </p>
              <Link
                href="/wholesale"
                className="inline-block px-5 py-2.5 rounded-full bg-[#B81D24] hover:bg-[#96141A] text-white text-xs font-semibold"
              >
                Open Wholesale Enquiry →
              </Link>
            </div>
          </div>

          {/* Contact Form */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-[#E8E1D3] p-6 sm:p-9 shadow-card">
            {success ? (
              <div className="py-12 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-[#2E6B34] mx-auto" />
                <h2 className="font-serif text-2xl font-bold text-[#1E1916]">Message Sent</h2>
                <p className="text-sm text-[#66584E]">
                  Thank you for writing to us. Your message has been received in our support
                  inbox.
                </p>
                <button
                  onClick={() => setSuccess(false)}
                  className="mt-4 px-6 py-2.5 rounded-full bg-[#B81D24] text-white text-xs font-semibold cursor-pointer"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <h2 className="font-serif text-2xl font-bold text-[#1E1916]">Send a Message</h2>

                {error && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#1E1916] mb-1">Name *</label>
                    <input
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] focus:border-[#B81D24] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1E1916] mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] focus:border-[#B81D24] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#1E1916] mb-1">Phone</label>
                    <input
                      type="text"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] focus:border-[#B81D24] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1E1916] mb-1">Topic</label>
                    <select
                      value={formData.topic}
                      onChange={(e) => setFormData({ ...formData, topic: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] focus:border-[#B81D24] focus:outline-none"
                    >
                      <option>Order &amp; Product Support</option>
                      <option>Shipping &amp; Delivery</option>
                      <option>Bulk &amp; Wholesale Purchases</option>
                      <option>General Feedback</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">Message *</label>
                  <textarea
                    required
                    rows={5}
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    placeholder="How can we assist you?"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] focus:border-[#B81D24] focus:outline-none resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 rounded-full bg-[#B81D24] hover:bg-[#96141A] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{loading ? "Sending..." : "Send Message"}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
